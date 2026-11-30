import { BootstrapResponse, OpenDirectResponseSchema } from "@toki/shared";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import { hideUnstartedDirects } from "../../src/modules/conversations/summaries.js";
import { makeChannel, post } from "../messages/helpers.js";
import { insertMessage } from "../test-rows.js";
import { jsonOf, person, send, type Person } from "./channel-helpers.js";

// A new direct message stays out of the other person's list until its first
// message (TOKI-037 R19).
let h: Harness;
let n = 0;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h?.close();
});

const fresh = () => person(h, `hidden-${(n += 1)}`);

async function open(who: Person, others: Person[]) {
  const res = await send(h, who, "POST", "/api/v1/direct-conversations", {
    userIds: others.map((o) => o.id),
  });
  return {
    status: res.statusCode,
    conversation: OpenDirectResponseSchema.parse(jsonOf(res)).conversation,
  };
}
async function listed(who: Person) {
  const res = await send(h, who, "GET", "/api/v1/bootstrap");
  expect(res.statusCode).toBe(200);
  return BootstrapResponse.parse(jsonOf(res)).conversations;
}
const entry = async (who: Person, id: string) =>
  (await listed(who)).find((c) => c.id === id) as
    { lastMessageAt?: string | null } | undefined;

describe("a new direct message (R19)", () => {
  it("R19: is listed for its creator only, with no last message", async () => {
    const [a, b] = [await fresh(), await fresh()];
    const made = await open(a, [b]);
    expect(made.status).toBe(201);
    expect(made.conversation.lastMessageAt).toBeNull();
    expect(await entry(a, made.conversation.id)).toMatchObject({
      lastMessageAt: null,
    });
    expect(await entry(b, made.conversation.id)).toBeUndefined();
  });

  it.each([
    ["its creator", 0],
    ["the other person", 1],
  ])(
    "R19: appears for both after %s sends, with the time of the message",
    async (_name, index) => {
      const [a, b] = [await fresh(), await fresh()];
      const { conversation } = await open(a, [b]);
      // The person who did not create it opens it and gets it (concern 13).
      expect((await open(b, [a])).status).toBe(200);
      h.clock.advance(1000);
      const sent = await post(h, [a, b][index]!, conversation.id);
      const at = jsonOf(sent).message.createdAt as string;
      for (const who of [a, b]) {
        expect(await entry(who, conversation.id)).toMatchObject({
          lastMessageAt: at,
        });
      }
      expect((await open(b, [a])).conversation.lastMessageAt).toBe(at);
    },
  );

  it("R19: a thread reply that is not in the channel changes nothing", async () => {
    const [a, b] = [await fresh(), await fresh()];
    const { conversation } = await open(a, [b]);
    const sent = await post(h, a, conversation.id);
    const message = jsonOf(sent).message as { id: string; createdAt: string };
    await insertMessage(h.sql, {
      id: uuidv7(),
      workspace_id: h.workspaceId,
      conversation_id: conversation.id,
      author_id: b.id,
      parent_id: message.id,
      created_at: new Date("2030-01-01T00:00:00Z"),
    });
    expect(await entry(a, conversation.id)).toMatchObject({
      lastMessageAt: message.createdAt,
    });
  });

  it("R19: a group is listed for everyone at once", async () => {
    const [a, b, c] = [await fresh(), await fresh(), await fresh()];
    const { conversation } = await open(a, [b, c]);
    for (const who of [a, b, c]) {
      expect(await entry(who, conversation.id)).toMatchObject({
        lastMessageAt: null,
      });
    }
  });

  it("R19: a channel entry has no lastMessageAt", async () => {
    const a = await fresh();
    const id = await makeChannel(h, [a], { name: `hidden-channel-${n}` });
    expect(await entry(a, id)).not.toHaveProperty("lastMessageAt");
  });
});

describe("hideUnstartedDirects (R19)", () => {
  const row = (id: string, kind: string, createdBy: string) => ({
    id,
    kind,
    createdBy,
  });
  it("R19: drops a dm of someone else that has no message and keeps the rest", () => {
    const rows = [
      row("mine", "dm", "me"),
      row("new", "dm", "them"),
      row("started", "dm", "them"),
      row("group", "group_dm", "them"),
      row("channel", "channel", "them"),
    ];
    expect(
      hideUnstartedDirects(rows, "me", new Map([["started", new Date()]])).map(
        (r) => r.id,
      ),
    ).toEqual(["mine", "started", "group", "channel"]);
  });
});
