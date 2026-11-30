// What is handed over, in which order, and what happens when it fails
// (TOKI-039 R9, R10, R16, R17), through the connection and a fake socket.
import { CATCH_UP_QUEUE_MAX, type CatchUpAnswer } from "@toki/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ApiErrorInit } from "../api/errors";
import { event, settle, setup } from "./test-support";
import type { ConnectionOptions } from "./types";

let reported: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  reported = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

const page = (
  numbers: number[],
  through: number,
  hasMore = false,
): CatchUpAnswer => ({
  events: numbers.map((n) => event(n)),
  through,
  hasMore,
});

const failure = (init: ApiErrorInit) => new ApiError(init);
const expired = () =>
  failure({ kind: "http", status: 410, code: "events_expired" });
const unreadable = () => failure({ kind: "invalid_response", status: 200 });
const timedOut = () => failure({ kind: "timeout" });

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function fakes() {
  return {
    catchUp: vi.fn<ConnectionOptions["catchUp"]>(async (after) =>
      page([], after),
    ),
    onEvents: vi.fn<ConnectionOptions["onEvents"]>(),
    reload: vi.fn<ConnectionOptions["reload"]>(async () => 0),
  };
}

// A started connection with its fakes. `ready` gives the socket its number.
function made(cursor = 0) {
  const fns = fakes();
  const base = setup(fns);
  base.connection.start(cursor);
  const ready = async (eventNumber: number) => {
    base.sockets.last().ready(eventNumber);
    await settle();
  };
  const live = async (...numbers: number[]) => {
    for (const n of numbers) base.sockets.last().event(n);
    await settle();
  };
  // The socket is lost and the next one is opened.
  const reconnect = async () => {
    base.sockets.last().end(1006);
    base.clock.fire("retry");
    await settle();
  };
  const applied = () =>
    fns.onEvents.mock.calls.map(([events]) => events.map((e) => e.number));
  const asked = () => fns.catchUp.mock.calls.map(([after]) => after);
  const state = () => base.connection.getState();
  const socket = () => base.sockets.last();
  return {
    ...base,
    ...fns,
    ready,
    live,
    reconnect,
    applied,
    asked,
    state,
    socket,
  };
}

describe("the ready frame and the catch-up (R9)", () => {
  it("R9: asks nothing when the number is the cursor", async () => {
    const c = made(5);
    await c.ready(5);
    expect(c.asked()).toEqual([]);
    expect(c.state()).toMatchObject({ catchingUp: false, cursor: 5 });
    // The live stream goes on from there.
    await c.live(6);
    expect(c.applied()).toEqual([[6]]);
  });

  it.each([9, 3])("R9: asks from the cursor when ready is %i", async (n) => {
    const c = made(5);
    await c.ready(n);
    expect(c.asked()).toEqual([5]);
  });

  it("R9: changes nothing when there is nothing after the cursor", async () => {
    const c = made(5);
    await c.ready(3);
    expect(c.asked()).toEqual([5]);
    expect(c.applied()).toEqual([]);
    expect(c.reload).not.toHaveBeenCalled();
    expect(c.state()).toMatchObject({ cursor: 5, catchingUp: false });
  });

  it("R9: reads page after page and hands each one that holds events", async () => {
    const c = made(0);
    c.catchUp
      .mockResolvedValueOnce(page([1, 4], 10, true))
      .mockResolvedValueOnce(page([], 20, true))
      .mockResolvedValueOnce(page([21, 30], 31));
    await c.ready(30);
    expect(c.asked()).toEqual([0, 10, 20]);
    expect(c.applied()).toEqual([
      [1, 4],
      [21, 30],
    ]);
    expect(c.state()).toMatchObject({ cursor: 31, catchingUp: false });
  });

  it("R9: does not take a hole in the numbers for a loss", async () => {
    const c = made(0);
    c.catchUp.mockResolvedValueOnce(page([1, 4, 9], 9));
    await c.ready(9);
    expect(c.asked()).toEqual([0]);
    expect(c.state().cursor).toBe(9);
  });

  it("R9: waits for a page to be applied before the next one", async () => {
    const c = made(0);
    const held = deferred();
    c.onEvents.mockReturnValueOnce(held.promise);
    c.catchUp
      .mockResolvedValueOnce(page([1], 1, true))
      .mockResolvedValueOnce(page([2], 2));
    await c.ready(2);
    expect(c.asked()).toEqual([0]);
    expect(c.state()).toMatchObject({ cursor: 0, catchingUp: true });
    held.resolve();
    await settle();
    expect(c.asked()).toEqual([0, 1]);
    expect(c.state()).toMatchObject({ cursor: 2, catchingUp: false });
  });
});

