import { describe, expect, expectTypeOf, it } from "vitest";
import {
  ErrorCodes,
  MESSAGE_FILES_MAX,
  MESSAGE_PAGE_DEFAULT,
  MESSAGE_PAGE_MAX,
  MessageEntrySchema,
  MessageHistoryQuerySchema,
  MessageHistoryResponseSchema,
  MessageTextSchema,
  SendMessageBodySchema,
  SendMessageResponseSchema,
  SYSTEM_LINE_TYPES,
  type MentionDelta,
  type MessageEntry,
  type MessageHistoryQuery,
  type MessageHistoryResponse,
  type SendMessageBody,
  type SystemLineType,
} from "@toki/shared";

const v7 = "01930b7e-7a53-7c2e-9f1a-0123456789ab";
const v4 = "7d1c3b2a-5e6f-4a8b-9c0d-1e2f3a4b5c6d";
const conversationId = "01930b7e-7a53-7c2e-9f1a-000000000001";
const authorId = "01930b7e-7a53-7c2e-9f1a-000000000002";

describe("the shared values of the message API (TOKI-037 R22)", () => {
  it("R22: holds the page sizes, the file limit and the five line types", () => {
    expect(MESSAGE_PAGE_DEFAULT).toBe(50);
    expect(MESSAGE_PAGE_MAX).toBe(100);
    expect(MESSAGE_FILES_MAX).toBe(10);
    expect(SYSTEM_LINE_TYPES).toEqual([
      "channel_created",
      "member_joined",
      "members_added",
      "member_left",
      "topic_changed",
    ]);
  });

  it("R22: the registry has the two new codes and no value twice", () => {
    expect(ErrorCodes.messageIdInUse).toBe("message_id_in_use");
    expect(ErrorCodes.conversationReadOnly).toBe("conversation_read_only");
    const values = Object.values(ErrorCodes);
    expect(new Set(values).size).toBe(values.length);
  });

  it("R22: exports the types", () => {
    expectTypeOf<SystemLineType>().toEqualTypeOf<
      (typeof SYSTEM_LINE_TYPES)[number]
    >();
    expectTypeOf<SendMessageBody>().toEqualTypeOf<{
      id: string;
      text: string;
    }>();
    expectTypeOf<MentionDelta>().toHaveProperty("channelAdded");
    expectTypeOf<MessageEntry>().toHaveProperty("createdAt");
    expectTypeOf<MessageHistoryQuery>().toHaveProperty("limit");
    expectTypeOf<MessageHistoryResponse>().toHaveProperty("hasOlder");
  });
});

const accepted: [string, string][] = [
  ["one letter", "a"],
  ["10,000 letters", "a".repeat(10_000)],
  ["10,000 emoji", "😀".repeat(10_000)],
  ["10,000 two-byte letters", "é".repeat(10_000)],
  ["only a zero-width space", "\u200b"],
  ["spaces and a line break around a word", "  a\n "],
];
const refused: [string, string][] = [
  ["10,001 letters", "a".repeat(10_001)],
  ["10,001 emoji", "😀".repeat(10_001)],
  ["nothing", ""],
  ["only spaces, a tab and a line break", " \t\n"],
  ["only U+00A0 and tabs", "\u00a0\u00a0\t"],
  ["U+0000", "a\u0000"],
  ["a lone high surrogate", "\ud800"],
  ["a lone low surrogate", "a\udc00b"],
];

describe("MessageTextSchema and the body of a send (R3, R4)", () => {
  it.each(accepted)(
    "R4: accepts %s and returns it unchanged",
    (_name, text) => {
      expect(MessageTextSchema.parse(text)).toBe(text);
      expect(SendMessageBodySchema.parse({ id: v7, text }).text).toBe(text);
    },
  );

  it.each(refused)("R4: refuses %s", (_name, text) => {
    expect(MessageTextSchema.safeParse(text).success).toBe(false);
    expect(SendMessageBodySchema.safeParse({ id: v7, text }).success).toBe(
      false,
    );
  });

  it.each([v4, v7.toUpperCase(), "", "abc"])("R4: refuses the id %j", (id) => {
    expect(SendMessageBodySchema.safeParse({ id, text: "a" }).success).toBe(
      false,
    );
  });

  it.each(["parentId", "attachmentIds", "createdAt", "authorId"])(
    "R4: refuses the key %s",
    (key) => {
      const body = { id: v7, text: "a", [key]: v7 };
      expect(SendMessageBodySchema.safeParse(body).success).toBe(false);
    },
  );

  it.each([{ id: v7 }, { text: "a" }, {}, "a", null])(
    "R4: refuses the body %j",
    (body) => {
      expect(SendMessageBodySchema.safeParse(body).success).toBe(false);
    },
  );
});

describe("MessageHistoryQuerySchema (R11)", () => {
  it("R11: defaults the limit and reads it from a string", () => {
    expect(MessageHistoryQuerySchema.parse({})).toEqual({
      limit: MESSAGE_PAGE_DEFAULT,
    });
    expect(
      MessageHistoryQuerySchema.parse({
        limit: String(MESSAGE_PAGE_MAX),
        before: v4,
      }),
    ).toEqual({ limit: MESSAGE_PAGE_MAX, before: v4 });
  });

  it.each([
    { limit: "0" },
    { limit: String(MESSAGE_PAGE_MAX + 1) },
    { limit: "1.5" },
    { limit: "" },
    { before: v7, after: v7 },
    { before: v7, around: v7 },
    { after: v7, around: v7 },
    { cursor: v7 },
    { before: [v7, v7] },
    { before: "abc" },
    { after: v7.toUpperCase() },
  ])("R11: refuses %j", (query) => {
    expect(MessageHistoryQuerySchema.safeParse(query).success).toBe(false);
  });
});

const userEntry: MessageEntry = {
  id: v7,
  conversationId,
  kind: "user",
  authorId,
  parentId: null,
  text: "Hello",
  system: null,
  createdAt: "2026-01-05T08:00:00.000Z",
  editedAt: null,
  deletedAt: null,
};
const lineEntry: MessageEntry = {
  ...userEntry,
  kind: "system",
  text: null,
  system: { type: "member_joined", userIds: [authorId] },
};

describe("MessageEntry and the two answers (R15)", () => {
  it("R15: accepts a user message and a system line", () => {
    expect(MessageEntrySchema.parse(userEntry)).toEqual(userEntry);
    expect(MessageEntrySchema.parse(lineEntry)).toEqual(lineEntry);
  });

  it.each([
    ["an added key", { ...userEntry, reactions: [] }],
    ["a missing key", { ...userEntry, editedAt: undefined }],
    ["the kind other", { ...userEntry, kind: "other" }],
    [
      "an unknown line type",
      { ...lineEntry, system: { type: "pinned", userIds: [] } },
    ],
    ["a time that is not ISO", { ...userEntry, createdAt: "5 Jan 2026" }],
    [
      "a user message with system set",
      { ...userEntry, system: lineEntry.system },
    ],
    ["a system line with no system", { ...lineEntry, system: null }],
  ])("R15: refuses %s", (_name, entry) => {
    expect(MessageEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("R15: wraps an entry in the two answers", () => {
    expect(
      SendMessageResponseSchema.safeParse({ message: userEntry }).success,
    ).toBe(true);
    expect(
      MessageHistoryResponseSchema.safeParse({
        messages: [userEntry, lineEntry],
        hasOlder: false,
        hasNewer: true,
      }).success,
    ).toBe(true);
    expect(
      MessageHistoryResponseSchema.safeParse({ messages: [] }).success,
    ).toBe(false);
  });
});
