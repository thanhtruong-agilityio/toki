import {
  EVENT_DATA_SCHEMAS,
  type EventKind,
  type MessageEntry,
} from "@toki/shared";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";
import {
  createRecordChange,
  readConversationForEvents,
  type Change,
  type ChangeHandler,
} from "../../src/modules/conversations/index.js";
import { listLastMessageTimes } from "../../src/modules/messages/index.js";
import {
  EVENT_ROWS,
  type EventChange,
} from "../../src/modules/realtime/conversation-events.js";
import { createConversationEventHandler } from "../../src/modules/realtime/index.js";
import {
  insertConversation,
  insertConversationMember,
  insertDirectConversation,
  insertUser,
  insertWorkspace,
} from "../test-rows.js";
import { setup } from "./helpers.js";

// The events of a change (TOKI-038 R20), one call of the handler at a time.
let t: Awaited<ReturnType<typeof setup>>;
let ws: string;
let lan: string;
let minh: string;
let sam: string;
let room: string;
let talk: string;
let group: string;
let reads = 0;
const at = new Date("2026-11-30T01:00:00.000Z");

const handler = createConversationEventHandler({
  readConversationForEvents: (tx, id, people) => {
    reads += 1;
    return readConversationForEvents(tx, id, people, { listLastMessageTimes });
  },
});

beforeAll(async () => {
  t = await setup();
  ws = await insertWorkspace(t.sql);
  [lan, minh, sam] = [
    await insertUser(t.sql, { workspace_id: ws }),
    await insertUser(t.sql, { workspace_id: ws }),
    await insertUser(t.sql, { workspace_id: ws }),
  ];
  room = await insertConversation(t.sql, {
    workspace_id: ws,
    created_by: lan,
    name: "design",
    topic: "Colours",
    description: "About colours",
  });
  for (const user_id of [lan, minh]) {
    await insertConversationMember(t.sql, {
      conversation_id: room,
      user_id,
      workspace_id: ws,
    });
  }
  talk = await insertDirectConversation(t.sql, {
    workspace_id: ws,
    user_ids: [lan, minh],
  });
  group = await insertDirectConversation(t.sql, {
    workspace_id: ws,
    user_ids: [lan, minh, sam],
  });
  await t.sql`update conversation_members set is_starred = true
    where user_id = ${minh} and conversation_id = ${talk}`;
});
afterAll(async () => {
  await t?.close();
});

const line = (conversationId: string): MessageEntry => ({
  id: "0190f6a0-0000-7000-8000-0000000000b1",
  conversationId,
  kind: "system",
  authorId: lan,
  parentId: null,
  text: null,
  system: { type: "member_joined", userIds: [minh] },
  createdAt: at.toISOString(),
  editedAt: null,
  deletedAt: null,
});

const change = (
  type: string,
  over: Partial<Extract<EventChange, { conversationId: string }>> = {},
) => ({
  type,
  actorId: lan,
  conversationId: room,
  userIds: [] as string[],
  at,
  ...over,
});

type Written = {
  kind: string;
  scope: string;
  conversationId: string | null;
  userId: string | null;
  data: Record<string, unknown>;
};

// Runs the handler in a transaction of its own and gives the events it wrote,
// each parsed with the schema of its kind.
async function written(given: EventChange): Promise<Written[]> {
  const before = await lastNumber();
  await t.db.transaction((tx) => handler(tx, given));
  const rows = await t.sql<
    {
      number: string;
      scope: string;
      conversation_id: string | null;
      user_id: string | null;
      type: string;
      payload: Record<string, unknown>;
      created_at: Date;
      workspace_id: string;
    }[]
  >`select * from events where workspace_id = ${ws} and number > ${before} order by number`;
  rows.forEach((row, index) => {
    expect(Number(row.number)).toBe(before + index + 1);
    expect(row.created_at).toEqual(at);
    const schema = EVENT_DATA_SCHEMAS[row.type as EventKind];
    if (schema) expect(schema.parse(row.payload)).toEqual(row.payload);
  });
  return rows.map((row) => ({
    kind: row.type,
    scope: row.scope,
    conversationId: row.conversation_id,
    userId: row.user_id,
    data: row.payload,
  }));
}
const lastNumber = async () => {
  const [row] = await t.sql<{ last_number: string }[]>`
    select last_number from event_counters where workspace_id = ${ws}`;
  return row ? Number(row.last_number) : 0;
};

