// @vitest-environment jsdom
// The one wiring of the connection in the web app (TOKI-039 R19, R20).
import {
  ApiError,
  createSessionStore,
  type ConnectionState,
  type SessionReadOutcome,
  type SessionUser,
} from "@toki/client-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeTimers } from "../../../packages/client-core/src/api/test-support";
import { FakeSocket } from "../../../packages/client-core/src/realtime/test-support";
import { conversations } from "../src/client";
import {
  bindRealtime,
  connection as appConnection,
  interimReload,
  socketUrl,
  wireRealtime,
  type RealtimeParts,
} from "../src/realtime";

const person = (id: string): SessionUser => ({
  id,
  email: `${id}@example.com`,
  displayName: "Test person",
  role: "member",
  language: "en",
});
const ada = person("00000000-0000-4000-8000-000000000001");
const ben = person("00000000-0000-4000-8000-000000000002");

function fakeConnection() {
  let state: ConnectionState = {
    status: "idle",
    catchingUp: false,
    stoppedBy: null,
    cursor: 0,
  };
  const listeners = new Set<() => void>();
  const set = (next: Partial<ConnectionState>) => {
    state = { ...state, ...next };
    for (const listener of [...listeners]) listener();
  };
  return {
    set,
    start: vi.fn((cursor: number) =>
      set({ status: "connecting", stoppedBy: null, cursor }),
    ),
    stop: vi.fn(() => {
      if (state.status !== "idle") set({ status: "idle", stoppedBy: null });
    }),
    retryNow: vi.fn(),
    suspect: vi.fn(),
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    // The server closed this tab because a sign-in replaced its session.
    replaced: (cursor: number) =>
      set({ status: "stopped", stoppedBy: "replaced", cursor }),
  };
}

