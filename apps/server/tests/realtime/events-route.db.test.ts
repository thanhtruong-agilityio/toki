// GET /api/v1/events: the query, the pages and the numbers it can no longer
// serve (TOKI-039 R1, R5, R6).
import { catchUpAnswerSchema, EVENT_RETENTION_DAYS } from "@toki/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inReadSnapshot } from "../../src/bootstrap/index.js";
import { readMissedEvents } from "../../src/modules/realtime/missed-events.js";
import { pruneEvents } from "../../src/modules/realtime/index.js";
import { bearer, makeSession } from "../auth/session-fixtures.js";
import { createHarness, type Harness } from "../auth/test-harness.js";
import {
  jsonOf,
  person,
  send,
  type Person,
} from "../conversations/channel-helpers.js";

const DAY_MS = 86_400_000;

let h: Harness;
let me: Person;
let other: Person;

// Each test has its own database, so a busy machine needs longer for the hooks.
const HOOK_MS = 60_000;

beforeEach(async () => {
  h = await createHarness();
  me = await person(h, "me");
  other = await person(h, "other");
}, HOOK_MS);
afterEach(async () => {
  await h?.close();
}, HOOK_MS);

const get = (query: string, who: Person = me) =>
  send(h, who, "GET", `/api/v1/events${query}`);

// `count` more events of scope `user`. Each takes its number from the counter,
// as the triggers of the table ask, so this is a loop in one statement.
// `forWhom` is an SQL expression of the user id; `n` is the number of the event
// within this call, from 1.
async function write(
  count: number,
  {
    forWhom = `'${me.id}'::uuid`,
    at = new Date(h.clock.now()),
  }: { forWhom?: string; at?: Date } = {},
) {
  await h.sql.unsafe(`
    do $$
    declare next bigint;
    begin
      for n in 1..${count} loop
        insert into event_counters (workspace_id, last_number)
          values ('${h.workspaceId}', 1)
          on conflict (workspace_id)
          do update set last_number = event_counters.last_number + 1
          returning last_number into next;
        insert into events
          (workspace_id, number, scope, user_id, type, payload, created_at)
          values ('${h.workspaceId}', next, 'user', ${forWhom}, 'test.event',
            '{}'::jsonb, '${at.toISOString()}');
      end loop;
    end $$`);
}

const removeUpTo = (number: number) =>
  h.sql`delete from events where number <= ${number}`;

// The numbers of an answer that was served.
async function page(query: string) {
  const res = await get(query);
  expect(res.statusCode, res.body).toBe(200);
  const answer = catchUpAnswerSchema.parse(jsonOf(res));
  return { ...answer, numbers: answer.events.map((e) => e.number) };
}

async function expired(query: string) {
  const res = await get(query);
  expect(res.statusCode, res.body).toBe(410);
  expect(jsonOf(res).error.code).toBe("events_expired");
  expect(jsonOf(res).events).toBeUndefined();
  expect(res.headers["cache-control"]).toBe("no-store");
}

