// The requests and answers of the message API (TOKI-037 R3, R4, R11, R15,
// R22). Strict objects, as the server's tests want; a client that must survive
// an added key reads with a non-strict form (TOKI-032 R3).
import { z } from "zod";
import { UUID_PATTERN, UUID_V7_PATTERN } from "../channels/limits.js";
import { MESSAGE_KINDS, MESSAGE_TEXT_MAX } from "./limits.js";

export const MESSAGE_PAGE_DEFAULT = 50;
export const MESSAGE_PAGE_MAX = 100;
// Used by no route yet: the ticket that links files enforces it (D-042).
export const MESSAGE_FILES_MAX = 10;

// The grey lines the server writes; the words are the client's.
export const SYSTEM_LINE_TYPES = [
  "channel_created",
  "member_joined",
  "members_added",
  "member_left",
  "topic_changed",
] as const;
export type SystemLineType = (typeof SYSTEM_LINE_TYPES)[number];

// The text of a message: 1 to the limit in code points, never only white
// space, and nothing the database cannot store as sent (U+0000, a lone
// surrogate). The text is returned unchanged.
export const MessageTextSchema = z.string().refine(
  (text) =>
    !text.includes("\u0000") &&
    // The same as `!text.isWellFormed()`.
    !/\p{Surrogate}/u.test(text) &&
    Array.from(text).length <= MESSAGE_TEXT_MAX &&
    text.trim() !== "",
);

// The client makes the id, so a repeat of a send is the same request.
export const SendMessageBodySchema = z.strictObject({
  id: z.string().regex(UUID_V7_PATTERN),
  text: MessageTextSchema,
});
export type SendMessageBody = z.infer<typeof SendMessageBodySchema>;

const Id = z.string().regex(UUID_PATTERN);
const Time = z.iso.datetime();

export const MessageEntrySchema = z
  .strictObject({
    id: Id,
    conversationId: Id,
    kind: z.enum(MESSAGE_KINDS),
    authorId: Id,
    parentId: Id.nullable(),
    // Null for a system line and for a deleted message.
    text: z.string().nullable(),
    system: z
      .strictObject({
        type: z.enum(SYSTEM_LINE_TYPES),
        userIds: z.array(Id),
      })
      .nullable(),
    createdAt: Time,
    editedAt: Time.nullable(),
    deletedAt: Time.nullable(),
  })
  .refine((entry) => (entry.kind === "system") === (entry.system !== null));
export type MessageEntry = z.infer<typeof MessageEntrySchema>;

export const SendMessageResponseSchema = z.strictObject({
  message: MessageEntrySchema,
});

export const MessageHistoryQuerySchema = z
  .strictObject({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MESSAGE_PAGE_MAX)
      .default(MESSAGE_PAGE_DEFAULT),
    before: Id.optional(),
    after: Id.optional(),
    around: Id.optional(),
  })
  .refine(
    (query) =>
      [query.before, query.after, query.around].filter((v) => v !== undefined)
        .length <= 1,
  );
export type MessageHistoryQuery = z.infer<typeof MessageHistoryQuerySchema>;

export const MessageHistoryResponseSchema = z.strictObject({
  messages: z.array(MessageEntrySchema),
  hasOlder: z.boolean(),
  hasNewer: z.boolean(),
});
export type MessageHistoryResponse = z.infer<
  typeof MessageHistoryResponseSchema
>;
