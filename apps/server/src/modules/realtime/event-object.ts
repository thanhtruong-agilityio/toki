import type { EventObject } from "@toki/shared";
import type { StoredEvent } from "./append.js";

// The one mapping from a row of the log to the event of a frame (TOKI-038 R12):
// the log says `type` and `payload`, a frame says `kind` and `data`.
export function toEventObject(row: StoredEvent): EventObject {
  return {
    number: row.number,
    kind: row.type,
    conversationId: row.conversationId,
    createdAt: row.createdAt.toISOString(),
    data: row.payload,
  };
}
