// The socket, its waits, its closes and the state (TOKI-039 R7, R8, R11 to R15,
// R18, R19). The events it hands over are in delivery.test.ts.
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { createSessionStore } from "../auth/session-store";
import { createConnection } from "./connection";
import { FakeSocket, setup } from "./test-support";
import type { Connection, ConnectionState } from "./types";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// A started connection with the given number whose socket has its `ready`.
function online(number = 0, ready = number) {
  const made = setup();
  made.connection.start(number);
  made.sockets.last().ready(ready);
  return made;
}

const statuses = (connection: Connection) => {
  const seen: string[] = [];
  connection.subscribe(() => seen.push(connection.getState().status));
  return seen;
};

describe("the factory (R7)", () => {
  it("R7: has every member of the connection", () => {
    expectTypeOf<Connection>().toHaveProperty("start");
    const { connection } = setup();
    const off = connection.subscribe(() => {});
    const offLive = connection.subscribeLive(() => {});
    connection.start(1);
    connection.retryNow();
    connection.suspect();
    expect(connection.send({ type: "x" })).toBe(false);
    expect(connection.getState()).toEqual({
      status: "connecting",
      catchingUp: false,
      stoppedBy: null,
      cursor: 1,
    } satisfies ConnectionState);
    off();
    offLive();
    connection.stop();
  });

  it("R7: opens new WebSocket(url) when no createSocket is given", () => {
    const opened: string[] = [];
    vi.stubGlobal(
      "WebSocket",
      class extends FakeSocket {
        constructor(url: string) {
          super(url);
          opened.push(url);
        }
      },
    );
    const { options } = setup();
    const connection = createConnection({
      ...options,
      createSocket: undefined,
    });
    connection.start(0);
    expect(opened).toEqual(["ws://toki.test/ws"]);
  });

  it("R7: asks every timer with its label", () => {
    const { connection, sockets, clock } = setup();
    connection.start(0);
    sockets.last().ready(0);
    sockets.last().end(1006);
    clock.fire("retry");
    sockets.last().open();
    expect(new Set(clock.pending().map((e) => e.label))).toEqual(
      new Set(["grace", "ready-timeout", "heartbeat"]),
    );
    expect(clock.delays()).toHaveLength(
      ["retry", "heartbeat", "ready-timeout", "stable", "grace"].reduce(
        (total, label) => total + clock.delays(label).length,
        0,
      ),
    );
    expect(clock.delays("stable")).toEqual([10_000]);
    expect(clock.delays("grace")).toEqual([3_000, 3_000]);
  });

  it("R7: tries again when the socket cannot be made", () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    const { connection, clock } = setup({
      createSocket: () => {
        throw new Error("no socket");
      },
    });
    connection.start(0);
    expect(clock.delays("retry")).toEqual([1_000]);
    expect(connection.getState().status).toBe("connecting");
    expect(report).toHaveBeenCalledTimes(1);
  });
});

describe("start and the cursor (R8)", () => {
  it("R8: opens nothing and asks nothing before start and ready", () => {
    const { connection, sockets, options } = setup();
    expect(sockets.sockets).toHaveLength(0);
    expect(connection.getState().status).toBe("idle");
    connection.start(7);
    sockets.last().open();
    expect(options.catchUp).not.toHaveBeenCalled();
    expect(options.reload).not.toHaveBeenCalled();
    expect(connection.getState().cursor).toBe(7);
  });

  it("R8: a second start closes the earlier socket with 1000", () => {
    const { connection, sockets } = setup();
    connection.start(1);
    connection.start(2);
    expect(sockets.sockets).toHaveLength(2);
    expect(sockets.sockets[0]!.closed?.code).toBe(1000);
    expect(sockets.sockets[1]!.closed).toBeNull();
    expect(connection.getState().cursor).toBe(2);
  });

  it("R8: start opens again a connection that stopped itself", () => {
    const { connection, sockets } = online(3);
    sockets.last().end(4430, "too_many_connections");
    connection.start(3);
    expect(sockets.sockets).toHaveLength(2);
    expect(connection.getState()).toMatchObject({
      status: "connecting",
      stoppedBy: null,
      cursor: 3,
    });
  });
});

