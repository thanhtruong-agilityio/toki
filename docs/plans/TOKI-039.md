# TOKI-039 Reconnect Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use cl-dev:executing-plans with
> cl-dev:test-driven-development, task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the web app keeps one connection to `/ws`, gets back every event it missed once and in
order through `GET /api/v1/events`, and publishes the state of the connection.

**Architecture:** the server gets one read-only route in the `realtime` module. `client-core` gets
a connection (socket, timers, state) over a delivery loop (cursor, queue, catch-up, reload) and a
pure close table. `apps/web/src/realtime.ts` is the only wiring.

**Tech Stack:** TypeScript, Fastify 5, Drizzle with postgres.js, PostgreSQL 17, Zod 4, Vitest 5,
Playwright 1.65, `ws` 8.23.0 (tests).

**Spec:** `docs/specs/2026-11-23-reconnect-recovery-design.md`. **Read the requirement named in a
task before its first step; its "Check:" sentence lists every case the tests of that task must
hold.** Tier: L.

## AC -> step -> test

`CC` is `packages/client-core/src/`, `ST` is `apps/server/tests/realtime/`. Each test name starts
with `R<n>:`.

| AC | Task | Test file |
|---|---|---|
| R1 query, session, headers | 2 | `packages/shared/tests/realtime/catch-up.test.ts`; `ST/events-route.db.test.ts` |
| R2 answer and event object | 1, 3 | `shared/.../catch-up.test.ts`; `ST/events-audience.db.test.ts` |
| R3 one snapshot, fixed statements | 3 | `ST/events-audience.db.test.ts` |
| R4 audience | 3 | `ST/events-audience.db.test.ts` |
| R5 paging | 2 | `ST/events-route.db.test.ts` |
| R6 expired number | 1, 2 | `ST/events-route.db.test.ts` |
| R7 factory, labels, no browser API | 4, 7 | `CC/api/test-support.test.ts`; `CC/realtime/connection.test.ts`; `CC/realtime/sources.test.ts` |
| R8 start and cursor | 7 | `CC/realtime/connection.test.ts` |
| R9 ready and catch-up | 8 | `CC/realtime/delivery.test.ts` |
| R10 live events, queue | 8 | `CC/realtime/delivery.test.ts` |
| R11 retry | 7 | `CC/realtime/connection.test.ts` |
| R12 close table | 6, 7 | `CC/realtime/close-table.test.ts`; `CC/realtime/connection.test.ts` |
| R13 heartbeat, `suspect` | 7 | `CC/realtime/connection.test.ts` |
| R14 send | 7 | `CC/realtime/connection.test.ts` |
| R15 state, grace | 7 | `CC/realtime/connection.test.ts` |
| R16 reload, repeated failures | 8 | `CC/realtime/delivery.test.ts` |
| R17 method, failed request | 5, 8 | `CC/api/methods.test.ts`; `CC/realtime/delivery.test.ts` |
| R18 stop | 7 | `CC/realtime/connection.test.ts` |
| R19 hand-offs | 7, 10 | `CC/realtime/connection.test.ts`; `apps/web/tests/realtime.test.ts` |
| R20 wiring | 10 | `apps/web/tests/realtime.test.ts`; `apps/web/tests/realtime-sources.test.ts` |
| R21 no text, no clock | 7, 10 | `CC/realtime/sources.test.ts`; `scripts/check-clock-use.sh` |
| Whole path (spec Testing) | 9 | `ST/reconnect.db.test.ts` |
| Browser runs stay clean (Q4) | 11 | `e2e/sample.spec.ts` and the other Playwright runs |

## Global Constraints

- Test-first: each new test is run and seen failing for the right reason before its code. A test
  that passes first proves nothing: stop and fix the test.
- No test waits on a real timer for a result and none uses Vitest fake time. Client tests use
  `fakeTimers()`; server tests use the `TestClock`; a wait for a frame is a poll with a deadline.
- No new table, column or migration. No new runtime dependency. One new devDependency:
  `@toki/client-core` in `apps/server`.
- No file of `modules/realtime/` imports another module.
- `client-core` uses only the globals of the allow list, reads no clock, writes no text a person
  reads. Comments there do not name `window`, `document`, `navigator` or `location` (R7 search).
- No log line and no fixture holds a secret or real personal data.
- Limits, copied from the spec: delays 1, 2, 5, 10, 30 s; jitter 0.2; stable 10 s; ready 10 s;
  grace 3 s; silence 60 s; queue 2,000; repeated failures 2; page default 200, max 500; gap 5,000;
  `replaced` retry 30 s.
- Conventional Commits, lowercase subject, each ending `(TOKI-039)`. No attribution lines.
- Before each commit: `corepack pnpm exec prettier --write` on the touched files, then
  `corepack pnpm lint` and `corepack pnpm typecheck`. Code in this plan is not wrapped to Prettier.
- Work in `/Users/thanhtruong/asnet-project/project/ai-project/toki-039`.
- Node 22: `export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"`, then `corepack pnpm`.
- `.env` is never created or read. Database tests use a throwaway container, stopped at the end:
  `docker run -d --rm --name toki039pg -e POSTGRES_USER=toki -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:54399:5432 postgres:17.12`,
  then `TEST_DATABASE_URL=postgres://toki@127.0.0.1:54399/toki_test` on the command line, with
  no `DATABASE_URL`. If port 54399 is taken by another session, use another port; do not stop
  its container.

## Design

### Shape

Two halves that meet only at `GET /api/v1/events` and the shared schemas.

| Unit | Does | Depends on |
|---|---|---|
| `shared/realtime/catch-up.ts`, `reconnect.ts`, `error.ts` | query and answer schemas, constants, `events_expired` | `frames.ts` (`eventObjectSchema`) |
| `server/modules/realtime/missed-events.ts` | the expiry rule, the page, the audience filter, inside a given transaction | `read.ts`, an injected conversation list |
| `server/modules/realtime/events-route.ts` | the query, the snapshot, the account's workspace, 410, `no-store` | `missed-events.ts`, injected `snapshot`, `getAccountsByIds`, `listConversationIdsOfUser` |
| `client-core/realtime/close-table.ts` | pure function: close code and reason to retry or stop | constants |
| `client-core/realtime/delivery.ts` | the cursor, the queue, catch-up, reload, repeated failures; one call at a time | injected `catchUp`, `onEvents`, `reload` |
| `client-core/realtime/connection.ts` | socket, timers, retry, state, listeners, public API | the two above |
| `web/src/realtime.ts` | the one wiring: URL, start and stop, `online`/`offline`, `replaced` | the connection, the stores |

`delivery.ts` is one file more than the Layout of the spec. The socket lifecycle and the ordering
of events are separate problems; in one file they would be about 400 lines of interleaved state.

### Server

- `app.ts` registers `registerEventsRoute(scope, deps)` in the `/api/v1` scope and passes
  `snapshot: (fn) => inReadSnapshot(db, fn)` (Q5), `getAccountsByIds`, and the same
  `listConversationIdsOfUser` closure as the gateway (one constant, used twice).
  `bootstrap/index.ts` gets one export line for `inReadSnapshot`.
- Order of reads in the snapshot: account's workspace, `M`, oldest kept number. If expired,
  answer 410 and read nothing else. Otherwise the conversation set, then `readEventsAfter`. A
  served request therefore runs a fixed number of statements; the test writes the number.
