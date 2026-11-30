import { EVENT_DATA_SCHEMAS, type EventKind } from "@toki/shared";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGeneralChannel } from "../../src/modules/conversations/index.js";
import {
  jsonOf,
  newChannelId,
  person,
  send,
  type Person,
} from "../conversations/channel-helpers.js";
import { accept, makeInvitation, type Admin } from "../members/join-support.js";
import { createMemberHarness, type MemberHarness } from "../members/setup.js";
import { makeDirect, post } from "../messages/helpers.js";

// The events that the routes write, with the real list of handlers of the app
// (TOKI-038 R20).
let h: MemberHarness;
let lan: Admin;
let ana: Person;
let ben: Person;
let cuc: Person;
let general: string;

beforeAll(async () => {
  h = await createMemberHarness();
  lan = await h.admin("lan-events@example.com");
  ana = await person(h, "ana", "admin");
  ben = await person(h, "ben");
  cuc = await person(h, "cuc");
  general = await createGeneralChannel(h.db, {
    workspaceId: h.workspaceId,
    createdBy: lan.id,
    createdAt: new Date(h.clock.now()),
  });
});
afterAll(async () => {
  await h?.close();
});

type Written = {
  number: number;
  kind: string;
  userId: string | null;
  conversationId: string | null;
  data: Record<string, unknown>;
};

// Runs `act` and gives the events it left, each parsed with the schema of its
// kind, with numbers that follow each other.
async function events(act: () => Promise<{ statusCode: number }>) {
  const [before] = await h.sql<{ n: number }[]>`
    select coalesce(max(number), 0)::int as n from events`;
  const res = await act();
  expect(res.statusCode).toBeLessThan(300);
  const rows = await h.sql<
    {
      number: string;
      type: string;
      user_id: string | null;
      conversation_id: string | null;
      payload: Record<string, unknown>;
    }[]
  >`select * from events where number > ${before!.n} order by number`;
  return rows.map((row, index): Written => {
    expect(Number(row.number)).toBe(before!.n + index + 1);
    const schema = EVENT_DATA_SCHEMAS[row.type as EventKind];
    expect(schema.parse(row.payload)).toEqual(row.payload);
    return {
      number: Number(row.number),
      kind: row.type,
      userId: row.user_id,
      conversationId: row.conversation_id,
      data: row.payload,
    };
  });
}
const kinds = (list: Written[]) => list.map((e) => e.kind);

async function channel(
  who: Person,
  memberIds: string[] = [],
  isPrivate = false,
) {
  const id = newChannelId();
  const res = await send(h, who, "POST", "/api/v1/channels", {
    id,
    name: `c-${id.slice(-12)}`,
    isPrivate,
    memberIds,
  });
  expect(res.statusCode).toBe(201);
  return id;
}
const call = (who: Person, path: string, body?: unknown) => () =>
  send(h, who, "POST", `/api/v1/channels/${path}`, body ?? {});
const edit = (who: Person, id: string, body: unknown) => () =>
  send(h, who, "PATCH", `/api/v1/channels/${id}`, body);

