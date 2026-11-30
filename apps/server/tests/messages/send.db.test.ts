import { MESSAGE_TEXT_MAX, SendMessageResponseSchema } from "@toki/shared";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import {
  jsonOf,
  person,
  type Person,
} from "../conversations/channel-helpers.js";
import { makeChannel, messagesUrl, post, stored } from "./helpers.js";

// Send: the stored row and the validation (TOKI-037 R3, R4, R25).
let h: Harness;
let ana: Person;
let channel: string;
beforeAll(async () => {
  h = await createHarness();
  ana = await person(h, "send-ana");
  channel = await makeChannel(h, [ana]);
});
afterAll(async () => {
  await h?.close();
});

describe("a send stores one message (R3)", () => {
  it("R3: answers 201 and stores the request column by column", async () => {
    const id = uuidv7();
    h.clock.advance(1000);
    const res = await post(h, ana, channel, { id, text: "  Hello\nthere " });
    expect(res.statusCode).toBe(201);
    const createdAt = new Date(h.clock.now());
    expect(SendMessageResponseSchema.parse(jsonOf(res)).message).toEqual({
      id,
      conversationId: channel,
      kind: "user",
      authorId: ana.id,
      parentId: null,
      text: "  Hello\nthere ",
      system: null,
      createdAt: createdAt.toISOString(),
      editedAt: null,
      deletedAt: null,
    });
    const [row] = await h.sql`select * from messages where id = ${id}`;
    expect(row).toEqual({
      id,
      workspace_id: h.workspaceId,
      conversation_id: channel,
      author_id: ana.id,
      kind: "user",
      system_type: null,
      system_user_ids: null,
      body: "  Hello\nthere ",
      parent_id: null,
      also_in_channel: false,
      edited_at: null,
      deleted_at: null,
      deleted_by: null,
      created_at: createdAt,
    });
  });
});

describe("validation (R4)", () => {
  it.each([
    ["10,000 letters", "a".repeat(MESSAGE_TEXT_MAX)],
    ["10,000 emoji", "😀".repeat(MESSAGE_TEXT_MAX)],
    ["only a zero-width space", "\u200b"],
  ])("R4: stores %s as sent", async (_name, text) => {
    const id = uuidv7();
    expect((await post(h, ana, channel, { id, text })).statusCode).toBe(201);
    const [row] = await h.sql`select body from messages where id = ${id}`;
    expect(row!.body).toBe(text);
  });

  it.each([
    ["10,001 letters", { text: "a".repeat(MESSAGE_TEXT_MAX + 1) }],
    ["10,001 emoji", { text: "😀".repeat(MESSAGE_TEXT_MAX + 1) }],
    ["no text", { text: "" }],
    ["only U+00A0 and tabs", { text: "\u00a0\u00a0\t" }],
    ["U+0000", { text: "a\u0000" }],
    ["a lone surrogate", { text: "a\ud800" }],
    ["a version-4 id", { id: "7d1c3b2a-5e6f-4a8b-9c0d-1e2f3a4b5c6d" }],
    ["an upper-case id", { id: uuidv7().toUpperCase() }],
    ["a parent", { parentId: uuidv7() }],
    ["files", { attachmentIds: [] }],
    ["a time", { createdAt: "2020-01-01T00:00:00.000Z" }],
    ["an author", { authorId: uuidv7() }],
    ["a missing id", { id: undefined }],
    ["a missing text", { text: undefined }],
  ])("R4: refuses %s and stores nothing", async (_name, change) => {
    const before = await stored(h, channel);
    const res = await post(h, ana, channel, {
      id: uuidv7(),
      text: "Test message",
      ...change,
    });
    expect(res.statusCode).toBe(400);
    expect(jsonOf(res).error.code).toBe("validation_failed");
    expect(await stored(h, channel)).toEqual(before);
  });

  it("R1: refuses an id in the path that is not a lower-case uuid", async () => {
    const res = await post(h, ana, channel.toUpperCase());
    expect(res.statusCode).toBe(400);
    expect(jsonOf(res).error.code).toBe("validation_failed");
  });
});

describe("the rules of every changing request (R25)", () => {
  const call = (headers: Record<string, string>, payload?: string) =>
    h.call({
      method: "POST",
      url: messagesUrl(channel),
      headers: { ...ana.headers, ...headers },
      ...(payload === undefined ? {} : { payload }),
    });
  const body = () => JSON.stringify({ id: uuidv7(), text: "Test message" });

  it("R25: refuses a foreign origin", async () => {
    const res = await call(
      {
        origin: "https://elsewhere.example",
        "content-type": "application/json",
      },
      body(),
    );
    expect(res.statusCode).toBe(403);
    expect(jsonOf(res).error.code).toBe("origin_not_allowed");
  });

  it("R25: refuses a body that is not application/json", async () => {
    const res = await call({ "content-type": "text/plain" }, body());
    expect(res.statusCode).toBe(415);
  });

  it("R25: answers a send with no body with 400", async () => {
    const res = await call({});
    expect(res.statusCode).toBe(400);
    expect(jsonOf(res).error.code).toBe("validation_failed");
  });

  it("R18: the app registers the route", () => {
    expect(
      h.app.hasRoute({
        method: "POST",
        url: "/api/v1/conversations/:id/messages",
      }),
    ).toBe(true);
  });
});
