# TOKI-038 WebSocket Gateway Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use cl-dev:executing-plans with
> cl-dev:test-driven-development, task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** `GET /ws`: a connection that belongs to a session and ends with it, and the push of
every event of the log to the people it concerns, once and in order.

**Architecture:** the `realtime` module gets a synchronous registry (connections, maps, indexes,
workspace positions), a gateway that does the I/O (handshake, drain of the log after `LISTEN`,
fan-out, sweep, close), the `/ws` route, and the change handler that writes the events.
`realtime` imports no other module; `app.ts` injects every read.

**Tech Stack:** TypeScript, Fastify 5.12.8, `@fastify/websocket` 11.3.7, `ws` 8.23.0, Drizzle
ORM 0.45 with postgres.js 4.1.1, PostgreSQL 17, Zod 4, Vitest 5.

**Spec:** `docs/specs/2026-11-20-websocket-gateway-design.md`. **Read the requirement named in a
task before its first step; its "Check:" sentence lists every case the tests of that task must
hold.** Tier: L.

## AC -> step -> test

Paths are under `apps/server/tests/` unless they start with `packages/` or `apps/`. Each test is
named `"R<n>: ..."`.

| AC | Task | Test file |
|---|---|---|
| R1 `/ws` only route outside `/api/v1` | 10 | `app.test.ts`; `realtime/ws-route.db.test.ts` |
| R2 same session check | 4, 10 | `auth/invalid-sessions.db.test.ts`; `auth/exports.test.ts`; `realtime/ws-handshake.db.test.ts` |
| R3 4401 with reason | 10 | `realtime/ws-handshake.db.test.ts` |
| R4 Origin | 1, 10 | `realtime/library.test.ts`; `realtime/ws-handshake.db.test.ts` |
| R5 no query auth, log lines | 10, 13 | `realtime/ws-handshake.db.test.ts`; `realtime/ws-safety.db.test.ts` |
| R6 plain GET is 400 | 1, 10 | `realtime/library.test.ts`; `realtime/ws-route.db.test.ts` |
| R7 `ready` and start number | 9 | `realtime/gateway-start.db.test.ts` |
| R8 the map | 5, 9 | `conversations/event-reads.db.test.ts`; `realtime/gateway-start.db.test.ts` |
| R9 map follows the log | 8, 13 | `realtime/registry.test.ts`; `realtime/ws-scenario.db.test.ts` |
| R10 20 connections | 8, 9 | `realtime/registry.test.ts`; `realtime/gateway-start.db.test.ts` |
| R11 registry fields | 8 | `realtime/registry.test.ts` |
| R12 frames and kinds | 2, 6 | `packages/shared/tests/realtime/frames.test.ts`; `realtime/event-object.test.ts` |
| R13 after commit only | 9 | `realtime/gateway-drain.db.test.ts` |
| R14 drain of the log | 9 | `realtime/gateway-drain.db.test.ts`; `realtime/boundaries.test.ts` |
| R15 audience, once, order | 8, 13 | `realtime/registry.test.ts`; `realtime/ws-scenario.db.test.ts` |
| R16 user events | 13 | `realtime/ws-scenario.db.test.ts` |
| R17 `person.updated` | 12 | `realtime/gateway-person.db.test.ts` |
| R18 cost of one event | 9 | `realtime/gateway-cost.db.test.ts` |
| R19 slow consumer | 9 | `realtime/gateway-drain.db.test.ts` |
| R20 events of the changes | 5, 6, 7 | `realtime/conversation-events.db.test.ts`; `conversations/event-reads.db.test.ts` |
| R21 ended session | 11 | `realtime/ws-ending.db.test.ts` |
| R22 maps and positions dropped | 8, 9 | `realtime/registry.test.ts` |
| R23 hourly recheck | 4, 11 | `auth/invalid-sessions.db.test.ts`; `realtime/ws-ending.db.test.ts` |
| R24 heartbeat | 2, 11 | `realtime/gateway-sweep.db.test.ts` |
| R25 client frames | 1, 11 | `realtime/library.test.ts`; `realtime/gateway-frames.db.test.ts` |
| R26 shutdown | 1, 11 | `realtime/library.test.ts`; `realtime/ws-shutdown.db.test.ts`; `shutdown.test.ts`; `main.test.ts` |
| R27 `publishLive`, `onClientFrame` | 9, 11 | `realtime/gateway-frames.db.test.ts` |
| R28 dev proxy | 13 | `apps/web/tests/dev-proxy.test.ts` |
| R29 modules and wiring | 3, 10, 13 | `client-listen.db.test.ts`; `realtime/exports.test.ts`; `conversations/exports.test.ts`; `realtime/boundaries.test.ts`; `realtime/ws-route.db.test.ts` |
| R30 failures at the handshake | 9 | `realtime/gateway-start.db.test.ts` |
| R31 connection notices | 9 | `realtime/gateway-notices.db.test.ts` |

## Global Constraints

- Test-first: each new test is run and seen failing for the right reason before its code.
- No test waits on a real timer for a result. Time comes from the `TestClock`; a test calls
  `sweep()` itself. A wait for a frame or a statement is a poll with a deadline.
- No new table, column or migration.
- No file of `modules/realtime/` imports another module. `errors.ts`, `db/` and `@toki/shared`
  are allowed. Only `modules/realtime/` calls `recordEvent`; `gateway.ts`, `registry.ts` and
  `handshake.ts` never do.
- No log line holds a cookie, a token, a query string, an email address or message text.
- Limits, copied from the spec: ping 25 s, timeout 60 s, sweep 5 s, safety drain 30 s,
  20 connections, buffer 1,048,576 bytes, client frame 4,096 bytes, 50 frames per 10 s,
  batch 200, recheck 3,600 s.
- Conventional Commits, lowercase subject, each ending `(TOKI-038)`. No attribution lines.
- Before each commit: `corepack pnpm exec prettier --write` on the touched files, then
  `corepack pnpm lint` and `corepack pnpm typecheck`. Code in this plan is not wrapped to Prettier.
- Node 22: `export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"`, then `corepack pnpm`.
- `.env` is never created or read. Database tests use a throwaway container, stopped at the end:
  `docker run -d --rm --name toki038pg -e POSTGRES_USER=toki -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:54399:5432 postgres:17.12`,
  then `TEST_DATABASE_URL=postgres://toki@127.0.0.1:54399/toki_test` on the command line, with
  no `DATABASE_URL`.

