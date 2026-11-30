import { SESSION_RECHECK_SECONDS } from "@toki/shared";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { endSessionsOfUser } from "../../src/modules/auth/index.js";
import { recordEvent } from "../../src/modules/realtime/index.js";
import { DAY, bearer, makeSession } from "../auth/session-fixtures.js";
import { createMemberHarness, type MemberHarness } from "../members/setup.js";
import { until } from "./gateway-harness.js";
import { listenOn, openClient, type Client } from "./ws-client.js";

// A connection ends with its session (TOKI-038 R21, R23, R25).
let h: MemberHarness;
let url: string;
let seam = async () => {};
const open: Client[] = [];
beforeAll(async () => {
  h = await createMemberHarness({
    gatewaySeams: { afterSnapshot: () => seam() },
  });
  url = await listenOn(h);
});
afterAll(async () => {
  await h?.close();
});
afterEach(async () => {
  seam = async () => {};
  for (const client of open.splice(0)) client.close();
  await until(() => h.app.gateway!.registry.connections().length === 0);
});

let n = 0;
const mail = () => `ending-${(n += 1)}@example.com`;
async function client(headers: Record<string, string>) {
  const made = await openClient(url, headers);
  open.push(made);
  return made;
}
async function connected(headers: Record<string, string>) {
  const made = await client(headers);
  await made.ready();
  return made;
}
const connections = () => h.app.gateway!.registry.connections();

// A connection that stays receives the events of its person.
async function stillHears(who: Client, userId: string) {
  const before = who.events().length;
  const { number } = await h.db.transaction((tx) =>
    recordEvent(tx, {
      workspaceId: h.workspaceId,
      scope: "user",
      userId,
      type: "test.alive",
      payload: {},
      at: new Date(h.clock.now()),
    }),
  );
  await until(() => who.events().length > before);
  expect(who.events().at(-1)!.number).toBe(number);
  expect(who.end()).toBeNull();
}

describe("a session that ends (R21)", () => {
  it("R21: signing out closes the tabs of that session only", async () => {
    const person = await h.person(mail());
    const other = await makeSession(h, person.id);
    const one = await connected(person.headers);
    const two = await connected(person.headers);
    const phone = await connected(bearer(other.secret));
    const res = await h.call({
      method: "DELETE",
      url: "/api/v1/auth/session",
      headers: person.headers,
    });
    expect(res.statusCode).toBeLessThan(300);
    for (const tab of [one, two]) {
      expect(await tab.closed()).toEqual({ code: 4401, reason: "signed_out" });
    }
    await stillHears(phone, person.id);
  });

  it("R21: ending every other session closes them with session_ended", async () => {
    const person = await h.person(mail());
    const other = await makeSession(h, person.id);
    const here = await connected(person.headers);
    const there = await connected(bearer(other.secret));
    const res = await h.call({
      method: "DELETE",
      url: "/api/v1/auth/sessions",
      headers: person.headers,
    });
    expect(res.statusCode).toBeLessThan(300);
    expect(await there.closed()).toEqual({
      code: 4401,
      reason: "session_ended",
    });
    await stillHears(here, person.id);
  });

  it("R21: a deactivation closes with account_deactivated", async () => {
    const admin = await h.admin(mail());
    const person = await h.person(mail());
    const mine = await connected(person.headers);
    const theirs = await connected(admin.headers);
    expect(
      (await h.post(admin, `/members/${person.id}/deactivate`)).statusCode,
    ).toBe(200);
    expect(await mine.closed()).toEqual({
      code: 4401,
      reason: "account_deactivated",
    });
    expect(connections().map((c) => c.accountId)).toEqual([admin.id]);
    expect(h.app.gateway!.registry.hasMap(person.id)).toBe(false);
    await stillHears(theirs, admin.id);
  });

  it("R21: a sign-in that replaces the cookie session closes with replaced", async () => {
    const person = await h.person(mail());
    const old = await connected(person.headers);
    await h.signIn(person.email, "cookie", { headers: person.headers });
    expect(await old.closed()).toEqual({ code: 4401, reason: "replaced" });
  });

  it("R21: a session ended after the snapshot is not registered", async () => {
    const id = await h.addUser(mail());
    const session = await makeSession(h, id);
    seam = async () => {
      await endSessionsOfUser(h.db, id, { reason: "revoked" });
    };
    const refused = await client(bearer(session.secret));
    expect(await refused.closed()).toEqual({
      code: 4401,
      reason: "session_ended",
    });
    expect(refused.frames).toEqual([]);
    expect(connections()).toEqual([]);
  });
});

