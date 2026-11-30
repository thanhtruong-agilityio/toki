import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { FakeSocket } from "./fake-socket.js";
import {
  createGatewayHarness,
  silentListen,
  until,
  type GatewayHarness,
} from "./gateway-harness.js";

// The work of the timer: the heartbeat and the recheck of the sessions
// (TOKI-038 R23, R24).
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

const HOUR = 3_600_000;
const pings = (socket: FakeSocket) =>
  socket.frames().filter((f) => f.type === "ping").length;

describe("the heartbeat (R24)", () => {
  async function connected() {
    const g = h.gateway({ listen: silentListen().listen });
    const made = await h.connect(g, await h.user());
    const pass = async (seconds: number) => {
      h.clock.advance(seconds * 1000);
      await g.sweep();
    };
    return { g, ...made, pass };
  }

  it("R24: pings 25 seconds after the last ping", async () => {
    const { socket, pass } = await connected();
    await pass(24);
    expect(pings(socket)).toBe(0);
    await pass(1);
    expect(pings(socket)).toBe(1);
    await pass(20);
    expect(pings(socket)).toBe(1);
    await pass(5);
    expect(pings(socket)).toBe(2);
  });

  it("R24: a pong keeps the connection past 60 seconds", async () => {
    const { socket, pass } = await connected();
    await pass(40);
    socket.say({ type: "pong" });
    await pass(40);
    expect(socket.closed).toBeNull();
  });

  it("R24: closes with 4410 after 60 seconds with no frame", async () => {
    const { g, socket, pass } = await connected();
    await pass(59);
    expect(socket.closed).toBeNull();
    await pass(1);
    expect(socket.closed).toEqual({ code: 4410, reason: "heartbeat_timeout" });
    expect(g.registry.connections()).toEqual([]);
  });

  it("R24: does the work of one sweep once when two overlap", async () => {
    const { g, socket } = await connected();
    h.clock.advance(25_000);
    await Promise.all([g.sweep(), g.sweep()]);
    expect(pings(socket)).toBe(1);
  });
});

describe("a database that does not answer (R24)", () => {
  const never = <T>() => new Promise<T>(() => {});

  // A sweep that hangs must not stop the ones that follow.
  async function stillBeats(
    g: ReturnType<GatewayHarness["gateway"]>,
    socket: FakeSocket,
  ) {
    const before = pings(socket);
    h.clock.advance(25_000);
    void g.sweep();
    expect(pings(socket)).toBe(before + 1);
    h.clock.advance(35_000);
    void g.sweep();
    await until(() => socket.closed !== null);
    expect(socket.closed).toEqual({ code: 4410, reason: "heartbeat_timeout" });
  }

  it("R24: a recheck that hangs stops no ping and no close", async () => {
    let asked = 0;
    const g = h.gateway({
      listen: silentListen().listen,
      listInvalidSessionIds: () => {
        asked += 1;
        return never();
      },
    });
    const { socket } = await h.connect(g, await h.user());
    h.clock.advance(HOUR);
    socket.say({ type: "pong" });
    void g.sweep();
    await stillBeats(g, socket);
    expect(asked).toBe(1);
  });

  it("R24: a drain that hangs stops no ping and no close", async () => {
    let hang = false;
    const g = h.gateway({
      listen: silentListen().listen,
      beforeRead: () => (hang ? never() : Promise.resolve()),
    });
    const { socket } = await h.connect(g, await h.user());
    hang = true;
    h.clock.advance(30_000);
    socket.say({ type: "pong" });
    void g.sweep();
    await stillBeats(g, socket);
  });
});

describe("the recheck of the sessions (R23)", () => {
  it("R23: asks once an hour with every session, and closes those that no longer hold", async () => {
    const asked: string[][] = [];
    let invalid = new Map<string, "session_ended" | "account_deactivated">();
    const g = h.gateway({
      listen: silentListen().listen,
      listInvalidSessionIds: async (_db, ids) => {
        asked.push([...ids]);
        return invalid;
      },
    });
    const one = await h.connect(g, await h.user());
    const two = await h.connect(g, await h.user());
    const three = await h.connect(g, await h.user());
    const alive = () => {
      for (const c of [one, two, three]) c.socket.say({ type: "pong" });
    };
    h.clock.advance(HOUR - 1);
    alive();
    await g.sweep();
    expect(asked).toEqual([]);
    invalid = new Map([
      [one.sessionId, "session_ended"],
      [two.sessionId, "account_deactivated"],
    ]);
    h.clock.advance(1);
    await g.sweep();
    expect(asked).toEqual([[one.sessionId, two.sessionId, three.sessionId]]);
    expect(one.socket.closed).toEqual({ code: 4401, reason: "session_ended" });
    expect(two.socket.closed).toEqual({
      code: 4401,
      reason: "account_deactivated",
    });
    expect(three.socket.closed).toBeNull();
    await g.sweep();
    expect(asked).toHaveLength(1);
  });

  it("R23: closes an idle session with its reason, not with a heartbeat", async () => {
    let id = "";
    const g = h.gateway({
      listen: silentListen().listen,
      listInvalidSessionIds: async () => new Map([[id, "session_ended"]]),
    });
    const made = await h.connect(g, await h.user());
    id = made.sessionId;
    h.clock.advance(31 * 24 * HOUR);
    await g.sweep();
    expect(made.socket.closed).toEqual({ code: 4401, reason: "session_ended" });
  });

  it("R30: a recheck that fails closes nothing and runs again at the next sweep", async () => {
    let calls = 0;
    const g = h.gateway({
      listen: silentListen().listen,
      listInvalidSessionIds: async () => {
        calls += 1;
        throw new Error("the database is down");
      },
    });
    const made = await h.connect(g, await h.user());
    h.clock.advance(HOUR);
    made.socket.say({ type: "pong" });
    await g.sweep();
    expect(made.socket.closed).toBeNull();
    expect(h.logged.some((l) => l.level === "error")).toBe(true);
    h.clock.advance(5000);
    await g.sweep();
    expect(calls).toBe(2);
  });

  it("R23: asks nothing while nobody is connected", async () => {
    let calls = 0;
    const g = h.gateway({
      listInvalidSessionIds: async () => {
        calls += 1;
        return new Map();
      },
    });
    h.clock.advance(2 * HOUR);
    await g.sweep();
    expect(calls).toBe(0);
  });
});
