import { eq } from "drizzle-orm";
import type { DbClient } from "../../db/client.js";
import { conversations } from "./schema.js";

// Locks the row of a conversation to the end of the caller's transaction, for a
// writer in another module (TOKI-037 R8). `share` lets other sends run and
// makes a leave, an archive and a removal wait; `no key update` makes the
// writers of one conversation take turns. A missing row locks nothing: the
// caller reads the facts after it.
export async function lockConversation(
  tx: DbClient,
  conversationId: string,
  strength: "share" | "no key update",
): Promise<void> {
  await tx
    .select({ id: conversations.id })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .for(strength);
}