- A missing account row is 500 `internal_error`, as in the bootstrap build.
- Query: a strict Zod object whose numbers are digit strings (`^\d+$`) turned into numbers and
  then checked against their range (`after` up to `Number.MAX_SAFE_INTEGER`, `limit` 1 to 500),
  so a longer number cannot round into a valid one. The `z.coerce` pattern of other routes is not
  used: it reads `after=` as 0, and R1 wants a 400.
- `Cache-Control: no-store` is set before the read, so the 410 carries it too.
- Audience: scope `conversation` and the id in the set; scope `user` and `userId` is the person;
  scope `workspace`.

### Client: connection

- One "link" object for each socket: the socket, its `AbortController`, its heartbeat,
  ready and stable timers. Losing a socket removes the link; late handlers are no-ops (handlers
  are replaced by empty functions, not `null`, because `ws` in Node throws on an unhandled
  `error` while connecting).
- All internal changes happen before listeners are told, so a listener may call `start` or
  `stop` from inside the notification.
- The state object is replaced only when one of its four fields changes.
- `grace` starts at `start` and at the first loss after `ready`; later losses do not restart it.
  A loss or a new attempt never turns `offline` back into `connecting`: `offline` lasts until
  `ready` (R15).
- A stop that the connection makes itself sets the state first and calls `onUnauthenticated`
  second, so a session listener that calls `stop()` wins and leaves `idle`.
- A 401 with a session code from `catchUp` is such a stop (`stoppedBy` `session_ended`) with no
  call of `onUnauthenticated`: the hook of the API client has reported it (R17).
- An error from `onEvents`, `reload` or a live listener is reported with `console.error` (R16
  "not swallowed").

### Client: delivery

One `delivery` object for each run. `stop()` closes it, and a closed delivery ignores every late
result (Q1). A lost socket, and a stop that the connection makes itself, only detach it: the queue
and the overflow flag are dropped, the cursor stays.

`start(n)` makes a new delivery and closes the earlier one, with one exception: on a connection
that stopped itself, `start(n)` with `n` equal to the cursor keeps the delivery. This is the
`replaced` recovery of R20: a call still running is waited for, so the same events are not handed
over twice and two calls do not overlap (R10). It narrows the answer to Q1 for this one case.

A single loop does all asynchronous work, so two `onEvents` or `reload` calls never overlap:

```
while a socket with `ready` is attached:
  reload wanted     -> reload
  catch-up wanted   -> catch-up pages (skipped when N equals the cursor, unless forced)
  queue not empty   -> hand the queued events above the cursor to onEvents
  queue overflowed  -> force a catch-up
  else stop
```

- Whether a catch-up is needed is decided when the loop reaches it, not when `ready` arrives,
  because a late `onEvents` or `reload` result may have moved the cursor (Q1).
- The loop checks that its delivery is still open and its socket still attached after every
  `await` and after every call that tells listeners, because a listener may call `stop`, `start`
  or `suspect`.
- Overflow (R10): a push onto a queue of 2,000 sets the flag. While the flag is set every live
  event is discarded, whatever the size of the queue has become. The flag is cleared only at the
  moment the first request of a catch-up is sent.
- Each socket link records that it has reloaded. A 410 on such a link drops the socket instead of
  reloading again (R16).
- A call that outlives its socket: success moves the cursor, and the next catch-up has waited for
  it. Failure counts toward R16 and does not drop the new socket (Q1).
- A catch-up **request** is not waited for: it is raced against the abort signal, so a
  `catchUp` that ignores the signal cannot stall the next socket (R17).
- Repeated failures: one counter `{ cursor, count }`, for `invalid_response`, a thrown
  `onEvents` and an invalid live envelope. At 2 the socket stays and the loop reloads. A batch of
  live events whose hand-over caused that reload goes back to the front of the queue, so events
  above the reload's number are not lost. A successful reload clears the counter.
- Interim reload (Q2): `refresh()`, then `getEventNumber()`, even when it joins a load already
  running.

### Web

- `realtime.ts` exports `connection`, `socketUrl(location)`, `wireRealtime(parts)` (returns the
  function that unbinds) and `bindRealtime()`, which calls `wireRealtime` with the real parts.
  The tests of R20 use `wireRealtime` with fakes.
- `start` also requires that the store's user is the session's user, and a mismatch calls
  `stop()`. R20 asks for `signedIn` and `ready`; without the user check, one person's data and a
  second person's session can meet for a moment, depending on listener order.
- `replaced`: one recovery at a time; its result is ignored when the session changed or the
  connection is no longer stopped by `replaced`.
- Left out, because the tickets are not built: the lines of TOKI-040, 044, 051, 053 and 055.
  The pull request names them.

### Tests

| Layer | Where | How |
|---|---|---|
| Shared schemas | `packages/shared/tests/realtime/` | Vitest |
| Route (R1 to R6) | `apps/server/tests/realtime/events-route.db.test.ts` | real Postgres, statement log |
| Client (R7 to R19, R21) | `packages/client-core/src/realtime/*.test.ts` | fake socket, extended `fakeTimers`, fake `catchUp` |
| Whole path (Q3) | `apps/server/tests/realtime/reconnect.db.test.ts` | real `createConnection` and API client, `ws` behind `createSocket`; new devDependency `@toki/client-core` |
| Wiring (R20) | `apps/web/tests/realtime.test.ts` | jsdom, fake parts |
| Browser (Q4) | `e2e/support/bootstrap.ts` | `page.routeWebSocket` accepts `/ws` and stays silent |

In the whole-path test the `replaced` run makes the session read and `start(cursor)` with the
client-core calls, not through `apps/web`; the wiring itself is covered by the web test. Node's
`fetch` keeps no cookies, so that test gives the API client a `fetch` that adds the session cookie,
and the `ws` client sends the cookie and the app's `Origin`.

Cases beyond the "Check:" sentences, each with its own test:

- socket lost during `onEvents` and during `reload`, success late: the next catch-up waits and
  asks from the moved cursor; a late failure counts toward R16 and does not drop the new socket;
  after `stop()` a late result changes nothing;
- the live batch put back after a reload: events at or below the reload's number are dropped, those
  above are applied once;
- overflow: an event discarded while the queue is draining, and one that arrives after the
  follow-up request is sent;
- a listener that calls `stop()` then `start()` inside the `online` notification: one loop, one
  socket, no `catchUp` of the old run;
- `after` one above `Number.MAX_SAFE_INTEGER` is a 400.

The real-server and sign-in Playwright runs now open a real `/ws`, so both are run before the pull
request.

### Risks

- The delivery loop is the riskiest code: overlap of socket loss, late results and reload.
- An `onEvents` or `reload` that never settles stops delivery for that run. Today `onEvents` does
  nothing and `reload` is one request with a 10-second limit.
- R11 starts the 10-second ready timer when the socket opens. A handshake that hangs is ended only
  by the browser. The spec is followed.
- Until TOKI-040 is built, no new message appears on screen (spec concern 9).
- The production proxy for `/ws` is TOKI-084; this change works through the Vite proxy only.

## Tasks

Run one test file with `corepack pnpm vitest run <path>`. For `*.db.test.ts` add
`--project server-db` and the `TEST_DATABASE_URL` prefix.

### Task 1: shared schemas, constants, error code (R2, R6)

