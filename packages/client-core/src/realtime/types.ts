// The shapes of the connection (TOKI-039, Design "Contract table").
import type { CatchUpAnswer, EventObject, LiveFrame } from "@toki/shared";
import type { Timers } from "../api/client";

// What the connection needs of a socket; the WebSocket of the platform has it.
export type SocketLike = {
  send(data: string): void;
  close(code: number, reason: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
};

export type ConnectionStatus =
  "idle" | "connecting" | "online" | "offline" | "stopped";

// Replaced for each change, never changed.
export type ConnectionState = Readonly<{
  status: ConnectionStatus;
  catchingUp: boolean;
  // The reason of a stop the connection made itself, else null.
  stoppedBy: string | null;
  // The highest event number applied.
  cursor: number;
}>;

export type ConnectionOptions = {
  url: string;
  timers: Timers;
  // A number from 0 up to but not including 1.
  random: () => number;
  catchUp: (after: number, signal?: AbortSignal) => Promise<CatchUpAnswer>;
  // Gets the events in number order, one batch at a time.
  onEvents: (events: EventObject[]) => void | Promise<void>;
  // A new first load; resolves with its event number.
  reload: () => Promise<number>;
  onUnauthenticated: (code: string) => void;
  createSocket?: (url: string) => SocketLike;
};

export type Connection = {
  start(number: number): void;
  stop(): void;
  retryNow(): void;
  suspect(): void;
  send(frame: unknown): boolean;
  subscribeLive(listener: (frame: LiveFrame) => void): () => void;
  subscribe(listener: () => void): () => void;
  getState(): ConnectionState;
};
