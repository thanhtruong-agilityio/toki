// The order of the events handed over: the cursor, the queue, the catch-up and
// the reload (TOKI-039 R9, R10, R16, R17). One for each run of the connection.
import type { EventObject } from "@toki/shared";
import type { ConnectionOptions } from "./types";

export type DeliveryDeps = Pick<
  ConnectionOptions,
  "catchUp" | "onEvents" | "reload"
> & {
  // The cursor or catchingUp may have changed.
  changed: () => void;
  // Drops the socket now attached.
  drop: (reason: string) => void;
  sessionEnded: () => void;
  report: (error: unknown) => void;
};

export type Delivery = {
  cursor(): number;
  catchingUp(): boolean;
  // The socket got its `ready` frame.
  attach(readyNumber: number, signal: AbortSignal): void;
  push(event: EventObject): void;
  // An event frame whose envelope is not valid.
  badFrame(): void;
  // The socket is gone; the cursor stays.
  detach(): void;
  close(): void;
};

export function createDelivery(start: number, deps: DeliveryDeps): Delivery {
  void deps;
  const cursor = start;
  return {
    cursor: () => cursor,
    catchingUp: () => false,
    attach() {},
    push() {},
    badFrame() {},
    detach() {},
    close() {},
  };
}