## Design

The spec fixes behaviour. This section records how it is built, and where the code on `main`
differs from what the spec assumed.

### Shape

The state and the I/O of the gateway are separate files, so the race rules can be tested with no
database and no socket.

```
packages/shared/src/realtime/{frames,events,limits}.ts   schemas, kinds, constants
apps/server/src/db/client.ts          Listen, listenWith(client); createDb returns listen
apps/server/src/modules/realtime/
  registry.ts             connections, maps, reverse and person indexes, workspace
                          positions. Synchronous only; no await in the file.
  kinds.ts                map effect of each kind
  event-object.ts         toEventObject(row)
  gateway.ts              drain, fan-out, handshake steps 2 to 5, sweep, close
  handshake.ts            GET /ws route: Origin hook, 400, hands the socket over
  hub.ts                  publishLive, onClientFrame, onConnectionOpened/Closed
  conversation-events.ts  the change handler and EventChange
  index.ts                adds the exports of R29 and createConversationEventHandler
modules/conversations/facts.ts        listConversationIdsOfUser, readConversationForEvents
modules/conversations/{changes,deps,direct-open}.ts   direct_conversation_opened
modules/conversations/channels.ts     restore: member row before the first recordChange
modules/auth/{sessions,api}.ts        checkSession exported, listInvalidSessionIds
app.ts, main.ts                       wiring, /ws allowed, sweep timer, close order
apps/web/{dev-proxy.ts,vite.config.ts}  the proxy table, with /ws
```

`registry.ts` is one file more than the layout of the spec. Alternatives not taken: one
`gateway.ts` for everything (too large, race rules testable only through sockets), and a queue
that serialises handshakes with the drain (the spec forbids a lock at the start).

`dev-proxy.ts` exists so R28 is tested without calling the Vite config, which reads `.env`.

### Connection start and drain

- The registry's changes are synchronous. A drain applies the map changes, the sends and the new
  position of one batch with no `await`; step 5 of a handshake registers with no `await`. Neither
  can see half of the other.
- A workspace state counts registered connections **and handshakes in progress**, and is dropped
  when both are 0. Without the second count, the last connection closing during another person's
  handshake would drop the position under it.
- Two first handshakes of one person: each takes a snapshot; the second to reach step 5 finds the
  map, discards its own and starts at `max(position, mapNumber)`.
- One drain per workspace at a time; a signal during a drain sets a flag and the drain runs once
  more.
- After every `await` a drain checks that its workspace state is still the one in the registry,
  and stops if not. A drain left over from a dropped state would otherwise send an event a second
  time to a new connection.
- A signal for a state that has no position yet (the snapshot is still running) sets the flag;
  making the position starts a drain.
- Two rules of delivery: a connection is skipped for an event at or below its `after`; a map does
  not change for an event at or below its `mapNumber`.
- A connection record also holds `after` (R7), the time it opened (the duration of R5) and the
  times of its recent frames (R25), besides the fields of R11. None is a secret; the secret and the account object that `checkSession`
  returns are not kept.

### Listening

- `LISTEN` starts at the first handshake, before the snapshot, and its promise is kept. A failure
  closes that connection with 1011 and the next handshake tries again. The app therefore starts
  with an unreachable database, as it does today.
- `postgres` 4.1.1 (source read): `listen` uses one connection of its own, and calls `onlisten`
  after the first `LISTEN` too, so `listenWith` skips the first call before it calls
  `onReconnect`.
- `close()` is called from `preClose`, from the `onClose` hook of `buildApp` and from `main.ts`,
  so it returns one kept promise. It first sets a `closing` flag: a handshake that reaches the
  catch-up or step 5 after it closes with 1001 and registers nothing, and a drain stops.
- `close()` waits for `unlisten`, the handshakes in progress and the sockets with a limit of 2
  seconds, then terminates what is left, so a dead peer or database cannot hold a shutdown.
- The close hook of `main.ts` stops the sweep timer before it awaits the gateway, and awaits the
  gateway before it closes the pool.

### Library

- `@fastify/websocket` 11.3.7, `ws` 8.23.0, `@types/ws` 8.18.2 (newest that are two weeks old on
  2026-11-30; `ws` 8.23.1 is 3 days old, so the lockfile is checked for the transitive copy).
- The plugin closes every socket in its own `preClose` by default (from its documentation, not
  yet run). We pass a `preClose` that calls `gateway.close()`, so clients receive 1001
  `going_away` (R26).
- The behaviours (a) to (f) of the spec are tests, written first.

### Events

- `EventChange` is a union: the conversation shape (`type: string`, `conversationId`, ...) and
  `{ type: "member_status_changed", actorId, userIds, at }`, which has no row. The handler narrows
  with `"conversationId" in change`.
- A change carries neither the workspace id that `recordEvent` needs nor the description that
  `conversation.updated` carries: `readConversationForEvents` also returns `workspaceId` and
  `description`, from the conversation row it reads anyway.
- Handler list: `[systemLine, ...changeHandlers, eventHandler]`.
- The handler parses nothing with Zod at run time, so no `ZodError` turns a failed write into a
  400. Sanitising stays in the route wrappers; a test shows that a failing `recordEvent` answers
  500 and logs no payload.
- `DirectDeps.recordChange` is optional with the no-op default, like the channel routes.

### Other choices

- `person.updated`: `app.ts` also injects `getAccountsByIds`, used to find the workspace of the
  target. A failed read is logged; the notice is lost (R17: the next load repairs it).
- An `account_deactivated` report of `members` also closes every connection of the target with
  4401 `account_deactivated`, and is remembered for the handshakes in progress like an ended
  session. A sign-in that races a deactivation can leave a session that no end reports
  (`auth/codes.ts` reads the account without a lock), and the recheck of R23 reads session rows
  only.
- `canListen` is bound to the connection: `canListen(conversationId)`. R27 writes
  `canListen(connection, conversationId)`, but a handler of three parameters has no connection to
  pass; the typing spec (R4) calls the bound form.
- A client frame with a string `conversationId` outside the person's map is dropped by the gateway
  before any handler (R25).
- Sweep order: session recheck, heartbeat, safety drain. The recheck goes first so an idle session
  closes with `session_ended`, not `heartbeat_timeout`.
