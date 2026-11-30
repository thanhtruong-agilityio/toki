import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listConversationIdsOfUser } from "../../src/modules/conversations/index.js";
import { listLastMessageTimes } from "../../src/modules/messages/index.js";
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
import { until } from "./gateway-harness.js";
import { listenOn, openClient, type Client } from "./ws-client.js";

// The twelve channel routes and a direct message, with open connections
// (TOKI-038 R9, R15, R16).
let h: Harness;
let url: string;
let lan: Person; // an Admin who makes the channels, with two tabs
let minh: Person; // a Member, with two tabs
let sam: Person; // an Admin who is in none of the private ones
let kai: Person; // a Member in another conversation
const tabs: { who: Person; client: Client }[] = [];

beforeAll(async () => {
  h = await createHarness();
  url = await listenOn(h);
  lan = await person(h, "lan", "admin");
  minh = await person(h, "minh");
  sam = await person(h, "sam", "admin");
  kai = await person(h, "kai");
  const other = newChannelId();
  await send(h, sam, "POST", "/api/v1/channels", {
    id: other,
    name: "elsewhere",
    memberIds: [kai.id],
  });
  for (const who of [lan, lan, minh, minh, sam, kai]) {
    const session = await makeSession(h, who.id);
    const client = await openClient(url, bearer(session.secret));
    await client.ready();
    tabs.push({ who, client });
  }
});
afterAll(async () => {
  for (const { client } of tabs) client.close();
  await h?.close();
});

const clientsOf = (who: Person) =>
  tabs.filter((t) => t.who === who).map((t) => t.client);

// The drain is done and every frame sent before this one has arrived.
let markers = 0;
async function settle() {
  await h.app.gateway!.signal(h.workspaceId);
  const kind = `test.marker${(markers += 1)}`;
  h.app.gateway!.publishLive({ workspace: true }, kind, {});
  for (const { client } of tabs) {
    await until(() =>
      client.frames.some((f) => f.type === "live" && f.kind === kind),
    );
  }
}

// Every connected map is what the database says now (R9).
async function mapsMatch(step: string) {
  for (const who of [lan, minh, sam, kai]) {
    const read = await listConversationIdsOfUser(h.db, who.id, {
      listLastMessageTimes,
    });
    expect(
      h.app.gateway!.registry.mapOf(who.id).sort(),
      `${step}: ${who.email}`,
    ).toEqual(read.sort());
  }
}

type Method = Parameters<typeof send>[2];
async function route(
  who: Person,
  method: Method,
  path: string,
  body?: unknown,
) {
  const res = await send(h, who, method, `/api/v1/${path}`, body);
  expect(res.statusCode, `${method} ${path}: ${res.body}`).toBeLessThan(300);
  await settle();
  await mapsMatch(`${method} ${path}`);
  return res;
}

const kindsOf = (client: Client, from: number) =>
  client
    .events()
    .slice(from)
    .map((e) => e.kind);

describe("a scenario of the channel routes (R9, R15, R16)", () => {
  const secret = newChannelId();
  const open = newChannelId();
  let directId = "";

  it("R9: every connected map follows each route", async () => {
    await route(lan, "POST", "channels", {
      id: secret,
      name: "secret-plans",
      isPrivate: true,
      topic: "hidden-topic",
    });
    await route(lan, "GET", "channels");
    await route(lan, "GET", `channels/${secret}`);
    await route(lan, "GET", `channels/${secret}/members`);
    await route(lan, "PATCH", `channels/${secret}`, {
      topic: "quiet-topic",
      description: "silent-description",
    });
    await route(lan, "POST", `channels/${secret}/members`, {
      userIds: [minh.id],
    });
    const before = clientsOf(lan)[0]!.events().length;
    await route(minh, "PATCH", `conversations/${secret}/settings`, {
      isStarred: true,
    });
    // The person's own settings: both tabs, and nobody else (R16).
    for (const tab of clientsOf(minh)) {
      expect(tab.events().at(-1)!.kind).toBe("settings.changed");
    }
    expect(kindsOf(clientsOf(lan)[0]!, before)).toEqual([]);
    await route(lan, "DELETE", `channels/${secret}/members/${minh.id}`);
    await route(lan, "POST", "channels", { id: open, name: "open-room" });
    await route(minh, "POST", `channels/${open}/join`, {});
    await route(minh, "POST", `channels/${open}/leave`, {});
    await route(lan, "POST", `channels/${secret}/archive`, {});
    await route(lan, "POST", `channels/${secret}/restore`, {});
    // Opening a DM writes no event (R20): the opener's map takes it with the
    // first message, so the maps are compared after that.
    const res = await send(h, lan, "POST", "/api/v1/direct-conversations", {
      userIds: [minh.id],
    });
    expect(res.statusCode).toBe(201);
    directId = (jsonOf(res).conversation as { id: string }).id;
    expect((await post(h, lan, directId)).statusCode).toBe(201);
    await settle();
    await mapsMatch("the first message");
  }, 60_000);

  it("R15: each connection receives an event once, in order", () => {
    for (const { client } of tabs) {
      const numbers = client.events().map((e) => e.number);
      expect(numbers).toEqual([...new Set(numbers)].sort((a, b) => a - b));
    }
    const [one, two] = clientsOf(minh);
    expect(one!.events()).toEqual(two!.events());
    expect(one!.events().length).toBeGreaterThan(0);
  });

  it("R15: a person added hears from the adding on, and a person removed nothing after", () => {
    const heard = clientsOf(minh)[0]!
      .events()
      .filter(
        (e) => e.conversationId === secret || e.data.conversationId === secret,
      )
      .map((e) => e.kind);
    expect(heard).toEqual([
      "members.added",
      "message.created",
      "settings.changed",
      "conversation.left",
    ]);
  });

  it("R15: the other person of a DM receives its reveal and its message", () => {
    const kinds = clientsOf(minh)[0]!
      .events()
      .slice(-2)
      .map((e) => e.kind);
    expect(kinds).toEqual(["conversation.appeared", "message.created"]);
  });

  it("R20: the other tab of the opener receives the reveal and the message", () => {
    expect(
      clientsOf(lan)[1]!
        .events()
        .slice(-2)
        .map((e) => e.kind),
    ).toEqual(["conversation.appeared", "message.created"]);
  });

  it("R15: an outsider, an Admin included, holds nothing of what is not theirs", () => {
    for (const outsider of [sam, kai]) {
      const text = JSON.stringify(clientsOf(outsider)[0]!.frames);
      for (const word of [
        secret,
        "secret-plans",
        "hidden-topic",
        "quiet-topic",
        "silent-description",
        open,
        "open-room",
        directId,
      ]) {
        expect(text).not.toContain(word);
      }
    }
  });
});