describe("the events of the channel routes (R20)", () => {
  it("R20: a new channel: the channel with its people, then its line", async () => {
    const id = newChannelId();
    const list = await events(() =>
      send(h, ana, "POST", "/api/v1/channels", {
        id,
        name: "events-new",
        memberIds: [ben.id],
      }),
    );
    expect(kinds(list)).toEqual(["conversation.created", "message.created"]);
    expect(list[0]!.data).toMatchObject({
      userIds: [ana.id, ben.id],
      conversation: { id, name: "events-new" },
    });
  });

  it("R20: join, add and remove", async () => {
    const id = await channel(ana);
    expect(kinds(await events(call(ben, `${id}/join`)))).toEqual([
      "member.joined",
      "message.created",
    ]);
    expect(
      kinds(await events(call(ana, `${id}/members`, { userIds: [cuc.id] }))),
    ).toEqual(["members.added", "message.created"]);
    const removed = await events(() =>
      send(h, ana, "DELETE", `/api/v1/channels/${id}/members/${cuc.id}`),
    );
    expect(kinds(removed)).toEqual(["member.removed", "conversation.left"]);
    expect(removed[1]!.userId).toBe(cuc.id);
  });

  it("R20: a repeat writes nothing", async () => {
    const id = await channel(ana, [ben.id]);
    expect(await events(call(ben, `${id}/join`))).toEqual([]);
    expect(
      await events(call(ana, `${id}/members`, { userIds: [ben.id] })),
    ).toEqual([]);
  });

  it("R20: the leave that empties a private channel", async () => {
    const id = await channel(ana, [], true);
    expect(kinds(await events(call(ana, `${id}/leave`)))).toEqual([
      "member.left",
      "conversation.left",
      "message.created",
      "conversation.archived",
    ]);
  });

  it("R20: a restore by an Admin who is not a member", async () => {
    const id = await channel(ana);
    expect((await call(ana, `${id}/archive`)()).statusCode).toBe(200);
    const list = await events(call(lan, `${id}/restore`));
    expect(kinds(list)).toEqual([
      "conversation.restored",
      "member.joined",
      "message.created",
    ]);
  });

  it("R20: a restore writes no member row after the counter lock", async () => {
    const id = await channel(ana);
    expect((await call(ana, `${id}/archive`)()).statusCode).toBe(200);
    const before = h.statements.length;
    expect((await call(lan, `${id}/restore`)()).statusCode).toBe(200);
    const run = h.statements.slice(before);
    const locked = run.findIndex((q) =>
      /insert into "event_counters"/i.test(q),
    );
    expect(locked).toBeGreaterThanOrEqual(0);
    expect(
      run
        .slice(locked)
        .filter((q) => /insert into "conversation_members"/i.test(q)),
    ).toEqual([]);
  });

  it("R20: a topic edit, a description edit and both", async () => {
    const id = await channel(ana);
    const topic = await events(edit(ana, id, { topic: "New topic" }));
    expect(kinds(topic)).toEqual(["conversation.updated", "message.created"]);
    expect(topic[0]!.data).toEqual({ topic: "New topic" });
    const description = await events(
      edit(ana, id, { description: "New words" }),
    );
    expect(kinds(description)).toEqual(["conversation.updated"]);
    expect(description[0]!.data).toEqual({ description: "New words" });
    const both = await events(
      edit(ana, id, { topic: "Other", description: "Other words" }),
    );
    expect(both[0]!.data).toEqual({
      topic: "Other",
      description: "Other words",
    });
  });

  it("R20: a change of settings goes to the person", async () => {
    const id = await channel(ana, [ben.id]);
    const list = await events(() =>
      send(h, ben, "PATCH", `/api/v1/conversations/${id}/settings`, {
        isStarred: true,
      }),
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      kind: "settings.changed",
      userId: ben.id,
      data: { conversationId: id, isStarred: true },
    });
  });

  it("R20: accepting an invitation to #general", async () => {
    const made = await makeInvitation(h, lan, "new-events@example.com");
    const list = await events(() => accept(h, made.token, made.code));
    expect(kinds(list)).toEqual(["member.joined", "message.created"]);
    expect(list[0]!.conversationId).toBe(general);
  });

  it("R20: each line is written once", async () => {
    const [row] = await h.sql<{ lines: number; events: number }[]>`
      select
        (select count(*)::int from messages where kind = 'system') as lines,
        (select count(*)::int from events
          where type = 'message.created'
            and payload -> 'message' ->> 'kind' = 'system') as events`;
    expect(row!.lines).toBeGreaterThan(0);
    expect(row!.events).toBe(row!.lines);
  });
});

