import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import {
  createRecordChange,
  type Change,
} from "../../src/modules/conversations/index.js";
import { createSystemLineHandler } from "../../src/modules/messages/index.js";
import { getAccountsByIds } from "../../src/modules/members/index.js";
import type { DbClient } from "../../src/db/client.js";
import {
  bystander,
  jsonOf,
  person,
  secondConnection,
  send,
  type Person,
} from "../conversations/channel-helpers.js";

// The grey lines of the changes of TOKI-029 (TOKI-037 R16, R18), made by real
// requests. The recording handler stands where the event handler will stand:
// after the line handler.
let calls: Change[] = [];
let failOn: Change["type"] | undefined;
let h: Harness;
let admin: Person;
let member: Person;
let other: string;

beforeAll(async () => {
  h = await createHarness({
    changeHandlers: [
      async (_tx, change) => {
        calls.push(change);
        if (failOn === change.type) throw new Error("the recorder failed");
      },
    ],
  });
  admin = await person(h, "lines-admin", "admin");
  member = await person(h, "lines-member");
  other = await bystander(h, "lines-other");
});
afterAll(async () => {
  await h?.close();
});
beforeEach(() => {
  calls = [];
  failOn = undefined;
});

const now = () => new Date(h.clock.now()).toISOString();

type Line = {
  id: string;
  kind: string;
  workspace_id: string;
  author_id: string;
  system_type: string;
  system_user_ids: string[];
  body: string;
  created_at: Date;
};
const lines = (conversationId: string) =>
  h.sql<Line[]>`
    select id, kind, workspace_id, author_id, system_type, system_user_ids, body, created_at
    from messages where conversation_id = ${conversationId}
    order by created_at, id`;

// A channel made through the route; the call and the line of its creation are
// forgotten, so each case sees only its own.
async function channel(
  name: string,
  values: { isPrivate?: boolean; memberIds?: string[] } = {},
) {
  const id = uuidv7();
  const res = await send(h, admin, "POST", "/api/v1/channels", {
    id,
    name,
    ...values,
  });
  expect(res.statusCode).toBe(201);
  await h.sql`truncate messages`;
  calls = [];
  return id;
}

// One request, then the one line it left and the change the recorder saw.
async function expectLine(
  id: string,
  request: () => Promise<{ statusCode: number }>,
  expected: { type: string; author: string; people: string[]; change: string },
) {
  h.clock.advance(1000);
  const res = await request();
  expect(res.statusCode).toBeLessThan(300);
  const rows = await lines(id);
  expect(rows).toHaveLength(1);
  const row = rows[0]!;
  expect(row).toMatchObject({
    kind: "system",
    workspace_id: h.workspaceId,
    author_id: expected.author,
    system_type: expected.type,
    body: "",
  });
  expect([...row.system_user_ids].sort()).toEqual([...expected.people].sort());
  expect(row.created_at.toISOString()).toBe(now());
  const call = calls.find((c) => c.type === expected.change) as Change & {
    message?: unknown;
  };
  expect(call.message).toEqual({
    id: row.id,
    conversationId: id,
    kind: "system",
    authorId: expected.author,
    parentId: null,
    text: null,
    system: { type: expected.type, userIds: row.system_user_ids },
    createdAt: now(),
    editedAt: null,
    deletedAt: null,
  });
}

describe("the five lines (R16)", () => {
  it("R16: creating a channel writes channel_created with the first members", async () => {
    const id = uuidv7();
    await expectLine(
      id,
      () =>
        send(h, admin, "POST", "/api/v1/channels", {
          id,
          name: "line-created",
          memberIds: [other],
        }),
      {
        type: "channel_created",
        author: admin.id,
        people: [admin.id, other],
        change: "channel_created",
      },
    );
  });

  it("R16: joining writes member_joined", async () => {
    const id = await channel("line-joined");
    await expectLine(
      id,
      () => send(h, member, "POST", `/api/v1/channels/${id}/join`),
      {
        type: "member_joined",
        author: member.id,
        people: [member.id],
        change: "member_joined",
      },
    );
  });

  it("R16: adding people writes members_added with the people added", async () => {
    const id = await channel("line-added");
    await expectLine(
      id,
      () =>
        send(h, admin, "POST", `/api/v1/channels/${id}/members`, {
          userIds: [admin.id, other],
        }),
      {
        type: "members_added",
        author: admin.id,
        people: [other],
        change: "members_added",
      },
    );
  });

  it("R16: leaving writes member_left", async () => {
    const id = await channel("line-left", { memberIds: [member.id] });
    await expectLine(
      id,
      () => send(h, member, "POST", `/api/v1/channels/${id}/leave`),
      {
        type: "member_left",
        author: member.id,
        people: [member.id],
        change: "member_left",
      },
    );
  });

  it("R16: a leave that empties a private channel writes one line, for the leave", async () => {
    const id = await channel("line-emptied", { isPrivate: true });
    await expectLine(
      id,
      () => send(h, admin, "POST", `/api/v1/channels/${id}/leave`),
      {
        type: "member_left",
        author: admin.id,
        people: [admin.id],
        change: "member_left",
      },
    );
    expect(calls.map((c) => c.type)).toEqual([
      "member_left",
      "channel_archived",
    ]);
  });

  it.each([
    ["the topic", { topic: "Plans" }],
    ["the topic and the description", { topic: "Plans", description: "Why" }],
  ])("R16: an edit of %s writes one topic_changed", async (name, body) => {
    const id = await channel(`line-topic-${name.length}`);
    await expectLine(
      id,
      () => send(h, admin, "PATCH", `/api/v1/channels/${id}`, body),
      {
        type: "topic_changed",
        author: admin.id,
        people: [],
        change: "details_changed",
      },
    );
  });

  it("R16: a restore by an Admin who is not a member writes member_joined and nothing for the restore", async () => {
    const id = await channel("line-restore", { memberIds: [member.id] });
    await send(h, admin, "POST", `/api/v1/channels/${id}/archive`);
    await h.sql`delete from conversation_members where conversation_id = ${id} and user_id = ${admin.id}`;
    calls = [];
    await expectLine(
      id,
      () => send(h, admin, "POST", `/api/v1/channels/${id}/restore`),
      {
        type: "member_joined",
        author: admin.id,
        people: [admin.id],
        change: "member_joined",
      },
    );
  });
});