**Files:** create `packages/shared/src/realtime/{catch-up,reconnect}.ts`,
`packages/shared/tests/realtime/catch-up.test.ts`; modify
`packages/shared/src/realtime/{index,frames}.ts`, `packages/shared/src/error.ts`.

**Produces:**

```ts
// catch-up.ts
import { z } from "zod";
import { eventObjectSchema } from "./frames.js";

export const CATCH_UP_LIMIT_DEFAULT = 200;
export const CATCH_UP_LIMIT_MAX = 500;
export const CATCH_UP_GAP_MAX = 5_000;

// A query value: digits only, then the range, so "" and "1.5" are refused and a long
// number cannot round into a valid one.
const digits = (min: number, max: number) =>
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max));

export const catchUpQuerySchema = z.strictObject({
  after: digits(0, Number.MAX_SAFE_INTEGER),
  limit: digits(1, CATCH_UP_LIMIT_MAX).default(CATCH_UP_LIMIT_DEFAULT),
});
export const catchUpAnswerSchema = z.object({
  events: z.array(eventObjectSchema),
  through: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});
export type CatchUpAnswer = z.infer<typeof catchUpAnswerSchema>;

// reconnect.ts
export const RECONNECT_DELAYS_SECONDS = [1, 2, 5, 10, 30] as const;
export const RECONNECT_JITTER = 0.2;
export const RECONNECT_STABLE_SECONDS = 10;
export const READY_TIMEOUT_SECONDS = 10;
export const OFFLINE_GRACE_SECONDS = 3;
export const CATCH_UP_QUEUE_MAX = 2_000;
export const CATCH_UP_REPEAT_FAILURES = 2;

// frames.ts, one line added
export type LiveFrame = z.infer<typeof liveFrameSchema>;

// error.ts, in ErrorCodes
eventsExpired: "events_expired",
```

- [ ] Tests: the query accepts `{after:"0"}` (limit 200) and `{after:"9007199254740991",
  limit:"500"}`; refuses `after` missing, `""`, `"-1"`, `"1.5"`, `"abc"`, `["1","2"]`,
  `"9007199254740992"`, `limit` `"0"` and `"501"`, and a key `x`. The answer parses a page with
  an event of kind `x.y` and `data` `{}`, and refuses an event whose `number` is a string. The
  package index exports both schemas and every constant above; `ErrorCodes.eventsExpired`.
  R6 also names "the codes the API client knows": the client holds no such list (410 is already
  `fresh_copy`), so nothing is added there.
- [ ] Fail, implement, pass: `corepack pnpm vitest run packages/shared`.
- [ ] Commit `feat(shared): add the catch-up schemas and reconnect limits (TOKI-039)`.

### Task 2: the route, paging and expiry (R1, R5, R6)

**Files:** create `apps/server/src/modules/realtime/{missed-events,events-route}.ts`,
`apps/server/tests/realtime/events-route.db.test.ts`; modify
`apps/server/src/modules/realtime/index.ts`, `apps/server/src/app.ts`,
`apps/server/src/bootstrap/index.ts`, `apps/server/tests/realtime/exports.test.ts`.

**Consumes:** Task 1; `getLastEventNumber`, `getOldestEventNumber`, `readEventsAfter` of
`read.ts`; `toEventObject`; `AppError`; `inReadSnapshot`.

**Produces:**

```ts
// missed-events.ts
export type MissedEventsDeps = {
  listConversationIdsOfUser: (tx: Tx, userId: string) => Promise<string[]>;
};
// null: `after` can no longer be served (R6).
export async function readMissedEvents(
  tx: Tx,
  input: { workspaceId: string; userId: string; after: number; limit: number },
  deps: MissedEventsDeps,
): Promise<CatchUpAnswer | null> {
  const { workspaceId, userId, after, limit } = input;
  const last = await getLastEventNumber(tx, workspaceId);
  const oldest = await getOldestEventNumber(tx, workspaceId);
  const expired =
    after > last ||
    (oldest === null ? after !== last : after + 1 < oldest) ||
    last - after > CATCH_UP_GAP_MAX;
  if (expired) return null;
  const mine = new Set(await deps.listConversationIdsOfUser(tx, userId));
  const raw = await readEventsAfter(tx, workspaceId, after, limit);
  const full = raw.length === limit;
  const through = full ? raw[raw.length - 1]!.number : last;
  const heard = (event: StoredEvent) =>
    event.scope === "workspace" ||
    (event.scope === "user" ? event.userId === userId : mine.has(event.conversationId!));
  return {
    events: raw.filter(heard).map(toEventObject),
    through,
    hasMore: full && through < last,
  };
}

// events-route.ts
export type EventsRouteDeps = MissedEventsDeps & {
  snapshot: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
  getAccountsByIds: (tx: Tx, ids: readonly string[]) => Promise<{ id: string; workspaceId: string }[]>;
};
export function registerEventsRoute(scope: FastifyInstance, deps: EventsRouteDeps): void {
  scope.get("/events", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const { after, limit } = catchUpQuerySchema.parse(request.query);
    const userId = request.account!.id;
    const answer = await deps.snapshot(async (tx) => {
      const [facts] = await deps.getAccountsByIds(tx, [userId]);
      if (!facts) throw new Error("The workspace of the account was not found.");
      return readMissedEvents(tx, { workspaceId: facts.workspaceId, userId, after, limit }, deps);
    });
    if (!answer) {
      throw new AppError(410, ErrorCodes.eventsExpired, "The events after this number can no longer be served.");
    }
    return answer;
  });
}

// app.ts: one constant used by the gateway and the route, and inside registerApi
const listConversationIds = (tx: DbClient, userId: string) =>
  listConversationIdsOfUser(tx, userId, { listLastMessageTimes });
registerEventsRoute(scope, {
  snapshot: (fn) => inReadSnapshot(db, fn),
  getAccountsByIds,
  listConversationIdsOfUser: listConversationIds,
});

// bootstrap/index.ts
export { inReadSnapshot } from "./read-tx.js";
// realtime/index.ts
export { registerEventsRoute } from "./events-route.js";
export type { EventsRouteDeps } from "./events-route.js";
```

- [ ] Tests, with `createHarness`, a person of `person(h, name)` from
  `../conversations/channel-helpers.js` (it signs in and moves the `TestClock` 61 s) and events
  written by one `insert ... select from generate_series` that takes the `created_at` as a value
  and also sets `event_counters` (a helper in the test file; R6 writes two groups with two
  explicit times): R1 no cookie, an ended session and a deactivated account give their 401 code; the bad
  queries of Task 1 give 400 `validation_failed` (also `after=1&after=2`); `after=0&limit=500`
  is 200; the answer has `cache-control: no-store` and no `access-control-allow-origin`; a
  foreign `Origin` header is answered 200; `app.printRoutes` or an inject shows `/api/v1/events`.
  R5 450 events, one in three of scope `user` for the person and the rest for another: pages give
  `through` 200, 400, 450 and `hasMore` true, true, false; `after` = last gives none; a page of
  200 events of others gives `events` empty, `through` 200, `hasMore` true. R6 events 1 to 10
  with 1 to 5 deleted: 5 served, 4 and 11 are 410, 10 empty 200; all deleted with counter 10:
  10 served, 9 is 410; 6,000 events: 1,000 served, 999 is 410; with the `TestClock` moved 8 days
  and `pruneEvents(h.db, { before: new Date(h.clock.now() - EVENT_RETENTION_DAYS * 86_400_000) })`
  (it reads no clock), the number before the oldest kept is served and the one below it is 410;
  the 410 body code is `events_expired` and it has `no-store`.
