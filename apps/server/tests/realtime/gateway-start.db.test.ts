import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { listConversationIdsOfUser } from "../../src/modules/conversations/index.js";
import { listLastMessageTimes } from "../../src/modules/messages/index.js";
import { FakeSocket } from "./fake-socket.js";
import {
  createGatewayHarness,
  silentListen,
  until,
  type GatewayHarness,
} from "./gateway-harness.js";

// The start of a connection (TOKI-038 R7, R8, R10, R22, R30).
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

const readMap = (userId: string) =>
  listConversationIdsOfUser(h.db, userId, { listLastMessageTimes });

describe("ready (R7)", () => {
  it("R7: is the first frame, with the last number, and nothing older is sent", async () => {
    const lan = await h.user();
    const room = await h.channel([lan]);
    await h.note(room);
    await h.note(room);
    const g = h.gateway();
    const { socket, connection } = await h.connect(g, lan);
    expect(socket.frames()[0]).toEqual({ type: "ready", eventNumber: 2 });
    expect(connection!.after).toBe(2);
    await h.note(room);
    await g.signal(h.workspace);
    expect(socket.numbers()).toEqual([3]);
  });

  it("R7: an event written at the seam is sent once, after the number of ready", async () => {
    const lan = await h.user();
    const room = await h.channel([lan]);
    await h.note(room);
    const quiet = silentListen();
    const g = h.gateway({
      listen: quiet.listen,
      afterSnapshot: async () => {
        await h.note(room);
      },
    });
    const { socket } = await h.connect(g, lan);
    await h.note(room);
    await g.signal(h.workspace);
    expect(socket.frames()[0]).toEqual({ type: "ready", eventNumber: 1 });
    expect(socket.numbers()).toEqual([2, 3]);
  });

  it("R7: the map holds what was added while the snapshot was read", async () => {
    const [lan, minh] = [await h.user(), await h.user()];
    const room = await h.channel([minh]);
    let seam = async () => {};
    const quiet = silentListen();
    const g = h.gateway({ listen: quiet.listen, afterSnapshot: () => seam() });
    // Another person is connected, so the position of the workspace moves on.
    const other = await h.connect(g, minh);
    seam = async () => {
      await h.added(room, [lan]);
      await g.signal(h.workspace);
    };
    const { socket, connection } = await h.connect(g, lan);
    expect(socket.frames()[0]).toEqual({ type: "ready", eventNumber: 1 });
    expect(g.registry.mapOf(lan)).toEqual([room]);
    expect(other.socket.numbers()).toEqual([1]);
    await h.note(room);
    await g.signal(h.workspace);
    expect(socket.numbers()).toEqual([2]);
    expect(connection!.after).toBe(1);
  });

  it("R7: the number of the map counts when the position is behind it", async () => {
    const [lan, minh] = [await h.user(), await h.user()];
    const room = await h.channel([lan, minh]);
    const quiet = silentListen();
    const g = h.gateway({ listen: quiet.listen });
    const first = await h.connect(g, lan);
    await h.note(room);
    await h.note(room);
    const second = await h.connect(g, minh);
    expect(second.socket.frames()[0]).toEqual({
      type: "ready",
      eventNumber: 2,
    });
    await h.note(room);
    await g.signal(h.workspace);
    expect(first.socket.numbers()).toEqual([1, 2, 3]);
    expect(second.socket.numbers()).toEqual([3]);
  });

  it("R14: a signal that comes before the position exists is not lost", async () => {
    const lan = await h.user();
    const room = await h.channel([lan]);
    const quiet = silentListen();
    let written = 0;
    const g = h.gateway({
      listen: quiet.listen,
      // After the first read of the snapshot an event commits and its signal
      // arrives, while the workspace has no position yet.
      listConversationIdsOfUser: async (tx, userId) => {
        const ids = await listConversationIdsOfUser(tx, userId, {
          listLastMessageTimes,
        });
        written = await h.note(room);
        await g.signal(h.workspace);
        return ids;
      },
    });
    const { socket } = await h.connect(g, lan);
    const ready = socket.frames()[0] as { eventNumber: number };
    expect(written).toBe(1);
    // The drain that the signal asked for runs once the position exists.
    await until(() => g.registry.workspace(h.workspace)!.position === written);
    expect(
      ready.eventNumber >= written || socket.numbers().includes(written),
    ).toBe(true);
  });
});

describe("the map of a person (R8, R22)", () => {
  it("R8: is read at the first connection; a second runs no statement", async () => {
    const lan = await h.user();
    const room = await h.channel([lan]);
    await h.channel([await h.user()]);
    const g = h.gateway({ listen: silentListen().listen });
    await h.connect(g, lan);
    expect(g.registry.mapOf(lan)).toEqual(await readMap(lan));
    expect(g.registry.mapOf(lan)).toEqual([room]);
    const before = h.statements.length;
    const second = await h.connect(g, lan);
    expect(h.statements.slice(before)).toEqual([]);
    expect(second.connection).toBeDefined();
  });

  it("R22: is gone after every connection closed, and so is the position", async () => {
    const lan = await h.user();
    await h.channel([lan]);
    const g = h.gateway();
    const one = await h.connect(g, lan);
    const two = await h.connect(g, lan);
    one.socket.hangUp();
    expect(g.registry.hasMap(lan)).toBe(true);
    two.socket.hangUp();
    expect(g.registry.hasMap(lan)).toBe(false);
    expect(g.registry.workspace(h.workspace)).toBeUndefined();
  });

  it("R10: closes the oldest of 21 with 4430", async () => {
    const lan = await h.user();
    const g = h.gateway();
    const sockets = [];
    for (let i = 0; i < 21; i += 1) {
      sockets.push((await h.connect(g, lan)).socket);
    }
    expect(g.registry.connections()).toHaveLength(20);
    expect(sockets[0]!.closed).toEqual({
      code: 4430,
      reason: "too_many_connections",
    });
    expect(sockets.slice(1).every((s) => s.closed === null)).toBe(true);
    expect(sockets[20]!.frames()[0]!.type).toBe("ready");
  });
});