const channelEntry = () => ({
  id: room,
  kind: "channel",
  name: "design",
  topic: "Colours",
  isPrivate: false,
  isGeneral: false,
  memberIds: null,
});
const inRoom = (kind: string, data: object): Written => ({
  kind,
  scope: "conversation",
  conversationId: room,
  userId: null,
  data: data as Record<string, unknown>,
});
const toPerson = (userId: string, kind: string, data: object): Written => ({
  kind,
  scope: "user",
  conversationId: null,
  userId,
  data: data as Record<string, unknown>,
});
const lineEvent = () => inRoom("message.created", { message: line(room) });

describe("the events of a channel change (R20)", () => {
  it("R20: a new channel, with its first members and its line", async () => {
    expect(
      await written(
        change("channel_created", {
          userIds: [lan, minh],
          message: line(room),
        }),
      ),
    ).toEqual([
      inRoom("conversation.created", {
        conversation: channelEntry(),
        userIds: [lan, minh],
      }),
      lineEvent(),
    ]);
  });

  it("R20: a person who joined, with the line", async () => {
    expect(
      await written(
        change("member_joined", { userIds: [minh], message: line(room) }),
      ),
    ).toEqual([
      inRoom("member.joined", { userId: minh, conversation: channelEntry() }),
      lineEvent(),
    ]);
  });

  it("R20: people who were added, with who added them and the line", async () => {
    expect(
      await written(
        change("members_added", { userIds: [minh, sam], message: line(room) }),
      ),
    ).toEqual([
      inRoom("members.added", {
        userIds: [minh, sam],
        addedBy: lan,
        conversation: channelEntry(),
      }),
      lineEvent(),
    ]);
  });

  it("R20: a person who left: the channel, then the person, then the line", async () => {
    expect(
      await written(
        change("member_left", { userIds: [lan], message: line(room) }),
      ),
    ).toEqual([
      inRoom("member.left", { userId: lan }),
      toPerson(lan, "conversation.left", {
        conversationId: room,
        reason: "left",
      }),
      lineEvent(),
    ]);
  });

  it("R20: a removed person: the channel with who removed, then the person, and no line", async () => {
    expect(
      await written(change("member_removed", { userIds: [minh] })),
    ).toEqual([
      inRoom("member.removed", { userId: minh, removedBy: lan }),
      toPerson(minh, "conversation.left", {
        conversationId: room,
        reason: "removed",
      }),
    ]);
  });

  it("R20: a topic edit tells the topic only, then the line", async () => {
    expect(
      await written(
        change("details_changed", { fields: ["topic"], message: line(room) }),
      ),
    ).toEqual([
      inRoom("conversation.updated", { topic: "Colours" }),
      lineEvent(),
    ]);
  });

  it("R20: a description edit tells the description only", async () => {
    expect(
      await written(change("details_changed", { fields: ["description"] })),
    ).toEqual([
      inRoom("conversation.updated", { description: "About colours" }),
    ]);
  });

  it("R20: an edit that names no field tells both", async () => {
    expect(await written(change("details_changed"))).toEqual([
      inRoom("conversation.updated", {
        topic: "Colours",
        description: "About colours",
      }),
    ]);
  });

  it("R20: an archive and a restore", async () => {
    expect(await written(change("channel_archived"))).toEqual([
      inRoom("conversation.archived", {}),
    ]);
    expect(await written(change("channel_restored"))).toEqual([
      inRoom("conversation.restored", { conversation: channelEntry() }),
    ]);
  });

  it("R20: a change of settings goes to the person with the values that apply", async () => {
    expect(
      await written(change("settings_changed", { userIds: [lan] })),
    ).toEqual([
      toPerson(lan, "settings.changed", {
        conversationId: room,
        notificationLevel: "mentions",
        isMuted: false,
        isStarred: false,
      }),
    ]);
  });
});

