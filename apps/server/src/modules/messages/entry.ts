import type { MessageEntry, SystemLineType } from "@toki/shared";
import type { DbClient } from "../../db/client.js";
import type { messages } from "./schema.js";

export type MessageRow = typeof messages.$inferSelect;

// Reads what another feature holds for the messages of one call, keyed by the
// id of the message. The ticket that owns the feature gives the value its type.
export type EntryReader = (
  db: DbClient,
  messageIds: string[],
) => Promise<Map<string, unknown>>;

export type EntryReaders = {
  listReactions?: EntryReader;
  listPinned?: EntryReader;
  listMentions?: EntryReader;
  listFiles?: EntryReader;
  readLinkPreviews?: EntryReader;
};

function toEntry(row: MessageRow): MessageEntry {
  const line = row.kind === "system";
  return {
    id: row.id,
    conversationId: row.conversationId,
    kind: row.kind as MessageEntry["kind"],
    authorId: row.authorId,
    parentId: row.parentId,
    text: line || row.deletedAt !== null ? null : row.body,
    system: line
      ? {
          type: row.systemType as SystemLineType,
          userIds: row.systemUserIds ?? [],
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
}

// Every place that returns or sends an entry goes through here (TOKI-037 R27).
// Each given reader is called once for the whole call, never once for a
// message, and only for user messages that are not deleted. The entry has no
// key for their answers yet: the ticket that adds a key maps the answer to it,
// with the empty value for every other message.
export async function buildMessageEntries(
  db: DbClient,
  rows: readonly MessageRow[],
  readers: EntryReaders = {},
): Promise<MessageEntry[]> {
  const ids = rows
    .filter((row) => row.kind === "user" && row.deletedAt === null)
    .map((row) => row.id);
  if (ids.length > 0) {
    // One after another: a transaction has one connection.
    for (const read of Object.values(readers) as (EntryReader | undefined)[]) {
      await read?.(db, ids);
    }
  }
  return rows.map(toEntry);
}

export async function buildMessageEntry(
  db: DbClient,
  row: MessageRow,
  readers?: EntryReaders,
): Promise<MessageEntry> {
  const [entry] = await buildMessageEntries(db, [row], readers);
  return entry!;
}
