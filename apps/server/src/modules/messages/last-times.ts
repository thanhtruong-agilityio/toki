import { and, desc, eq, sql } from "drizzle-orm";
import type { DbClient } from "../../db/client.js";
import { messages } from "./schema.js";

// The messages of the main list of a conversation: roots, system lines and
// replies also sent to the channel. Written as the predicate of the index of
// TOKI-036 R11, so the index serves a query that states it.
export const inMainList = sql`(${messages.parentId} is null or ${messages.alsoInChannel})`;

// One statement for the whole list that reads one row of the index for each
// conversation, so its cost does not grow with the history. A grouped `max`
// would read every message of every conversation of the list. The ids go as one
// parameter, which an empty list allows. Exported for the test of the plan.
export function lastMessageTimesQuery(
  tx: DbClient,
  conversationIds: readonly string[],
) {
  const newest = tx
    .select({ createdAt: messages.createdAt })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, sql`wanted.id`),
        eq(messages.kind, "user"),
        inMainList,
      ),
    )
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(1)
    .as("newest");
  return tx
    .select({
      conversationId: sql<string>`wanted.id`,
      at: newest.createdAt,
    })
    .from(
      sql`unnest(string_to_array(${conversationIds.join(",")}, ',')::uuid[]) as wanted(id)`,
    )
    .crossJoinLateral(newest);
}

// For each conversation with a user message in its main list, the newest time of
// one, in one statement (TOKI-037 R19). A conversation without one has no entry.
export async function listLastMessageTimes(
  tx: DbClient,
  conversationIds: readonly string[],
): Promise<Map<string, Date>> {
  const rows = await lastMessageTimesQuery(tx, conversationIds);
  return new Map(rows.map((row) => [row.conversationId, row.at]));
}