describe("live events (R10)", () => {
  it("R10: skips an event at or below the cursor", async () => {
    const c = made(5);
    await c.ready(5);
    await c.live(3, 5, 7);
    expect(c.applied()).toEqual([[7]]);
    expect(c.state().cursor).toBe(7);
  });

  it("R10: queues what arrives during a catch-up and applies it once, in order", async () => {
    const c = made(0);
    const answer = deferred<CatchUpAnswer>();
    c.catchUp.mockReturnValueOnce(answer.promise);
    await c.ready(5);
    await c.live(6, 8);
    expect(c.applied()).toEqual([]);
    answer.resolve(page([2, 6], 7));
    await settle();
    await c.live(6);
    expect(c.applied()).toEqual([[2, 6], [8]]);
    expect(c.state().cursor).toBe(8);
  });

  it("R10: hands one batch at a time", async () => {
    const c = made(0);
    await c.ready(0);
    const held = deferred();
    c.onEvents.mockReturnValueOnce(held.promise);
    await c.live(1, 2, 3);
    expect(c.applied()).toEqual([[1]]);
    held.resolve();
    await settle();
    expect(c.applied()).toEqual([[1], [2, 3]]);
  });

  it("R10: ignores a text that is not JSON and a type it does not know", async () => {
    const c = made(0);
    await c.ready(0);
    c.socket().text("{");
    c.socket().frame({ type: "later" });
    c.socket().frame({ type: "event", event: event(1, "x.y") });
    await settle();
    expect(c.socket().closed).toBeNull();
    expect(c.onEvents).toHaveBeenCalledWith([event(1, "x.y")]);
  });

  const broken = { type: "event", event: { ...event(1), number: "1" } };

  it("R10: drops the socket on an event whose envelope is not valid", async () => {
    const c = made(0);
    await c.ready(0);
    const first = c.socket();
    first.frame(broken);
    expect(first.closed?.code).toBe(4000);
    expect(c.clock.delays("retry")).toEqual([1000]);
    c.clock.fire("retry");
    await c.ready(4);
    expect(c.asked()).toEqual([0]);
  });

  const numbers = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it("R10: keeps a full queue, discards the rest and asks for it again", async () => {
    const c = made(0);
    const first = deferred<CatchUpAnswer>();
    const second = deferred<CatchUpAnswer>();
    c.catchUp
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await c.ready(1);
    // 2,000 are kept; 2002 overflows.
    await c.live(...numbers(2, CATCH_UP_QUEUE_MAX + 2));
    expect(c.socket().closed).toBeNull();
    const draining = deferred();
    c.onEvents.mockImplementation((events) =>
      events.length > 1 ? draining.promise : undefined,
    );
    first.resolve(page([1], 1));
    await settle();
    // Discarded while the queue is being applied: the flag is still set.
    await c.live(2003);
    draining.resolve();
    await settle();
    expect(c.asked()).toEqual([0, 2001]);
    // After the request is sent, an event is queued again.
    await c.live(2004);
    second.resolve(page([2002, 2003, 2004], 2004));
    await settle();
    expect(c.applied()).toEqual([[1], numbers(2, 2001), [2002, 2003, 2004]]);
    expect(c.state().cursor).toBe(2004);
    expect(c.socket().closed).toBeNull();
  });
});