- A failed recheck in the sweep is logged and tried again by the next sweep, 5 seconds later (the
  time of the last recheck moves only on success); no connection is closed. R30 names
  `listInvalidSessionIds` among the failures that close with 1011, but the handshake does not call
  it, and closing every connection on one failed read would disconnect everyone.
- The 5-second timer is in `main.ts`, like the event pruning; tests call `sweep()` themselves.
- `buildChangeHandlers` (TOKI-064) is not built; the list stays inline in `app.ts`.

### Spec text that changes

Three requirements are edited in the pull request of this ticket, so the spec and the code agree:
R11 (the record also holds `after`, the opening time and the frame times), R27 (`canListen(conversationId)`), R30
(a failed recheck of the sweep closes nothing).

### Errors

As the spec's "Errors". In addition: a client frame handler or a live-notice read that fails is
caught and logged without frame content.

## Tasks

Server paths are under `apps/server/src/` unless stated.

### Task 1: the library and its assumptions (concern 13 a to d and f)

**Files:** modify `apps/server/package.json`, `pnpm-lock.yaml`; create
`apps/server/tests/realtime/library.test.ts`.

- [ ] Add exact versions: dependency `@fastify/websocket` `11.3.7`; dev dependencies `ws`
  `8.23.0` and `@types/ws` `8.18.2`. Run `corepack pnpm install`. Check
  `grep -E "^  ws@" pnpm-lock.yaml` shows only `8.23.0`; if `8.23.1` appears, add
  `ws: 8.23.0` under `overrides` of `pnpm-workspace.yaml`, install again.
- [ ] Write one test per behaviour, on a bare Fastify app that listens on port 0, with a `ws`
  client: (a) a route with `handler` and `wsHandler`: a plain GET reaches `handler`, an upgrade
  reaches `wsHandler`; (b) an error thrown in the route's `onRequest` answers 403 and no socket
  opens (client `unexpected-response`); (c) a 4,097 byte frame with `maxPayload: 4096` closes with
  1009; (d) the server socket has a numeric `bufferedAmount`; (f) with
  `preClose: (done) => { socket.close(1001, "going_away"); done(); }`, `app.close()` gives the
  client 1001 `going_away`, and without a custom `preClose` the code is not 1001.
- [ ] Run `corepack pnpm vitest run apps/server/tests/realtime/library.test.ts`. A behaviour that
  does not hold changes the design: stop and report it, do not bend the test.
- [ ] Commit `build(server): add the websocket plugin and check what it does (TOKI-038)`.

### Task 2: shared frames, kinds and limits (R12, R24)

**Files:** create `packages/shared/src/realtime/{limits,frames,events}.ts`; modify
`packages/shared/src/realtime/index.ts`; tests `packages/shared/tests/realtime/{frames,events}.test.ts`.

**Produces:**

```ts
// limits.ts
export const HEARTBEAT_PING_SECONDS = 25;
export const HEARTBEAT_TIMEOUT_SECONDS = 60;
export const SWEEP_SECONDS = 5;
export const SAFETY_DRAIN_SECONDS = 30;
export const MAX_CONNECTIONS_PER_PERSON = 20;
export const SOCKET_BUFFER_LIMIT_BYTES = 1_048_576;
export const CLIENT_FRAME_MAX_BYTES = 4_096;
export const CLIENT_FRAMES_MAX = 50;
export const CLIENT_FRAMES_WINDOW_SECONDS = 10;
export const DRAIN_BATCH = 200;
export const SESSION_RECHECK_SECONDS = 3_600;
export const CLOSE_CODES = {
  goingAway: 1001, serverError: 1011, badFrame: 4400, unauthorised: 4401,
  slowConsumer: 4408, heartbeatTimeout: 4410, rateLimited: 4429, tooManyConnections: 4430,
} as const;
export const CLOSE_REASONS = {
  goingAway: "going_away", serverError: "server_error", badFrame: "bad_frame",
  unauthenticated: "unauthenticated", sessionEnded: "session_ended",
  accountDeactivated: "account_deactivated", signedOut: "signed_out", replaced: "replaced",
  slowConsumer: "slow_consumer", heartbeatTimeout: "heartbeat_timeout",
  rateLimited: "rate_limited", tooManyConnections: "too_many_connections",
} as const;

// frames.ts  (non-strict: an older client ignores what it does not know)
export const eventObjectSchema = z.object({
  number: z.number().int(), kind: z.string(), conversationId: z.string().nullable(),
  createdAt: z.iso.datetime(), data: z.record(z.string(), z.unknown()),
});
export type EventObject = z.infer<typeof eventObjectSchema>;
export const readyFrameSchema = z.object({ type: z.literal("ready"), eventNumber: z.number().int().nonnegative() });
export const eventFrameSchema = z.object({ type: z.literal("event"), event: eventObjectSchema });
export const liveFrameSchema = z.object({ type: z.literal("live"), kind: z.string(), data: z.record(z.string(), z.unknown()) });
export const pingFrameSchema = z.object({ type: z.literal("ping") });
export const pongFrameSchema = z.object({ type: z.literal("pong") });
export const serverFrameSchema = z.discriminatedUnion("type", [readyFrameSchema, eventFrameSchema, liveFrameSchema, pingFrameSchema]);

// events.ts
export const EventChannelEntrySchema = BootstrapChannelEntry.omit({ notificationLevel: true, isMuted: true, isStarred: true });
export const EventDirectEntrySchema = DirectConversationEntrySchema.omit({ notificationLevel: true, isMuted: true, isStarred: true });
export const EventConversationSchema = z.union([EventChannelEntrySchema, EventDirectEntrySchema]);
export const EVENT_DATA_SCHEMAS = {
  "conversation.created": z.strictObject({ conversation: EventConversationSchema, userIds: z.array(z.string()) }),
  "member.joined": z.strictObject({ userId: z.string(), conversation: EventConversationSchema }),
  "members.added": z.strictObject({ userIds: z.array(z.string()), addedBy: z.string(), conversation: EventConversationSchema }),
  "member.left": z.strictObject({ userId: z.string() }),
  "member.removed": z.strictObject({ userId: z.string(), removedBy: z.string() }),
  "conversation.left": z.strictObject({ conversationId: z.string(), reason: z.enum(["left", "removed"]) }),
  "conversation.updated": z.strictObject({ topic: z.string().nullable().optional(), description: z.string().nullable().optional() }),
  "conversation.archived": z.strictObject({}),
  "conversation.restored": z.strictObject({ conversation: EventConversationSchema }),
  "settings.changed": z.strictObject({ conversationId: z.string(), notificationLevel: z.enum(NOTIFICATION_LEVELS), isMuted: z.boolean(), isStarred: z.boolean() }),
  "message.created": z.strictObject({ message: MessageEntrySchema }),
  "conversation.appeared": z.strictObject({ conversation: DirectConversationEntrySchema }),
} as const;
export type EventKind = keyof typeof EVENT_DATA_SCHEMAS;
export type EventConversation = z.infer<typeof EventConversationSchema>;
export const PERSON_UPDATED_KIND = "person.updated";
export const personUpdatedSchema = z.strictObject({ userId: z.string(), role: z.enum(["member", "admin"]), status: z.enum(["active", "deactivated"]) });
```