describe("the retry (R11)", () => {
  function eightLosses(random: number) {
    const made = setup({ random: () => random });
    made.connection.start(0);
    for (let i = 0; i < 8; i += 1) {
      made.sockets.last().end(1006);
      made.clock.fire("retry");
    }
    return made.clock.delays("retry");
  }

  it.each([
    [0.5, [1000, 2000, 5000, 10000, 30000, 30000, 30000, 30000]],
    [0, [800, 1600, 4000, 8000, 24000, 24000, 24000, 24000]],
    [0.99, [1196, 2392, 5980, 11960, 35880, 35880, 35880, 35880]],
  ])("R11: waits with random %d", (random, delays) => {
    expect(eightLosses(random)).toEqual(delays);
  });

  it("R11: goes back to the first delay only after a socket held", () => {
    const { connection, sockets, clock } = setup();
    connection.start(0);
    sockets.last().end(1006);
    clock.fire("retry");
    sockets.last().ready(0);
    sockets.last().end(1006); // held, but not for ten seconds
    clock.fire("retry");
    sockets.last().ready(0);
    clock.fire("stable");
    sockets.last().end(1006);
    expect(clock.delays("retry")).toEqual([1000, 2000, 1000]);
  });

  it("R11: the loss cancels the stable timer", () => {
    const { sockets, clock } = online();
    sockets.last().end(1006);
    expect(clock.pending("stable")).toEqual([]);
  });

  it("R11: retryNow opens at once and cancels the wait", () => {
    const { connection, sockets, clock } = online();
    sockets.last().end(1006);
    connection.retryNow();
    expect(sockets.sockets).toHaveLength(2);
    expect(clock.pending("retry")).toEqual([]);
    sockets.last().end(1006);
    expect(clock.delays("retry")).toEqual([1000, 2000]);
  });

  it("R11: retryNow does nothing with a socket, before start and after a stop", () => {
    const { connection, sockets } = setup();
    connection.retryNow();
    expect(sockets.sockets).toHaveLength(0);
    connection.start(0);
    connection.retryNow();
    sockets.last().ready(0);
    connection.retryNow();
    expect(sockets.sockets).toHaveLength(1);
    sockets.last().end(4430, "too_many_connections");
    connection.retryNow();
    expect(sockets.sockets).toHaveLength(1);
  });

  it("R11: drops a socket that sends no ready in ten seconds", () => {
    const { connection, sockets, clock } = setup();
    connection.start(0);
    sockets.last().open();
    expect(clock.delays("ready-timeout")).toEqual([10_000]);
    clock.fire("ready-timeout");
    expect(sockets.last().closed?.code).toBe(4000);
    expect(clock.delays("retry")).toEqual([1000]);
  });

  it("R11: ready cancels the wait for ready", () => {
    const { clock } = online();
    expect(clock.pending("ready-timeout")).toEqual([]);
  });
});

describe("what each close does (R12)", () => {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    email: "ada@example.com",
    displayName: "Ada",
    role: "member",
    language: "en",
  } as const;

  it.each([
    [4401, "unauthenticated", "unauthenticated", "ended"],
    [4401, "session_ended", "session_ended", "ended"],
    [4401, "account_deactivated", "account_deactivated", "ended"],
    [4401, "signed_out", "signed_out", "signedIn"],
    [4401, "replaced", "replaced", "signedIn"],
    [4401, "", "unauthenticated", "ended"],
    [4401, "something", "unauthenticated", "ended"],
    [4430, "too_many_connections", "too_many_connections", "signedIn"],
  ])("R12: %i '%s' stops", (code, reason, stoppedBy, session) => {
    const store = createSessionStore();
    store.markSignedIn(user);
    const report = vi.fn(store.reportUnauthenticated);
    const { connection, sockets, clock } = setup({ onUnauthenticated: report });
    connection.start(0);
    sockets.last().ready(0);
    const socket = sockets.last();
    const late = socket.onclose!;
    socket.end(code, reason);
    late({ code, reason });
    socket.end(code, reason);
    expect(connection.getState()).toMatchObject({
      status: "stopped",
      stoppedBy,
    });
    expect(store.getSessionState().status).toBe(session);
    expect(report.mock.calls).toEqual(session === "ended" ? [[stoppedBy]] : []);
    expect(clock.pending()).toEqual([]);
    connection.retryNow();
    expect(sockets.sockets).toHaveLength(1);
  });

  it.each([1000, 1001, 1006, 1009, 1011, 4400, 4408, 4410, 4429, 4999])(
    "R12: %i is tried again",
    (code) => {
      const { connection, sockets, clock, options } = online();
      sockets.last().end(code, "x");
      expect(connection.getState()).toMatchObject({
        status: "connecting",
        stoppedBy: null,
      });
      clock.fire("retry");
      expect(sockets.sockets).toHaveLength(2);
      expect(options.onUnauthenticated).not.toHaveBeenCalled();
    },
  );
});

