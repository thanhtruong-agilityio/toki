import {
  effectiveNotificationLevel,
  type ConversationFacts,
  type EventConversation,
  type NotificationLevel,
} from "@toki/shared";
import { and, asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { DbClient } from "../../db/client.js";
import { conversationMembers, conversations } from "./schema.js";
import {
  hideUnstartedDirects,
  type ListLastMessageTimes,
} from "./summaries.js";

// The database client or a transaction of it (TOKI-005): both fit.
export type Db = PostgresJsDatabase;

type FactsRow = {
  kind: string;
  isPrivate: boolean;
  isGeneral: boolean;
  archivedAt: Date | null;
  isMember: boolean;
};

// The one place that maps the columns to the facts of the permission functions
// (R18, Design "Reads for other modules"). The database never stores a
// combination this cannot name (R5, R9).
export function toConversationFacts(row: FactsRow): ConversationFacts {
  let kind: ConversationFacts["kind"];
  if (row.kind === "channel") {
    kind = row.isPrivate ? "private_channel" : "public_channel";
  } else if (row.kind === "dm" || row.kind === "group_dm") {
    kind = row.kind;
  } else {
    throw new Error(`conversations: unknown kind '${row.kind}'`);
  }
  return {
    kind,
    isGeneral: row.isGeneral,
    archived: row.archivedAt !== null,
    isMember: row.isMember,
  };
}

// The facts of a conversation for one person, or null when it does not exist
// (the caller answers "not found"). One query reads the conversation and the
// person's member row.
export async function getConversationFacts(
  db: Db,
  actorId: string,
  conversationId: string,
): Promise<ConversationFacts | null> {
  const rows = await db
    .select({
      kind: conversations.kind,
      isPrivate: conversations.isPrivate,
      isGeneral: conversations.isGeneral,
      archivedAt: conversations.archivedAt,
      memberUserId: conversationMembers.userId,
    })
    .from(conversations)
    .leftJoin(
      conversationMembers,
      and(
        eq(conversationMembers.conversationId, conversations.id),
        eq(conversationMembers.userId, actorId),
      ),
    )
    .where(eq(conversations.id, conversationId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return toConversationFacts({ ...row, isMember: row.memberUserId !== null });
}

// True while a member row exists (D-077, D-116): for a request that needs no
// other fact.
export async function isConversationMember(
  db: Db,
  userId: string,
  conversationId: string,
): Promise<boolean> {
  const rows = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ),
    )
    .limit(1);
  return rows.length === 1;
}

// Every member row, deactivated people included, ordered by id. A caller that
// counts members or applies the last-member rule drops the deactivated ones
// itself (concern 9).
export async function listMemberIds(
  db: Db,
  conversationId: string,
): Promise<string[]> {
  const rows = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(eq(conversationMembers.conversationId, conversationId))
    .orderBy(asc(conversationMembers.userId));
  return rows.map((r) => r.userId);
}

// The conversations whose events a person hears (TOKI-038 R8): those with a
// member row of theirs, an archived channel included, without the direct
// message that another person opened and that has no message (TOKI-037 R19).
export async function listConversationIdsOfUser(
  client: DbClient,
  userId: string,
  deps: { listLastMessageTimes: ListLastMessageTimes },
): Promise<string[]> {
  const rows = await client
    .select({
      id: conversations.id,
      kind: conversations.kind,
      createdBy: conversations.createdBy,
    })
    .from(conversationMembers)
    .innerJoin(
      conversations,
      eq(conversations.id, conversationMembers.conversationId),
    )
    .where(eq(conversationMembers.userId, userId));
  const times = await deps.listLastMessageTimes(
    client,
    rows.filter((row) => row.kind === "dm").map((row) => row.id),
  );
  return hideUnstartedDirects(rows, userId, times).map((row) => row.id);
}

export type ConversationForEvents = {
  workspaceId: string;
  // The conversation as an event tells it: no level, mute or star, which are
  // each person's own.
  entry: EventConversation;
  description: string | null;
  // The people with a member row.
  memberIds: string[];
  // The settings that apply to each asked person who has a member row.
  own: Map<
    string,
    {
      notificationLevel: NotificationLevel;
      isMuted: boolean;
      isStarred: boolean;
    }
  >;
};

// What the events of a change tell about a conversation (TOKI-038 R20). Two
// statements, and one more for the newest message of a DM or a group, whatever
// the number of people. It takes no row lock, so a caller may take the counter
// lock of the event log after it.
export async function readConversationForEvents(
  client: DbClient,
  conversationId: string,
  personIds: readonly string[],
  deps: { listLastMessageTimes: ListLastMessageTimes },
): Promise<ConversationForEvents> {
  const [row] = await client
    .select({
      workspaceId: conversations.workspaceId,
      kind: conversations.kind,
      name: conversations.name,
      topic: conversations.topic,
      description: conversations.description,
      isPrivate: conversations.isPrivate,
      isGeneral: conversations.isGeneral,
      dmKey: conversations.dmKey,
    })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1);
  if (!row) throw new Error("The conversation of an event does not exist.");
  const members = await client
    .select({
      userId: conversationMembers.userId,
      notificationLevel: conversationMembers.notificationLevel,
      isMuted: conversationMembers.isMuted,
      isStarred: conversationMembers.isStarred,
    })
    .from(conversationMembers)
    .where(eq(conversationMembers.conversationId, conversationId))
    .orderBy(asc(conversationMembers.userId));
  const kind = row.kind as "channel" | "dm" | "group_dm";
  let entry: EventConversation;
  if (kind === "channel") {
    entry = {
      id: conversationId,
      kind,
      name: row.name!,
      topic: row.topic,
      isPrivate: row.isPrivate,
      isGeneral: row.isGeneral,
      memberIds: null,
    };
  } else {
    const times = await deps.listLastMessageTimes(client, [conversationId]);
    entry = {
      id: conversationId,
      kind,
      name: null,
      topic: null,
      isPrivate: true,
      isGeneral: false,
      // The people of the key, in its order, as the bootstrap entry has them.
      memberIds: row.dmKey!.split(","),
      lastMessageAt: times.get(conversationId)?.toISOString() ?? null,
    };
  }
  const own: ConversationForEvents["own"] = new Map();
  for (const member of members) {
    if (!personIds.includes(member.userId)) continue;
    own.set(member.userId, {
      notificationLevel: effectiveNotificationLevel(
        kind,
        member.notificationLevel as NotificationLevel | null,
      ),
      isMuted: member.isMuted,
      isStarred: member.isStarred,
    });
  }
  return {
    workspaceId: row.workspaceId,
    entry,
    description: row.description,
    memberIds: members.map((member) => member.userId),
    own,
  };
}
