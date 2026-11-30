// Test-only (TOKI-038): a real websocket client that keeps what the server
// sends, parsed with the shared schemas, and how the connection ended.
import type { ServerFrame } from "@toki/shared";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import type { Harness } from "../auth/test-harness.js";
import { parseServerFrame } from "./fake-socket.js";
import { until } from "./gateway-harness.js";

export type Client = Awaited<ReturnType<typeof openClient>>;

export async function listenOn(h: Harness) {
  await h.app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = h.app.server.address() as AddressInfo;
  return `ws://127.0.0.1:${port}/ws`;
}

export async function openClient(
  url: string,
  headers: Record<string, string> = {},
) {
  const socket = new WebSocket(url, { headers });
  const frames: ServerFrame[] = [];
  let end: { code: number; reason: string } | null = null;
  socket.on("message", (data) => frames.push(parseServerFrame(String(data))));
  socket.on("close", (code, reason) => {
    end = { code, reason: reason.toString() };
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
  });
  return {
    socket,
    frames,
    end: () => end,
    events: () => frames.flatMap((f) => (f.type === "event" ? [f.event] : [])),
    async ready() {
      await until(() => frames.length > 0 || end !== null);
      const [first] = frames;
      if (first?.type !== "ready") {
        throw new Error(`no ready frame: ${JSON.stringify({ first, end })}`);
      }
      return first.eventNumber;
    },
    async closed() {
      await until(() => end !== null);
      return end!;
    },
    close: () => socket.close(),
  };
}

// The status and the body of an upgrade that was refused.
export function refusal(url: string, headers: Record<string, string>) {
  const socket = new WebSocket(url, { headers });
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    socket.once("open", () => reject(new Error("the socket opened")));
    socket.on("error", () => {});
    socket.once("unexpected-response", (request, response) => {
      let body = "";
      response.on("data", (chunk) => (body += String(chunk)));
      response.on("end", () => {
        request.destroy();
        resolve({ status: response.statusCode!, body });
      });
    });
  });
}
