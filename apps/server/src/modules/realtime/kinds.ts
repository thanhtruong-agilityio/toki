import type { EventKind } from "@toki/shared";
import type { StoredEvent } from "./append.js";

// Which kinds change who listens to a conversation (TOKI-038 R9, Design "Who
// hears what"). Every kind of the shared registry has a row, so a later ticket
// that adds a kind decides here.
export type MapEffect = {
  action: "give" | "take";
  conversationId: string;
  people: readonly string[];
};

type Row = (event: StoredEvent) => MapEffect | null;

const none: Row = () => null;

// The people named in the data of a conversation event.
const ofData =
  (action: MapEffect["action"], field: "userId" | "userIds"): Row =>
  (event) => ({
    action,
    conversationId: event.conversationId!,
    people: [event.payload[field]].flat() as string[],
  });

export const MAP_EFFECTS: Record<EventKind, Row> = {
  "conversation.created": ofData("give", "userIds"),
  "member.joined": ofData("give", "userId"),
  "members.added": ofData("give", "userIds"),
  "conversation.appeared": (event) => ({
    action: "give",
    conversationId: (event.payload.conversation as { id: string }).id,
    people: [event.userId!],
  }),
  "member.left": ofData("take", "userId"),
  "member.removed": ofData("take", "userId"),
  "conversation.left": (event) => ({
    action: "take",
    conversationId: event.payload.conversationId as string,
    people: [event.userId!],
  }),
  "conversation.updated": none,
  "conversation.archived": none,
  "conversation.restored": none,
  "settings.changed": none,
  "message.created": none,
};
