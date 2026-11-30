import type { Audience } from "./registry.js";

// What other modules use to add to the websocket (TOKI-038 R27, R31). The
// listeners are of the process, like `onMemberChanged`, so a module registers
// without a gateway in hand.

type Log = { error(fields: object, message: string): void };

export type ConnectionNotice = { connectionId: string; accountId: string };
type ConnectionListener = (notice: ConnectionNotice) => void;

export type ClientFrameHandler = (
  accountId: string,
  frame: Record<string, unknown>,
  // Whether the person of the connection listens to a conversation (R25).
  canListen: (conversationId: string) => boolean,
  connectionId: string,
) => void | Promise<void>;

// The gateways that run, so that a live notice reaches their connections.
export const runningGateways = new Set<{
  publishLive(
    audience: Audience,
    kind: string,
    data: Record<string, unknown>,
  ): void;
}>();

const handlers = new Map<string, ClientFrameHandler>();
const listeners = {
  opened: new Set<ConnectionListener>(),
  closed: new Set<ConnectionListener>(),
};

// A frame that has no number and is not in the log.
export function publishLive(
  audience: Audience,
  kind: string,
  data: Record<string, unknown>,
): void {
  for (const gateway of runningGateways) {
    gateway.publishLive(audience, kind, data);
  }
}

// One handler for a type of client frame; the last one registered wins.
export function onClientFrame(
  type: string,
  handler: ClientFrameHandler,
): () => void {
  handlers.set(type, handler);
  return () => {
    if (handlers.get(type) === handler) handlers.delete(type);
  };
}

export const clientFrameHandler = (type: string) => handlers.get(type);

function listen(which: keyof typeof listeners, listener: ConnectionListener) {
  listeners[which].add(listener);
  return () => void listeners[which].delete(listener);
}

export const onConnectionOpened = (listener: ConnectionListener) =>
  listen("opened", listener);
export const onConnectionClosed = (listener: ConnectionListener) =>
  listen("closed", listener);

// Calls every listener at once. One that throws is logged with the id and does
// not stop the others.
export function announce(
  which: keyof typeof listeners,
  notice: ConnectionNotice,
  log: Log,
): void {
  for (const listener of [...listeners[which]]) {
    try {
      listener(notice);
    } catch {
      log.error(
        { connectionId: notice.connectionId },
        "a connection listener failed",
      );
    }
  }
}