- [ ] Add `registerEventsRoute` to `EXPORTED_NAMES` (sorted, before `registerGateway`).
- [ ] Fail (404 on the route), implement, pass.
- [ ] Commit `feat(server): add the route that returns missed events (TOKI-039)`.

### Task 3: audience, snapshot, one event object (R2, R3, R4)

**Files:** create `apps/server/tests/realtime/events-audience.db.test.ts`; no source change is
expected. A failing test here is a defect of Task 2: fix it there.

- [ ] R4: the scenario of `ws-scenario.db.test.ts` (an Admin who makes the channels, a member,
  an Admin who is not a member, a person in another conversation, the channel routes and a DM)
  run through the routes, then `GET /api/v1/events?after=0&limit=500` for each. The two outsiders'
  raw bodies hold no id, name, topic or message of the private channel and the DM; the member's
  answer holds every event of their audience in number order, each once; a person added in the
  middle gets the earlier events of that conversation; a person removed gets `conversation.left`
  and no `member.removed` or later event of it; the first DM message arrives with
  `conversation.appeared`.
- [ ] R2: for one row, the object in the answer equals the `event` of the frame an open
  `openClient` socket received; every answer of the file parses with `catchUpAnswerSchema`.
- [ ] R3: with `h.statementLog` as in `bootstrap/bounds.db.test.ts`, the transaction that begins
  `begin isolation level repeatable read read only` has the same number of statements for a person
  with 1 DM and a few events and one with many conversations and 400 events; the test writes the
  number (expected 8: begin, account, counter, oldest, memberships, last times, events, commit).
  The statements that read `events` are exactly the oldest-number read and the page read; one
  reads `event_counters`. A source search finds no `from events` in the two new files.
- [ ] Each test is first shown failing against a temporary break (audience filter returning true;
  the route without `snapshot`), then the break is removed.
- [ ] Commit `test(server): check the audience and the snapshot of the missed events (TOKI-039)`.

### Task 4: labelled timers (R7, R18)

**Files:** modify `packages/client-core/src/api/{client,test-support}.ts`; create
`packages/client-core/src/api/test-support.test.ts`.

**Produces:**

```ts
// client.ts
export type Timers = {
  after(ms: number, fn: () => void, label?: string): () => void;
};
// test-support.ts
export function fakeTimers() {
  type Entry = { ms: number; fn: () => void; label?: string; cancelled: boolean; fired: boolean };
  const entries: Entry[] = [];
  const named = (label?: string) => entries.filter((e) => label === undefined || e.label === label);
  const pending = (label?: string) => named(label).filter((e) => !e.cancelled && !e.fired);
  const timers: Timers = {
    after(ms, fn, label) {
      const entry = { ms, fn, label, cancelled: false, fired: false };
      entries.push(entry);
      return () => { entry.cancelled = true; };
    },
  };
  return {
    timers,
    pending,
    delays: (label?: string) => named(label).map((e) => e.ms),
    cancels: () => entries.filter((e) => e.cancelled).length,
    // A number fires the nth timer, a label the oldest pending one with it.
    fire(which: number | string = entries.length - 1) {
      const entry = typeof which === "string" ? pending(which)[0] : entries[which];
      if (entry && !entry.cancelled) { entry.fired = true; entry.fn(); }
    },
  };
}
```

- [ ] Tests: labels are recorded; `pending` drops fired and cancelled entries; `delays("a")`
  filters; `fire("a")` fires the oldest pending one; `fire(0)` and `delays()` work as before.
- [ ] Fail, implement, pass: `corepack pnpm vitest run packages/client-core apps/web/tests/timers.test.ts`.
- [ ] Commit `feat(client-core): let a timer carry a label (TOKI-039)`.

### Task 5: `events.after` (R17)

**Files:** modify `packages/client-core/src/api/methods.ts`, `methods.test.ts`.

**Produces:**

```ts
events: {
  after: async (after: number, options: { limit?: number } = {}, signal?: AbortSignal) =>
    (
      await send({
        method: "GET",
        path: "/events",
        query: { after, limit: options.limit },
        schema: catchUpAnswerSchema,
        signal,
      })
    ).data,
},
```

- [ ] Tests, in the pattern of the file: `/api/v1/events?after=7` and `?after=7&limit=500`; the
  answer is parsed; a 410 body gives an `ApiError` with kind `http`, status 410, code
  `events_expired` and `classifyApiError` `fresh_copy`; add the method to the "wrong shape" list.
- [ ] Fail, implement, pass. Commit `feat(client-core): add the request for missed events (TOKI-039)`.

### Task 6: the close table (R12)

**Files:** create `packages/client-core/src/realtime/{close-table.ts,close-table.test.ts}`.

**Produces:**

```ts
import { CLOSE_CODES, CLOSE_REASONS } from "@toki/shared";

export type CloseAction =
  | { kind: "retry" }
  | { kind: "stop"; stoppedBy: string; report: string | null };

const REPORTED: readonly string[] = [
  CLOSE_REASONS.unauthenticated,
  CLOSE_REASONS.sessionEnded,
  CLOSE_REASONS.accountDeactivated,
];
const QUIET: readonly string[] = [CLOSE_REASONS.signedOut, CLOSE_REASONS.replaced];

export function closeAction(code: number, reason: string): CloseAction {
  if (code === CLOSE_CODES.unauthorised) {
    if (REPORTED.includes(reason)) return { kind: "stop", stoppedBy: reason, report: reason };
    if (QUIET.includes(reason)) return { kind: "stop", stoppedBy: reason, report: null };
    const unknown = CLOSE_REASONS.unauthenticated;
    return { kind: "stop", stoppedBy: unknown, report: unknown };
  }
  if (code === CLOSE_CODES.tooManyConnections) {
    return { kind: "stop", stoppedBy: CLOSE_REASONS.tooManyConnections, report: null };
  }
  return { kind: "retry" };
}
```

- [ ] Tests: one case for each row of R12, with 4401 and no reason and 4401 `x`; retry for 1000,
  1001, 1006, 1009, 1011, 4400, 4408, 4410, 4429 and 4999.
- [ ] Fail, implement, pass. Commit `feat(client-core): decide what each close of the socket means (TOKI-039)`.

### Task 7: the connection (R7, R8, R11 to R15, R18, R19 c and d)

**Files:** create `packages/client-core/src/realtime/{types,connection,delivery}.ts`,
`test-support.ts`, `connection.test.ts`, `sources.test.ts`; modify
`packages/client-core/src/index.ts`, `exports.test.ts`.

`delivery.ts` in this task holds only the interface and a version that keeps the cursor:
`attach` sets nothing else, `push` and `badFrame` do nothing. Task 8 fills it, test-first.

**Produces:**