describe("the full reload (R16)", () => {
  it("R16: reloads on a 410 and goes on from the new number", async () => {
    const c = made(0);
    const reloaded = deferred<number>();
    c.catchUp.mockRejectedValueOnce(expired());
    c.reload.mockReturnValueOnce(reloaded.promise);
    await c.ready(10);
    expect(c.reload).toHaveBeenCalledTimes(1);
    expect(c.reload.mock.calls[0]).toEqual([]);
    expect(c.state().catchingUp).toBe(true);
    await c.live(11, 15);
    reloaded.resolve(12);
    await settle();
    expect(c.asked()).toEqual([0, 12]);
    expect(c.applied()).toEqual([[15]]);
    expect(c.state()).toMatchObject({ cursor: 15, catchingUp: false });
    expect(c.socket().closed).toBeNull();
  });

  it("R16: asks nothing more when the new number is the one of ready", async () => {
    const c = made(0);
    c.catchUp.mockRejectedValueOnce(expired());
    c.reload.mockResolvedValueOnce(10);
    await c.ready(10);
    expect(c.asked()).toEqual([0]);
    expect(c.state()).toMatchObject({ cursor: 10, catchingUp: false });
  });

  it("R16: drops the socket when the reload fails", async () => {
    const c = made(0);
    c.catchUp.mockRejectedValueOnce(expired());
    c.reload.mockRejectedValueOnce(new Error("refresh"));
    await c.ready(10);
    expect(c.socket().closed?.code).toBe(4000);
    expect(c.clock.delays("retry")).toEqual([1000]);
    expect(reported).toHaveBeenCalledTimes(1);
  });

  it("R16: drops the socket on a second 410, and the next one reloads", async () => {
    const c = made(0);
    c.catchUp.mockImplementation(async () => {
      throw expired();
    });
    c.reload.mockResolvedValueOnce(5).mockResolvedValueOnce(10);
    await c.ready(10);
    expect(c.reload).toHaveBeenCalledTimes(1);
    expect(c.socket().closed?.code).toBe(4000);
    c.clock.fire("retry");
    await c.ready(10);
    expect(c.reload).toHaveBeenCalledTimes(2);
    expect(c.socket().closed).toBeNull();
    expect(c.state().cursor).toBe(10);
  });

  const failing = () => {
    throw new Error("apply");
  };

  it("R16: drops once on a throw, then reloads at the same cursor", async () => {
    const c = made(5);
    c.onEvents.mockImplementationOnce(failing).mockImplementationOnce(failing);
    c.reload.mockResolvedValueOnce(5);
    await c.ready(5);
    await c.live(6);
    expect(c.socket().closed?.code).toBe(4000);
    expect(c.reload).not.toHaveBeenCalled();
    expect(reported).toHaveBeenCalledTimes(1);
    c.clock.fire("retry");
    await c.ready(5);
    await c.live(6);
    expect(c.socket().closed).toBeNull();
    expect(c.reload).toHaveBeenCalledTimes(1);
    // The batch that failed was kept: the reload ended below it.
    expect(c.applied()).toEqual([[6], [6], [6]]);
    expect(c.state().cursor).toBe(6);
  });

  it("R16: drops a kept event that the reload already holds", async () => {
    const c = made(5);
    c.onEvents.mockImplementationOnce(failing).mockImplementationOnce(failing);
    c.reload.mockResolvedValueOnce(6);
    await c.ready(5);
    await c.live(6);
    c.clock.fire("retry");
    await c.ready(6);
    await c.live(6);
    expect(c.applied()).toEqual([[6], [6]]);
    expect(c.state().cursor).toBe(6);
  });

  it("R16: counts a throw on a page of the catch-up", async () => {
    const c = made(0);
    c.catchUp.mockImplementation(async (after) =>
      after === 0 ? page([1], 1) : page([], after),
    );
    c.onEvents.mockImplementation(failing);
    c.reload.mockResolvedValueOnce(1);
    await c.ready(1);
    expect(c.socket().closed?.code).toBe(4000);
    c.clock.fire("retry");
    await c.ready(1);
    expect(c.reload).toHaveBeenCalledTimes(1);
    expect(c.state().cursor).toBe(1);
  });

  it("R16: reloads on a second unreadable page", async () => {
    const c = made(0);
    c.catchUp.mockRejectedValue(unreadable());
    c.reload.mockResolvedValueOnce(10);
    await c.ready(10);
    expect(c.socket().closed?.code).toBe(4000);
    c.clock.fire("retry");
    await c.ready(10);
    expect(c.reload).toHaveBeenCalledTimes(1);
    expect(c.socket().closed).toBeNull();
    expect(c.state()).toMatchObject({ cursor: 10, catchingUp: false });
  });

  it("R16: reloads on a second invalid envelope, and clears the count", async () => {
    const c = made(0);
    const broken = { type: "event", event: { number: "x" } };
    c.reload.mockResolvedValueOnce(0);
    await c.ready(0);
    c.socket().frame(broken);
    c.clock.fire("retry");
    await c.ready(0);
    c.socket().frame(broken);
    await settle();
    expect(c.reload).toHaveBeenCalledTimes(1);
    expect(c.socket().closed).toBeNull();
    // The count starts again after a reload.
    c.socket().frame(broken);
    await settle();
    expect(c.reload).toHaveBeenCalledTimes(1);
    expect(c.socket().closed?.code).toBe(4000);
  });

  it("R16: keeps the count when the reload fails", async () => {
    const c = made(0);
    c.catchUp.mockRejectedValue(unreadable());
    c.reload.mockRejectedValue(new Error("refresh"));
    await c.ready(10);
    for (let i = 0; i < 2; i += 1) {
      c.clock.fire("retry");
      await c.ready(10);
      expect(c.socket().closed?.code).toBe(4000);
    }
    expect(c.reload).toHaveBeenCalledTimes(2);
  });

  it("R16: does not count a timeout", async () => {
    const c = made(0);
    c.catchUp.mockRejectedValue(timedOut());
    await c.ready(10);
    c.clock.fire("retry");
    await c.ready(10);
    expect(c.reload).not.toHaveBeenCalled();
    expect(c.socket().closed?.code).toBe(4000);
  });

  it("R16: treats a page that promises more and does not move as unreadable", async () => {
    const c = made(5);
    c.catchUp.mockResolvedValue(page([], 5, true));
    c.reload.mockImplementationOnce(async () => {
      c.catchUp.mockResolvedValue(page([], 10));
      return 8;
    });
    await c.ready(10);
    expect(c.asked()).toEqual([5]);
    expect(c.socket().closed?.code).toBe(4000);
    c.clock.fire("retry");
    await c.ready(10);
    expect(c.reload).toHaveBeenCalledTimes(1);
    expect(c.asked()).toEqual([5, 5, 8]);
  });
});