- [ ] Tests: a frame of each type parses; `eventObjectSchema` accepts an unknown kind and refuses
  `number: 1.5`; each kind's `data` parses a sample and refuses an extra key;
  `Object.keys(EVENT_DATA_SCHEMAS)` equals the twelve names of R12; the package index exports
  `eventObjectSchema`; the limits equal the numbers above.
- [ ] Fail, implement, pass: `corepack pnpm vitest run packages/shared/tests/realtime`.
- [ ] Commit `feat(shared): add the realtime frames, event kinds and limits (TOKI-038)`.

### Task 3: `listen` on the database client (R29, concern 13 e)

**Files:** modify `db/client.ts`; create `apps/server/tests/client-listen.db.test.ts`.

**Produces:**

```ts
export type Listen = (
  channel: string,
  onSignal: (payload: string) => void,
  onReconnect: () => void,
) => Promise<{ close(): Promise<void> }>;

// A connection of its own, apart from the pool. postgres.js calls `onlisten` after the first
// LISTEN too, so only the later calls are a reconnect.
export function listenWith(client: postgres.Sql): Listen {
  return async (channel, onSignal, onReconnect) => {
    let first = true;
    const subscription = await client.listen(channel, onSignal, () => {
      if (first) first = false;
      else onReconnect();
    });
    return { close: async () => { await subscription.unlisten(); } };
  };
}
// createDb returns { db, listen: listenWith(client), close }
```

- [ ] Tests: `createDb(url).listen` is a function; a `pg_notify` from a second connection reaches
  `onSignal` with its payload; `onReconnect` is not called at the start; after
  `select pg_terminate_backend(pid) from pg_stat_activity where query ilike 'listen %'` it is
  called once and a later notify arrives; the backend of the LISTEN is not one the pool uses;
  after `close()` a notify reaches nothing.
- [ ] Fail, implement, pass. Commit `feat(server): listen for database signals (TOKI-038)`.

### Task 4: what `auth` gives the gateway (R2, R23)

**Files:** modify `modules/auth/sessions.ts`, `modules/auth/api.ts`; create
`apps/server/tests/auth/invalid-sessions.db.test.ts` and `apps/server/tests/auth/exports.test.ts`
(new, after `conversations/exports.test.ts`: `api.ts` exports `checkSession` and
`listInvalidSessionIds`, and no table).

**Produces:** `api.ts` exports `checkSession` and:

```ts
export type InvalidSessionReason = "session_ended" | "account_deactivated";

// Which of these sessions no longer hold (R23): of a deactivated account, ended, idle for
// SESSION_IDLE_DAYS, or gone. One statement whatever the number. It renews nothing.
// A deactivation ends the sessions of the account in its own transaction (TOKI-024), so the
// reason on the session row names it and `auth` reads no table of `members`.
export async function listInvalidSessionIds(
  client: DbClient, sessionIds: readonly string[], now: Date,
): Promise<Map<string, InvalidSessionReason>> {
  if (sessionIds.length === 0) return new Map();
  const rows = await client
    .select({ id: sessions.id, endedAt: sessions.endedAt, endedReason: sessions.endedReason, lastUsedAt: sessions.lastUsedAt })
    .from(sessions)
    .where(inArray(sessions.id, [...sessionIds]));
  const found = new Map(rows.map((r) => [r.id, r]));
  const out = new Map<string, InvalidSessionReason>();
  for (const id of sessionIds) {
    const row = found.get(id);
    if (row?.endedReason === "deactivated") out.set(id, "account_deactivated");
    else if (!row || row.endedAt || now.getTime() - row.lastUsedAt.getTime() > IDLE_MS) out.set(id, "session_ended");
  }
  return out;
}
```

- [ ] Tests: live, ended, idle 31 days, used on day 29, deactivated through the route of
  `members`, unknown id, empty list (no statement), one statement for 1 and for 8 ids;
  `last_used_at` unchanged; the export test.
- [ ] Fail, implement, pass. Commit `feat(server): tell which sessions no longer hold (TOKI-038)`.

### Task 5: the two reads of `conversations` (R8, R20)

**Files:** modify `modules/conversations/facts.ts`, `index.ts`;
create `apps/server/tests/conversations/event-reads.db.test.ts`; modify
`conversations/exports.test.ts`.

**Produces:**

```ts
export async function listConversationIdsOfUser(
  client: DbClient, userId: string,
  deps: { listLastMessageTimes: ListLastMessageTimes },
): Promise<string[]>
// member rows joined with conversations (archived included), selecting id, kind, createdBy;
// times = deps.listLastMessageTimes(client, ids of kind "dm");
// return hideUnstartedDirects(rows, userId, times).map((r) => r.id)

export type ConversationForEvents = {
  workspaceId: string;
  entry: EventConversation;               // channel or direct, without level, mute, star
  description: string | null;
  memberIds: string[];                    // people with a member row
  own: Map<string, { notificationLevel: NotificationLevel; isMuted: boolean; isStarred: boolean }>;
};
export async function readConversationForEvents(
  client: DbClient, conversationId: string, personIds: readonly string[],
  deps: { listLastMessageTimes: ListLastMessageTimes },
): Promise<ConversationForEvents>        // throws when the conversation does not exist
// statement 1: the conversation row; statement 2: the member rows with their settings;
// statement 3 (dm and group_dm only): lastMessageAt. A direct entry takes memberIds from
// dmKey.split(","), as direct-open.ts does; a channel entry has memberIds null.
// own[id].notificationLevel = effectiveNotificationLevel(kind, stored). No row lock.
```

