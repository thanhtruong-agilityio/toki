// The order of the events handed over: the cursor, the queue, the catch-up and
// the reload (TOKI-039 R9, R10, R16, R17). One for each run of the connection.
import {
  CATCH_UP_QUEUE_MAX,
  CATCH_UP_REPEAT_FAILURES,
  ErrorCodes,
  type CatchUpAnswer,
  type EventObject,
} from "@toki/shared";
import { isSessionCode } from "../api/classify";
import { ApiError } from "../api/errors";
import type { ConnectionOptions } from "./types";

export type DeliveryDeps = Pick<
  ConnectionOptions,
  "catchUp" | "onEvents" | "reload"
> & {
  // The cursor or catchingUp may have changed.
  changed: () => void;
  // Drops the socket now attached.
  drop: (reason: string) => void;
  sessionEnded: () => void;
  report: (error: unknown) => void;
};

export type Delivery = {
  cursor(): number;
  catchingUp(): boolean;
  // The socket got its `ready` frame.
  attach(readyNumber: number, signal: AbortSignal): void;
  push(event: EventObject): void;
  // An event frame whose envelope is not valid.
  badFrame(): void;
  // The socket is gone; the cursor stays.
  detach(): void;
  close(): void;
};

// The socket now attached and what is wanted on it.
type Attached = {
  readyNumber: number;
  signal: AbortSignal;
  // This socket has reloaded: a 410 on it drops it (R16).
  reloaded: boolean;
  wantsReload: boolean;
  wantsCatchUp: "no" | "if-behind" | "always";
};

// A request is not waited for after its socket is gone, whether or not it
// listens to the signal (R17).
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new Error("aborted"));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort);
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

export function createDelivery(start: number, deps: DeliveryDeps): Delivery {
  let cursor = start;
  let closed = false;
  let running = false;
  // Catching up or reloading.
  let busy = false;
  let attached: Attached | null = null;
  let queue: EventObject[] = [];
  let overflowed = false;
  // Failures of the data at one cursor, with no reload between them (R16).
  let failures: { cursor: number; count: number } | null = null;

  const live = (mine: Attached) => !closed && attached === mine;

  // A failure of the data. True when the answer is a reload and not a drop.
  function repeats(mine: Attached, reason: string): boolean {
    if (failures?.cursor === cursor) failures.count += 1;
    else failures = { cursor, count: 1 };
    if (failures.count >= CATCH_UP_REPEAT_FAILURES) {
      if (attached) attached.wantsReload = true;
      return true;
    }
    // A call that outlived its socket drops nothing.
    if (live(mine)) deps.drop(reason);
    return false;
  }

  async function hand(
    mine: Attached,
    events: EventObject[],
  ): Promise<"done" | "failed" | "reload"> {
    try {
      await deps.onEvents(events);
    } catch (error) {
      deps.report(error);
      if (closed) return "failed";
      return repeats(mine, "apply_failed") ? "reload" : "failed";
    }
    return closed ? "failed" : "done";
  }

  function requestFailed(mine: Attached, error: unknown): void {
    if (error instanceof ApiError) {
      if (error.status === 410 && error.code === ErrorCodes.eventsExpired) {
        if (mine.reloaded) deps.drop("catch_up_failed");
        else mine.wantsReload = true;
        return;
      }
      if (error.status === 401 && isSessionCode(error.code)) {
        deps.sessionEnded();
        return;
      }
      if (error.kind === "invalid_response") {
        repeats(mine, "catch_up_failed");
        return;
      }
    }
    deps.drop("catch_up_failed");
  }

  async function catchUp(mine: Attached): Promise<void> {
    const forced = mine.wantsCatchUp === "always";
    mine.wantsCatchUp = "no";
    // Asked here and not at `ready`: a late call may have moved the cursor.
    if (!forced && mine.readyNumber === cursor) {
      busy = false;
      deps.changed();
      return;
    }
    busy = true;
    deps.changed();
    if (!live(mine)) return;
    // The first request returns everything that was discarded before it (R10).
    overflowed = false;
    for (;;) {
      let answer: CatchUpAnswer;
      try {
        answer = await abortable(
          deps.catchUp(cursor, mine.signal),
          mine.signal,
        );
      } catch (error) {
        if (live(mine)) requestFailed(mine, error);
        return;
      }
      if (!live(mine)) return;
      // A page that promises more and does not move would be asked for at once.
      if (answer.hasMore && answer.through <= cursor) {
        repeats(mine, "catch_up_failed");
        return;
      }
      const events = answer.events.filter((e) => e.number > cursor);
      if (events.length > 0 && (await hand(mine, events)) !== "done") return;
      if (closed) return;
      // Also after a success that outlived the socket.
      cursor = Math.max(cursor, answer.through);
      const last = !answer.hasMore;
      if (last && live(mine)) busy = false;
      deps.changed();
      if (last || !live(mine) || mine.wantsReload) return;
    }
  }

  async function applyQueued(mine: Attached): Promise<void> {
    const batch: EventObject[] = [];
    let highest = cursor;
    for (const event of queue) {
      if (event.number <= highest) continue;
      batch.push(event);
      highest = event.number;
    }
    queue = [];
    if (batch.length === 0) return;
    const result = await hand(mine, batch);
    // The batch that caused a reload goes back: the reload may end below it.
    if (result === "reload" && live(mine)) queue = [...batch, ...queue];
    if (result !== "done") return;
    cursor = highest;
    deps.changed();
  }

  async function reload(mine: Attached): Promise<void> {
    mine.wantsReload = false;
    busy = true;
    deps.changed();
    if (!live(mine)) return;
    let eventNumber: number;
    try {
      eventNumber = await deps.reload();
    } catch (error) {
      deps.report(error);
      if (live(mine)) deps.drop("reload_failed");
      return;
    }
    if (closed) return;
    cursor = eventNumber;
    failures = null;
    queue = queue.filter((e) => e.number > eventNumber);
    if (live(mine)) {
      mine.reloaded = true;
      mine.wantsCatchUp = "if-behind";
    }
    deps.changed();
  }

  // The one place that waits, so two calls never overlap (R10).
  async function run(): Promise<void> {
    if (running) return;
    running = true;
    try {
      while (!closed && attached) {
        const mine: Attached = attached;
        if (mine.wantsReload) await reload(mine);
        else if (mine.wantsCatchUp !== "no") await catchUp(mine);
        else if (queue.length > 0) await applyQueued(mine);
        else if (overflowed) mine.wantsCatchUp = "always";
        else break;
      }
    } finally {
      running = false;
    }
  }

  return {
    cursor: () => cursor,
    catchingUp: () => attached !== null && busy,
    attach(readyNumber, signal) {
      attached = {
        readyNumber,
        signal,
        reloaded: false,
        wantsReload: false,
        wantsCatchUp: "if-behind",
      };
      busy = true;
      void run();
    },
    push(event) {
      if (!attached || overflowed) return;
      if (queue.length >= CATCH_UP_QUEUE_MAX) {
        overflowed = true;
        return;
      }
      queue.push(event);
      void run();
    },
    badFrame() {
      if (!attached) return;
      repeats(attached, "bad_event");
      void run();
    },
    detach() {
      attached = null;
      queue = [];
      overflowed = false;
      busy = false;
    },
    close() {
      closed = true;
      attached = null;
      queue = [];
    },
  };
}