```ts
// types.ts
import type { CatchUpAnswer, EventObject, LiveFrame } from "@toki/shared";
import type { Timers } from "../api/client";

export type SocketLike = {
  send(data: string): void;
  close(code: number, reason: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
};
export type ConnectionStatus = "idle" | "connecting" | "online" | "offline" | "stopped";
export type ConnectionState = Readonly<{
  status: ConnectionStatus;
  catchingUp: boolean;
  stoppedBy: string | null;
  cursor: number;
}>;
export type ConnectionOptions = {
  url: string;
  timers: Timers;
  random: () => number;
  catchUp: (after: number, signal?: AbortSignal) => Promise<CatchUpAnswer>;
  onEvents: (events: EventObject[]) => void | Promise<void>;
  reload: () => Promise<number>;
  onUnauthenticated: (code: string) => void;
  createSocket?: (url: string) => SocketLike;
};
export type Connection = {
  start(number: number): void;
  stop(): void;
  retryNow(): void;
  suspect(): void;
  send(frame: unknown): boolean;
  subscribeLive(listener: (frame: LiveFrame) => void): () => void;
  subscribe(listener: () => void): () => void;
  getState(): ConnectionState;
};

// delivery.ts
export type DeliveryDeps = Pick<ConnectionOptions, "catchUp" | "onEvents" | "reload"> & {
  changed: () => void; // the cursor or catchingUp may have changed
  drop: (reason: string) => void; // drop the socket now attached
  sessionEnded: () => void;
  report: (error: unknown) => void;
};
export type Delivery = {
  cursor(): number;
  catchingUp(): boolean;
  attach(readyNumber: number, signal: AbortSignal): void;
  push(event: EventObject): void;
  badFrame(): void;
  detach(): void;
  close(): void;
};
export function createDelivery(start: number, deps: DeliveryDeps): Delivery;

// connection.ts
export function createConnection(options: ConnectionOptions): Connection {
  const create =
    options.createSocket ?? ((url: string) => new WebSocket(url) as unknown as SocketLike);
  const listeners = new Set<() => void>();
  const liveListeners = new Set<(frame: LiveFrame) => void>();

  type Link = {
    socket: SocketLike;
    controller: AbortController;
    opened: boolean;
    ready: boolean;
    heartbeat?: () => void;
    readyTimeout?: () => void;
    stable?: () => void;
  };
  let link: Link | null = null;
  let delivery: Delivery | null = null;
  let status: ConnectionStatus = "idle";
  let stoppedBy: string | null = null;
  let keptCursor = 0;
  let attempt = 0;
  let cancelRetry: (() => void) | null = null;
  let cancelGrace: (() => void) | null = null;
  let state: ConnectionState = { status, catchingUp: false, stoppedBy, cursor: 0 };

  const report = (error: unknown) => console.error(error);
  const safely = (call: () => void) => {
    try { call(); } catch (error) { report(error); }
  };
  const after = (seconds: number, label: string, fn: () => void) =>
    options.timers.after(Math.round(seconds * 1000), fn, label);

  // Told last, after every internal change: a listener may call start or stop.
  function emit(): void {
    const next: ConnectionState = {
      status,
      catchingUp: delivery?.catchingUp() ?? false,
      stoppedBy,
      cursor: delivery?.cursor() ?? keptCursor,
    };
    if (
      next.status === state.status && next.catchingUp === state.catchingUp &&
      next.stoppedBy === state.stoppedBy && next.cursor === state.cursor
    ) return;
    state = next;
    for (const listener of [...listeners]) safely(listener);
  }

  function makeDelivery(start: number): Delivery {
    const made: Delivery = createDelivery(start, {
      catchUp: options.catchUp,
      onEvents: options.onEvents,
      reload: options.reload,
      report,
      changed: () => { if (delivery === made) emit(); },
      drop: (reason) => { if (delivery === made) drop(reason); },
      sessionEnded: () => { if (delivery === made) stopSelf("session_ended", null); },
    });
    return made;
  }

  // Takes the socket away: its timers, its handlers, its request and the queue. The handlers
  // become empty functions, not null: `ws` throws on an error nobody listens to.
  function release(old: Link): void {
    link = null;
    old.heartbeat?.();
    old.readyTimeout?.();
    old.stable?.();
    const ignore = () => {};
    old.socket.onopen = ignore;
    old.socket.onmessage = ignore;
    old.socket.onclose = ignore;
    old.socket.onerror = ignore;
    old.controller.abort();
    delivery?.detach();
  }

  function startGrace(): void {
    cancelGrace?.();
    cancelGrace = after(OFFLINE_GRACE_SECONDS, "grace", () => {
      cancelGrace = null;
      if (status !== "connecting") return;
      status = "offline";
      emit();
    });
  }

  function scheduleRetry(): void {
    const last = RECONNECT_DELAYS_SECONDS.length - 1;
    const base = RECONNECT_DELAYS_SECONDS[Math.min(attempt, last)]!;
    const factor = 1 - RECONNECT_JITTER + 2 * RECONNECT_JITTER * options.random();
    attempt += 1;
    cancelRetry = after(base * factor, "retry", () => {
      cancelRetry = null;
      open();
      emit();
    });
  }

  // The socket is gone for a reason that is tried again.
  function lost(): void {
    scheduleRetry();
    if (status === "online") {
      status = "connecting";
      startGrace();
    }
    emit();
  }

  function drop(reason: string): void {
    if (!link) return;
    const old = link;
    release(old);
    safely(() => old.socket.close(4000, reason));
    lost();
  }

  function cancelWaits(): void {
    cancelRetry?.();
    cancelRetry = null;
    cancelGrace?.();
    cancelGrace = null;
  }

  function closeSocket(): void {
    if (!link) return;
    const old = link;
    release(old);
    safely(() => old.socket.close(1000, ""));
  }

  function stopSelf(by: string, code: string | null): void {
    closeSocket();
    cancelWaits();
    status = "stopped";
    stoppedBy = by;
    emit();
    if (code !== null) options.onUnauthenticated(code);
  }

  function open(): void {
    let socket: SocketLike;
    try {
      socket = create(options.url);
    } catch (error) {
      report(error);
      scheduleRetry();
      return;
    }
    const mine: Link = { socket, controller: new AbortController(), opened: false, ready: false };
    link = mine;
    socket.onopen = () => {
      if (link !== mine) return;
      mine.opened = true;
      listen(mine);
      mine.readyTimeout = after(READY_TIMEOUT_SECONDS, "ready-timeout", () => drop("ready_timeout"));
    };
    socket.onmessage = (event) => {
      if (link === mine) receive(mine, event.data);
    };
    socket.onclose = (event) => {
      if (link !== mine) return;
      const action = closeAction(event.code, event.reason);
      if (action.kind === "stop") return stopSelf(action.stoppedBy, action.report);
      release(mine);
      lost();
    };
    socket.onerror = () => {}; // a close follows
  }

  // Restarted by every frame (R13).
  function listen(mine: Link): void {
    mine.heartbeat?.();
    mine.heartbeat = after(HEARTBEAT_TIMEOUT_SECONDS, "heartbeat", () => drop("heartbeat_timeout"));
  }

  function receive(mine: Link, data: unknown): void {
    listen(mine);
    if (typeof data !== "string") return;
    let frame: unknown;
    try { frame = JSON.parse(data); } catch { return; }
    const type = (frame as { type?: unknown } | null)?.type;
    if (type === "ping") {
      safely(() => mine.socket.send(JSON.stringify({ type: "pong" })));
    } else if (type === "ready") {
      const parsed = readyFrameSchema.safeParse(frame);
      if (parsed.success && !mine.ready) ready(mine, parsed.data.eventNumber);
    } else if (type === "event") {
      if (!mine.ready) return;
      const parsed = eventFrameSchema.safeParse(frame);
      if (parsed.success) delivery!.push(parsed.data.event);
      else delivery!.badFrame();
    } else if (type === "live") {
      const parsed = liveFrameSchema.safeParse(frame);
      if (!parsed.success) return;
      for (const listener of [...liveListeners]) {
        if (link !== mine) return; // never after a stop
        safely(() => listener(parsed.data));
      }
    }
  }

  function ready(mine: Link, number: number): void {
    mine.ready = true;
    mine.readyTimeout?.();
    cancelGrace?.();
    cancelGrace = null;
    status = "online";
    stoppedBy = null;
    mine.stable = after(RECONNECT_STABLE_SECONDS, "stable", () => { attempt = 0; });
    delivery!.attach(number, mine.controller.signal);
    emit();
  }

  return {
    start(number) {
      // The `replaced` recovery keeps the delivery, so a call still running is waited for.
      const keep = status === "stopped" && delivery?.cursor() === number;
      closeSocket();
      cancelWaits();
      if (!keep) {
        delivery?.close();
        delivery = makeDelivery(number);
      }
      attempt = 0;
      status = "connecting";
      stoppedBy = null;
      startGrace();
      open();
      emit();
    },
    stop() {
      if (status === "idle") return;
      closeSocket();
      cancelWaits();
      if (delivery) {
        keptCursor = delivery.cursor();
        delivery.close();
        delivery = null;
      }
      status = "idle";
      stoppedBy = null;
      emit();
    },
    retryNow() {
      if (!cancelRetry) return;
      cancelRetry();
      cancelRetry = null;
      open();
      emit();
    },
    suspect() {
      if (link?.opened) drop("offline");
    },
    send(frame) {
      if (!link?.ready) return false;
      try {
        link.socket.send(JSON.stringify(frame));
        return true;
      } catch {
        return false;
      }
    },
    subscribeLive(listener) {
      liveListeners.add(listener);
      return () => { liveListeners.delete(listener); };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getState: () => state,
  };
}
```