describe("the heartbeat (R13)", () => {
  it("R13: answers a ping at once", () => {
    const { sockets } = online();
    sockets.last().frame({ type: "ping" });
    expect(sockets.last().sent.at(-1)).toEqual({ type: "pong" });
  });

  it("R13: every frame restarts the sixty seconds", () => {
    const { connection, sockets, clock } = setup();
    connection.start(0);
    sockets.last().open();
    const [first] = clock.pending("heartbeat");
    expect(first!.ms).toBe(60_000);
    sockets.last().frame({ type: "ping" });
    const second = clock.pending("heartbeat");
    expect(second).toHaveLength(1);
    expect(second[0]).not.toBe(first);
    expect(first!.cancelled).toBe(true);
  });

  it("R13: drops a silent socket without waiting for its close", () => {
    const { connection, sockets, clock } = online();
    const socket = sockets.last();
    const lateMessage = socket.onmessage!;
    const lateClose = socket.onclose!;
    clock.fire("heartbeat");
    expect(socket.closed).toEqual({ code: 4000, reason: "heartbeat_timeout" });
    expect(clock.delays("retry")).toEqual([1000]);
    const state = connection.getState();
    lateMessage({ data: JSON.stringify({ type: "ping" }) });
    lateClose({ code: 4401, reason: "session_ended" });
    socket.end(4401, "session_ended");
    expect(connection.getState()).toBe(state);
    expect(socket.sent).toEqual([]);
    clock.fire("retry");
    expect(sockets.sockets).toHaveLength(2);
  });

  it("R13: suspect drops an open socket at once", () => {
    const { connection, sockets, clock } = online();
    connection.suspect();
    expect(connection.getState().status).toBe("connecting");
    expect(sockets.last().closed).toEqual({ code: 4000, reason: "offline" });
    expect(clock.pending("heartbeat")).toEqual([]);
    expect(clock.delays("retry")).toEqual([1000]);
    connection.suspect();
    expect(clock.delays("retry")).toEqual([1000]);
  });
});

describe("a frame of the client (R14)", () => {
  it("R14: is sent only between ready and the close", () => {
    const { connection, sockets } = setup();
    expect(connection.send({ type: "typing" })).toBe(false);
    connection.start(0);
    sockets.last().open();
    expect(connection.send({ type: "typing" })).toBe(false);
    sockets.last().frame({ type: "ready", eventNumber: 0 });
    expect(connection.send({ type: "typing" })).toBe(true);
    expect(sockets.last().texts).toEqual(['{"type":"typing"}']);
    sockets.last().end(1006);
    expect(connection.send({ type: "typing" })).toBe(false);
  });

  it("R14: never throws", () => {
    const { connection, sockets } = online();
    sockets.last().send = () => {
      throw new Error("closing");
    };
    expect(connection.send({})).toBe(false);
    expect(() => sockets.last().frame({ type: "ping" })).not.toThrow();
  });
});

