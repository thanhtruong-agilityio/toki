import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createGeneralChannel,
  type Change,
} from "../../src/modules/conversations/index.js";
import type { JoinHooks } from "../../src/modules/members/invitation-join.routes.js";
import { acceptInvitation } from "../../src/modules/members/index.js";
import { accept, makeInvitation, type Admin } from "./join-support.js";
import { createMemberHarness, type MemberHarness } from "./setup.js";

// The grey line of a newcomer in #general (TOKI-037 R17).
const hooks: JoinHooks = {};
let calls: Change[] = [];
// The number of statements the app had run when the first change was recorded.
let recordedAt: number | undefined;
let h: MemberHarness;
let lan: Admin;
let general: string;

beforeAll(async () => {
  h = await createMemberHarness({
    joinHooks: hooks,
    changeHandlers: [
      async (_tx, change) => {
        recordedAt ??= h.statementLog.length;
        calls.push(change);
      },
    ],
  });
  lan = await h.admin("lan-lines@example.com");
  general = await createGeneralChannel(h.db, {
    workspaceId: h.workspaceId,
    createdBy: lan.id,
    createdAt: new Date(h.clock.now()),
  });
});
afterAll(async () => {
  await h?.close();
});
afterEach(() => {
  delete hooks.inTransaction;
  calls = [];
  recordedAt = undefined;
});

const linesOf = async (userId: string) =>
  h.sql<
    {
      conversation_id: string;
      author_id: string;
      system_type: string;
      system_user_ids: string[];
      created_at: Date;
    }[]
  >`select conversation_id, author_id, system_type, system_user_ids, created_at
    from messages where author_id = ${userId}`;
const userId = async (email: string) =>
  (await h.sql`select id from users where email = ${email}`)[0]?.id as
    string | undefined;

describe("a newcomer in #general (R17)", () => {
  it("R17: the first Admin's set-up leaves no line", async () => {
    expect(await h.sql`select 1 from messages`).toHaveLength(0);
  });

  it("R17: accepting an invitation leaves one joined line by the newcomer", async () => {
    const made = await makeInvitation(h, lan, "minh@example.com");
    const res = await accept(h, made.token, made.code);
    expect(res.statusCode).toBe(200);
    const id = (await userId(made.email))!;
    const rows = await linesOf(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      conversation_id: general,
      system_type: "member_joined",
      system_user_ids: [id],
    });
    expect(rows[0]!.created_at.getTime()).toBe(h.clock.now());
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      type: "member_joined",
      actorId: id,
      conversationId: general,
      userIds: [id],
      message: { authorId: id, kind: "system" },
    });
  });

  it("R17: no statement after the call takes a lock", async () => {
    const made = await makeInvitation(h, lan, "locks@example.com");
    expect((await accept(h, made.token, made.code)).statusCode).toBe(200);
    expect(recordedAt).toBeDefined();
    const after = h.statements.slice(recordedAt);
    const commit = after.findIndex((q) => /^commit$/i.test(q));
    expect(commit).toBeGreaterThanOrEqual(0);
    expect(
      after
        .slice(0, commit)
        .filter((q) => /for (update|share|no key update|key share)/i.test(q)),
    ).toEqual([]);
  });

  it("R17: a rollback of the accept leaves no line", async () => {
    const made = await makeInvitation(h, lan, "rollback@example.com");
    hooks.inTransaction = async () => {
      throw new Error("after the accept");
    };
    expect((await accept(h, made.token, made.code)).statusCode).toBe(500);
    expect(calls).toHaveLength(1);
    expect(await userId(made.email)).toBeUndefined();
    expect(
      await h.sql`select 1 from messages where system_user_ids = array[${calls[0]!.actorId}]::uuid[]`,
    ).toHaveLength(0);
  });

  it("R17: accepting again leaves one line", async () => {
    const made = await makeInvitation(h, lan, "again@example.com");
    expect((await accept(h, made.token, made.code)).statusCode).toBe(200);
    expect((await accept(h, made.token, made.code)).statusCode).toBe(409);
    expect(await linesOf((await userId(made.email))!)).toHaveLength(1);
  });

  it("R17: a person brought back who still has the member row gets no new line", async () => {
    const person = await h.person("back@example.com");
    await h.sql`insert into conversation_members (conversation_id, user_id, workspace_id, notification_level, is_muted, is_starred, created_at)
      values (${general}, ${person.id}, ${h.workspaceId}, null, false, false, ${new Date(h.clock.now())})`;
    await h.sql`update users set status = 'deactivated' where id = ${person.id}`;
    const made = await makeInvitation(h, lan, person.email);
    expect((await accept(h, made.token, made.code)).statusCode).toBe(200);
    expect(await linesOf(person.id)).toHaveLength(0);
    expect(calls).toEqual([]);
  });

  it("R17: without recordChange an accept works and writes no line", async () => {
    const made = await makeInvitation(h, lan, "silent@example.com");
    const out = await h.db.transaction((tx) =>
      acceptInvitation(tx, { token: made.token, now: new Date(h.clock.now()) }),
    );
    expect(out.ok).toBe(true);
    expect(await linesOf((await userId(made.email))!)).toHaveLength(0);
  });
});
