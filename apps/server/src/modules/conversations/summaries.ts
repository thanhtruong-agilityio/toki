import { and, eq, isNull, sql } from "drizzle-orm";
import type { DbClient } from "../../db/client.js";
import { conversationMembers, conversations } from "./schema.js";

export type ConversationSummary = {
  id: string;
  kind: "channel" | "dm" | "group_dm";
  name: string | null;
  topic: string | null;
  isPrivate: boolean;
  isGeneral: boolean;
  // The level stored in the person's member row; null means "the default of
  // the kind", which the caller computes (TOKI-028 R15).
  notificationLevel: "all" | "mentions" | "none" | null;
  isMuted: boolean;
  isStarred: boolean;
  // For a direct message or group, the ids of its people in the order of its
  // key; null for a channel.
  memberIds: string[] | null;
  // The newest message of a direct message or group (TOKI-037 R19); null when
  // there is none, and for a channel.
  lastMessageAt: Date | null;
};

// For each conversation with a message, the time of the newest one. The
// messages module owns the read; the caller passes it in, because this module
// reads no table of messages (TOKI-037 R19).
export type ListLastMessageTimes = (
  tx: DbClient,
  conversationIds: readonly string[],
) => Promise<Map<string, Date>>;

// A new direct message stays out of the other person's list until its first
// message (D-091): it is shown to the person who created it, and to anyone once
// it has a message. A group and a channel are never hidden.
export function hideUnstartedDirects<
  T extends { id: string; kind: string; createdBy: string },
>(rows: readonly T[], userId: string, times: ReadonlyMap<string, Date>): T[] {
  return rows.filter(
    (row) => row.kind !== "dm" || row.createdBy === userId || times.has(row.id),
  );
}

// The conversations of one person for the first screen (TOKI-031 R6, R7,
// R15): those with a member row of `userId` that are not archived, in one
// statement, and then the times of the last messages in one more. The join on the person's own member row is in the query itself,
// so a conversation the person is not in cannot come back, and the level,
// mute and star are the person's own. The ids of a direct message come from
// its key (the ids of its people, in the order of the key, TOKI-028 R10 and
// R21), split at the commas. Ordered by id in byte order (collation "C").
export async function listConversationSummaries(
  client: DbClient,
  workspaceId: string,
  userId: string,
  deps: { listLastMessageTimes: ListLastMessageTimes },
): Promise<ConversationSummary[]> {
  const rows = await client
    .select({
      id: conversations.id,
      kind: conversations.kind,
      name: conversations.name,
      topic: conversations.topic,
      isPrivate: conversations.isPrivate,
      isGeneral: conversations.isGeneral,
      notificationLevel: conversationMembers.notificationLevel,
      isMuted: conversationMembers.isMuted,
      isStarred: conversationMembers.isStarred,
      memberIds: sql<
        string[] | null
      >`string_to_array(${conversations.dmKey}, ',')`,
      createdBy: conversations.createdBy,
    })
    .from(conversations)
    .innerJoin(
      conversationMembers,
      and(
        eq(conversationMembers.conversationId, conversations.id),
        eq(conversationMembers.userId, userId),
        eq(conversationMembers.workspaceId, workspaceId),
      ),
    )
    .where(
      and(
        eq(conversations.workspaceId, workspaceId),
        isNull(conversations.archivedAt),
      ),
    )
    .orderBy(sql`${conversations.id}::text collate "C"`);
  // One statement whatever the number of conversations, also when there is no
  // direct message.
  const times = await deps.listLastMessageTimes(
    client,
    rows.filter((row) => row.kind !== "channel").map((row) => row.id),
  );
  return hideUnstartedDirects(rows, userId, times).map((row) => ({
    id: row.id,
    kind: row.kind as ConversationSummary["kind"],
    name: row.name,
    topic: row.topic,
    isPrivate: row.isPrivate,
    isGeneral: row.isGeneral,
    notificationLevel:
      row.notificationLevel as ConversationSummary["notificationLevel"],
    isMuted: row.isMuted,
    isStarred: row.isStarred,
    memberIds: row.memberIds,
    lastMessageAt: times.get(row.id) ?? null,
  }));
}