- [ ] Tests: the six conversations of R8; a DM gains its place after a message; the entry of a
  channel and of a group parse with `EventConversationSchema`; `own` for two people with different
  settings; 2 statements for a channel and 3 for a DM, with 1 and with 8 people.
- [ ] Fail, implement, pass. Commit `feat(server): read what an event tells about a conversation (TOKI-038)`.

### Task 6: the mapping and the change handler (R12, R20)

**Files:** create `modules/realtime/{event-object,conversation-events}.ts`; modify
`modules/realtime/index.ts`; tests `apps/server/tests/realtime/event-object.test.ts`,
`realtime/conversation-events.db.test.ts`.
Also modify `apps/server/tests/realtime/exports.test.ts`: it asserts the exact export list, so
add `createConversationEventHandler` and `toEventObject` to `EXPORTED_NAMES` in this task.

**Produces:**

```ts
export function toEventObject(row: StoredEvent): EventObject {
  return { number: row.number, kind: row.type, conversationId: row.conversationId,
           createdAt: row.createdAt.toISOString(), data: row.payload };
}

export type EventChange =
  | { type: string; actorId: string; conversationId: string; userIds: readonly string[]; at: Date;
      fields?: readonly ("topic" | "description")[]; message?: MessageEntry }
  | { type: "member_status_changed"; actorId: string; userIds: readonly string[]; at: Date };

export function createConversationEventHandler(deps: {
  readConversationForEvents: (tx: DbClient, conversationId: string, personIds: readonly string[]) => Promise<ConversationForEvents /* structural, declared here */>;
}): (tx: DbClient, change: EventChange) => Promise<void>
```

The handler: return when `!("conversationId" in change)` or the table has no row for
`change.type`. Read once, with `personIds` = `[actorId]` for `settings_changed`, `userIds` for
`direct_conversation_appeared` and `direct_conversation_opened`, else `[]`. Make the drafts of the
table of R20 (`{ kind, scope, userId?, data }`, in order), then append `message.created` when
`change.message` is set and the type is one of `channel_created`, `member_joined`,
`members_added`, `member_left`, `details_changed`. Write each with
`recordEvent(tx as Tx, { workspaceId, scope, type: kind, conversationId: scope === "conversation" ? change.conversationId : null, userId, payload: data, at: change.at })`.
`conversation` in a payload is `entry`; in `conversation.appeared` it is `{ ...entry, ...own.get(id) }`.
`details_changed`: for each name in `fields ?? ["topic", "description"]`, `topic` from
`entry.topic`, `description` from the read.

- [ ] Tests, one per row of the table of R20 and per sentence of its "Check:" that needs no route:
  kinds, scopes, order, each `data` parsed with its schema; the extra line only for the five
  types; `message_created` writes one event; `member_status_changed` and an unknown type write
  nothing and read nothing; a rollback leaves no event and the counter unmoved; `toEventObject`
  equals row fields. The made-up row of a later ticket: export the table as
  `EVENT_ROWS: Record<string, Row>` and add a row in the test, which `kinds.test` rejects until
  `kinds.ts` has it (Task 8).
- [ ] Fail, implement, pass. Commit `feat(server): write the events of a change (TOKI-038)`.

### Task 7: wire the handler, announce a new group, order the restore (R20)

**Files:** modify `app.ts`, `modules/conversations/{changes,deps,direct-open,channels}.ts`;
update `apps/server/tests/messages/{send-changes,safety}.db.test.ts`; extend
`realtime/conversation-events.db.test.ts`.

- `changes.ts`: add `"direct_conversation_opened"` to `ConversationChange.type`.
- `deps.ts`: `DirectDeps` gains `recordChange?: RecordChange`.
- `direct-open.ts`, inside `inserted.length === 1`, after the member rows:
  `if (plan.kind === "group_dm") await deps.recordChange?.(tx, { type: "direct_conversation_opened", actorId: caller.id, conversationId: inserted[0]!.id, userIds: plan.memberIds, at: now });`
- `channels.ts` `restoreChannel`: move the insert of the Admin's member row above the
  `channel_restored` call; the two calls keep their order.
- `app.ts`: `createRecordChange([createSystemLineHandler(...), ...changeHandlers, createConversationEventHandler({ readConversationForEvents: (tx, id, people) => readConversationForEvents(tx, id, people, { listLastMessageTimes }) })])`
  and `directRoutes({ db, clock, getAccountsByIds, listLastMessageTimes, recordChange })`.

- [ ] Tests through the routes with the real list: the leave that empties a private channel; the
  restore by an Admin who is not a member; topic edit, description edit; the first message of a DM
  (consecutive numbers); accepting an invitation to #general; one `message.created` per line; a
  new group writes one `conversation.appeared` per member, a DM or an existing group writes none;
  a failing `recordEvent` (a `before insert on events` trigger that raises) answers 500 and the
  change is rolled back, and the captured log holds no topic and no message text, on a channel
  route, the send route, the settings route and the accept route.
- [ ] Run the whole server suite. Change only these three tests; any other failure: stop and
  report.
  - `send-changes`, "R10: writes nothing after the call": the writes after the recording handler
    and before `commit` are the inserts into `event_counters` and `events` and nothing else.
  - `messages/safety`, "R24: a send adds a message and at most the counter row": the first message
    of a DM adds the message, three events (`conversation.appeared` twice, `message.created`) and
    the counter row with 3; no other table changes.
  - `messages/safety`, "R24: a counter that exists keeps its number": no update by hand (a trigger
    refuses a lower number); read `last_number`, send in a channel, expect one more.
- [ ] Commit `feat(server): record an event for every change (TOKI-038)`.

### Task 8: the registry and the kinds (R9, R10, R11, R15, R18, R22)

**Files:** create `modules/realtime/{registry,kinds}.ts`; tests
`apps/server/tests/realtime/{registry,kinds}.test.ts` (no database).

**Produces:**

