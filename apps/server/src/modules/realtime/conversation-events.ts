import type { EventConversation, MessageEntry } from "@toki/shared";
import type { DbClient, Tx } from "../../db/client.js";
import { recordEvent } from "./record.js";

// The handler of a change that writes its events (TOKI-038 R20). It runs inside
// the transaction of the change, last in the list: its first event takes the
// counter lock, and no lock may follow that one (TOKI-036 R18). This module
// imports no other module, so the types below are its own.

type ConversationEventChange = {
  type: string;
  actorId: string;
  conversationId: string;
  // The people the change is about.
  userIds: readonly string[];
  at: Date;
  // The fields a `details_changed` wrote.
  fields?: readonly ("topic" | "description")[];
  // The message that was sent, or the line written for the change.
  message?: MessageEntry;
};

export type EventChange =
  | ConversationEventChange
  // A change of a person has no conversation; its row comes with TOKI-056.
  | {
      type: "member_status_changed";
      actorId: string;
      userIds: readonly string[];
      at: Date;
    };

// What `readConversationForEvents` of `conversations` gives.
type Read = {
  workspaceId: string;
  entry: EventConversation;
  description: string | null;
  own: Map<
    string,
    {
      notificationLevel: "all" | "mentions" | "none";
      isMuted: boolean;
      isStarred: boolean;
    }
  >;
};

type Draft = { kind: string; data: Record<string, unknown> } & (
  { scope: "conversation" } | { scope: "user"; userId: string }
);

type Row = (change: ConversationEventChange, read: Read) => Draft[];

const inConversation = (
  kind: string,
  data: Record<string, unknown>,
): Draft => ({ kind, scope: "conversation", data });
const toPerson = (
  userId: string,
  kind: string,
  data: Record<string, unknown>,
): Draft => ({ kind, scope: "user", userId, data });

// A person who is no longer in the conversation is told on their own: on a
// replay a conversation event would not reach them (concern 9).
const takenOut = (
  change: ConversationEventChange,
  reason: "left" | "removed",
): Draft =>
  toPerson(change.userIds[0]!, "conversation.left", {
    conversationId: change.conversationId,
    reason,
  });

const appeared: Row = (change, read) =>
  change.userIds.map((userId) =>
    toPerson(userId, "conversation.appeared", {
      conversation: { ...read.entry, ...read.own.get(userId)! },
    }),
  );

const messageCreated = (message: MessageEntry): Draft =>
  inConversation("message.created", { message });

// One row per change type; a type with no row writes no event. A later ticket
// adds its row here.
export const EVENT_ROWS: Record<string, Row> = {
  channel_created: (change, { entry }) => [
    inConversation("conversation.created", {
      conversation: entry,
      userIds: [...change.userIds],
    }),
  ],
  member_joined: (change, { entry }) => [
    inConversation("member.joined", {
      userId: change.userIds[0]!,
      conversation: entry,
    }),
  ],
  members_added: (change, { entry }) => [
    inConversation("members.added", {
      userIds: [...change.userIds],
      addedBy: change.actorId,
      conversation: entry,
    }),
  ],
  member_left: (change) => [
    inConversation("member.left", { userId: change.userIds[0]! }),
    takenOut(change, "left"),
  ],
  member_removed: (change) => [
    inConversation("member.removed", {
      userId: change.userIds[0]!,
      removedBy: change.actorId,
    }),
    takenOut(change, "removed"),
  ],
  details_changed: (change, { entry, description }) => {
    const current = { topic: entry.topic, description };
    const named = change.fields ?? (["topic", "description"] as const);
    return [
      inConversation(
        "conversation.updated",
        Object.fromEntries(named.map((field) => [field, current[field]])),
      ),
    ];
  },
  channel_archived: () => [inConversation("conversation.archived", {})],
  channel_restored: (_change, { entry }) => [
    inConversation("conversation.restored", { conversation: entry }),
  ],
  settings_changed: (change, { own }) => [
    toPerson(change.actorId, "settings.changed", {
      conversationId: change.conversationId,
      ...own.get(change.actorId)!,
    }),
  ],
  message_created: (change) =>
    change.message ? [messageCreated(change.message)] : [],
  direct_conversation_appeared: appeared,
  direct_conversation_opened: appeared,
};

// The changes whose message is the line that the first handler of the list
// wrote for them. A change whose message is its own has its own event.
const WITH_LINE = new Set([
  "channel_created",
  "member_joined",
  "members_added",
  "member_left",
  "details_changed",
]);

// The people whose own settings an event tells.
function peopleToRead(change: ConversationEventChange): readonly string[] {
  if (change.type === "settings_changed") return [change.actorId];
  return EVENT_ROWS[change.type] === appeared ? change.userIds : [];
}

export function createConversationEventHandler(deps: {
  readConversationForEvents: (
    tx: DbClient,
    conversationId: string,
    personIds: readonly string[],
  ) => Promise<Read>;
}): (tx: DbClient, change: EventChange) => Promise<void> {
  return async (tx, change) => {
    if (!("conversationId" in change)) return;
    if (!Object.hasOwn(EVENT_ROWS, change.type)) return;
    const row = EVENT_ROWS[change.type]!;
    const read = await deps.readConversationForEvents(
      tx,
      change.conversationId,
      peopleToRead(change),
    );
    const drafts = row(change, read);
    if (change.message && WITH_LINE.has(change.type)) {
      drafts.push(messageCreated(change.message));
    }
    for (const draft of drafts) {
      // The caller runs the handlers inside its transaction.
      await recordEvent(tx as Tx, {
        workspaceId: read.workspaceId,
        scope: draft.scope,
        conversationId:
          draft.scope === "conversation" ? change.conversationId : null,
        userId: draft.scope === "user" ? draft.userId : null,
        type: draft.kind,
        payload: draft.data,
        at: change.at,
      });
    }
  };
}