`test-support.ts` of the folder (tests only):

```ts
export function fakeSockets() {
  const sockets: FakeSocket[] = [];
  return {
    sockets,
    last: () => sockets[sockets.length - 1]!,
    create(url: string): SocketLike {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
  };
}
export class FakeSocket implements SocketLike {
  sent: unknown[] = [];
  texts: string[] = []; // what was sent, as text (R14)
  closed: { code: number; reason: string } | null = null;
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  constructor(readonly url: string) {}
  send(data: string) { this.texts.push(data); this.sent.push(JSON.parse(data)); }
  close(code: number, reason: string) { this.closed = { code, reason }; }
  open() { this.onopen?.(); }
  frame(frame: unknown) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  text(data: string) { this.onmessage?.({ data }); }
  ready(eventNumber: number) { this.open(); this.frame({ type: "ready", eventNumber }); }
  end(code: number, reason = "") { this.onclose?.({ code, reason }); }
}
export const event = (number: number, kind = "message.created") => ({
  number, kind, conversationId: null, createdAt: "2026-01-01T00:00:00.000Z", data: {},
});
// Lets every settled promise run. No timer.
export const settle = async () => {
  for (let i = 0; i < 50; i += 1) await Promise.resolve();
};
export function setup(over: Partial<ConnectionOptions> = {}) {
  const sockets = fakeSockets();
  const clock = fakeTimers();
  const options = {
    url: "ws://toki.test/ws",
    timers: clock.timers,
    random: vi.fn(() => 0.5),
    catchUp: vi.fn(async (after: number) => ({ events: [], through: after, hasMore: false })),
    onEvents: vi.fn(),
    reload: vi.fn(async () => 0),
    onUnauthenticated: vi.fn(),
    createSocket: sockets.create,
    ...over,
  };
  return { connection: createConnection(options), sockets, clock, options };
}
```

`index.ts` exports `createConnection` and the types `Connection`, `ConnectionOptions`,
`ConnectionState`, `ConnectionStatus`, `SocketLike`.

- [ ] Tests, one `describe` per requirement, each case of its "Check:" sentence:
  R7 type test calling every member; stub `globalThis.WebSocket` and no `createSocket`; every
  timer label. R8 nothing before `start`; two starts leave one socket, the first closed 1000; no
  `catchUp` before `ready`; `start` after 4430 opens a socket. R11 eight losses give
  `delays("retry")` 1,2,5,10,30,30,30,30 s at random 0.5, 0.8 times at 0, and 1196, 2392, 5980,
  11960, 35880 ms at 0.99 (just under 1.2 times; rounding to ms makes a value nearer 1 equal 1.2);
  reset only after `fire("stable")`; `retryNow` cancels the wait, and does nothing with
  an open socket, before `start` and after a stop; `ready-timeout` drops with 4000. R12 each row
  with the real `createSessionStore`; `onUnauthenticated` once or never; `retryNow` opens nothing.
  R13 `pong`; `heartbeat` restarts at each frame, fires and drops with 4000
  `heartbeat_timeout`; late handlers change nothing; `suspect` with an open and with no socket.
  R14 the three states, and a `send` that throws returns false. R15 `connecting` to `online` with
  no `offline`; `grace` gives `offline`; a second loss and a new attempt keep `offline`; stops give
  `stopped` and never `offline`; `stop` gives `idle`; same object until a change; one call per
  change. R18 `pending()` empty after `stop` with a socket, a stable timer and a pending retry;
  1000; a late message changes nothing; a second `stop` changes nothing. R19 c two live
  listeners, one throwing (stub `console.error`), none after `stop`. Also: a listener that calls
  `stop()` then `start()` inside the `online` notification leaves one open socket.
- [ ] `sources.test.ts`: reads the files of the folder except `*.test.ts` and `test-support.ts`
  (this is also the string search of R21); finds no `window`, `document`,
  `navigator`, `location`, `Date.now(`, `new Date(`, and no quoted string that holds a space
  except the message of an `Error`; each search first shown to find a planted line.
- [ ] Fail, implement, pass; `corepack pnpm lint`; `bash scripts/check-clock-use.sh`.
- [ ] Commit `feat(client-core): add the connection to the websocket (TOKI-039)`.

### Task 8: the delivery loop (R9, R10, R16, R17)

**Files:** modify `packages/client-core/src/realtime/delivery.ts`; create `delivery.test.ts`.
Tests go through `createConnection` with `setup()`.

**Produces:**

