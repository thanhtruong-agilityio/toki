import type { MessageHistoryQuery, MessageHistoryResponse } from "@toki/shared";
import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import type { DbClient } from "../../db/client.js";
import { notFound } from "./access.js";
import {
  buildMessageEntries,
  type EntryReaders,
  type MessageRow,
} from "./entry.js";
import { inMainList } from "./last-times.js";
import { messages } from "./schema.js";

// The queries of the four ways to load history (TOKI-037 R11 to R14). Each
// compares the pair (created_at, id) of the anchor with the pair of the rows,
// so a page never repeats or skips a message when several share a time (R12).

const key = sql`(${messages.createdAt}, ${messages.id})`;

// The pair of the anchor. Its time is a scalar subquery, so the comparison
// stays in the database (no loss below a millisecond) and bounds the index
// scan. An id that is not a row of the main list gives a null time, and then no
// row compares.
const anchorKey = (conversationId: string, id: string) =>
  sql`((select anchor.created_at from ${messages} as anchor
        where anchor.id = ${id} and anchor.conversation_id = ${conversationId}
          and (anchor.parent_id is null or anchor.also_in_channel)), ${id}::uuid)`;

type Page = {
  // `upTo` is the anchor and what is older, for `around`.
  mode: "latest" | "before" | "after" | "upTo";
  anchor?: string;
  take: number;
};

// One side of a page, in the order the index gives it: newest first, except
// `after`. Exported for the test of the query plan.
export function pageQuery(
  db: DbClient,
  conversationId: string,
  { mode, anchor, take }: Page,
) {
  let bound: SQL | undefined;
  if (mode !== "latest") {
    const pair = anchorKey(conversationId, anchor!);
    if (mode === "before") bound = sql`${key} < ${pair}`;
    else if (mode === "after") bound = sql`${key} > ${pair}`;
    else bound = sql`${key} <= ${pair}`;
  }
  const order =
    mode === "after"
      ? [asc(messages.createdAt), asc(messages.id)]
      : [desc(messages.createdAt), desc(messages.id)];
  return db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), inMainList, bound))
    .orderBy(...order)
    .limit(take);
}

// True when the id is a row of the main list of the conversation. Asked only
// for an empty page, to tell "nothing there" from "no such message".
async function isInMainList(db: DbClient, conversationId: string, id: string) {
  const rows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.id, id),
        eq(messages.conversationId, conversationId),
        inMainList,
      ),
    )
    .limit(1);
  return rows.length === 1;
}

type Rows = { rows: MessageRow[]; hasOlder: boolean; hasNewer: boolean };

// The message named and its two sides, in one statement (R13).
async function around(
  db: DbClient,
  conversationId: string,
  anchor: string,
  limit: number,
): Promise<Rows> {
  const older = Math.floor((limit - 1) / 2);
  const newer = Math.ceil((limit - 1) / 2);
  // One row more on each side says whether there is more.
  const all: MessageRow[] = await unionAll(
    pageQuery(db, conversationId, { mode: "upTo", anchor, take: older + 2 }),
    pageQuery(db, conversationId, { mode: "after", anchor, take: newer + 1 }),
  ).orderBy(sql`created_at`, sql`id`);
  const at = all.findIndex((row) => row.id === anchor);
  if (at < 0) throw notFound();
  const from = Math.max(0, at - older);
  const to = at + newer + 1;
  return {
    rows: all.slice(from, to),
    hasOlder: from > 0,
    hasNewer: all.length > to,
  };
}

async function readRows(
  db: DbClient,
  conversationId: string,
  query: MessageHistoryQuery,
): Promise<Rows> {
  const { limit, before, after } = query;
  if (query.around !== undefined) {
    return around(db, conversationId, query.around, limit);
  }
  const anchor = before ?? after;
  const mode = before ? "before" : after ? "after" : "latest";
  const found = await pageQuery(db, conversationId, {
    mode,
    anchor,
    take: limit + 1,
  });
  if (found.length === 0 && anchor !== undefined) {
    if (!(await isInMainList(db, conversationId, anchor))) throw notFound();
  }
  const more = found.length > limit;
  const rows = found.slice(0, limit);
  if (mode === "after") {
    // The anchor itself is older than every row.
    return { rows, hasOlder: true, hasNewer: more };
  }
  // Newest first from the database; the answer is oldest first. Before an
  // anchor, the anchor itself is newer than every row.
  return { rows: rows.reverse(), hasOlder: more, hasNewer: mode === "before" };
}

export async function readHistory(
  db: DbClient,
  conversationId: string,
  query: MessageHistoryQuery,
  readers: EntryReaders,
): Promise<MessageHistoryResponse> {
  const { rows, hasOlder, hasNewer } = await readRows(
    db,
    conversationId,
    query,
  );
  return {
    messages: await buildMessageEntries(db, rows, readers),
    hasOlder,
    hasNewer,
  };
}