describe("changes that write no line (R16)", () => {
  it("R16: an edit of the description only", async () => {
    const id = await channel("none-description");
    const res = await send(h, admin, "PATCH", `/api/v1/channels/${id}`, {
      description: "Why",
    });
    expect(jsonOf(res).changed).toBe(true);
    expect(await lines(id)).toEqual([]);
  });

  it("R16: a removal, an archive, a restore by a member and a change of settings", async () => {
    const id = await channel("none-others", { memberIds: [member.id] });
    await send(
      h,
      admin,
      "DELETE",
      `/api/v1/channels/${id}/members/${member.id}`,
    );
    await send(h, admin, "PATCH", `/api/v1/conversations/${id}/settings`, {
      isMuted: true,
    });
    await send(h, admin, "POST", `/api/v1/channels/${id}/archive`);
    await send(h, admin, "POST", `/api/v1/channels/${id}/restore`);
    expect(calls.map((c) => c.type)).toEqual([
      "member_removed",
      "settings_changed",
      "channel_archived",
      "channel_restored",
    ]);
    expect(await lines(id)).toEqual([]);
  });

  it("R16: a repeat and a request that changes nothing", async () => {
    const id = await channel("none-repeat");
    await send(h, admin, "POST", `/api/v1/channels/${id}/join`);
    await send(h, member, "POST", `/api/v1/channels/${id}/leave`);
    await send(h, admin, "POST", `/api/v1/channels/${id}/members`, {
      userIds: [admin.id],
    });
    await send(h, admin, "PATCH", `/api/v1/channels/${id}`, { topic: null });
    expect(calls).toEqual([]);
    expect(await lines(id)).toEqual([]);
  });

  it("R16: a rollback after the line leaves no line and no change", async () => {
    const id = await channel("none-rollback");
    failOn = "member_joined";
    const res = await send(h, member, "POST", `/api/v1/channels/${id}/join`);
    expect(res.statusCode).toBe(500);
    expect(await lines(id)).toEqual([]);
    expect(
      await h.sql`select 1 from conversation_members where conversation_id = ${id} and user_id = ${member.id}`,
    ).toHaveLength(0);
  });

  it.each([
    "member_status_changed",
    "activity_changed",
    "later_changed",
    "quiet_changed",
    "notification_preferences_changed",
    "an_unlisted_type",
  ])("R18: the line handler ignores %s", async (type) => {
    const record = createRecordChange([
      createSystemLineHandler({ getAccountsByIds }),
    ]);
    // A client with nothing in it: a handler that read or wrote would throw.
    await expect(
      record(
        {} as DbClient,
        {
          type,
          actorId: admin.id,
          userIds: [admin.id],
          at: new Date(),
        } as unknown as Change,
      ),
    ).resolves.toBeUndefined();
  });
});

describe("history order and two connections (R16, R18)", () => {
  it("R16: the lines are in order of time", async () => {
    const id = await channel("line-order");
    h.clock.advance(1000);
    await send(h, member, "POST", `/api/v1/channels/${id}/join`);
    h.clock.advance(1000);
    await send(h, member, "POST", `/api/v1/channels/${id}/leave`);
    expect((await lines(id)).map((l) => l.system_type)).toEqual([
      "member_joined",
      "member_left",
    ]);
  });

  it("R18: a leave and a restore at the same moment finish without a deadlock", async () => {
    const id = await channel("line-race", { memberIds: [member.id] });
    await send(h, admin, "POST", `/api/v1/channels/${id}/archive`);
    const other_ = secondConnection(h);
    try {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      let held!: () => void;
      const heldP = new Promise<void>((r) => (held = r));
      const holder = other_.begin(async (tx) => {
        await tx`select 1 from conversations where id = ${id} for update`;
        held();
        await gate;
      });
      await heldP;
      const both = Promise.all([
        send(h, member, "POST", `/api/v1/channels/${id}/leave`),
        send(h, admin, "POST", `/api/v1/channels/${id}/restore`),
      ]);
      // Both wait on the conversation row before it is given back.
      await expect
        .poll(async () => {
          const [w] = await h.sql<{ n: number }[]>`
            select count(*)::int as n from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock'`;
          return w!.n;
        })
        .toBe(2);
      release();
      await holder;
      const results = await both;
      expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
      expect(h.logText()).not.toContain("40P01");
    } finally {
      await other_.end();
    }
  });
});
