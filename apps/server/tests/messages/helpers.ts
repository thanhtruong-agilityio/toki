// Test-only: the conversations a message test needs, made by SQL, and the two
// calls of the message API (TOKI-037).
import { uuidv7 } from "uuidv7";
import type { Harness } from "../auth/test-harness.js";
import { send, type Person } from "../conversations/channel-helpers.js";
import {
  insertConversation,
  insertConversationMember,
  insertDirectConversation,
} from "../test-rows.js";

export async function makeChannel(
  h: Harness,
  members: readonly Person[],
  values: Record<string, unknown> = {},
) {
  const id = await insertConversation(h.sql, {
    workspace_id: h.workspaceId,
    created_by: members[0]!.id,
    ...values,
  });
  for (const m of members) {
    await insertConversationMember(h.sql, {
      conversation_id: id,
      user_id: m.id,
      workspace_id: h.workspaceId,
    });
  }
  return id;
}

// A direct message (two people) or a group; the first person created it.
export const makeDirect = (h: Harness, people: readonly Person[]) =>
  insertDirectConversation(h.sql, {
    workspace_id: h.workspaceId,
    user_ids: people.map((p) => p.id),
    created_by: people[0]!.id,
  });

export const messagesUrl = (conversationId: string, query = "") =>
  `/api/v1/conversations/${conversationId}/messages${query}`;

export const post = (
  h: Harness,
  who: Person,
  conversationId: string,
  body: unknown = { id: uuidv7(), text: "Test message" },
) => send(h, who, "POST", messagesUrl(conversationId), body);

export const history = (
  h: Harness,
  who: Person,
  conversationId: string,
  query = "",
) => send(h, who, "GET", messagesUrl(conversationId, query));

export type StoredMessage = {
  id: string;
  workspace_id: string;
  conversation_id: string;
  author_id: string;
  kind: string;
  system_type: string | null;
  system_user_ids: string[] | null;
  body: string;
  parent_id: string | null;
  also_in_channel: boolean;
  edited_at: Date | null;
  deleted_at: Date | null;
  deleted_by: string | null;
  created_at: Date;
};

export const stored = (h: Harness, conversationId: string) =>
  h.sql<StoredMessage[]>`
    select * from messages where conversation_id = ${conversationId}
    order by created_at, id`;