describe("a handshake that does not end in a connection", () => {
  const empty = (g: ReturnType<GatewayHarness["gateway"]>) => {
    expect(g.registry.connections()).toEqual([]);
    expect(g.registry.workspaces()).toEqual([]);
  };

  it("R3: closes a request with no session with 4401 and the code of the answer", async () => {
    const g = h.gateway();
    const socket = new FakeSocket();
    await g.accept(socket, { headers: {} });
    expect(socket.closed).toEqual({ code: 4401, reason: "unauthenticated" });
    expect(socket.sent).toEqual([]);
    empty(g);
  });

  const broken = new Error("the database is down, secret-token-123");
  it.each([
    ["the session check", { checkSession: () => Promise.reject(broken) }],
    [
      "the snapshot",
      { listConversationIdsOfUser: () => Promise.reject(broken) },
    ],
    ["the listening", { listen: () => Promise.reject(broken) }],
  ])("R30: a failure of %s closes with 1011", async (_label, over) => {
    const lan = await h.user();
    const g = h.gateway(over);
    const { socket, connection } = await h.connect(g, lan);
    expect(socket.closed).toEqual({ code: 1011, reason: "server_error" });
    expect(socket.sent).toEqual([]);
    expect(connection).toBeUndefined();
    empty(g);
    expect(h.logged.filter((l) => l.level === "error")).toHaveLength(1);
    expect(JSON.stringify(h.logged)).not.toContain("secret-token-123");
  });

  it("R30: a failure of the catch-up read closes with 1011", async () => {
    const [lan, minh] = [await h.user(), await h.user()];
    const room = await h.channel([minh]);
    let seam = async () => {};
    const quiet = silentListen();
    const g = h.gateway({ listen: quiet.listen, afterSnapshot: () => seam() });
    const other = await h.connect(g, minh);
    seam = async () => {
      await h.note(room);
      await g.signal(h.workspace);
      await h.sql`alter table events rename to events_away`;
    };
    try {
      const { socket } = await h.connect(g, lan);
      expect(socket.closed).toEqual({ code: 1011, reason: "server_error" });
      expect(socket.sent).toEqual([]);
      expect(g.registry.connections()).toEqual([other.connection]);
    } finally {
      await h.sql`alter table events_away rename to events`;
    }
  });

  it("R30: listens again at the next handshake after a failure", async () => {
    const lan = await h.user();
    const quiet = silentListen();
    let fail = true;
    const g = h.gateway({
      listen: async (...args) => {
        if (fail) {
          fail = false;
          throw new Error("not yet");
        }
        return quiet.listen(...args);
      },
    });
    expect((await h.connect(g, lan)).connection).toBeUndefined();
    expect((await h.connect(g, lan)).connection).toBeDefined();
    expect((await h.connect(g, lan)).connection).toBeDefined();
    expect(quiet.state.calls).toBe(1);
  });

  it("R21: registers nothing for a session that ends between its check and the snapshot", async () => {
    const lan = await h.user();
    const socket = new FakeSocket();
    let sessionId = "";
    const g = h.gateway({
      listen: silentListen().listen,
      listConversationIdsOfUser: async () => {
        for (const listener of h.ended) listener([sessionId], "signed_out");
        return [];
      },
    });
    const session = h.signIn(lan);
    sessionId = session.sessionId;
    await g.accept(socket, session);
    expect(socket.closed).toEqual({ code: 4401, reason: "signed_out" });
    expect(socket.sent).toEqual([]);
    empty(g);
    // The set is emptied with the last handshake: a later one is not refused.
    const again = h.gateway({ listen: silentListen().listen });
    expect((await h.connect(again, lan)).connection).toBeDefined();
  });

  it("R21: refuses nobody who was reactivated while handshakes overlap", async () => {
    const [lan, minh] = [await h.user(), await h.user()];
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let hold = true;
    const g = h.gateway({
      listen: silentListen().listen,
      afterSnapshot: async () => {
        if (!hold) return;
        hold = false;
        await held;
      },
    });
    // One handshake stays open, so what ended is still remembered.
    const open = g.accept(new FakeSocket(), h.signIn(lan));
    await until(() => !hold);
    for (const [kind, status] of [
      ["account_deactivated", "deactivated"],
      ["account_reactivated", "active"],
    ] as const) {
      for (const listener of h.changed) {
        listener({
          kind,
          targetId: minh,
          after: { role: "member", status },
        });
      }
    }
    const back = await h.connect(g, minh);
    release();
    await open;
    expect(back.socket.closed).toBeNull();
    expect(back.connection).toBeDefined();
  });

  it("R11: keeps no value of a secret in the registry", async () => {
    const g = h.gateway({ listen: silentListen().listen });
    const { connection, headers } = await h.connect(g, await h.user());
    const fields = Object.entries(connection!).filter(
      ([name]) => name !== "socket",
    );
    expect(JSON.stringify(fields)).not.toContain(
      headers.authorization.split(" ")[1],
    );
  });

  it("registers nothing for a socket that closed during its handshake", async () => {
    const lan = await h.user();
    const socket = new FakeSocket();
    const g = h.gateway({
      afterSnapshot: async () => socket.hangUp(),
    });
    await h.connect(g, lan, { socket });
    expect(socket.sent).toEqual([]);
    empty(g);
  });
});
