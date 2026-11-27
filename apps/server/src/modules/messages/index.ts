// The public surface of this module (TOKI-036 R24). The table is never exported
// from here.
export { buildMessageEntries, buildMessageEntry } from "./entry.js";
export type { EntryReader, EntryReaders, MessageRow } from "./entry.js";
export { createSystemLineHandler } from "./system-lines.js";
