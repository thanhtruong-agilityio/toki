import { and, eq, inArray, max, sql } from "drizzle-orm";
import type { DbClient } from "../../db/client.js";
import { messages } from "./schema.js";

// The messages of the main list of a conversation: roots, system lines and
// replies also sent to the channel. Written as the predicate of the index of
// TOKI-036 R11, so the index serves a query that states it.
export const inMainList = sql`(${messages.parentId} is null or ${messages.alsoInChannel})`;

// For each conversation with a user message in its main list, the newest time of
// one, in one statement (TOKI-037 R19). A conversation without one has no entry.
export async function listLastMessageTimes(
  tx: DbClient,
  conversationIds: readonly string[],
): Promise<Map<string, Date>> {
  const rows = await tx
    .select({
      conversationId: messages.conversationId,
      at: max(messages.createdAt),
    })
    .from(messages)
    .where(
      and(
        inArray(messages.conversationId, [...conversationIds]),
        eq(messages.kind, "user"),
        inMainList,
      ),
    )
    .groupBy(messages.conversationId);
  return new Map(rows.map((row) => [row.conversationId, row.at!]));
}