```ts
// A request is not waited for after its socket is gone (R17).
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new Error("aborted"));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort);
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

export function createDelivery(start: number, deps: DeliveryDeps): Delivery {
  type Attached = {
    readyNumber: number;
    signal: AbortSignal;
    reloaded: boolean;
    reload: boolean; // wanted
    catchUp: "no" | "if-behind" | "always"; // wanted
  };
  let cursor = start;
  let closed = false;
  let running = false;
  let busy = false; // catching up or reloading
  let attached: Attached | null = null;
  let queue: EventObject[] = [];
  let overflowed = false;
  let failures: { cursor: number; count: number } | null = null;

  const live = (mine: Attached) => !closed && attached === mine;

  // A failure of the data (R16). True when the answer is a reload instead of a drop.
  function repeats(mine: Attached, reason: string): boolean {
    if (failures?.cursor === cursor) failures.count += 1;
    else failures = { cursor, count: 1 };
    if (failures.count >= CATCH_UP_REPEAT_FAILURES) {
      if (attached) attached.reload = true;
      return true;
    }
    if (live(mine)) deps.drop(reason); // a late failure drops nothing (Q1)
    return false;
  }

  async function hand(mine: Attached, events: EventObject[]): Promise<"done" | "failed" | "reload"> {
    try {
      await deps.onEvents(events);
    } catch (error) {
      deps.report(error);
      if (closed) return "failed";
      return repeats(mine, "apply_failed") ? "reload" : "failed";
    }
    return closed ? "failed" : "done";
  }

  function requestFailed(mine: Attached, error: unknown): void {
    if (error instanceof ApiError) {
      if (error.status === 410 && error.code === ErrorCodes.eventsExpired) {
        if (mine.reloaded) deps.drop("catch_up_failed");
        else mine.reload = true;
        return;
      }
      if (error.status === 401 && isSessionCode(error.code)) return deps.sessionEnded();
      if (error.kind === "invalid_response") {
        repeats(mine, "catch_up_failed");
        return;
      }
    }
    deps.drop("catch_up_failed");
  }

  async function catchUp(mine: Attached): Promise<void> {
    const forced = mine.catchUp === "always";
    mine.catchUp = "no";
    if (!forced && mine.readyNumber === cursor) {
      busy = false;
      deps.changed(); // `attach` or a reload left catchingUp true
      return;
    }
    busy = true;
    deps.changed();
    if (!live(mine)) return;
    overflowed = false; // the first request returns everything discarded before it (R10)
    for (;;) {
      let answer: CatchUpAnswer;
      try {
        answer = await abortable(deps.catchUp(cursor, mine.signal), mine.signal);
      } catch (error) {
        if (live(mine)) requestFailed(mine, error);
        return;
      }
      if (!live(mine)) return;
      // A page that promises more and does not move on would be asked for again at once.
      if (answer.hasMore && answer.through <= cursor) {
        repeats(mine, "catch_up_failed");
        return;
      }
      const events = answer.events.filter((e) => e.number > cursor);
      if (events.length > 0 && (await hand(mine, events)) !== "done") return;
      if (closed) return;
      cursor = Math.max(cursor, answer.through); // also after a late success (Q1)
      const last = !answer.hasMore;
      if (last && live(mine)) busy = false;
      deps.changed();
      if (last || !live(mine) || mine.reload) return;
    }
  }

  async function applyQueued(mine: Attached): Promise<void> {
    const batch: EventObject[] = [];
    let highest = cursor;
    for (const event of queue) {
      if (event.number <= highest) continue;
      batch.push(event);
      highest = event.number;
    }
    queue = [];
    if (batch.length === 0) return;
    const result = await hand(mine, batch);
    // The batch that caused a reload goes back: the reload may end below it.
    if (result === "reload" && live(mine)) queue = [...batch, ...queue];
    if (result !== "done") return;
    cursor = highest;
    deps.changed();
  }

  async function reload(mine: Attached): Promise<void> {
    mine.reload = false;
    busy = true;
    deps.changed();
    if (!live(mine)) return;
    let number: number;
    try {
      number = await deps.reload();
    } catch (error) {
      deps.report(error);
      if (live(mine)) deps.drop("reload_failed");
      return;
    }
    if (closed) return;
    cursor = number;
    failures = null;
    queue = queue.filter((e) => e.number > number);
    if (live(mine)) {
      mine.reloaded = true;
      mine.catchUp = "if-behind";
    }
    deps.changed();
  }

  // The one place that waits, so two calls never overlap (R10).
  async function run(): Promise<void> {
    if (running) return;
    running = true;
    try {
      while (!closed && attached) {
        const mine: Attached = attached;
        if (mine.reload) await reload(mine);
        else if (mine.catchUp !== "no") await catchUp(mine);
        else if (queue.length > 0) await applyQueued(mine);
        else if (overflowed) mine.catchUp = "always";
        else break;
      }
    } finally {
      running = false;
    }
  }

  return {
    cursor: () => cursor,
    catchingUp: () => attached !== null && busy,
    attach(readyNumber, signal) {
      attached = { readyNumber, signal, reloaded: false, reload: false, catchUp: "if-behind" };
      busy = true;
      void run();
    },
    push(event) {
      if (!attached || overflowed) return;
      if (queue.length >= CATCH_UP_QUEUE_MAX) {
        overflowed = true;
        return;
      }
      queue.push(event);
      void run();
    },
    badFrame() {
      if (!attached) return;
      repeats(attached, "bad_event");
      void run();
    },
    detach() {
      attached = null;
      queue = [];
      overflowed = false;
      busy = false;
    },
    close() {
      closed = true;
      attached = null;
      queue = [];
    },
  };
}
```

When `run()` is already waiting on a call of an earlier socket, `attach` leaves `busy` true until
the loop reaches the new socket's catch-up; that is the intended `catchingUp`.

- [ ] Tests, each case of the "Check:" sentences of R9, R10, R16 and R17, plus the cases listed
  under "Tests" in the design (Q1, put-back, overflow, reentrancy). Also: `catchingUp` ends false
  (a) when a late `onEvents` moved the cursor to the N of the next socket and (b) when a reload
  returns N; a page with `hasMore` true and `through` at the cursor drops the socket, and the
  second one reloads (the next `ready` sends an N other than the cursor, and the fake `catchUp`
  answers normally after the reload). The fakes that hold an answer use a promise the test
  resolves; every wait is `await settle()`.
- [ ] Fail (the Task 7 version applies nothing), implement, pass the whole package.
- [ ] Commit `feat(client-core): catch up, queue and reload after a reconnect (TOKI-039)`.

### Task 9: the whole path (spec Testing, Q3)

**Files:** create `apps/server/tests/realtime/reconnect.db.test.ts`; modify
`apps/server/package.json` (devDependency `"@toki/client-core": "workspace:*"`),
`pnpm-lock.yaml`.

- [ ] `corepack pnpm install`; check the lockfile diff holds only the new workspace link.
- [ ] Harness: `createHarness`, `listenOn(h)`, `person(h, "alex")`, `person(h, "minh")`, a
  channel of both. The connection: real `createConnection`; `createApiClient` with its own
  `fakeTimers()`, `baseUrl` `http://127.0.0.1:<port>/api/v1` and a `fetch` that adds the cookie;
  `createSocket` returning a `ws` socket opened with `{ headers: { cookie, origin: ORIGIN } }`,
  kept in a list; `timers` from `fakeTimers()` imported by relative path from
  `packages/client-core/src/api/test-support`; waits use `until` of `gateway-harness.ts`.
- [ ] Run 1: online; `terminate()` the socket; three messages by Minh; `fire("retry")`; the
  `catchUp` option holds the real answer until a fourth message is posted; the applied
  `message.created` events are the four, once each, in order.
- [ ] Run 2: terminate, post, delete the events below the last one, retry: 410, `reload` (a real
  bootstrap) is called once and the cursor is its number.
