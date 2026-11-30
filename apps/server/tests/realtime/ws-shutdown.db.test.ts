import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { bearer, makeSession } from "../auth/session-fixtures.js";
import { createHarness, type Harness } from "../auth/test-harness.js";
import { FakeSocket } from "./fake-socket.js";
import {
  createGatewayHarness,
  silentListen,
  type GatewayHarness,
} from "./gateway-harness.js";
import { gate } from "./helpers.js";
import { listenOn, openClient } from "./ws-client.js";

// The server stops (TOKI-038 R26).
let h: GatewayHarness;
beforeAll(async () => {
  h = await createGatewayHarness();
});
afterAll(async () => {
  await h?.close();
});
afterEach(async () => {
  await h.reset();
});

describe("closing the app (R26)", () => {
  it("R26: every client receives 1001 going_away", async () => {
    const app: Harness = await createHarness();
    const url = await listenOn(app);
    const id = await app.addUser("stop@example.com");
    const clients = [];
    for (let i = 0; i < 3; i += 1) {
      const session = await makeSession(app, id);
      const client = await openClient(url, bearer(session.secret));
      await client.ready();
      clients.push(client);
    }
    const gateway = app.app.gateway!;
    await app.app.close();
    for (const client of clients) {
      expect(await client.closed()).toEqual({
        code: 1001,
        reason: "going_away",
      });
    }
    expect(gateway.registry.connections()).toEqual([]);
    await app.close();
  });
});

describe("the close of the gateway (R26)", () => {
  it("R26: stops listening, once, and refuses what comes later", async () => {
    const quiet = silentListen();
    const g = h.gateway({ listen: quiet.listen });
    const { socket } = await h.connect(g, await h.user());
    await Promise.all([g.close(), g.close()]);
    expect(quiet.state.closed).toBe(1);
    expect(socket.closed).toEqual({ code: 1001, reason: "going_away" });
    const late = await h.connect(g, await h.user());
    expect(late.socket.closed).toEqual({ code: 1001, reason: "going_away" });
    expect(late.socket.sent).toEqual([]);
    expect(h.ended.size).toBe(0);
    expect(h.changed.size).toBe(0);
  });

  it("R26: registers nothing for a handshake it finds in progress, and waits for it", async () => {
    const held = gate();
    const reached = gate();
    const g = h.gateway({
      afterSnapshot: async () => {
        reached.open();
        await held.promise;
      },
    });
    const socket = new FakeSocket();
    const handshake = g.accept(socket, h.signIn(await h.user()));
    await reached.promise;
    let closed = false;
    const closing = g.close().then(() => (closed = true));
    await new Promise((resolve) => setImmediate(resolve));
    expect(closed).toBe(false);
    expect(socket.closed).toEqual({ code: 1001, reason: "going_away" });
    held.open();
    await Promise.all([handshake, closing]);
    expect(socket.sent).toEqual([]);
    expect(g.registry.connections()).toEqual([]);
    expect(g.registry.workspaces()).toEqual([]);
  });

  it("R26: ends a socket that never answers, within the limit", async () => {
    const g = h.gateway({ listen: silentListen().listen });
    const socket = new FakeSocket();
    socket.silentClose = true;
    await h.connect(g, await h.user(), { socket });
    const started = Date.now();
    await g.close();
    expect(socket.terminated).toBe(true);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("R26: is not held by a listening that does not stop", async () => {
    const g = h.gateway({
      listen: async () => ({ close: () => new Promise<void>(() => {}) }),
    });
    await h.connect(g, await h.user());
    const started = Date.now();
    await g.close();
    expect(Date.now() - started).toBeLessThan(3000);
  });
});
