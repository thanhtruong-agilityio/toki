import {
  ErrorCodes,
  type Clock,
  type ConversationFacts,
  type MentionDelta,
  type MessageEntry,
  type SendMessageBody,
  type canPostInConversation,
} from "@toki/shared";
import { and, desc, eq } from "drizzle-orm";
import type { DbClient, Tx } from "../../db/client.js";
import { AppError } from "../../errors.js";
import {
  listMemberIds,
  lockConversation,
  type GetAccountsByIds,
  type RecordChange,
} from "../conversations/index.js";
import { checkRead, refusalOf, type AccessDeps, type Actor } from "./access.js";
import {
  buildMessageEntry,
  type EntryReaders,
  type MessageRow,
} from "./entry.js";
import { inMainList, listLastMessageTimes } from "./last-times.js";
import { messages } from "./schema.js";

// Stores the mentions of a new message and says what changed (TOKI-050 R6).
export type SaveMentions = (
  tx: Tx,
  input: {
    conversation: ConversationFacts;
    actor: Actor;
    messageId: string;
    text: string;
  },
) => Promise<MentionDelta>;

export type SendDeps = AccessDeps & {
  db: DbClient;
  clock: Clock;
  getAccountsByIds: GetAccountsByIds;
  recordChange: RecordChange;
  // The counter lock of the workspace, given by the app: this module imports
  // nothing of `realtime`.
  lockEventCounter: (tx: Tx, workspaceId: string) => Promise<void>;
  canPostInConversation: typeof canPostInConversation;
  readers: EntryReaders;
  saveMentions: SaveMentions;
};

export type SendResult = { status: 200 | 201; message: MessageEntry };

const findById = async (
  tx: Tx,
  id: string,
): Promise<MessageRow | undefined> => {
  const [row] = await tx
    .select()
    .from(messages)
    .where(eq(messages.id, id))
    .limit(1);
  return row;
};

// A repeat is a read (R5): the stored message as it stands, built with every
// reader. Any other row of the id is one answer that confirms only that the id
// is taken. The text of the request is not compared.
async function repeatOf(
  deps: SendDeps,
  tx: Tx,
  row: MessageRow,
  conversationId: string,
  actorId: string,
): Promise<SendResult> {
  if (
    row.conversationId !== conversationId ||
    row.authorId !== actorId ||
    row.kind !== "user"
  ) {
    throw new AppError(
      409,
      ErrorCodes.messageIdInUse,
      "This message id is already in use.",
    );
  }
  return {
    status: 200,
    message: await buildMessageEntry(tx, row, deps.readers),
  };
}

// One send in one transaction (R3 to R10, R20). The locks are taken in this
// order: the account rows, the conversation row, and last the counter row of
// the workspace; the time of the message is set after the last one.
export async function sendMessage(
  deps: SendDeps,
  account: Actor,
  conversationId: string,
  body: SendMessageBody,
): Promise<SendResult> {
  const before = await checkRead(deps, deps.db, account, conversationId);
  // The members of a direct message never change, so this read needs no lock
  // (R7).
  const otherId =
    before.kind === "dm"
      ? (await listMemberIds(deps.db, conversationId)).find(
          (id) => id !== account.id,
        )
      : undefined;
  return deps.db.transaction(
    async (tx): Promise<SendResult> => {
      const accounts = await deps.getAccountsByIds(
        tx,
        otherId ? [account.id, otherId] : [account.id],
        { lock: "share" },
      );
      const sender = accounts.find((a) => a.id === account.id);
      if (!sender) {
        throw new AppError(
          401,
          ErrorCodes.unauthenticated,
          "A session is required.",
        );
      }
      if (sender.status === "deactivated") {
        throw new AppError(
          401,
          ErrorCodes.accountDeactivated,
          "This account is deactivated.",
        );
      }
      // A direct message is locked so that exactly one request finds its first
      // message (R20).
      await lockConversation(
        tx,
        conversationId,
        before.kind === "dm" ? "no key update" : "share",
      );
      const actor = { id: sender.id, role: sender.role };
      const facts = await checkRead(deps, tx, actor, conversationId);
      const found = await findById(tx, body.id);
      if (found) return repeatOf(deps, tx, found, conversationId, actor.id);

      const decision = deps.canPostInConversation(actor, facts);
      if (!decision.allowed) throw refusalOf(decision.reason);
      const other = accounts.find((a) => a.id === otherId);
      if (other?.status === "deactivated") {
        throw new AppError(
          409,
          ErrorCodes.conversationReadOnly,
          "This conversation is read-only.",
        );
      }
      const reveals =
        facts.kind === "dm" &&
        !(await listLastMessageTimes(tx, [conversationId])).has(conversationId);

      // The last lock of a send (R9). After it the newest time of the list is
      // read, then the clock: the message is strictly later than every message
      // that committed before it, whatever the clock says.
      await deps.lockEventCounter(tx, sender.workspaceId);
      const [newest] = await tx
        .select({ createdAt: messages.createdAt })
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), inMainList))
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(1);
      const now = deps.clock.now();
      const createdAt = new Date(
        newest ? Math.max(now, newest.createdAt.getTime() + 1) : now,
      );
      const [row] = await tx
        .insert(messages)
        .values({
          id: body.id,
          workspaceId: sender.workspaceId,
          conversationId,
          authorId: actor.id,
          kind: "user",
          body: body.text,
          createdAt,
        })
        .onConflictDoNothing({ target: messages.id })
        .returning();
      if (!row) {
        // Another request stored the id after the read above.
        return repeatOf(
          deps,
          tx,
          (await findById(tx, body.id))!,
          conversationId,
          actor.id,
        );
      }
      const mentionDelta = await deps.saveMentions(tx, {
        conversation: facts,
        actor,
        messageId: row.id,
        text: body.text,
      });
      // A new message has no reaction, pin or card yet (R27).
      const { listMentions, listFiles } = deps.readers;
      const message = await buildMessageEntry(tx, row, {
        listMentions,
        listFiles,
      });
      const change = { actorId: actor.id, conversationId, at: createdAt };
      if (reveals) {
        await deps.recordChange(tx, {
          ...change,
          type: "direct_conversation_appeared",
          userIds: [actor.id, otherId!],
        });
      }
      // The last statement of the transaction (R10).
      await deps.recordChange(tx, {
        ...change,
        type: "message_created",
        userIds: [],
        message,
        mentionDelta,
      });
      return { status: 201, message };
    },
    { isolationLevel: "read committed" },
  );
}
