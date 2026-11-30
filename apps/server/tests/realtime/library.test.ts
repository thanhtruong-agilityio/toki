import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket, { type WebSocket as ServerSocket } from "ws";

// What the gateway assumes of `@fastify/websocket` and `ws` (TOKI-038 concern 13,
// a to d and f), checked against the installed versions. A behaviour that stops
// holding changes the requirement that depends on it.

const apps: FastifyInstance[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

type Options = {
  preClose?: (socket: () => ServerSocket | undefined) => void;
  refuse?: boolean;
};

async function start(options: Options = {}) {
  const app = Fastify();
  let socket: ServerSocket | undefined;
  const { preClose } = options;
  await app.register(websocket, {
    options: { maxPayload: 4096 },
    ...(preClose
      ? {
          preClose: (done: () => void) => {
            preClose(() => socket);
            done();
          },
        }
      : {}),
  });
  app.route({
    method: "GET",
    url: "/ws",
    onRequest: async (_request, reply) => {
      if (options.refuse) return reply.code(403).send({ refused: true });
    },
    handler: async () => ({ plain: true }),
    wsHandler: (connected) => {
      socket = connected;
    },
  });
  await app.listen({ port: 0, host: "127.0.0.1" });
  apps.push(app);
  const { port } = app.server.address() as AddressInfo;
  return {
    app,
    http: `http://127.0.0.1:${port}/ws`,
    ws: `ws://127.0.0.1:${port}/ws`,
    socket: () => socket,
  };
}

const opened = (client: WebSocket) =>
  new Promise<void>((resolve, reject) => {
    client.once("open", () => resolve());
    client.once("error", reject);
  });

const closed = (client: WebSocket) =>
  new Promise<{ code: number; reason: string }>((resolve) => {
    client.once("close", (code, reason) =>
      resolve({ code, reason: reason.toString() }),
    );
  });

describe("what the websocket library does (concern 13)", () => {
  it("R6: a plain GET reaches `handler` and an upgrade reaches `wsHandler`", async () => {
    const server = await start();
    const plain = await fetch(server.http);
    expect(await plain.json()).toEqual({ plain: true });
    expect(server.socket()).toBeUndefined();

    const client = new WebSocket(server.ws);
    await opened(client);
    expect(server.socket()).toBeDefined();
  });

  it("R4: a refusal in `onRequest` answers before the upgrade", async () => {
    const server = await start({ refuse: true });
    const client = new WebSocket(server.ws);
    const status = await new Promise<number | undefined>((resolve) => {
      client.once("unexpected-response", (request, response) => {
        resolve(response.statusCode);
        request.destroy();
      });
      client.on("error", () => {});
    });
    expect(status).toBe(403);
    expect(server.socket()).toBeUndefined();
  });

  it("R25: a frame above `maxPayload` closes with 1009", async () => {
    const server = await start();
    const client = new WebSocket(server.ws);
    await opened(client);
    const end = closed(client);
    client.send("x".repeat(4097));
    expect((await end).code).toBe(1009);
  });

  it("R19: the server socket tells what it has buffered", async () => {
    const server = await start();
    const client = new WebSocket(server.ws);
    await opened(client);
    expect(typeof server.socket()!.bufferedAmount).toBe("number");
  });

  it("R26: with our own `preClose`, the app closes sockets with our code", async () => {
    const server = await start({
      preClose: (socket) => socket()?.close(1001, "going_away"),
    });
    const client = new WebSocket(server.ws);
    await opened(client);
    const end = closed(client);
    await server.app.close();
    expect(await end).toEqual({ code: 1001, reason: "going_away" });
  });

  it("R26: without it, the library closes them with no code of ours", async () => {
    const server = await start();
    const client = new WebSocket(server.ws);
    await opened(client);
    const end = closed(client);
    await server.app.close();
    expect((await end).code).not.toBe(1001);
  });
});