describe("the events of direct conversations (R20)", () => {
  const open = (who: Person, userIds: string[]) => () =>
    send(h, who, "POST", "/api/v1/direct-conversations", { userIds });

  it("R20: opening a DM writes nothing", async () => {
    expect(await events(open(ana, [ben.id]))).toEqual([]);
  });

  it("R20: a new group appears to each member, and an existing one to nobody", async () => {
    const list = await events(open(ana, [ben.id, cuc.id]));
    expect(kinds(list)).toEqual(Array(3).fill("conversation.appeared"));
    expect(list.map((e) => e.userId).sort()).toEqual(
      [ana.id, ben.id, cuc.id].sort(),
    );
    expect(list[0]!.data).toMatchObject({
      conversation: { kind: "group_dm", lastMessageAt: null },
    });
    expect(await events(open(ben, [ana.id, cuc.id]))).toEqual([]);
  });

  it("R20: the first message of a DM reveals it, then tells the message", async () => {
    const id = await makeDirect(h, [cuc, ben]);
    const list = await events(() => post(h, cuc, id));
    expect(kinds(list)).toEqual([
      "conversation.appeared",
      "conversation.appeared",
      "message.created",
    ]);
    expect(list.slice(0, 2).map((e) => e.userId)).toEqual([cuc.id, ben.id]);
    expect(kinds(await events(() => post(h, ben, id)))).toEqual([
      "message.created",
    ]);
  });
});

describe("a write of an event that fails (R20)", () => {
  beforeAll(async () => {
    await h.sql.unsafe(`
      create function refuse_events() returns trigger language plpgsql as
      $$ begin raise exception 'no event today'; end $$;
      create trigger refuse_events before insert on events
      for each row execute function refuse_events();
    `);
  });
  afterAll(async () => {
    await h.sql.unsafe("drop trigger refuse_events on events");
    await h.sql.unsafe("drop function refuse_events()");
  });

  const state = async () => ({
    topics: await h.sql`select id, topic from conversations order by id`,
    members:
      await h.sql`select * from conversation_members order by conversation_id, user_id`,
    messages: await h.sql`select id from messages order by id`,
    counter: await h.sql`select * from event_counters`,
  });

  // The request answers 500, changes nothing and logs none of `secret`.
  async function fails(
    act: () => Promise<{ statusCode: number }>,
    secret: string,
  ) {
    const before = await state();
    const logged = h.logText().length;
    expect((await act()).statusCode).toBe(500);
    expect(await state()).toEqual(before);
    const log = h.logText().slice(logged);
    expect(log.length).toBeGreaterThan(0);
    expect(log).not.toContain(secret);
  }

  it("R20: a channel change rolls back and logs no text", async () => {
    const [row] = await h.sql<{ conversation_id: string }[]>`
      select conversation_id from conversation_members
      where user_id = ${ana.id} limit 1`;
    await fails(
      edit(ana, row!.conversation_id, { topic: "Secret topic words" }),
      "Secret topic words",
    );
  });

  it("R20: a send rolls back and logs no text", async () => {
    const id = await makeDirect(h, [ana, cuc]);
    await fails(
      () => post(h, ana, id, { id: uuidv7(), text: "Secret message words" }),
      "Secret message words",
    );
  });

  it("R20: a change of settings rolls back", async () => {
    const [row] = await h.sql<{ conversation_id: string }[]>`
      select conversation_id from conversation_members
      where user_id = ${ben.id} and is_muted = false limit 1`;
    await fails(
      () =>
        send(
          h,
          ben,
          "PATCH",
          `/api/v1/conversations/${row!.conversation_id}/settings`,
          { isMuted: true },
        ),
      "isMuted",
    );
  });

  it("R20: an accept rolls back and logs no address", async () => {
    const made = await makeInvitation(h, lan, "refused@example.com");
    await fails(() => accept(h, made.token, made.code), "refused@example.com");
    expect(
      await h.sql`select 1 from users where email = ${made.email}`,
    ).toHaveLength(0);
  });

  it("R20: a new group rolls back", async () => {
    const dot = await person(h, "dot");
    await fails(
      () =>
        send(h, dot, "POST", "/api/v1/direct-conversations", {
          userIds: [ana.id, ben.id],
        }),
      "dot@example.com",
    );
    expect(
      jsonOf(await send(h, dot, "GET", "/api/v1/bootstrap")).conversations,
    ).toEqual([]);
  });
});
