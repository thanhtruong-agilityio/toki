import type { SystemLineType } from "@toki/shared";
import { uuidv7 } from "uuidv7";
import type {
  Change,
  ChangeHandler,
  ConversationChange,
  GetAccountsByIds,
} from "../conversations/index.js";
import { buildMessageEntry } from "./entry.js";
import { messages } from "./schema.js";

// The line a change writes, or null (TOKI-037 R16). A change of any other type
// writes none.
function lineOf(
  change: Change,
): { change: ConversationChange; type: SystemLineType } | null {
  switch (change.type) {
    case "channel_created":
    case "member_joined":
    case "members_added":
    case "member_left":
      return { change, type: change.type };
    case "details_changed":
      return change.fields?.includes("topic")
        ? { change, type: "topic_changed" }
        : null;
    default:
      return null;
  }
}

// The handler that writes a system line, in the transaction of the change. It
// is first in the list (R18): the line is inserted before any handler takes the
// counter lock. The workspace of the row is the one of the person who acted.
export function createSystemLineHandler(deps: {
  getAccountsByIds: GetAccountsByIds;
}): ChangeHandler {
  return async (tx, input) => {
    const line = lineOf(input);
    if (!line) return;
    const { change, type } = line;
    const [actor] = await deps.getAccountsByIds(tx, [change.actorId]);
    if (!actor) throw new Error("A system line has no account of its actor.");
    const [row] = await tx
      .insert(messages)
      .values({
        id: uuidv7(),
        workspaceId: actor.workspaceId,
        conversationId: change.conversationId,
        authorId: actor.id,
        kind: "system",
        systemType: type,
        // A topic change is about no person.
        systemUserIds: type === "topic_changed" ? [] : [...change.userIds],
        body: "",
        createdAt: change.at,
      })
      .returning();
    return { message: await buildMessageEntry(tx, row!) };
  };
}