describe("the hand-offs during a catch-up (R19)", () => {
  it("R19: hands a live frame to every listener at once", async () => {
    const c = made(0);
    const answer = deferred<CatchUpAnswer>();
    c.catchUp.mockReturnValueOnce(answer.promise);
    const first = vi.fn();
    const second = vi.fn();
    c.connection.subscribeLive(first);
    c.connection.subscribeLive(second);
    await c.ready(10);
    expect(c.state().catchingUp).toBe(true);
    const frame = { type: "live", kind: "typing.changed", data: {} };
    c.socket().frame(frame);
    expect(first).toHaveBeenCalledWith(frame);
    expect(second).toHaveBeenCalledWith(frame);
    expect(c.state().catchingUp).toBe(true);
    answer.resolve(page([], 10));
    await settle();
  });
});

describe("a reload and the stores (R16)", () => {
  it("R16: touches no store: the app's reload alone does", async () => {
    const c = made(0);
    const stores = { windows: ["general"], waiting: ["draft"], cache: [1] };
    const seen: string[] = [];
    c.catchUp.mockRejectedValueOnce(expired());
    c.reload.mockImplementationOnce(async () => {
      seen.push(JSON.stringify(stores));
      return 10;
    });
    const before = JSON.stringify(stores);
    await c.ready(10);
    expect(seen).toEqual([before]);
    expect(JSON.stringify(stores)).toBe(before);
    expect(c.reload.mock.calls).toEqual([[]]);
  });
});

