import type { MentionDelta, MessageEntry } from "@toki/shared";
import type { DbClient } from "../../db/client.js";

// The seam for what a change causes (TOKI-029 R16, TOKI-037 R18). Every
// effective change calls `recordChange` once per thing that changed, inside
// its transaction, after the write and before the commit. `app.ts` builds that
// function from a list of handlers.
export type ConversationChange = {
  type:
    | "channel_created"
    | "member_joined"
    | "member_left"
    | "members_added"
    | "member_removed"
    | "details_changed"
    | "channel_archived"
    | "channel_restored"
    | "settings_changed"
    | "message_created"
    | "direct_conversation_appeared"
    // A group that was just made (TOKI-038 concern 11).
    | "direct_conversation_opened";
  actorId: string;
  conversationId: string;
  // The people the change is about.
  userIds: readonly string[];
  at: Date;
  // The fields a `details_changed` wrote.
  fields?: readonly ("topic" | "description")[];
  // The message the change is about: the one that was sent, or the system line
  // that the line handler wrote for it.
  message?: MessageEntry;
  mentionDelta?: MentionDelta;
};

// A change of a person, not of a conversation (TOKI-056 R8).
export type MemberStatusChange = {
  type: "member_status_changed";
  actorId: string;
  workspaceId: string;
  userIds: readonly [string];
  at: Date;
  status: {
    text: string | null;
    clearAt: string | null;
    reason: "set" | "cleared" | "expired";
  };
};

export type Change = ConversationChange | MemberStatusChange;

// What a handler gives the handlers after it: each key becomes the field of the
// same name of the change they receive. A later ticket adds its key here.
export type HandlerResult = { message?: MessageEntry };

export type ChangeHandler = (
  tx: DbClient,
  change: Change,
) => Promise<void | HandlerResult>;

export type RecordChange = (tx: DbClient, change: Change) => Promise<void>;

// Runs the handlers in order inside the caller's transaction. An error of a
// handler reaches the caller, so the change rolls back. The order is the
// caller's: a handler that takes a lock goes before the event handler, which
// takes the counter lock and is last (TOKI-036 R18).
export function createRecordChange(
  handlers: readonly ChangeHandler[],
): RecordChange {
  return async (tx, change) => {
    let current = change;
    for (const handler of handlers) {
      const result = await handler(tx, current);
      if (result) current = { ...current, ...result };
    }
  };
}

// The default that does nothing, for code and tests that pass none.
export const recordChange: RecordChange = async () => {};