function fakeStore() {
  let state = {
    status: "idle",
    user: null as SessionUser | null,
    eventNumber: 0,
    error: null as ApiError | null,
  };
  const listeners = new Set<() => void>();
  const set = (next: Partial<typeof state>) => {
    state = { ...state, ...next };
    for (const listener of [...listeners]) listener();
  };
  return {
    set,
    ready: (user: SessionUser, eventNumber: number) =>
      set({ status: "ready", user, eventNumber }),
    reset: () => set({ status: "idle", user: null, eventNumber: 0 }),
    refresh: vi.fn(async () => {}),
    getState: () => state,
    getUser: () => state.user,
    getEventNumber: () => state.eventNumber,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function wired(answers: SessionReadOutcome[] = []) {
  const connection = fakeConnection();
  const store = fakeStore();
  const sessions = createSessionStore();
  const session = {
    getSessionState: sessions.getSessionState,
    subscribeSession: sessions.subscribeSession,
    markSignedIn: vi.fn(sessions.markSignedIn),
    reportUnauthenticated: vi.fn(sessions.reportUnauthenticated),
  };
  const readSession = vi.fn(async () => answers.shift()!);
  const clock = fakeTimers();
  const target = new EventTarget();
  const parts = {
    connection,
    store: store as unknown as RealtimeParts["store"],
    session,
    readSession,
    timers: clock.timers,
    target,
  } satisfies RealtimeParts;
  const unbind = wireRealtime(parts);
  return {
    connection,
    store,
    sessions,
    session,
    readSession,
    clock,
    target,
    unbind,
  };
}

// A signed-in person whose store is ready, so the connection has started.
function running(answers: SessionReadOutcome[] = []) {
  const made = wired(answers);
  made.sessions.markSignedIn(ada);
  made.store.ready(ada, 41);
  return made;
}

const flush = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

afterEach(() => {
  appConnection.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("start and stop with the session (R20)", () => {
  it("R20: starts once, when signed in and the store is ready", () => {
    const w = wired();
    w.store.set({ status: "loading" });
    expect(w.connection.start).not.toHaveBeenCalled();
    w.sessions.markSignedIn(ada);
    expect(w.connection.start).not.toHaveBeenCalled();
    w.store.ready(ada, 41);
    w.store.set({ eventNumber: 50 });
    expect(w.connection.start.mock.calls).toEqual([[41]]);
  });

  it("R20: starts at the binding when both already hold", () => {
    const sessions = wired();
    sessions.unbind();
    sessions.sessions.markSignedIn(ada);
    sessions.store.ready(ada, 7);
    expect(sessions.connection.start).not.toHaveBeenCalled();
    wireRealtime({
      connection: sessions.connection,
      store: sessions.store as unknown as RealtimeParts["store"],
      session: sessions.session,
      readSession: sessions.readSession,
      timers: sessions.clock.timers,
      target: sessions.target,
    });
    expect(sessions.connection.start.mock.calls).toEqual([[7]]);
  });

  it("R20: stops when the store is reset", () => {
    const w = running();
    w.connection.stop.mockClear();
    w.store.reset();
    expect(w.connection.stop).toHaveBeenCalled();
    expect(w.connection.getState().status).toBe("idle");
  });

  it("R20: stops at a sign-out", () => {
    const w = running();
    w.sessions.markSignedOut();
    expect(w.connection.getState().status).toBe("idle");
  });

  it("R20: stops when the session ends, and starts again from the new number", () => {
    const w = running();
    w.sessions.reportUnauthenticated("session_ended");
    expect(w.connection.getState().status).toBe("idle");
    w.store.reset();
    w.sessions.markSignedIn(ben);
    w.store.ready(ben, 90);
    expect(w.connection.start.mock.calls).toEqual([[41], [90]]);
  });

  it("R20: never joins one person's data to another's session", () => {
    const w = running();
    w.sessions.markSignedIn(ben);
    expect(w.connection.getState().status).toBe("idle");
    expect(w.connection.start).toHaveBeenCalledTimes(1);
    w.store.reset();
    w.store.ready(ben, 90);
    expect(w.connection.start.mock.calls).toEqual([[41], [90]]);
  });

  it("R20: follows the browser's online and offline", () => {
    const w = running();
    w.target.dispatchEvent(new Event("online"));
    expect(w.connection.retryNow).toHaveBeenCalledTimes(1);
    w.target.dispatchEvent(new Event("offline"));
    expect(w.connection.suspect).toHaveBeenCalledTimes(1);
    w.unbind();
    w.target.dispatchEvent(new Event("online"));
    w.target.dispatchEvent(new Event("offline"));
    expect(w.connection.retryNow).toHaveBeenCalledTimes(1);
    expect(w.connection.suspect).toHaveBeenCalledTimes(1);
  });
});

describe("a tab whose session was replaced (R20)", () => {
  it("R20: starts again from the kept cursor for the same person", async () => {
    const w = running([{ kind: "ok", user: ada }]);
    w.connection.replaced(60);
    await flush();
    expect(w.connection.start.mock.calls).toEqual([[41], [60]]);
    expect(w.session.markSignedIn).not.toHaveBeenCalled();
  });

  it("R20: signs another person in and starts when their store is ready", async () => {
    const w = running([{ kind: "ok", user: ben }]);
    w.connection.replaced(60);
    await flush();
    expect(w.session.markSignedIn).toHaveBeenCalledWith(ben);
    expect(w.connection.start).toHaveBeenCalledTimes(1);
    w.store.reset();
    w.store.ready(ben, 90);
    expect(w.connection.start.mock.calls).toEqual([[41], [90]]);
  });

  it("R20: reports a session that is gone", async () => {
    const w = running([{ kind: "unauthenticated", code: "session_ended" }]);
    w.connection.replaced(60);
    await flush();
    expect(w.session.reportUnauthenticated).toHaveBeenCalledWith(
      "session_ended",
    );
    expect(w.connection.start).toHaveBeenCalledTimes(1);
  });

  it.each(["network", "failed"] as const)(
    "R20: reads again after 30 seconds when the read is %s",
    async (kind) => {
      const w = running([{ kind }, { kind: "ok", user: ada }]);
      w.connection.replaced(60);
      await flush();
      expect(w.clock.delays("replaced-retry")).toEqual([30_000]);
      w.clock.fire("replaced-retry");
      await flush();
      expect(w.readSession).toHaveBeenCalledTimes(2);
      expect(w.connection.start.mock.calls).toEqual([[41], [60]]);
    },
  );

  it("R20: reads again at the next online", async () => {
    const w = running([{ kind: "network" }, { kind: "ok", user: ada }]);
    w.connection.replaced(60);
    await flush();
    w.target.dispatchEvent(new Event("online"));
    await flush();
    expect(w.readSession).toHaveBeenCalledTimes(2);
    expect(w.clock.pending("replaced-retry")).toEqual([]);
    expect(w.connection.start.mock.calls).toEqual([[41], [60]]);
  });

  it("R20: reads once at a time", async () => {
    const w = running([{ kind: "network" }]);
    w.connection.replaced(60);
    w.target.dispatchEvent(new Event("online"));
    w.connection.replaced(60);
    expect(w.readSession).toHaveBeenCalledTimes(1);
    await flush();
  });

  it("R20: ignores an answer that comes after a sign-out", async () => {
    const w = running([{ kind: "ok", user: ada }]);
    w.connection.replaced(60);
    w.sessions.markSignedOut();
    await flush();
    expect(w.connection.start).toHaveBeenCalledTimes(1);
    expect(w.session.markSignedIn).not.toHaveBeenCalled();
  });

  it("R20: gives up the next read when the session changes", async () => {
    const w = running([{ kind: "network" }]);
    w.connection.replaced(60);
    await flush();
    w.sessions.markSignedOut();
    expect(w.clock.pending("replaced-retry")).toEqual([]);
  });
});

describe("the parts of the app (R19, R20)", () => {
  it("R20: builds the address of the socket from the page's", () => {
    expect(socketUrl({ protocol: "http:", host: "host" })).toBe("ws://host/ws");
    expect(socketUrl({ protocol: "https:", host: "host:8443" })).toBe(
      "wss://host:8443/ws",
    );
  });

  it("R19: the interim reload refreshes once and gives the store's number", async () => {
    const store = fakeStore();
    store.ready(ada, 12);
    const reload = interimReload(
      store as unknown as Parameters<typeof interimReload>[0],
    );
    await expect(reload()).resolves.toBe(12);
    expect(store.refresh).toHaveBeenCalledTimes(1);
  });

  it("R19: the interim reload rejects when the refresh left an error", async () => {
    const store = fakeStore();
    store.ready(ada, 12);
    const error = new ApiError({ kind: "network" });
    store.set({ error });
    const reload = interimReload(
      store as unknown as Parameters<typeof interimReload>[0],
    );
    await expect(reload()).rejects.toBe(error);
  });

  it("R19, R20: the app's connection asks for 500 and moves its cursor", async () => {
    const sockets: FakeSocket[] = [];
    vi.stubGlobal(
      "WebSocket",
      class extends FakeSocket {
        constructor(url: string) {
          super(url);
          sockets.push(this);
        }
      },
    );
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return new Response(
        JSON.stringify({ events: [], through: 5, hasMore: false }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    appConnection.start(0);
    expect(sockets[0]!.url).toBe(`ws://${window.location.host}/ws`);
    sockets[0]!.ready(5);
    await vi.waitFor(() => expect(appConnection.getState().cursor).toBe(5));
    expect(asked).toEqual(["/api/v1/events?after=0&limit=500"]);
    sockets[0]!.event(6);
    await vi.waitFor(() => expect(appConnection.getState().cursor).toBe(6));
  });

  it("R16: a reload of the app calls the store's refresh and reads, nothing else", async () => {
    // Every method of the one conversation store, watched.
    const spies = Object.keys(conversations).map(
      (name) =>
        [
          name,
          vi.spyOn(conversations, name as keyof typeof conversations),
        ] as const,
    );
    const spy = (name: string) => spies.find(([n]) => n === name)![1];
    spy("refresh").mockImplementation((async () => {}) as never);
    spy("getEventNumber").mockImplementation((() => 12) as never);
    const sockets: FakeSocket[] = [];
    vi.stubGlobal(
      "WebSocket",
      class extends FakeSocket {
        constructor(url: string) {
          super(url);
          sockets.push(this);
        }
      },
    );
    vi.stubGlobal("fetch", async () => {
      const error = { code: "events_expired", message: "Expired." };
      return new Response(JSON.stringify({ error }), {
        status: 410,
        headers: { "content-type": "application/json" },
      });
    });
    appConnection.start(0);
    sockets[0]!.ready(12);
    await vi.waitFor(() =>
      expect(appConnection.getState()).toMatchObject({
        cursor: 12,
        catchingUp: false,
      }),
    );
    const called = spies.filter(([, s]) => s.mock.calls.length > 0);
    expect(called.map(([name]) => name).sort()).toEqual([
      "getEventNumber",
      "getState",
      "refresh",
    ]);
    expect(spy("refresh")).toHaveBeenCalledTimes(1);
  });

  it("R20: binds the app's connection", () => {
    expect(typeof bindRealtime).toBe("function");
  });
});