```ts
// kinds.ts
export type MapEffect = { conversationId: string; people: readonly string[]; action: "give" | "take" };
export const MAP_EFFECTS: Record<EventKind, (event: StoredEvent) => MapEffect | null>;
// give: conversation.created (data.userIds), member.joined (data.userId), members.added
// (data.userIds), conversation.appeared ([event.userId], data.conversation.id).
// take: member.left, member.removed (data.userId), conversation.left ([event.userId],
// data.conversationId). Every other kind: () => null.

// registry.ts
export type Socket = {
  readonly bufferedAmount: number;
  send(data: string): void;
  close(code: number, reason: string): void;
  terminate(): void;
  on(event: "message", listener: (data: Buffer, isBinary: boolean) => void): unknown;
  on(event: "close", listener: (code: number, reason: Buffer) => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
};
export type Connection = {
  id: string; accountId: string; workspaceId: string; sessionId: string;
  openedAt: number; lastFrameAt: number; lastPingAt: number; after: number;
  frameTimes: number[]; socket: Socket;
};
export type Snapshot = { conversations: Set<string>; mapNumber: number };
export type WorkspaceState = {
  id: string; position: number | null; connections: Set<Connection>; handshakes: number;
  running: Promise<void> | null; again: boolean; lastDrainAt: number;
};
export type Audience = { conversationId: string } | { userId: string } | { workspace: true };
export function createRegistry(): {
  beginHandshake(workspaceId: string, now: number): WorkspaceState;
  endHandshake(state: WorkspaceState): void;          // drops the state when unused
  isCurrent(state: WorkspaceState): boolean;
  workspace(id: string): WorkspaceState | undefined;
  workspaces(): WorkspaceState[];
  hasMap(accountId: string): boolean;
  register(state: WorkspaceState, input: { id: string; accountId: string; sessionId: string; now: number; socket: Socket },
           snapshot: Snapshot | null): { connection: Connection; evicted: Connection | null };
  remove(connection: Connection): boolean;
  apply(event: StoredEvent): void;                    // the map effect, above mapNumber only
  recipients(event: StoredEvent): Connection[];       // by scope, connections with after < number
  audience(workspaceId: string | null, audience: Audience): Connection[];
  listens(connection: Connection, conversationId: string): boolean;
  connections(): Connection[];
  stats: { visited: number };                         // connections looked at (R18)
};
export function applyToSnapshot(snapshot: Snapshot, accountId: string, event: StoredEvent): void;
```

`register` is one synchronous block: take the person's map or make it from the snapshot (an
existing map wins), `after = max(state.position ?? 0, map.mapNumber)`, add the connection to the
workspace, the person index and the reverse index of each conversation of the map, and when the
person then holds more than 20, return the oldest as `evicted` (the caller closes it with 4430).
`apply` changes a person's set and, for each of their connections, the reverse index, in the same
step. `remove` deletes from the three indexes, drops the map with the last connection and the
workspace state when it has no connection and no handshake.

- [ ] Tests: every registry kind has a row of `MAP_EFFECTS` and the reverse, and every row of
  `EVENT_ROWS` names a kind with one; give before delivery, take before delivery; an event at or
  below `mapNumber` changes nothing; a connection with `after >= number` is not a recipient; two
  first registrations of one person keep one map; the 21st evicts the oldest; remove drops map and
  position; a state survives while a handshake is open; `recipients` of a conversation event
  visits only its listeners; `Object.keys(connection)` equals the list above and no value equals
  the session secret.
- [ ] Fail, implement, pass. Commit `feat(server): keep who listens to what (TOKI-038)`.

### Task 9: the gateway: start, drain, fan-out, hub (R7, R8, R10, R13 to R15, R18, R19, R22, R27, R30, R31)

**Files:** create `modules/realtime/{gateway,hub}.ts`; create
`apps/server/tests/realtime/{fake-socket,gateway-harness}.ts` and
`gateway-{start,drain,cost,notices}.db.test.ts`.

**Produces:**

```ts
export type GatewayDeps = {
  db: Db; clock: Clock; listen: Listen;
  log: { info(fields: object, message: string): void; error(fields: object, message: string): void };
  checkSession: (db: DbClient, request: { headers: Record<string, string | string[] | undefined> }) =>
    Promise<{ sessionId: string; account: { id: string; workspaceId: string } }>;
  listInvalidSessionIds: (db: DbClient, ids: readonly string[], now: Date) =>
    Promise<Map<string, "session_ended" | "account_deactivated">>;
  onSessionsEnded: (listener: (ids: string[], reason: "signed_out" | "replaced" | "revoked" | "deactivated") => void) => () => void;
  onMemberChanged: (listener: (e: { kind: "role_changed" | "account_deactivated" | "account_reactivated"; targetId: string; after: { role: "member" | "admin"; status: "active" | "deactivated" } }) => void) => () => void;
  listPeople: (db: DbClient, workspaceId: string) => Promise<{ id: string; role: string; status: string }[]>;
  getAccountsByIds: (db: DbClient, ids: readonly string[]) => Promise<{ id: string; workspaceId: string }[]>;
  listConversationIdsOfUser: (tx: DbClient, userId: string) => Promise<string[]>;
  serialise?: (frame: object) => string;              // JSON.stringify
  afterSnapshot?: () => Promise<void>;                // test seam of R7
};
export type Gateway = {
  accept(socket: Socket, request: { headers: Record<string, string | string[] | undefined> }): Promise<void>;
  signal(workspaceId: string): Promise<void>;         // resolves when the drain it starts or joins ends
  sweep(): Promise<void>;
  publishLive(audience: Audience, kind: string, data: Record<string, unknown>): void;
  close(): Promise<void>;
  registry: ReturnType<typeof createRegistry>;
};
export function createGateway(deps: GatewayDeps): Gateway;

// hub.ts: module-level, like onMemberChanged
export function publishLive(audience, kind, data): void;      // every running gateway
export type ClientFrameHandler = (accountId: string, frame: Record<string, unknown>,
  canListen: (conversationId: string) => boolean, connectionId: string) => void | Promise<void>;
export function onClientFrame(type: string, handler: ClientFrameHandler): () => void;  // one per type, the last wins
export function onConnectionOpened(listener: (c: { connectionId: string; accountId: string }) => void): () => void;
export function onConnectionClosed(listener: (c: { connectionId: string; accountId: string }) => void): () => void;
```

`accept`, in order:
1. Add `message`, `close`, `error` listeners (phase `handshake`: frames are ignored). Count the
   handshake (for the ended-session set of R21). If `closing`, close 1001.
