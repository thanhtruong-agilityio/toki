import { connect, type Socket } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bearer, makeSession } from "../auth/session-fixtures.js";
import { createHarness, type Harness } from "../auth/test-harness.js";
import { listenOn, openClient } from "./ws-client.js";

// Node hands every request that asks for an upgrade to the websocket plugin,
// for any path. Only an upgraded /ws keeps its socket (TOKI-038 R1, R26).
let h: Harness;
let url: string;
let port: number;
beforeAll(async () => {
  h = await createHarness();
  url = await listenOn(h);
  port = Number(new URL(url).port);
});
afterAll(async () => {
  await h?.close();
});

// Sends one request that asks for an upgrade and never closes its own side.
// Resolves with the status line and whether the server closed the socket.
function ask(
  to: number,
  path: string,
  options: { upgrade?: string; method?: string; waitMs?: number } = {},
) {
  const { upgrade = "websocket", method = "GET", waitMs = 1000 } = options;
  return new Promise<{ status: string; closed: boolean; socket: Socket }>(
    (resolve, reject) => {
      const socket = connect({ port: to, host: "127.0.0.1" }, () =>
        socket.write(
          `${method} ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: ${upgrade}\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`,
        ),
      );
      let data = "";
      const done = (closed: boolean) => {
        clearTimeout(timer);
        resolve({ status: data.split("\r\n")[0] ?? "", closed, socket });
      };
      const timer = setTimeout(() => done(false), waitMs);
      socket.on("data", (chunk) => (data += String(chunk)));
      socket.on("end", () => done(true));
      socket.on("error", reject);
    },
  );
}

describe("a request for an upgrade that is not the websocket", () => {
  it.each([
    ["the health check", "/healthz", {}, 200],
    ["an unknown path", "/nope", {}, 404],
    ["a route of the API", "/api/v1/bootstrap", {}, 401],
    ["another protocol", "/healthz", { upgrade: "h2c" }, 200],
    ["another method on /ws", "/ws", { method: "POST" }, 404],
  ])(
    "R1: %s is answered and its socket closed",
    async (_label, path, options, status) => {
      const answer = await ask(port, path, options);
      answer.socket.destroy();
      expect(answer.status).toContain(` ${status} `);
      expect(answer.closed).toBe(true);
    },
  );

  // A path that cannot be decoded is answered without any hook of the app.
  it("R1: a malformed path does not keep its socket", async () => {
    const answer = await ask(port, "/%E0%A4%A", { waitMs: 4000 });
    answer.socket.destroy();
    expect(answer.status).toContain(" 400 ");
    expect(answer.closed).toBe(true);
  });

  it("R26: leaves a websocket open past the limit of an unanswered upgrade", async () => {
    const id = await h.addUser("stays@example.com");
    const session = await makeSession(h, id);
    const client = await openClient(url, bearer(session.secret));
    await client.ready();
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(client.end()).toBeNull();
    client.close();
  });

  it("R26: holds no shutdown", async () => {
    const other = await createHarness();
    const address = await listenOn(other);
    const to = Number(new URL(address).port);
    const held = [
      await ask(to, "/healthz", { waitMs: 300 }),
      await ask(to, "/%E0%A4%A", { waitMs: 300 }),
    ];
    const started = Date.now();
    await other.close();
    expect(Date.now() - started).toBeLessThan(4000);
    for (const answer of held) answer.socket.destroy();
  }, 15_000);
});
