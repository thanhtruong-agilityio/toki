import {
  MessageHistoryQuerySchema,
  SendMessageBodySchema,
  UUID_PATTERN,
  canPostInConversation,
  canReadConversation,
  type MentionDelta,
} from "@toki/shared";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { z, ZodError } from "zod";
import type { Tx } from "../../db/client.js";
import { AppError } from "../../errors.js";
import { getConversationFacts } from "../conversations/index.js";
import { checkRead } from "./access.js";
import { readHistory } from "./history.js";
import { sendMessage, type SendDeps } from "./send.js";

// Options that later tickets give and use (R18); this ticket calls none of
// them. The owner of each narrows its type.
export type LaterDeps = {
  publishLive?: (audience: unknown, kind: string, data: unknown) => void;
  linkAttachments?: (
    tx: Tx,
    input: {
      messageId: string;
      conversationId: string;
      workspaceId: string;
      actorId: string;
      fileIds: string[];
    },
  ) => Promise<void>;
  hasAttachments?: (tx: Tx, messageId: string) => Promise<boolean>;
  readRecord?: (input: unknown) => Promise<unknown>;
};

export type MessageDeps = SendDeps & LaterDeps;

type Needed =
  "db" | "clock" | "getAccountsByIds" | "recordChange" | "lockEventCounter";

export type MessageDepsInput = Pick<MessageDeps, Needed> &
  Partial<Omit<MessageDeps, Needed>>;

const noMentions = async (): Promise<MentionDelta> => ({
  mentions: { userIds: [], channel: false },
  added: [],
  removed: [],
  channelAdded: false,
  channelRemoved: false,
});

const ConversationIdSchema = z.string().regex(UUID_PATTERN);

// A failed query of Drizzle carries its parameters in the message, and the
// shared handler logs the error: the text of a message would reach the log
// (R23). A known error passes; any other failure becomes an error that holds
// the Postgres code and the constraint name and nothing else.
function toSafeError(error: unknown): Error {
  if (error instanceof AppError || error instanceof ZodError) return error;
  for (let e: unknown = error, depth = 0; e && depth < 4; depth += 1) {
    if (typeof e !== "object") break;
    const { code, constraint_name: constraint } = e as {
      code?: unknown;
      constraint_name?: unknown;
    };
    if (typeof code === "string") {
      const name = typeof constraint === "string" ? `, ${constraint}` : "";
      return new Error(`The message request failed (${code}${name}).`);
    }
    e = (e as { cause?: unknown }).cause;
  }
  const kind = error instanceof Error ? error.name : "error";
  return new Error(`The message request failed (${kind}).`);
}

type Handler = (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<unknown>;

const guarded =
  (work: Handler): Handler =>
  async (request, reply) => {
    try {
      return await work(request, reply);
    } catch (error) {
      throw toSafeError(error);
    }
  };

const conversationIdOf = (request: FastifyRequest) =>
  ConversationIdSchema.parse((request.params as { id: string }).id);

// The routes of the message API. Registered in the /api/v1 scope, so the
// session hook of the app has already put the account on every request. Later
// tickets register their routes here, from their own files.
export function messageRoutes(input: MessageDepsInput): FastifyPluginAsync {
  const deps: MessageDeps = {
    getConversationFacts,
    canReadConversation,
    canPostInConversation,
    readers: {},
    saveMentions: noMentions,
    ...input,
  };
  return async (scope) => {
    scope.post(
      "/conversations/:id/messages",
      guarded(async (request, reply) => {
        const account = request.account!;
        const id = conversationIdOf(request);
        const body = SendMessageBodySchema.parse(request.body ?? {});
        const { status, message } = await sendMessage(
          deps,
          { id: account.id, role: account.role },
          id,
          body,
        );
        reply.code(status);
        return { message };
      }),
    );
    scope.get(
      "/conversations/:id/messages",
      guarded(async (request) => {
        const account = request.account!;
        const id = conversationIdOf(request);
        const query = MessageHistoryQuerySchema.parse(request.query);
        // Every read of history passes the facts and the permission function.
        await checkRead(
          deps,
          deps.db,
          { id: account.id, role: account.role },
          id,
        );
        return readHistory(deps.db, id, query, deps.readers);
      }),
    );
  };
}