- [ ] Run 3: sign Alex in again with the old cookie on the exchange (as `ws-ending.db.test.ts`
  makes a `replaced` close): `stoppedBy` `replaced`; the session read with the new cookie gives
  the same user; `start(cursor)`; a message posted meanwhile is applied once.
- [ ] Show it fails first with `onEvents` ignored (nothing applied), then pass.
- [ ] Commit `test(server): check a reconnect from the socket to the missed events (TOKI-039)`.

### Task 10: the wiring of the web app (R19 a and b, R20, R21)

**Files:** create `apps/web/src/realtime.ts`, `apps/web/tests/realtime.test.ts`
(`// @vitest-environment jsdom`), `apps/web/tests/realtime-sources.test.ts`; modify
`apps/web/src/main.tsx`.

**Produces:**

```ts
export const REPLACED_RETRY_SECONDS = 30;
export const socketUrl = (page: { protocol: string; host: string }) =>
  `${page.protocol === "https:" ? "wss" : "ws"}://${page.host}/ws`;

type Store = Pick<ConversationStore, "getState" | "subscribe" | "getEventNumber" | "getUser">;

// Until TOKI-040 (R19 b).
export const interimReload =
  (store: Store & Pick<ConversationStore, "refresh">) => async (): Promise<number> => {
    await store.refresh();
    const { error } = store.getState();
    if (error) throw error;
    return store.getEventNumber();
  };

export const connection = createConnection({
  url: socketUrl(window.location),
  timers,
  random: Math.random,
  catchUp: (after, signal) => api.events.after(after, { limit: CATCH_UP_LIMIT_MAX }, signal),
  onEvents: () => {}, // TOKI-040 applies them
  reload: interimReload(conversations),
  onUnauthenticated: reportUnauthenticated,
});

export type RealtimeParts = {
  connection: Pick<Connection, "start" | "stop" | "retryNow" | "suspect" | "getState" | "subscribe">;
  store: Store;
  session: Pick<SessionStore, "getSessionState" | "subscribeSession" | "markSignedIn" | "reportUnauthenticated">;
  readSession: SignInCalls["readSession"];
  timers: Timers;
  target: Pick<Window, "addEventListener" | "removeEventListener">;
};

export function wireRealtime(parts: RealtimeParts): () => void {
  const { connection, store, session, timers, target } = parts;
  type Recovery = { reading: boolean; cancel: (() => void) | null };
  let recovery: Recovery | null = null;

  const signedInId = () => {
    const state = session.getSessionState();
    return state.status === "signedIn" ? state.user.id : null;
  };

  function sync(): void {
    const user = signedInId();
    const { status } = store.getState();
    const held = store.getUser()?.id;
    if (user === null || status === "idle" || (held !== undefined && held !== user)) {
      connection.stop();
    } else if (status === "ready" && held === user && connection.getState().status === "idle") {
      connection.start(store.getEventNumber());
    }
  }

  function endRecovery(): void {
    recovery?.cancel?.();
    recovery = null;
  }

  async function read(mine: Recovery): Promise<void> {
    if (mine.reading) return;
    mine.cancel?.();
    mine.cancel = null;
    mine.reading = true;
    const result = await parts.readSession();
    if (recovery !== mine) return; // the session or the connection moved on
    mine.reading = false;
    if (result.kind === "ok") {
      if (result.user.id === store.getUser()?.id) connection.start(connection.getState().cursor);
      else session.markSignedIn(result.user);
    } else if (result.kind === "unauthenticated") {
      session.reportUnauthenticated(result.code);
    } else {
      mine.cancel = timers.after(REPLACED_RETRY_SECONDS * 1000, () => void read(mine), "replaced-retry");
    }
  }

  function watch(): void {
    if (connection.getState().stoppedBy !== "replaced") return endRecovery();
    if (recovery) return;
    recovery = { reading: false, cancel: null };
    void read(recovery);
  }

  const online = () => {
    connection.retryNow();
    if (recovery?.cancel) void read(recovery);
  };
  const offline = () => connection.suspect();

  const unsubscribe = [
    session.subscribeSession(sync),
    store.subscribe(sync),
    connection.subscribe(watch),
  ];
  target.addEventListener("online", online);
  target.addEventListener("offline", offline);
  sync();

  return () => {
    for (const stop of unsubscribe) stop();
    target.removeEventListener("online", online);
    target.removeEventListener("offline", offline);
    endRecovery();
  };
}

export function bindRealtime(): void {
  wireRealtime({
    connection,
    store: conversations,
    session: { getSessionState, subscribeSession, markSignedIn, reportUnauthenticated },
    readSession: () => getAuthServices().calls.readSession(),
    timers,
    target: window,
  });
}

// main.tsx: import { bindRealtime } from "./realtime"; and, after applyAppearance(...)
bindRealtime();
```

- [ ] Tests: every case of the "Check:" sentence of R20 with fakes; a mismatch of the store's
  user and the session's calls `stop`; a recovery result after a sign-out changes nothing;
  `interimReload` calls `refresh` once, resolves with the number and rejects on a store error (R19);
  `socketUrl` for http and https.
- [ ] `realtime-sources.test.ts`: one `createConnection(` in `apps/web/src`; no `subscribeLive(`
  outside `realtime.ts`; `client.ts` has no import of `./realtime`; no quoted string with a space
  in `realtime.ts` (R21). Each search first shown to find a planted line.
- [ ] Fail, implement, pass: `corepack pnpm vitest run apps/web`;
  `corepack pnpm --filter ./apps/web build && corepack pnpm size`.
- [ ] Commit `feat(web): open the connection for a signed-in person (TOKI-039)`.

### Task 11: the browser runs and the full check (Q4)

**Files:** modify `e2e/support/bootstrap.ts`.

- [ ] Run `e2e/sample.spec.ts` before the stub and record whether the console assertion fails.
- [ ] At the start of `stubBootstrap` add:

```ts
// The signed-in app opens /ws (TOKI-039). The stubbed runs have no server behind it: the socket
// opens and stays silent.
await page.routeWebSocket(/\/ws$/, () => {});
```

- [ ] `corepack pnpm test:e2e`, `test:e2e:real` (with `TEST_DATABASE_URL`), `test:e2e:sign-in`
  (Postgres and Mailpit containers as `playwright.sign-in.config.ts` says). If ports 3000 or 5173
  are taken by another session, run a temporary copy of the config on other ports; do not stop
  its processes. `test:e2e:parity` runs in CI.
- [ ] `corepack pnpm lint`, `typecheck`, `format:check`, `test` (with `TEST_DATABASE_URL`),
  `build`, `size`, `bash scripts/check-clock-use.sh`. Stop the containers.
- [ ] Commit `test(e2e): keep the stubbed runs free of failed sockets (TOKI-039)`.

## What can break

- **Riskiest step: Task 8.** A socket lost while a call runs can repeat or skip events. The Q1
  tests, the overflow tests and the whole-path test catch it.
- Task 7: a listener that calls back into the connection during a notification.
- Task 9: `ws` differs from a browser socket (an `error` while connecting; `data` of a text
  frame). A difference there changes `connection.ts`: stop and report it.
- Task 11: `page.routeWebSocket` may not cover a socket opened through a context-level stub; the
  specs that stub with `context.route` are run to confirm.
- Another branch may edit `app.ts`, `main.tsx` or `bootstrap.ts` (e2e): rebase before the PR.
- Roll back: revert the merge. No migration and no stored data change.
