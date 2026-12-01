// Test-only: a fake socket and the connection made with the fakes. Only
// *.test.ts files import it.
import type { EventObject } from "@toki/shared";
import { vi } from "vitest";
import { fakeTimers } from "../api/test-support";
import { createConnection } from "./connection";
import type { ConnectionOptions, SocketLike } from "./types";

export class FakeSocket implements SocketLike {
  sent: unknown[] = [];
  texts: string[] = []; // what was sent, as text
  closed: { code: number; reason: string } | null = null;
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  constructor(readonly url: string) {}
  send(data: string) {
    this.texts.push(data);
    this.sent.push(JSON.parse(data));
  }
  close(code: number, reason: string) {
    this.closed = { code, reason };
  }
  // What the server does.
  open() {
    this.onopen?.();
  }
  frame(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  text(data: string) {
    this.onmessage?.({ data });
  }
  ready(eventNumber: number) {
    this.open();
    this.frame({ type: "ready", eventNumber });
  }
  event(number: number) {
    this.frame({ type: "event", event: event(number) });
  }
  end(code: number, reason = "") {
    this.onclose?.({ code, reason });
  }
}

export function fakeSockets() {
  const sockets: FakeSocket[] = [];
  return {
    sockets,
    last: () => sockets[sockets.length - 1]!,
    create(url: string): SocketLike {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
  };
}

export const event = (
  number: number,
  kind = "message.created",
): EventObject => ({
  number,
  kind,
  conversationId: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  data: {},
});

// Lets every settled promise run. No timer.
export const settle = async () => {
  for (let i = 0; i < 50; i += 1) await Promise.resolve();
};

export function setup(over: Partial<ConnectionOptions> = {}) {
  const sockets = fakeSockets();
  const clock = fakeTimers();
  const options = {
    url: "ws://toki.test/ws",
    timers: clock.timers,
    random: vi.fn(() => 0.5),
    catchUp: vi.fn(async (after: number) => ({
      events: [] as EventObject[],
      through: after,
      hasMore: false,
    })),
    onEvents: vi.fn(),
    reload: vi.fn(async () => 0),
    onUnauthenticated: vi.fn(),
    createSocket: sockets.create,
    ...over,
  };
  return {
    connection: createConnection(options),
    sockets,
    clock,
    options,
  };
}
