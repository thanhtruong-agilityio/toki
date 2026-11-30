// Who receives which missed event, the one snapshot, and the object of an event
// (TOKI-039 R2, R3, R4). The scenario is that of TOKI-038 R15.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { catchUpAnswerSchema, type EventObject } from "@toki/shared";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bearer, makeSession } from "../auth/session-fixtures.js";
import { createHarness, type Harness } from "../auth/test-harness.js";
import {
  jsonOf,
  newChannelId,
  person,
  send,
  type Person,
} from "../conversations/channel-helpers.js";
import { post } from "../messages/helpers.js";
import { insertConversation, insertConversationMember } from "../test-rows.js";
import { until } from "./gateway-harness.js";
import { listenOn, openClient, type Client } from "./ws-client.js";

let h: Harness;
let lan: Person; // an Admin who makes the channels
let minh: Person; // a Member who is added to the private one and removed
let ada: Person; // a Member who is added in the middle and stays
let sam: Person; // an Admin who is in none of the private ones
let kai: Person; // a Member in another conversation
let live: Client; // an open websocket of lan

const secret = newChannelId();
const open = newChannelId();
const other = newChannelId();
let directId = "";

type Method = Parameters<typeof send>[2];
async function route(
  who: Person,
  method: Method,
  path: string,
  body?: unknown,
) {
  const res = await send(h, who, method, `/api/v1/${path}`, body);
  expect(res.statusCode, `${method} ${path}: ${res.body}`).toBeLessThan(300);
  return res;
}

const say = async (who: Person, conversationId: string, text: string) => {
  const res = await post(h, who, conversationId, { id: uuidv7(), text });
  expect(res.statusCode, res.body).toBe(201);
};

async function missed(who: Person, query = "?after=0&limit=500") {
  const res = await send(h, who, "GET", `/api/v1/events${query}`);
  expect(res.statusCode, res.body).toBe(200);
  return { body: res.body, answer: catchUpAnswerSchema.parse(jsonOf(res)) };
}

const about = (events: EventObject[], conversationId: string) =>
  events.filter(
    (e) =>
      e.conversationId === conversationId ||
      e.data.conversationId === conversationId,
  );

beforeAll(async () => {
  h = await createHarness();
  const url = await listenOn(h);
  lan = await person(h, "lan", "admin");
  minh = await person(h, "minh");
  ada = await person(h, "ada");
  sam = await person(h, "sam", "admin");
  kai = await person(h, "kai");
  live = await openClient(url, bearer((await makeSession(h, lan.id)).secret));
  await live.ready();

  await route(sam, "POST", "channels", {
    id: other,
    name: "elsewhere",
    memberIds: [kai.id],
  });
  await route(lan, "POST", "channels", {
    id: secret,
    name: "secret-plans",
    isPrivate: true,
    topic: "hidden-topic",
  });
  await route(lan, "PATCH", `channels/${secret}`, {
    topic: "quiet-topic",
    description: "silent-description",
  });
  await say(lan, secret, "before-anyone-words");
  await route(lan, "POST", `channels/${secret}/members`, {
    userIds: [minh.id, ada.id],
  });
  await route(minh, "PATCH", `conversations/${secret}/settings`, {
    isStarred: true,
  });
  await route(lan, "DELETE", `channels/${secret}/members/${minh.id}`);
  await say(lan, secret, "after-removal-words");
  await route(lan, "POST", "channels", { id: open, name: "open-room" });
  await route(minh, "POST", `channels/${open}/join`, {});
  await route(minh, "POST", `channels/${open}/leave`, {});
  await route(lan, "POST", `channels/${secret}/archive`, {});
  await route(lan, "POST", `channels/${secret}/restore`, {});
  const direct = await route(lan, "POST", "direct-conversations", {
    userIds: [minh.id],
  });
  directId = (jsonOf(direct).conversation as { id: string }).id;
  await say(lan, directId, "direct-words");
}, 60_000);

afterAll(async () => {
  live?.close();
  await h?.close();
});