describe("a request that fails (R17)", () => {
  it.each([
    ["network", failure({ kind: "network" })],
    ["timeout", timedOut()],
    ["invalid_response", unreadable()],
    ["a 500", failure({ kind: "http", status: 500 })],
    ["another 410", failure({ kind: "http", status: 410, code: "gone" })],
    ["an error of its own", new Error("boom")],
  ])("R17: drops the socket and retries on %s", async (_name, error) => {
    const c = made(0);
    c.catchUp.mockRejectedValueOnce(error);
    await c.ready(10);
    expect(c.socket().closed?.code).toBe(4000);
    expect(c.clock.delays("retry")).toEqual([1000]);
    expect(c.reload).not.toHaveBeenCalled();
  });

  it("R17: stops on a 401 of a session code and reports nothing", async () => {
    const c = made(0);
    c.catchUp.mockRejectedValueOnce(
      failure({ kind: "http", status: 401, code: "session_ended" }),
    );
    await c.ready(10);
    expect(c.state()).toMatchObject({
      status: "stopped",
      stoppedBy: "session_ended",
      catchingUp: false,
    });
    expect(c.socket().closed?.code).toBe(1000);
    expect(c.options.onUnauthenticated).not.toHaveBeenCalled();
    expect(c.clock.pending()).toEqual([]);
  });

  it("R17: aborts the request of a lost socket and does not wait for it", async () => {
    const c = made(0);
    const first = deferred<CatchUpAnswer>();
    c.catchUp.mockReturnValueOnce(first.promise);
    await c.ready(10);
    const signal = c.catchUp.mock.calls[0]![1]!;
    expect(signal.aborted).toBe(false);
    await c.reconnect();
    expect(signal.aborted).toBe(true);
    await c.ready(10);
    expect(c.asked()).toEqual([0, 0]);
    const state = c.state();
    first.resolve(page([3], 10));
    await settle();
    expect(c.applied()).toEqual([]);
    expect(c.state()).toBe(state);
  });

  it("R17: aborts the request at stop", async () => {
    const c = made(0);
    const answer = deferred<CatchUpAnswer>();
    c.catchUp.mockReturnValueOnce(answer.promise);
    await c.ready(10);
    c.connection.stop();
    expect(c.catchUp.mock.calls[0]![1]!.aborted).toBe(true);
    answer.reject(new Error("late"));
    await settle();
    expect(c.state()).toMatchObject({ status: "idle", cursor: 0 });
    expect(c.applied()).toEqual([]);
  });
});