describe("the events of a message and a direct conversation (R20)", () => {
  it("R20: a sent message is one event", async () => {
    expect(
      await written(change("message_created", { message: line(room) })),
    ).toEqual([lineEvent()]);
  });

  it("R20: the first message of a DM reveals it to each of the two with their own settings", async () => {
    const events = await written(
      change("direct_conversation_appeared", {
        conversationId: talk,
        userIds: [lan, minh],
      }),
    );
    expect(events.map((e) => [e.kind, e.scope, e.userId])).toEqual([
      ["conversation.appeared", "user", lan],
      ["conversation.appeared", "user", minh],
    ]);
    expect(events[0]!.data).toMatchObject({
      conversation: { id: talk, kind: "dm", isStarred: false },
    });
    expect(events[1]!.data).toMatchObject({
      conversation: {
        id: talk,
        notificationLevel: "all",
        isMuted: false,
        isStarred: true,
        memberIds: [lan, minh].sort(),
        lastMessageAt: null,
      },
    });
  });

  it("R20: a new group appears to each of its people", async () => {
    const events = await written(
      change("direct_conversation_opened", {
        conversationId: group,
        userIds: [lan, minh, sam],
      }),
    );
    expect(events.map((e) => [e.kind, e.userId])).toEqual([
      ["conversation.appeared", lan],
      ["conversation.appeared", minh],
      ["conversation.appeared", sam],
    ]);
  });
});

describe("what writes nothing (R20)", () => {
  it.each([
    [
      "a change of a person",
      { type: "member_status_changed", actorId: "x", userIds: ["x"], at },
    ],
    ["a type with no row", change("something_else")],
  ])("R20: %s writes no event and reads nothing", async (_label, given) => {
    const before = reads;
    expect(await written(given as EventChange)).toEqual([]);
    expect(reads).toBe(before);
  });

  it("R20: a transaction that rolls back leaves no event and the counter unmoved", async () => {
    const before = await lastNumber();
    await expect(
      t.db.transaction(async (tx) => {
        await handler(tx, change("channel_archived"));
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");
    expect(await lastNumber()).toBe(before);
    const [row] = await t.sql<{ n: number }[]>`
      select count(*)::int as n from events where number > ${before}`;
    expect(row!.n).toBe(0);
  });

  it("R20: a failure of the read reaches the caller", async () => {
    await expect(
      t.db.transaction((tx) =>
        handler(
          tx,
          change("channel_archived", {
            conversationId: "0190f6a0-0000-7000-8000-0000000000aa",
          }),
        ),
      ),
    ).rejects.toThrow();
  });
});

describe("a row of a later ticket (R20)", () => {
  it("R20: a new row writes its event", async () => {
    EVENT_ROWS.made_up = (given) => [
      {
        kind: "made.up",
        scope: "conversation",
        data: { by: given.actorId },
      },
    ];
    try {
      expect(await written(change("made_up"))).toEqual([
        inRoom("made.up", { by: lan }),
      ]);
    } finally {
      delete EVENT_ROWS.made_up;
    }
  });

  it("R20: the handler is a handler of the list, and an extra field of a change compiles", () => {
    expectTypeOf(handler).toExtend<ChangeHandler>();
    expectTypeOf<Change>().toExtend<EventChange>();
    expectTypeOf<
      Extract<EventChange, { conversationId: string }> & { thread: string }
    >().toExtend<EventChange>();
    expect(createRecordChange([handler])).toBeTypeOf("function");
  });
});
