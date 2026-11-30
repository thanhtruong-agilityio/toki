// Test-only (TOKI-038): a socket with no network. It records what the server
// sends, parses every frame with the shared schemas (R12), and lets a test play
// the client.
import {
  EVENT_DATA_SCHEMAS,
  serverFrameSchema,
  type EventKind,
  type ServerFrame,
} from "@toki/shared";
import type { Socket } from "../../src/modules/realtime/registry.js";

export function parseServerFrame(text: string): ServerFrame {
  const frame = serverFrameSchema.parse(JSON.parse(text));
  if (
    frame.type === "event" &&
    Object.hasOwn(EVENT_DATA_SCHEMAS, frame.event.kind)
  ) {
    EVENT_DATA_SCHEMAS[frame.event.kind as EventKind].parse(frame.event.data);
  }
  return frame;
}

export class FakeSocket implements Socket {
  bufferedAmount = 0;
  readonly sent: string[] = [];
  // The close the server asked for, or the client made.
  closed: { code: number; reason: string } | null = null;
  terminated = false;
  // A test that makes the next sends fail, or that never answers a close.
  failSends = false;
  silentClose = false;
  onSend: ((frame: ServerFrame) => void) | null = null;
  private readonly listeners: Record<string, ((...args: never[]) => void)[]> =
    {};

  send(data: string): void {
    if (this.failSends) throw new Error("the socket is broken");
    this.sent.push(data);
    this.onSend?.(parseServerFrame(data));
  }

  close(code: number, reason: string): void {
    if (this.closed) return;
    this.closed = { code, reason };
    if (!this.silentClose) queueMicrotask(() => this.emitClose(code, reason));
  }

  terminate(): void {
    this.terminated = true;
    this.closed ??= { code: 1006, reason: "" };
    queueMicrotask(() => this.emitClose(1006, ""));
  }

  on(event: string, listener: (...args: never[]) => void): this {
    (this.listeners[event] ??= []).push(listener);
    return this;
  }

  // ---- the client side

  say(frame: unknown, isBinary = false): void {
    const text = typeof frame === "string" ? frame : JSON.stringify(frame);
    this.emit("message", Buffer.from(text), isBinary);
  }

  hangUp(code = 1000, reason = ""): void {
    this.closed ??= { code, reason };
    this.emitClose(code, reason);
  }

  frames(): ServerFrame[] {
    return this.sent.map(parseServerFrame);
  }

  // The numbers of the events it received, in order.
  numbers(): number[] {
    return this.frames().flatMap((f) =>
      f.type === "event" ? [f.event.number] : [],
    );
  }

  private ended = false;
  private emitClose(code: number, reason: string) {
    if (this.ended) return;
    this.ended = true;
    this.emit("close", code, Buffer.from(reason));
  }

  private emit(event: string, ...args: unknown[]) {
    for (const listener of this.listeners[event] ?? []) {
      (listener as (...a: unknown[]) => void)(...args);
    }
  }
}
