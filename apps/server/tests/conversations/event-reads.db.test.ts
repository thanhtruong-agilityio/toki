import { EventConversationSchema } from "@toki/shared";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  listConversationIdsOfUser,
  readConversationForEvents,
} from "../../src/modules/conversations/index.js";
import { listLastMessageTimes } from "../../src/modules/messages/index.js";
import { createMigratedDb } from "../migrated-db.js";
import {
  insertConversation,
  insertConversationMember,
  insertDirectConversation,
  insertMessage,
  insertUser,
  insertWorkspace,
} from "../test-rows.js";

// The two reads of this module that the gateway and its event handler use
// (TOKI-038 R8, R20).
let t: Awaited<ReturnType<typeof createMigratedDb>>;
let ws: string;
let counted: postgres.Sql;
const statements: string[] = [];
const deps = { listLastMessageTimes };

beforeAll(async () => {
  t = await createMigratedDb();
  ws = await insertWorkspace(t.sql);
  counted = postgres(t.url, {
    max: 1,
    onnotice: () => {},
    debug: (_connection, query) => statements.push(query),
  });
  // The first query of a connection also reads the types of the database.
  await counted`select 1`;
});
afterAll(async () => {
  await counted?.end();
  await t?.close();
});

const user = () => insertUser(t.sql, { workspace_id: ws });
const channel = async (
  creator: string,
  members: string[],
  values: Record<string, unknown> = {},
) => {
  const id = await insertConversation(t.sql, {
    workspace_id: ws,
    created_by: creator,
    ...values,
  });
  for (const user_id of members) {
    await insertConversationMember(t.sql, {
      conversation_id: id,
      user_id,
      workspace_id: ws,
    });
  }
  return id;
};
const direct = (userIds: string[]) =>
  insertDirectConversation(t.sql, { workspace_id: ws, user_ids: userIds });
const write = (conversation_id: string, author_id: string, at: string) =>
  insertMessage(t.sql, {
    workspace_id: ws,
    conversation_id,
    author_id,
    created_at: new Date(at),
  });

describe("listConversationIdsOfUser (R8)", () => {
  it("R8: holds the conversations of a member row, an archived one included, and no unstarted DM of another", async () => {
    const [lan, minh, sam] = [await user(), await user(), await user()];
    const open = await channel(minh, [minh, lan]);
    const closed = await channel(minh, [lan], { is_private: true });
    const archived = await channel(minh, [lan], {
      archived_at: new Date("2026-02-01T00:00:00Z"),
    });
    const mine = await direct([lan, minh]);
    const theirs = await direct([sam, lan]);
    await channel(minh, [minh]);
    await channel(minh, [minh], { is_private: true });
    const read = async () =>
      (await listConversationIdsOfUser(t.db, lan, deps)).sort();
    expect(await read()).toEqual([open, closed, archived, mine].sort());

    await write(theirs, sam, "2026-03-01T00:00:00Z");
    expect(await read()).toEqual([open, closed, archived, mine, theirs].sort());
  });

  it("R8: holds nothing for a person in no conversation", async () => {
    expect(await listConversationIdsOfUser(t.db, await user(), deps)).toEqual(
      [],
    );
  });
});

describe("readConversationForEvents (R20)", () => {
  it("R20: gives a channel without the settings, with its description, members and workspace", async () => {
    const [lan, minh] = [await user(), await user()];
    const id = await channel(lan, [lan, minh], {
      name: "design",
      topic: "Colours",
      description: "About colours",
    });
    const read = await readConversationForEvents(t.db, id, [], deps);
    expect(read.workspaceId).toBe(ws);
    expect(read.description).toBe("About colours");
    expect(read.memberIds.sort()).toEqual([lan, minh].sort());
    expect(read.own.size).toBe(0);
    expect(read.entry).toEqual({
      id,
      kind: "channel",
      name: "design",
      topic: "Colours",
      isPrivate: false,
      isGeneral: false,
      memberIds: null,
    });
    expect(EventConversationSchema.parse(read.entry)).toEqual(read.entry);
  });

  it("R20: gives a group the people of its key and the time of its newest message", async () => {
    const [lan, minh, sam] = [await user(), await user(), await user()];
    const id = await direct([lan, minh, sam]);
    await write(id, lan, "2026-03-01T00:00:00Z");
    await write(id, minh, "2026-03-02T00:00:00Z");
    const read = await readConversationForEvents(t.db, id, [], deps);
    expect(read.entry).toEqual({
      id,
      kind: "group_dm",
      name: null,
      topic: null,
      isPrivate: true,
      isGeneral: false,
      memberIds: [lan, minh, sam].sort(),
      lastMessageAt: "2026-03-02T00:00:00.000Z",
    });
    expect(EventConversationSchema.parse(read.entry)).toEqual(read.entry);
    const empty = await direct([lan, sam]);
    expect(
      (await readConversationForEvents(t.db, empty, [], deps)).entry,
    ).toMatchObject({ kind: "dm", lastMessageAt: null });
  });

  it("R20: gives each asked person the settings that apply to them", async () => {
    const [lan, minh] = [await user(), await user()];
    const room = await channel(lan, [lan, minh]);
    const talk = await direct([lan, minh]);
    await t.sql`update conversation_members
      set notification_level = 'none', is_muted = true, is_starred = true
      where user_id = ${minh} and conversation_id = ${room}`;
    const read = await readConversationForEvents(t.db, room, [lan, minh], deps);
    expect(read.own.get(lan)).toEqual({
      notificationLevel: "mentions",
      isMuted: false,
      isStarred: false,
    });
    expect(read.own.get(minh)).toEqual({
      notificationLevel: "none",
      isMuted: true,
      isStarred: true,
    });
    const dm = await readConversationForEvents(t.db, talk, [lan], deps);
    expect([...dm.own.keys()]).toEqual([lan]);
    expect(dm.own.get(lan)!.notificationLevel).toBe("all");
  });

  it("R20: runs two statements for a channel and three for a DM, whatever the number of people", async () => {
    const people: string[] = [];
    for (let i = 0; i < 8; i += 1) people.push(await user());
    const room = await channel(people[0]!, people);
    const group = await direct(people);
    const db = drizzle(counted);
    const count = async (id: string, ids: string[]) => {
      const before = statements.length;
      await readConversationForEvents(db, id, ids, deps);
      return statements.length - before;
    };
    expect(await count(room, people.slice(0, 1))).toBe(2);
    expect(await count(room, people)).toBe(2);
    expect(await count(group, people.slice(0, 1))).toBe(3);
    expect(await count(group, people)).toBe(3);
  });

  it("R20: throws for a conversation that does not exist", async () => {
    await expect(
      readConversationForEvents(
        t.db,
        "0190f6a0-0000-7000-8000-0000000000aa",
        [],
        deps,
      ),
    ).rejects.toThrow();
  });
});