2. `checkSession`. An `AppError` of status 401 closes 4401 with `error.code`; any other error logs
   its name and closes 1011.
3. `await ensureListening()` (kept promise, cleared on failure):
   `listen("toki_events", (id) => void signal(id), () => signal every workspace state)`.
   `state = registry.beginHandshake(...)`.
4. If `!registry.hasMap(account)`: in one transaction
   `{ isolationLevel: "repeatable read", accessMode: "read only" }` read
   `listConversationIdsOfUser` and `getLastEventNumber`; if `state.position === null` set it to
   `M` and start a drain if `state.again`; await `afterSnapshot`; then while
   `!hasMap && snapshot.mapNumber < state.position`: read `readEventsAfter(db, ws,
   snapshot.mapNumber, 200)`, apply with `applyToSnapshot` only numbers `<= state.position`; an
   empty batch sets `mapNumber = position`.
5. Synchronous: socket gone → stop; `closing` → 1001; session in the ended set → 4401 with its
   reason; else `register`, log `info({ connectionId }, "connection opened")`, send `ready` (phase `opening`: frames are kept), close `evicted` with
   4430, call the opened listeners (each in `try`), set phase `open`, pass the kept frames on.
Any error of steps 3 to 4 closes 1011. `finally`: `endHandshake`; empty the ended set when no
handshake is left.

`signal(id)`: no state → resolve. `position === null` → set `again`, resolve. A drain runs → set
`again` and return its promise, kept in `state.running`; else start one and keep its promise.

`drain(state)`: Loop: `again =
false`; read batches of 200 after `position`; after each `await` return if `closing` or
`!registry.isCurrent(state)`; then with no `await`: for each event `registry.apply`, take
`recipients`, and if any, serialise once and `sendTo` each; `position = last number`. Repeat while
the batch was full or `again`. A read error is logged; the position stays. `finally`:
`running = null`, `lastDrainAt = now`.

`sendTo(connection, text)`: `bufferedAmount > 1_048_576` → `drop(4408, slow_consumer)` without
sending; a `send` that throws → `terminate` and drop.

`drop(connection, code, reason, closeSocket = true)`: return unless `registry.remove`; close the
socket; log one `info` line `{ connectionId, code, reason, durationMs }`; call the closed
listeners. The socket's `close` event calls `drop(..., false)`.

Both test helpers (`fake-socket.ts`, and `ws-client.ts` of Task 10) parse every frame they
receive with `serverFrameSchema`, and the `data` of a known kind with its schema (R12).

- [ ] Tests with a real database and fake sockets: every "Check:" of R7, R8 (a second connection
  runs no statement beyond those of its session check, which the harness stubs), R10, R13, R14 (including the lost listener, the sweep drain after 30 s, no
  replay, idle then pruned), R19, R22, R30, R31, and: a drain held on its read while the last
  connection closes and a new one starts sends the next event once; a signal during the snapshot
  delivers without a sweep; `publishLive` by conversation, person and workspace; R18 with 200 and
  200 fake sockets, `serialise` called once, one statement, `stats.visited` 200.
- [ ] Fail, implement, pass (commit per file pair is fine). Commit
  `feat(server): push the event log to the people it concerns (TOKI-038)`.

### Task 10: the route and the wiring (R1 to R6, R29)

**Files:** create `modules/realtime/handshake.ts`; modify `modules/realtime/index.ts`, `app.ts`,
`apps/server/tests/auth/test-harness.ts`, `app.test.ts`, `realtime/exports.test.ts`; tests
`realtime/ws-{route,handshake}.db.test.ts`, `realtime/ws-client.ts` (a `ws` client that collects
frames and the close).

```ts
// handshake.ts
export function registerGateway(app: FastifyInstance, deps: Omit<GatewayDeps, "log"> & { appOrigin: string }): Gateway {
  const gateway = createGateway({ ...deps, log: { info: (f, m) => app.log.info(f, m), error: (f, m) => app.log.error(f, m) } });
  app.register(async (scope) => {
    await scope.register(websocket, {
      options: { maxPayload: CLIENT_FRAME_MAX_BYTES },
      preClose: (done) => { gateway.close().then(() => done(), done); },
    });
    scope.route({
      method: "GET", url: "/ws",
      onRequest: async (request) => {
        const origin = request.headers.origin;
        if (origin !== undefined && origin !== deps.appOrigin)
          throw new AppError(403, ErrorCodes.originNotAllowed, "The request comes from another origin.");
      },
      handler: async () => { throw new AppError(400, ErrorCodes.badRequest, "The request is malformed."); },
      wsHandler: (socket, request) => { void gateway.accept(socket, request); },
    });
  });
  app.addHook("onClose", async () => { await gateway.close(); });
  return gateway;
}
```

`app.ts`: `BuildAppOptions` gains `listen?: Listen` and `gatewaySeams?: Pick<GatewayDeps,
"afterSnapshot">`; the `onRoute` hook allows exactly `/healthz` and `/ws`; declare
`gateway?: Gateway` on `FastifyInstance`; when `db && listen`, `app.decorate("gateway",
registerGateway(app, {...}))` with the injected reads of R29 and `getAccountsByIds`. The test
harness passes `listen: listenWith(appClient)` and the new option.

- [ ] Tests: each "Check:" of R1 to R6 and R29 over a real port; `/outside` still throws;
  the route list holds `/ws`; an app with `db` and no `listen` answers 404 on `/ws`; the export
  list of `realtime` gains `onClientFrame`, `onConnectionClosed`, `onConnectionOpened`,
  `publishLive` and `registerGateway`; an event of a made-up kind written with `recordEvent`
  reaches the client, which parses the frame, skips the data check and stays open (R12).
- [ ] Run the whole server suite (the route-tree tests see one more route). Commit
  `feat(server): serve the websocket at /ws (TOKI-038)`.

### Task 11: ending a connection and client frames (R21, R23 to R27)

**Files:** modify `modules/realtime/gateway.ts`, `main.ts`; create `shutdown.ts` and
`apps/server/tests/shutdown.test.ts`; tests
`realtime/ws-{ending,shutdown}.db.test.ts`, `realtime/gateway-{sweep,frames}.db.test.ts`; extend
`main.test.ts`.

