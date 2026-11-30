import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import {
  jsonOf,
  person,
  type Person,
} from "../conversations/channel-helpers.js";
import { insertMessage } from "../test-rows.js";
import { makeChannel, makeDirect, post, stored } from "./helpers.js";
import { holdCounter, whileHeld } from "./races.js";

// The time and the order of a new message (TOKI-037 R9).
let h: Harness;
let ana: Person;
let ben: Person;
let n = 0;
beforeAll(async () => {
  h = await createHarness();
  ana = await person(h, "clock-ana");
  ben = await person(h, "clock-ben");
});
afterAll(async () => {
  await h?.close();
});

const channel = () => makeChannel(h, [ana, ben], { name: `clock-${(n += 1)}` });
const timeOf = (res: { body: string }) =>
  Date.parse(jsonOf(res).message.createdAt as string);
// A UUIDv7 whose time part is the given millisecond.
const idAt = (millis: number, tail: number) => {
  const time = millis.toString(16).padStart(12, "0");
  return `${time.slice(0, 8)}-${time.slice(8)}-7000-8000-${String(tail).padStart(12, "0")}`;
};
const bySql = (
  conversationId: string,
  createdAt: number,
  values: Record<string, unknown> = {},
) =>
  insertMessage(h.sql, {
    id: uuidv7(),
    workspace_id: h.workspaceId,
    conversation_id: conversationId,
    author_id: ana.id,
    created_at: new Date(createdAt),
    ...values,
  });

describe("the time of a message (R9)", () => {
  it("R9: the first message of an empty conversation has the clock time", async () => {
    const id = await channel();
    h.clock.advance(1000);
    expect(timeOf(await post(h, ana, id))).toBe(h.clock.now());
  });

  it("R9: two sends at one clock time are one millisecond apart, in the order of sending", async () => {
    const id = await channel();
    const first = idAt(h.clock.now(), 2);
    const second = idAt(h.clock.now() - 60_000, 1);
    const a = await post(h, ana, id, { id: first, text: "first" });
    const b = await post(h, ana, id, { id: second, text: "second" });
    expect(timeOf(b) - timeOf(a)).toBe(1);
    expect((await stored(h, id)).map((m) => m.id)).toEqual([first, second]);
  });

  it("R9: with the clock an hour behind, the next message follows the newest by one millisecond", async () => {
    const id = await channel();
    const newest = h.clock.now() + 3_600_000;
    await bySql(id, newest);
    expect(timeOf(await post(h, ana, id))).toBe(newest + 1);
  });

  it("R9: a system line later than the clock counts", async () => {
    const id = await channel();
    const later = h.clock.now() + 5000;
    await bySql(id, later, {
      kind: "system",
      system_type: "member_joined",
      system_user_ids: [ana.id],
      body: "",
    });
    expect(timeOf(await post(h, ana, id))).toBe(later + 1);
  });

  it("R9: a reply that is not in the main list does not count", async () => {
    const id = await channel();
    const root = await bySql(id, h.clock.now() - 1000);
    await bySql(id, h.clock.now() + 5000, { parent_id: root });
    expect(timeOf(await post(h, ana, id))).toBe(h.clock.now());
  });

  it("R9: three sends at three times keep their order whatever their ids", async () => {
    const id = await channel();
    // Tails of their own: another case made ids at this clock time.
    const ids = [33, 11, 22].map((tail) => idAt(h.clock.now(), tail));
    for (const messageId of ids) {
      h.clock.advance(10);
      const res = await post(h, ana, id, { id: messageId, text: "x" });
      expect(res.statusCode).toBe(201);
    }
    expect((await stored(h, id)).map((m) => m.id)).toEqual(ids);
  });

  it("R9: the time part of the client's id places nothing", async () => {
    const id = await channel();
    const old = idAt(h.clock.now() - 365 * 86_400_000, 7);
    expect(timeOf(await post(h, ana, id, { id: old, text: "x" }))).toBe(
      h.clock.now(),
    );
  });

  it("R9: the time is read after the counter lock", async () => {
    const id = await channel();
    const before = h.clock.now();
    const res = await whileHeld(
      h,
      holdCounter(h),
      () => post(h, ben, id),
      1,
      () => h.clock.advance(60_000),
    );
    expect(res.statusCode).toBe(201);
    expect(timeOf(res)).toBe(before + 60_000);
  });
});

describe("the statements of the time rule (R9)", () => {
  const counter = /"event_counters"/;
  const newest = /select "created_at" from "messages".*order by/;
  async function run(request: () => Promise<{ statusCode: number }>) {
    const before = h.statements.length;
    const res = await request();
    const log = h.statements.slice(before).map((q) => q.toLowerCase());
    return { res, log };
  }

  it("R9: the counter lock follows the lookup of the id; the newest time and the insert follow it", async () => {
    const id = await channel();
    const { log } = await run(() => post(h, ana, id));
    const at = (pattern: RegExp) => log.findIndex((q) => pattern.test(q));
    const lookup = at(/from "messages" where "messages"\."id" =/);
    const lock = at(counter);
    expect(lookup).toBeGreaterThanOrEqual(0);
    expect(lock).toBeGreaterThan(lookup);
    expect(at(newest)).toBeGreaterThan(lock);
    expect(at(/^insert into "messages"/)).toBeGreaterThan(at(newest));
  });

  it("R9: a repeat and a refusal take no counter lock and read no newest time", async () => {
    const id = await channel();
    const body = { id: uuidv7(), text: "x" };
    await post(h, ana, id, body);
    const outsider = await person(h, "clock-outsider");
    const cases = [
      await run(() => post(h, ana, id, body)),
      await run(() => post(h, outsider, id)),
    ];
    const hidden = await makeChannel(h, [ben], {
      name: `clock-hidden-${(n += 1)}`,
      is_private: true,
    });
    cases.push(await run(() => post(h, ana, hidden)));
    const gone = await person(h, "clock-gone");
    const direct = await makeDirect(h, [ana, gone]);
    await h.sql`update users set status = 'deactivated' where id = ${gone.id}`;
    cases.push(await run(() => post(h, ana, direct)));
    cases.push(await run(() => post(h, gone, direct)));
    await h.sql`update conversations set archived_at = now() where id = ${id}`;
    cases.push(await run(() => post(h, ana, id)));
    expect(cases.map((c) => c.res.statusCode)).toEqual([
      200, 403, 404, 409, 401, 409,
    ]);
    for (const { log } of cases) {
      expect(log.filter((q) => counter.test(q) || newest.test(q))).toEqual([]);
    }
  });
});
