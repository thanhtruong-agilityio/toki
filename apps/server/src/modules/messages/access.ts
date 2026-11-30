import {
  ErrorCodes,
  type ConversationFacts,
  type canReadConversation,
} from "@toki/shared";
import type { DbClient } from "../../db/client.js";
import { AppError } from "../../errors.js";
import type { getConversationFacts } from "../conversations/index.js";

export type Actor = { id: string; role: string };

export type AccessDeps = {
  getConversationFacts: typeof getConversationFacts;
  canReadConversation: typeof canReadConversation;
};

export const notFound = () =>
  new AppError(404, ErrorCodes.notFound, "No such conversation.");

// A refusal that is the server's own failure. The server makes its message, so
// the log may hold it.
export class PermissionFailure extends Error {}

// The answer to a refusal of a permission function (TOKI-037 R2). The body
// holds no text of a message and no name.
export function refusalOf(reason: string): Error {
  switch (reason) {
    case "not_a_member":
      return new AppError(
        403,
        ErrorCodes.forbidden,
        "You are not allowed to do this.",
      );
    case "channel_archived":
      return new AppError(
        409,
        ErrorCodes.channelArchived,
        "The channel is archived.",
      );
    default:
      // fact_missing, unknown_role and anything else: a server failure.
      return new PermissionFailure(
        `A permission function refused with ${reason}.`,
      );
  }
}

// Steps 2 and 3 of R1: an unknown conversation, and a private channel, direct
// message or group the person is not in, answer the same 404 before any
// permission function runs (BR-10).
export async function checkRead(
  deps: AccessDeps,
  client: DbClient,
  actor: Actor,
  conversationId: string,
): Promise<ConversationFacts> {
  const facts = await deps.getConversationFacts(
    client,
    actor.id,
    conversationId,
  );
  if (!facts || (facts.kind !== "public_channel" && !facts.isMember)) {
    throw notFound();
  }
  const decision = deps.canReadConversation(actor, facts);
  if (!decision.allowed) throw refusalOf(decision.reason);
  return facts;
}