- Deactivated accounts: in the `onMemberChanged` listener, for `account_deactivated`, before the
  notice: add the target to the deactivated set while a handshake is open (step 5 refuses it with
  4401 `account_deactivated`) and drop every connection of the target. Test: a session row that
  stays unended through a deactivation (inserted by the test) is closed at once, connected before
  the deactivation and connecting at the seam of R7.
- Sessions: subscribe at `createGateway`; reasons `deactivated → account_deactivated`,
  `revoked → session_ended`, `signed_out`, `replaced`; add to the ended set while a handshake is
  open; drop every connection of the id with 4401.
- `sweep()` (one at a time): (1) when 3,600 s passed since the last successful recheck and there
  are connections, `listInvalidSessionIds` for their session ids, drop the answers with 4401;
  (2) per connection: 60 s without a frame → 4410, else 25 s since `lastPingAt` → send `ping`;
  (3) per workspace with 30 s since `lastDrainAt`, `signal`.
- Frames, phase `open`: set `lastFrameAt`; keep the times of the last 10 s, more than 50 → 4429;
  binary, not JSON, not an object or no string `type` → 4400; `pong` → done; a string
  `conversationId` outside the map → drop; else the handler of the type, its errors (sync or
  rejected) logged with the type only; no handler → ignored.
- `close()` as in Design "Listening".
- `shutdown.ts`, so the order can be tested with spies (`main.ts` runs at import):

```ts
export async function closeInOrder(parts: {
  abortFirstAdmin(): void; firstAdmin(): Promise<unknown>; stopPruning(): Promise<void>;
  stopSweeping(): void; closeGateway(): Promise<void>; closePool(): Promise<void>;
}): Promise<void> {
  parts.abortFirstAdmin();
  await parts.firstAdmin();
  await parts.stopPruning();
  parts.stopSweeping();
  await parts.closeGateway();
  await parts.closePool();
}
```

- `main.ts`: pass `listen: connection.listen`; `let stopSweeping = () => {};` after `listen`
  succeeds start `setInterval(() => void app.gateway?.sweep(), SWEEP_SECONDS * 1000).unref()`;
  the close hook calls `closeInOrder`; the parts read the `let` variables when they are called.

- [ ] Tests: each "Check:" of R21 (the four ways, the two seam cases), R23 (advance 31 days, send
  `pong`, `sweep`; used on day 29; a failing recheck closes nothing and runs again at the next
  sweep), R24, R25, R26 (1001 on each; `shutdown.test.ts` shows with spies that the sweep stops
  and the gateway closes before the pool; close with a handshake held at the seam registers nothing, close with a socket that never answers resolves
  within 3 s), R27 (fourth argument, three-parameter handler).
- [ ] Fail, implement, pass. Commit `feat(server): end connections with their sessions and at shutdown (TOKI-038)`.

### Task 12: the notice of a changed person (R17)

**Files:** modify `gateway.ts`; test `realtime/gateway-person.db.test.ts`.

`onMemberChanged` listener: `void notify(event).catch(log)`. `notify`: return with no
connection; `getAccountsByIds([targetId])` for the workspace; for `role_changed` the audience is
the target and every active Admin of `listPeople`, else the whole workspace; frame
`{ type: "live", kind: "person.updated", data: { userId, role, status } }`.

- [ ] Tests: each "Check:" of R17 through the routes of `members`; a failing read is logged and
  nothing throws. Commit `feat(server): tell open screens that a person changed (TOKI-038)`.

### Task 13: proxy, boundaries, scenario, spec text, final check

**Files:** create `apps/web/dev-proxy.ts`, `apps/web/tests/dev-proxy.test.ts`; modify
`apps/web/vite.config.ts`, `apps/web/tsconfig.json` (include the new file),
`apps/server/tests/realtime/boundaries.test.ts`; create
`realtime/ws-{scenario,safety}.db.test.ts`; edit the spec.

```ts
// apps/web/dev-proxy.ts
export const devProxy = (target: string) => ({
  "/api/v1": target,
  "/healthz": target,
  "/ws": { target, ws: true },
});
```

- [ ] Proxy test: `/ws` has `ws: true` and the same target as `/api/v1`.
- [ ] Boundaries: remove "the realtime module registers no route"; add "no file of realtime
  imports another module" (pattern `from "../<module>/`) and "gateway, registry and handshake call
    no writer of events" and "gateway, registry, handshake and hub import no `./schema.js`" (they
  read the log through `./read.js` only, R14), each with a planted line.
- [ ] Scenario over real sockets (R9, R15, R16): the twelve channel routes and a DM with a member,
  an Admin who is not one and a person elsewhere; after each route every connected map equals
  `listConversationIdsOfUser`; the outsiders' frames hold no id, name or topic of the private
  channel; two tabs each get an event once; `settings.changed` reaches only its person.
- [ ] Safety (R5): after a full run the log holds no cookie, token, query string, address or
  message text, and one open and one close line per connection.
- [ ] Spec: edit R11, R27 and R30 as in Design "Spec text that changes", nothing else; run
  `bash .github/scripts/spec-ready.sh docs/specs/2026-11-20-websocket-gateway-design.md` (exit 0).
- [ ] Full check: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm format:check`,
  `corepack pnpm test` (with the database), `corepack pnpm build`, `corepack pnpm size` (the new
  schemas of `packages/shared` must stay inside the bundle budget; over it: stop and report),
  `corepack pnpm db:generate` reports no change. Stop the
  container.
- [ ] Commit `feat(web): proxy the websocket in development (TOKI-038)` and
  `docs(spec): record how the gateway keeps its registry and frame handlers (TOKI-038)`.

## What can break

- **Riskiest step: Task 9.** A race between a handshake and a drain sends an event twice or loses
  it. The registry tests (Task 8) and the held-read and signal-during-snapshot tests catch it.
- Task 1: the library behaves otherwise than assumed. Stop there and revise the design.
- Task 7: from this commit a failed `recordEvent` fails the request of every change, and each
  change request runs more statements while it holds the workspace's counter lock.
- Module-level listeners (`onSessionsEnded`, `onMemberChanged`, the hub): a gateway that is not
  closed in a test hears the next test. Every test closes its app.
- Another branch may touch `app.ts` (typing, reconnect, TOKI-064): rebase and keep the event
  handler last.
- Roll back: revert the merge. No migration; events already written stay in the log and are pruned
  after 7 days.