describe("the route of the missed events (R1)", () => {
  it("R1: is a GET route of the API", () => {
    expect(h.app.hasRoute({ method: "GET", url: "/api/v1/events" })).toBe(true);
  });

  it("R1: refuses a request with no session, an ended one and a deactivated account", async () => {
    // A 401 is also the answer of a path with no route, so the route is shown first.
    expect((await get("?after=0")).statusCode).toBe(200);

    const none = await h.call({ method: "GET", url: "/api/v1/events?after=0" });
    expect(none.statusCode).toBe(401);
    expect(jsonOf(none).error.code).toBe("unauthenticated");

    const ended = await makeSession(h, me.id, { endedAs: "revoked" });
    const after = await h.call({
      method: "GET",
      url: "/api/v1/events?after=0",
      headers: bearer(ended.secret),
    });
    expect(after.statusCode).toBe(401);
    expect(jsonOf(after).error.code).toBe("session_ended");

    await h.sql`update users set status = 'deactivated' where id = ${me.id}`;
    const gone = await get("?after=0");
    expect(gone.statusCode).toBe(401);
    expect(jsonOf(gone).error.code).toBe("account_deactivated");
  });

  it.each([
    "",
    "?after=",
    "?after=-1",
    "?after=1.5",
    "?after=abc",
    "?after=1&after=2",
    "?after=9007199254740992",
    "?after=0&limit=0",
    "?after=0&limit=501",
    "?after=0&x=1",
  ])("R1: answers 400 to '%s'", async (query) => {
    const res = await get(query);
    expect(res.statusCode, res.body).toBe(400);
    expect(jsonOf(res).error.code).toBe("validation_failed");
  });

  it("R1: answers with no-store, no CORS header, and whatever the origin", async () => {
    const res = await h.call({
      method: "GET",
      url: "/api/v1/events?after=0&limit=500",
      headers: { ...me.headers, origin: "https://elsewhere.example.com" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(res.headers.etag).toBeUndefined();
    expect(jsonOf(res)).toEqual({ events: [], through: 0, hasMore: false });
  });
});

describe("the pages (R5)", () => {
  it("R5: moves forward over events that are for someone else", async () => {
    await write(450, {
      forWhom: `case when n % 3 = 0 then '${me.id}'::uuid else '${other.id}'::uuid end`,
    });
    const one = await page("?after=0&limit=200");
    const two = await page(`?after=${one.through}&limit=200`);
    const three = await page(`?after=${two.through}&limit=200`);
    expect([one.through, two.through, three.through]).toEqual([200, 400, 450]);
    expect([one.hasMore, two.hasMore, three.hasMore]).toEqual([
      true,
      true,
      false,
    ]);
    const mine = Array.from({ length: 150 }, (_, i) => (i + 1) * 3);
    expect([...one.numbers, ...two.numbers, ...three.numbers]).toEqual(mine);
  });

  it("R5: has pages of 200 when no limit is asked", async () => {
    await write(201);
    const one = await page("?after=0");
    expect(one.numbers).toHaveLength(200);
    expect(one).toMatchObject({ through: 200, hasMore: true });
  });

  it("R5: a page that ends at the last number promises no more", async () => {
    await write(4);
    expect(await page("?after=0&limit=4")).toMatchObject({
      through: 4,
      hasMore: false,
    });
  });

  it("R5: gives nothing after the last number", async () => {
    await write(3);
    expect(await page("?after=3")).toEqual({
      events: [],
      numbers: [],
      through: 3,
      hasMore: false,
    });
  });

  it("R5: gives an empty page with more to come when none of it is the person's", async () => {
    await write(201, { forWhom: `'${other.id}'::uuid` });
    expect(await page("?after=0&limit=200")).toEqual({
      events: [],
      numbers: [],
      through: 200,
      hasMore: true,
    });
  });
});

describe("an event committed while a request reads (R5)", () => {
  it("R5: is in no page of it and is returned by the next request", async () => {
    await write(3);
    // The reads of the route, with a commit between the counter and the page.
    const during = await inReadSnapshot(h.db, (tx) =>
      readMissedEvents(
        tx,
        { workspaceId: h.workspaceId, userId: me.id, after: 0, limit: 200 },
        {
          listConversationIdsOfUser: async () => {
            await write(1);
            return [];
          },
        },
      ),
    );
    expect(during!.events.map((e) => e.number)).toEqual([1, 2, 3]);
    expect(during).toMatchObject({ through: 3, hasMore: false });
    expect((await page("?after=3")).numbers).toEqual([4]);
  });
});

describe("a number that is no longer served (R6)", () => {
  it("R6: serves from the last pruned number on and refuses below it", async () => {
    await write(10);
    await removeUpTo(5);
    expect((await page("?after=5")).numbers).toEqual([6, 7, 8, 9, 10]);
    await expired("?after=4");
    await expired("?after=11");
    expect(await page("?after=10")).toMatchObject({ events: [], through: 10 });
  });

  it("R6: with an emptied log serves only the last number", async () => {
    await write(10);
    await removeUpTo(10);
    expect(await page("?after=10")).toMatchObject({ events: [], through: 10 });
    await expired("?after=9");
  });

  it("R6: with no event ever serves 0 only", async () => {
    expect(await page("?after=0")).toMatchObject({ events: [], through: 0 });
    await expired("?after=1");
  });

  it(
    "R6: refuses a gap of more than 5,000 events",
    async () => {
      await write(6_000);
      expect((await page("?after=1000&limit=500")).through).toBe(1500);
      await expired("?after=999");
    },
    HOOK_MS,
  );

  it("R6: follows the pruning after the retention", async () => {
    const old = new Date(h.clock.now());
    await write(4, { at: old });
    h.clock.advance(8 * DAY_MS);
    await write(3);
    const removed = await pruneEvents(h.db, {
      before: new Date(h.clock.now() - EVENT_RETENTION_DAYS * DAY_MS),
    });
    expect(removed).toBe(4);
    // A session of its own: the clock moved eight days.
    const again = await person(h, "again");
    const served = await get("?after=4", again);
    expect(served.statusCode, served.body).toBe(200);
    const refused = await get("?after=3", again);
    expect(refused.statusCode).toBe(410);
  });
});