describe("a call that outlives its socket", () => {
  it("R10: a late success moves the cursor and the next catch-up waits for it", async () => {
    const c = made(0);
    await c.ready(0);
    const held = deferred();
    c.onEvents.mockReturnValueOnce(held.promise);
    await c.live(1);
    await c.reconnect();
    await c.ready(9);
    expect(c.asked()).toEqual([]);
    expect(c.state().catchingUp).toBe(true);
    held.resolve();
    await settle();
    expect(c.asked()).toEqual([1]);
    expect(c.applied()).toEqual([[1]]);
  });

  it("R15: catchingUp ends when the late call reached the number of ready", async () => {
    const c = made(0);
    await c.ready(0);
    const held = deferred();
    c.onEvents.mockReturnValueOnce(held.promise);
    await c.live(1);
    await c.reconnect();
    await c.ready(1);
    expect(c.state().catchingUp).toBe(true);
    held.resolve();
    await settle();
    expect(c.asked()).toEqual([]);
    expect(c.state()).toMatchObject({ catchingUp: false, cursor: 1 });
  });

  it("R15: catchingUp ends when a reload reaches the number of ready", async () => {
    const c = made(0);
    const seen: boolean[] = [];
    c.connection.subscribe(() => seen.push(c.state().catchingUp));
    c.catchUp.mockRejectedValueOnce(expired());
    c.reload.mockResolvedValueOnce(10);
    await c.ready(10);
    expect(c.reload).toHaveBeenCalledTimes(1);
    expect(seen).toContain(true);
    expect(seen.at(-1)).toBe(false);
  });

  it("R16: a late success of a page moves the cursor", async () => {
    const c = made(0);
    const held = deferred();
    c.onEvents.mockReturnValueOnce(held.promise);
    c.catchUp.mockResolvedValueOnce(page([1], 4, true));
    await c.ready(9);
    await c.reconnect();
    await c.ready(9);
    held.resolve();
    await settle();
    expect(c.asked()).toEqual([0, 4]);
    expect(c.applied()).toEqual([[1]]);
  });

  it("R16: a late failure counts and does not drop the new socket", async () => {
    const c = made(0);
    await c.ready(0);
    const held = deferred();
    c.onEvents.mockReturnValueOnce(held.promise).mockImplementationOnce(() => {
      throw new Error("apply");
    });
    await c.live(1);
    await c.reconnect();
    await c.ready(0);
    held.reject(new Error("late"));
    await settle();
    expect(c.socket().closed).toBeNull();
    expect(c.reload).not.toHaveBeenCalled();
    // The second failure at the same cursor reloads.
    await c.live(1);
    expect(c.reload).toHaveBeenCalledTimes(1);
    expect(c.socket().closed).toBeNull();
  });

  it("R16: a reload that ends late moves the cursor and is waited for", async () => {
    const c = made(0);
    const reloaded = deferred<number>();
    c.catchUp.mockRejectedValueOnce(expired());
    c.reload.mockReturnValueOnce(reloaded.promise);
    await c.ready(10);
    await c.reconnect();
    await c.ready(15);
    expect(c.asked()).toEqual([0]);
    reloaded.resolve(12);
    await settle();
    expect(c.asked()).toEqual([0, 12]);
    expect(c.state().cursor).toBe(12);
  });

  it("R16: a reload that fails late drops nothing", async () => {
    const c = made(0);
    const reloaded = deferred<number>();
    c.catchUp.mockRejectedValueOnce(expired());
    c.reload.mockReturnValueOnce(reloaded.promise);
    await c.ready(10);
    await c.reconnect();
    await c.ready(10);
    reloaded.reject(new Error("late"));
    await settle();
    expect(c.socket().closed).toBeNull();
    expect(c.asked()).toEqual([0, 0]);
  });

  it("R18: a result after stop changes nothing and is not waited for", async () => {
    const c = made(0);
    await c.ready(0);
    const held = deferred();
    c.onEvents.mockReturnValueOnce(held.promise);
    await c.live(1);
    c.connection.stop();
    c.connection.start(20);
    await c.ready(25);
    expect(c.asked()).toEqual([20]);
    held.resolve();
    await settle();
    expect(c.state().cursor).toBe(20);
  });

  it("R20: a start from the cursor after replaced waits for the running call", async () => {
    const c = made(0);
    await c.ready(0);
    const held = deferred();
    c.onEvents.mockReturnValueOnce(held.promise);
    await c.live(1);
    c.socket().end(4401, "replaced");
    c.connection.start(c.state().cursor);
    await c.ready(9);
    expect(c.asked()).toEqual([]);
    held.resolve();
    await settle();
    expect(c.asked()).toEqual([1]);
    expect(c.applied()).toEqual([[1]]);
  });

  it("R8: a start from another number after a stop of its own waits for nothing", async () => {
    const c = made(0);
    await c.ready(0);
    const held = deferred();
    c.onEvents.mockReturnValueOnce(held.promise);
    await c.live(1);
    c.socket().end(4401, "replaced");
    c.connection.start(30);
    await c.ready(31);
    expect(c.asked()).toEqual([30]);
  });
});

describe("a listener that calls back", () => {
  it("R15: a stop inside the notification of the catch-up sends no request", async () => {
    const c = made(0);
    c.connection.subscribe(() => {
      if (c.state().catchingUp) c.connection.stop();
    });
    await c.ready(10);
    expect(c.asked()).toEqual([]);
    expect(c.state().status).toBe("idle");
  });

  it("R15: a stop and a start inside the online notification leave one run", async () => {
    const c = made(0);
    let once = false;
    c.connection.subscribe(() => {
      if (c.state().status !== "online" || once) return;
      once = true;
      c.connection.stop();
      c.connection.start(5);
    });
    await c.ready(10);
    expect(c.asked()).toEqual([]);
    await c.ready(10);
    expect(c.asked()).toEqual([5]);
    expect(c.sockets.sockets).toHaveLength(2);
  });
});