describe("the audience of the missed events (R4)", () => {
  it("R4: gives a member every event of their audience once, in number order", async () => {
    // What the person may hear, read without the code under test.
    const expected = await h.sql<{ number: string }[]>`
      select number from events
      where scope = 'workspace'
        or (scope = 'user' and user_id = ${lan.id})
        or (scope = 'conversation' and conversation_id in
          (select conversation_id from conversation_members where user_id = ${lan.id}))
      order by number`;
    const { answer } = await missed(lan);
    expect(answer.events.map((e) => e.number)).toEqual(
      expected.map((r) => Number(r.number)),
    );
    expect(answer.events.length).toBeGreaterThan(8);
  });

  it("R4: gives an outsider, an Admin included, nothing of what is not theirs", async () => {
    for (const outsider of [sam, kai]) {
      const { body, answer } = await missed(outsider);
      expect(answer.events.length).toBeGreaterThan(0);
      for (const word of [
        secret,
        "secret-plans",
        "hidden-topic",
        "quiet-topic",
        "silent-description",
        "before-anyone-words",
        "after-removal-words",
        open,
        "open-room",
        directId,
        "direct-words",
      ]) {
        expect(body).not.toContain(word);
      }
    }
  });

  it("R4: gives a person added in the middle the events from before the adding", async () => {
    const { body } = await missed(ada);
    expect(body).toContain("before-anyone-words");
    expect(body).toContain("after-removal-words");
  });

  it("R4: tells a removed person that they left and nothing else of the channel", async () => {
    const { body, answer } = await missed(minh);
    expect(about(answer.events, secret).map((e) => e.kind)).toEqual([
      "settings.changed",
      "conversation.left",
    ]);
    expect(body).not.toContain("after-removal-words");
    expect(answer.events.map((e) => e.kind)).not.toContain("member.removed");
  });

  it("R4: gives the other person of a DM its reveal and its first message", async () => {
    const { answer } = await missed(minh);
    expect(about(answer.events, directId).map((e) => e.kind)).toEqual(
      expect.arrayContaining(["message.created"]),
    );
    const kinds = answer.events.slice(-2).map((e) => e.kind);
    expect(kinds).toEqual(["conversation.appeared", "message.created"]);
  });
});

describe("one object for a live and a missed event (R2)", () => {
  it("R2: answers with the event of the frame the websocket sent", async () => {
    const { answer } = await missed(lan);
    const last = answer.events.at(-1)!;
    await until(() => live.events().some((e) => e.number === last.number));
    expect(live.events().length).toBeGreaterThan(5);
    for (const frame of live.events()) {
      expect(answer.events.find((e) => e.number === frame.number)).toEqual(
        frame,
      );
    }
  });
});

describe("one snapshot and a fixed number of statements (R3)", () => {
  const BEGIN = /^begin isolation level repeatable read read only$/i;

  async function statementsOf(who: Person) {
    const from = h.statementLog.length;
    await missed(who);
    const all = h.statementLog.slice(from);
    const begin = all.findIndex((s) => BEGIN.test(s.query));
    expect(begin).toBeGreaterThanOrEqual(0);
    const mine = all
      .slice(begin)
      .filter((s) => s.connection === all[begin]!.connection);
    const end = mine.findIndex((s) => /^commit$/i.test(s.query));
    expect(end).toBeGreaterThan(0);
    return mine.slice(0, end + 1).map((s) => s.query.toLowerCase());
  }

  it("R3: runs the same eight statements for little and for much", async () => {
    const little = await statementsOf(kai);
    for (let i = 0; i < 30; i += 1) {
      const id = await insertConversation(h.sql, {
        workspace_id: h.workspaceId,
        created_by: kai.id,
        name: `many-${i}`,
      });
      await insertConversationMember(h.sql, {
        conversation_id: id,
        user_id: kai.id,
        workspace_id: h.workspaceId,
      });
    }
    for (let i = 0; i < 40; i += 1) await say(kai, other, `more ${i}`);
    const much = await statementsOf(kai);
    expect(little).toHaveLength(8);
    expect(much).toHaveLength(8);
    expect(much.at(-1)).toBe("commit");
  }, 60_000);

  it("R3: reads the log only for the oldest number and the page", async () => {
    const statements = await statementsOf(lan);
    const ofEvents = statements.filter((q) => q.includes('from "events"'));
    expect(ofEvents).toHaveLength(2);
    expect(ofEvents[0]).toContain("min(");
    expect(ofEvents[1]).toMatch(/order by "events"\."number"/);
    expect(
      statements.filter((q) => q.includes('from "event_counters"')),
    ).toHaveLength(1);
  });

  it("R3: has no read of the log of its own", () => {
    const pattern = /from\s+["']?events["']?\b/i;
    expect("select * from events").toMatch(pattern);
    for (const file of ["missed-events.ts", "events-route.ts"]) {
      const path = fileURLToPath(
        new URL(`../../src/modules/realtime/${file}`, import.meta.url),
      );
      expect(readFileSync(path, "utf8")).not.toMatch(pattern);
    }
  });
});
