// The public surface of this module (TOKI-036 R24): the event log. No table and
// not appendEvent: code that changes data does not write events itself.
export type { EventInput, StoredEvent } from "./append.js";
export { recordEvent } from "./record.js";
export { lockEventCounter } from "./lock.js";
export {
  getLastEventNumber,
  getOldestEventNumber,
  readEventsAfter,
} from "./read.js";
export { pruneEvents, startEventPruning } from "./prune.js";
export { registerEventsRoute } from "./events-route.js";
export type { EventsRouteDeps } from "./events-route.js";
export { registerGateway } from "./handshake.js";
export type { GatewayOptions } from "./handshake.js";
export type { Gateway, GatewayDeps } from "./gateway.js";
export {
  onClientFrame,
  onConnectionClosed,
  onConnectionOpened,
  publishLive,
} from "./hub.js";
export type { ClientFrameHandler, ConnectionNotice } from "./hub.js";
export type { Audience } from "./registry.js";
export { toEventObject } from "./event-object.js";
export { createConversationEventHandler } from "./conversation-events.js";
export type { EventChange } from "./conversation-events.js";