describe("the state (R15)", () => {
  it("R15: a short loss is never offline", () => {
    const { connection, sockets, clock } = online();
    const seen = statuses(connection);
    sockets.last().end(1006);
    clock.fire("retry");
    sockets.last().ready(0);
    expect(seen).toEqual(["connecting", "online"]);
    expect(clock.pending("grace")).toEqual([]);
  });

  it("R15: is offline after three seconds and until ready", () => {
    const { connection, sockets, clock } = online();
    const seen = statuses(connection);
    sockets.last().end(1006);
    clock.fire("grace");
    clock.fire("retry");
    sockets.last().end(1006);
    clock.fire("retry");
    sockets.last().ready(0);
    expect(seen).toEqual(["connecting", "offline", "online"]);
    expect(clock.delays("grace")).toEqual([3000, 3000]);
  });

  it("R15: a server that never answers gives offline", () => {
    const { connection, clock } = setup();
    connection.start(0);
    expect(connection.getState().status).toBe("connecting");
    clock.fire("grace");
    expect(connection.getState().status).toBe("offline");
    connection.suspect();
    expect(connection.getState().status).toBe("offline");
  });

  it("R15: a stop is stopped at once and never offline", () => {
    const { connection, sockets, clock } = setup();
    connection.start(0);
    const seen = statuses(connection);
    sockets.last().end(4430, "too_many_connections");
    expect(seen).toEqual(["stopped"]);
    expect(connection.getState().stoppedBy).toBe("too_many_connections");
    expect(clock.pending("grace")).toEqual([]);
    connection.stop();
    expect(connection.getState()).toMatchObject({
      status: "idle",
      stoppedBy: null,
    });
  });

  it("R15: is a new object only when something changed, told once", () => {
    const { connection, sockets } = online();
    const listener = vi.fn();
    const off = connection.subscribe(listener);
    const state = connection.getState();
    sockets.last().frame({ type: "ping" });
    sockets.last().frame({ type: "ready", eventNumber: 9 });
    expect(connection.getState()).toBe(state);
    expect(listener).not.toHaveBeenCalled();
    sockets.last().end(1006);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(connection.getState()).not.toBe(state);
    expect(state.status).toBe("online");
    off();
    connection.stop();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("R15: a listener may stop and start inside a notification", () => {
    const { connection, sockets } = setup();
    let once = false;
    connection.subscribe(() => {
      if (connection.getState().status !== "online" || once) return;
      once = true;
      connection.stop();
      connection.start(5);
    });
    connection.start(0);
    sockets.last().ready(0);
    expect(sockets.sockets).toHaveLength(2);
    expect(sockets.sockets[0]!.closed?.code).toBe(1000);
    expect(sockets.sockets[1]!.closed).toBeNull();
    expect(connection.getState()).toMatchObject({
      status: "connecting",
      cursor: 5,
    });
  });
});

describe("stop (R18)", () => {
  it("R18: leaves no timer and closes with 1000", () => {
    const { connection, sockets, clock } = online(4);
    const socket = sockets.last();
    const late = socket.onmessage!;
    expect(
      clock
        .pending()
        .map((e) => e.label)
        .sort(),
    ).toEqual(["heartbeat", "stable"]);
    connection.stop();
    expect(clock.pending()).toEqual([]);
    expect(socket.closed?.code).toBe(1000);
    const state = connection.getState();
    expect(state).toMatchObject({ status: "idle", cursor: 4 });
    late({ data: JSON.stringify({ type: "ping" }) });
    connection.stop();
    expect(connection.getState()).toBe(state);
    expect(socket.sent).toEqual([]);
  });

  it("R18: cancels a pending retry", () => {
    const { connection, sockets, clock } = online();
    sockets.last().end(1006);
    connection.stop();
    expect(clock.pending()).toEqual([]);
  });
});

describe("the live frames (R19)", () => {
  const live = { type: "live", kind: "typing.changed", data: { on: true } };

  it("R19: reach every listener at once, whatever one of them throws", () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    const { connection, sockets } = online();
    const first = vi.fn(() => {
      throw new Error("listener");
    });
    const second = vi.fn();
    connection.subscribeLive(first);
    const off = connection.subscribeLive(second);
    sockets.last().frame(live);
    expect(second).toHaveBeenCalledWith(live);
    expect(report).toHaveBeenCalledTimes(1);
    expect(connection.getState().status).toBe("online");
    off();
    sockets.last().frame(live);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("R19: stop reaching them after a stop", () => {
    const { connection, sockets } = online();
    const listener = vi.fn();
    connection.subscribeLive(() => connection.stop());
    connection.subscribeLive(listener);
    const late = sockets.last().onmessage!;
    sockets.last().frame(live);
    late({ data: JSON.stringify(live) });
    expect(listener).not.toHaveBeenCalled();
  });
});
