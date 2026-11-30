// The registry of the event kinds that this server writes (TOKI-038 R12, R20)
// and the data of each. A later ticket adds its kind here and a row in
// `kinds.ts` of the server.
import { z } from "zod";
import { BootstrapChannelEntry } from "../bootstrap/schemas.js";
import { NOTIFICATION_LEVELS } from "../conversations.js";
import { DirectConversationEntrySchema } from "../direct-conversations.js";
import { MessageEntrySchema } from "../messages/schemas.js";

// The level, mute and star belong to one person, so the conversation of an event
// that several people receive holds none of them.
const settings = {
  notificationLevel: true,
  isMuted: true,
  isStarred: true,
} as const;

export const EventChannelEntrySchema = BootstrapChannelEntry.omit(settings);
export const EventDirectEntrySchema =
  DirectConversationEntrySchema.omit(settings);
export const EventConversationSchema = z.union([
  EventChannelEntrySchema,
  EventDirectEntrySchema,
]);
export type EventConversation = z.infer<typeof EventConversationSchema>;

const id = z.string();
const conversation = EventConversationSchema;

export const EVENT_DATA_SCHEMAS = {
  "conversation.created": z.strictObject({
    conversation,
    userIds: z.array(id),
  }),
  "member.joined": z.strictObject({ userId: id, conversation }),
  "members.added": z.strictObject({
    userIds: z.array(id),
    addedBy: id,
    conversation,
  }),
  "member.left": z.strictObject({ userId: id }),
  "member.removed": z.strictObject({ userId: id, removedBy: id }),
  "conversation.left": z.strictObject({
    conversationId: id,
    reason: z.enum(["left", "removed"]),
  }),
  "conversation.updated": z.strictObject({
    topic: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
  }),
  "conversation.archived": z.strictObject({}),
  "conversation.restored": z.strictObject({ conversation }),
  "settings.changed": z.strictObject({
    conversationId: id,
    notificationLevel: z.enum(NOTIFICATION_LEVELS),
    isMuted: z.boolean(),
    isStarred: z.boolean(),
  }),
  "message.created": z.strictObject({ message: MessageEntrySchema }),
  "conversation.appeared": z.strictObject({
    conversation: DirectConversationEntrySchema,
  }),
} as const;
export type EventKind = keyof typeof EVENT_DATA_SCHEMAS;

// The live notice of a changed person (R17).
export const PERSON_UPDATED_KIND = "person.updated";
export const personUpdatedSchema = z.strictObject({
  userId: id,
  role: z.enum(["member", "admin"]),
  status: z.enum(["active", "deactivated"]),
});
export type PersonUpdated = z.infer<typeof personUpdatedSchema>;
