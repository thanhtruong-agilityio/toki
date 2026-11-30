import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  checkSession,
  listInvalidSessionIds,
} from "../../src/modules/auth/index.js";
import { createMemberHarness, type MemberHarness } from "../members/setup.js";
import {
  DAY,
  UUID_NOT_IN_USE,
  bearer,
  makeSession,
} from "./session-fixtures.js";

// Which sessions an open connection may no longer hold (TOKI-038 R23).
let h: MemberHarness;
let n = 0;
const mail = (name: string) => `${name}-${(n += 1)}@example.com`;

beforeAll(async () => {
  h = await createMemberHarness();
});
afterAll(async () => {
  await h?.close();
});
beforeEach(async () => {
  await h.sql`truncate admin_actions, invitations, member_requests, login_codes, devices, sessions, users cascade`;
});

const ask = (ids: string[]) =>
  listInvalidSessionIds(h.db, ids, new Date(h.clock.now()));
const lastUsed = async (id: string) =>
  (await h.sql`select last_used_at from sessions where id = ${id}`)[0]!
    .last_used_at as Date;

describe("listInvalidSessionIds (R23)", () => {
  it("R23: names no session that still holds, and renews none", async () => {
    const user = await h.addUser(mail("live"));
    const fresh = await makeSession(h, user);
    const day29 = await makeSession(h, user, { idleMs: 29 * DAY });
    const before = await lastUsed(day29.id);
    expect(await ask([fresh.id, day29.id])).toEqual(new Map());
    expect(await lastUsed(day29.id)).toEqual(before);
  });

  it("R23: names an ended, an idle and an unknown session as ended", async () => {
    const user = await h.addUser(mail("gone"));
    const signedOut = await makeSession(h, user, { endedAs: "signed_out" });
    const replaced = await makeSession(h, user, { endedAs: "replaced" });
    const revoked = await makeSession(h, user, { endedAs: "revoked" });
    const idle = await makeSession(h, user, { idleMs: 31 * DAY });
    const ids = [
      signedOut.id,
      replaced.id,
      revoked.id,
      idle.id,
      UUID_NOT_IN_USE,
    ];
    expect(await ask(ids)).toEqual(
      new Map(ids.map((id) => [id, "session_ended"])),
    );
  });

  it("R23: names the session of a deactivated account so", async () => {
    const admin = await h.admin(mail("lan"));
    const target = await h.person(mail("minh"));
    const [row] =
      await h.sql`select id from sessions where user_id = ${target.id}`;
    const res = await h.post(admin, `/members/${target.id}/deactivate`);
    expect(res.statusCode).toBe(200);
    expect(await ask([row!.id as string])).toEqual(
      new Map([[row!.id, "account_deactivated"]]),
    );
  });

  it("R23: runs one statement for any number of sessions, and none for none", async () => {
    const user = await h.addUser(mail("many"));
    const ids: string[] = [];
    for (let i = 0; i < 8; i += 1) ids.push((await makeSession(h, user)).id);
    for (const some of [ids.slice(0, 1), ids]) {
      const before = h.statements.length;
      await ask(some);
      expect(h.statements.length - before).toBe(1);
    }
    const before = h.statements.length;
    expect(await ask([])).toEqual(new Map());
    expect(h.statements.length).toBe(before);
  });

  it("R2: the module hands out the check of a request", async () => {
    const user = await h.addUser(mail("check"));
    const session = await makeSession(h, user);
    const checked = await checkSession(h.db, {
      headers: bearer(session.secret),
    });
    expect(checked.sessionId).toBe(session.id);
  });
});