describe("a deactivation that races a sign-in", () => {
  // A session that the end of a deactivation did not see: it stays unended.
  async function orphan() {
    const admin = await h.admin(mail());
    const id = await h.addUser(mail());
    const session = await makeSession(h, id);
    const deactivate = async () => {
      await h.sql`create or replace function keep_session() returns trigger
        language plpgsql as $$ begin return null; end $$`;
      await h.sql.unsafe(`create trigger keep_session before update on sessions
        for each row when (old.id = '${session.id}')
        execute function keep_session()`);
      const res = await h.post(admin, `/members/${id}/deactivate`);
      await h.sql`drop trigger keep_session on sessions`;
      expect(res.statusCode).toBe(200);
      const [row] =
        await h.sql`select ended_at from sessions where id = ${session.id}`;
      expect(row!.ended_at).toBeNull();
    };
    return { session, deactivate };
  }

  it("R21: closes a connection whose session no end reported", async () => {
    const { session, deactivate } = await orphan();
    const mine = await connected(bearer(session.secret));
    await deactivate();
    expect(await mine.closed()).toEqual({
      code: 4401,
      reason: "account_deactivated",
    });
  });

  it("R21: registers no such connection that is still in its handshake", async () => {
    const { session, deactivate } = await orphan();
    seam = deactivate;
    const refused = await client(bearer(session.secret));
    expect(await refused.closed()).toEqual({
      code: 4401,
      reason: "account_deactivated",
    });
    expect(refused.frames).toEqual([]);
  });
});

describe("the recheck over the real reads (R23)", () => {
  const sweepAfter = async (ms: number, alive: Client[]) => {
    h.clock.advance(ms);
    const before = connections().map((c) => c.lastFrameAt);
    for (const who of alive) who.socket.send(JSON.stringify({ type: "pong" }));
    await until(() =>
      connections().every((c, i) => c.lastFrameAt !== before[i]),
    );
    await h.app.gateway!.sweep();
  };

  it("R23: closes a session idle for 31 days with one statement, and keeps one used on day 29", async () => {
    const [a, b] = [await h.addUser(mail()), await h.addUser(mail())];
    const idle = await makeSession(h, a);
    const used = await makeSession(h, b);
    const one = await connected(bearer(idle.secret));
    const two = await connected(bearer(used.secret));
    h.clock.advance(29 * DAY);
    await h.sql`update sessions set last_used_at = ${new Date(h.clock.now())}
      where id = ${used.id}`;
    const read = () =>
      h.statements.filter((s) => /^select .* from "sessions"/.test(s)).length;
    const before = read();
    await sweepAfter(2 * DAY, [one, two]);
    expect(await one.closed()).toEqual({
      code: 4401,
      reason: "session_ended",
    });
    expect(read() - before).toBe(1);
    expect(two.end()).toBeNull();
    const [row] =
      await h.sql`select last_used_at from sessions where id = ${used.id}`;
    expect((row!.last_used_at as Date).getTime()).toBe(h.clock.now() - 2 * DAY);
    const again = await client(bearer(idle.secret));
    expect(await again.closed()).toEqual({
      code: 4401,
      reason: "session_ended",
    });
    expect(SESSION_RECHECK_SECONDS).toBe(3600);
  });
});

describe("a frame that is too big (R25)", () => {
  it("R25: is closed with 1009 and leaves nothing registered", async () => {
    const id = await h.addUser(mail());
    const who = await connected(bearer((await makeSession(h, id)).secret));
    who.socket.send(JSON.stringify({ type: "x", big: "y".repeat(4100) }));
    expect((await who.closed()).code).toBe(1009);
    await until(() => connections().length === 0);
  });
});
