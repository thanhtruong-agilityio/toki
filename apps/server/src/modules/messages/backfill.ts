import { and, eq, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "../../db/client.js";
import { listGeneralMemberJoins } from "../conversations/index.js";
import { messages } from "./schema.js";

// Writes the "joined" line of each person of #general who has none, at the time
// of the member row, and returns how many it wrote (TOKI-037 R26). The first
// Admin, who created the channel, gets no line. It records no change: the lines
// are in the past, and a client sees them at its next load of history.
export async function backfillGeneralJoinLines(
  db: Db,
  input: { workspaceId: string },
): Promise<number> {
  return db.transaction(
    async (tx) => {
      // One run at a time for a workspace: a second one waits here and then
      // reads the lines of the first. A lock of its own, so no send waits.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('backfill:join-lines'), hashtext(${input.workspaceId}))`,
      );
      // The members first: a member row that is visible here has its line, if
      // it has one, committed too.
      const joins = await listGeneralMemberJoins(tx, input.workspaceId);
      if (joins.length === 0) return 0;
      const lines = await tx
        .select({ userIds: messages.systemUserIds })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, joins[0]!.conversationId),
            eq(messages.kind, "system"),
            eq(messages.systemType, "member_joined"),
          ),
        );
      const named = new Set(lines.flatMap((line) => line.userIds ?? []));
      const missing = joins.filter(
        (join) => join.userId !== join.createdBy && !named.has(join.userId),
      );
      for (const join of missing) {
        await tx.insert(messages).values({
          id: uuidv7(),
          workspaceId: input.workspaceId,
          conversationId: join.conversationId,
          authorId: join.userId,
          kind: "system",
          systemType: "member_joined",
          systemUserIds: [join.userId],
          body: "",
          createdAt: join.joinedAt,
        });
      }
      return missing.length;
    },
    { isolationLevel: "read committed" },
  );
}
