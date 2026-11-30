import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  onClientFrame,
  onConnectionClosed,
  onConnectionOpened,
  publishLive,
} from "../../src/modules/realtime/hub.js";
import { FakeSocket } from "./fake-socket.js";
import {
  createGatewayHarness,
  type GatewayHarness,
} from "./gateway-harness.js";

// The notices of a connection and the live frames (TOKI-038 R27, R31).
let h: GatewayHarness;
const removers: (() => void)[] = [];
beforeAll(async () => {
  h = await createGatewayHarness();
});
afterAll(async () => {
  await h?.close();
});
afterEach(async () => {
  for (const remove of removers.splice(0)) remove();
  await h.reset();
});

function heard() {
  const opened: { connectionId: string; accountId: string }[] = [];
  const closed: typeof opened = [];
  removers.push(
    onConnectionOpened((c) => opened.push(c)),
    onConnectionClosed((c) => closed.push(c)),
  );
  return { opened, closed };
}

describe("the notices of a connection (R31)", () => {
  it("R31: one opened and one closed with the same id", async () => {
    const lan = await h.user();
    const g = h.gateway();
    const notices = heard();
    const { socket, connection } = await h.connect(g, lan);
    const notice = { connectionId: connection!.id, accountId: lan };
    expect(notices.opened).toEqual([notice]);
    expect(notices.closed).toEqual([]);
    socket.hangUp();
    socket.hangUp();
    expect(notices.closed).toEqual([notice]);
  });

  it("R31: none for a handshake that is refused", async () => {
    const g = h.gateway();
    const notices = heard();
    await g.accept(new FakeSocket(), { headers: {} });
    expect(notices).toEqual({ opened: [], closed: [] });
  });

  it("R31: one closed for the 21st, for a slow one and for a shutdown", async () => {
    const lan = await h.user();
    const g = h.gateway();
    const notices = heard();
    const first = await h.connect(g, lan);
    for (let i = 0; i < 20; i += 1) await h.connect(g, lan);
    expect(notices.closed.map((c) => c.connectionId)).toEqual([
      first.connection!.id,
    ]);
    const [slow] = g.registry.connections();
    (slow!.socket as FakeSocket).bufferedAmount = 2_000_000;
    publishLive({ userId: lan }, "test.live", {});
    expect(notices.closed).toHaveLength(2);
    await g.close();
    expect(notices.closed).toHaveLength(21);
    expect(new Set(notices.closed.map((c) => c.connectionId)).size).toBe(21);
  });

  type Made = Awaited<ReturnType<GatewayHarness["connect"]>>;
  type Gate = ReturnType<GatewayHarness["gateway"]>;
  const endings: [number, (made: Made, g: Gate) => unknown][] = [
    [4400, (made) => made.socket.say("junk")],
    [
      4401,
      (made) => {
        for (const listener of h.ended) listener([made.sessionId], "revoked");
      },
    ],
    [
      4410,
      async (_made, g) => {
        h.clock.advance(60_000);
        await g.sweep();
      },
    ],
    [
      4429,
      (made) => {
        for (let i = 0; i < 51; i += 1) made.socket.say({ type: "pong" });
      },
    ],
    [
      1011,
      (made) => {
        made.socket.failSends = true;
        publishLive({ userId: made.connection!.accountId }, "test.live", {});
      },
    ],
    [1009, (made) => made.socket.hangUp(1009)],
  ];
  it.each(endings)("R31: one closed notice for %i", async (code, end) => {
    const g = h.gateway();
    const notices = heard();
    const made = await h.connect(g, await h.user());
    await end(made, g);
    await new Promise((resolve) => setImmediate(resolve));
    expect(notices.closed).toEqual([
      { connectionId: made.connection!.id, accountId: expect.any(String) },
    ]);
    expect(g.registry.connections()).toEqual([]);
    expect(
      h.logged.filter((l) => l.message === "connection closed"),
    ).toMatchObject([{ fields: { code } }]);
  });

  it("R31: a frame in the same tick as ready reaches its handler with the connection registered", async () => {
    const lan = await h.user();
    const g = h.gateway();
    const order: string[] = [];
    removers.push(
      onConnectionOpened(() => order.push("opened")),
      onClientFrame("test.hello", (accountId, _frame, _canListen, id) => {
        order.push(`handled ${accountId === lan}`);
        expect(g.registry.connections().map((c) => c.id)).toEqual([id]);
      }),
    );
    const socket = new FakeSocket();
    socket.onSend = (frame) => {
      if (frame.type === "ready") socket.say({ type: "test.hello" });
    };
    await h.connect(g, lan, { socket });
    expect(order).toEqual(["opened", "handled true"]);
  });

  it("R25: a frame before ready is ignored", async () => {
    const lan = await h.user();
    let handled = 0;
    removers.push(onClientFrame("test.early", () => void (handled += 1)));
    const socket = new FakeSocket();
    const g = h.gateway({
      afterSnapshot: async () => socket.say({ type: "test.early" }),
    });
    await h.connect(g, lan, { socket });
    expect(handled).toBe(0);
  });

  it("R31: a listener that throws stops neither the others nor the close", async () => {
    const lan = await h.user();
    const g = h.gateway();
    removers.push(
      onConnectionOpened(() => {
        throw new Error("with secret-words");
      }),
      onConnectionClosed(() => {
        throw new Error("with secret-words");
      }),
    );
    const notices = heard();
    const { socket } = await h.connect(g, lan);
    socket.hangUp();
    expect(notices.opened).toHaveLength(1);
    expect(notices.closed).toHaveLength(1);
    expect(g.registry.connections()).toEqual([]);
    expect(h.logged.filter((l) => l.level === "error")).toHaveLength(2);
    expect(JSON.stringify(h.logged)).not.toContain("secret-words");
  });

  it("R31: the function a call returns removes its listener", async () => {
    let count = 0;
    onConnectionOpened(() => (count += 1))();
    onConnectionClosed(() => (count += 1))();
    const { socket } = await h.connect(h.gateway(), await h.user());
    socket.hangUp();
    expect(count).toBe(0);
  });
});

describe("a live notice (R27)", () => {
  it("R27: reaches a conversation, a person or everyone, with no number and no row", async () => {
    const [lan, minh] = [await h.user(), await h.user()];
    const room = await h.channel([lan]);
    const g = h.gateway();
    const a = await h.connect(g, lan);
    const b = await h.connect(g, minh);
    const rows = await h.lastNumber();
    publishLive({ conversationId: room }, "test.room", { n: 1 });
    publishLive({ userId: minh }, "test.person", { n: 2 });
    publishLive({ workspace: true }, "test.all", { n: 3 });
    const kinds = (s: FakeSocket) =>
      s.frames().flatMap((f) => (f.type === "live" ? [f.kind] : []));
    expect(kinds(a.socket)).toEqual(["test.room", "test.all"]);
    expect(kinds(b.socket)).toEqual(["test.person", "test.all"]);
    expect(a.socket.frames()[1]).toEqual({
      type: "live",
      kind: "test.room",
      data: { n: 1 },
    });
    expect(await h.lastNumber()).toBe(rows);
    await g.close();
    publishLive({ workspace: true }, "test.late", {});
    expect(kinds(a.socket)).not.toContain("test.late");
  });
});
