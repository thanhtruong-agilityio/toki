// The events a client missed (TOKI-039 R3 to R6): whether the number can still
// be served, the page after it and the audience of each event. Every read is on
// the transaction of the caller, which sees one state.
import { CATCH_UP_GAP_MAX, type CatchUpAnswer } from "@toki/shared";
import type { Tx } from "../../db/client.js";
import type { StoredEvent } from "./append.js";
import { toEventObject } from "./event-object.js";
import {
  getLastEventNumber,
  getOldestEventNumber,
  readEventsAfter,
} from "./read.js";

export type MissedEventsDeps = {
  // The conversations the person listens to now, the same as the websocket's.
  listConversationIdsOfUser: (tx: Tx, userId: string) => Promise<string[]>;
};

// null: the events after `after` can no longer be served (R6).
export async function readMissedEvents(
  tx: Tx,
  input: {
    workspaceId: string;
    userId: string;
    after: number;
    limit: number;
  },
  deps: MissedEventsDeps,
): Promise<CatchUpAnswer | null> {
  const { workspaceId, userId, after, limit } = input;
  const last = await getLastEventNumber(tx, workspaceId);
  const oldest = await getOldestEventNumber(tx, workspaceId);
  const expired =
    after > last ||
    (oldest === null ? after !== last : after + 1 < oldest) ||
    last - after > CATCH_UP_GAP_MAX;
  if (expired) return null;

  const mine = new Set(await deps.listConversationIdsOfUser(tx, userId));
  const raw = await readEventsAfter(tx, workspaceId, after, limit);
  // A page that is not full reaches the last number of the snapshot (R5).
  const full = raw.length === limit;
  const through = full ? raw[raw.length - 1]!.number : last;
  const heard = (event: StoredEvent) =>
    event.scope === "workspace" ||
    (event.scope === "user"
      ? event.userId === userId
      : mine.has(event.conversationId!));
  return {
    events: raw.filter(heard).map(toEventObject),
    through,
    hasMore: full && through < last,
  };
}
