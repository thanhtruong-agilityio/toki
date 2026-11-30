// The one connection to the websocket (TOKI-039 R7, R8, R11 to R15, R18, R19):
// the socket, its waits, its closes and the state. The order of the events it
// hands over is `delivery.ts`.
import {
  eventFrameSchema,
  HEARTBEAT_TIMEOUT_SECONDS,
  liveFrameSchema,
  OFFLINE_GRACE_SECONDS,
  READY_TIMEOUT_SECONDS,
  readyFrameSchema,
  RECONNECT_DELAYS_SECONDS,
  RECONNECT_JITTER,
  RECONNECT_STABLE_SECONDS,
  type LiveFrame,
} from "@toki/shared";
import { closeAction } from "./close-table";
import { createDelivery, type Delivery } from "./delivery";
import type {
  Connection,
  ConnectionOptions,
  ConnectionState,
  ConnectionStatus,
  SocketLike,
} from "./types";

// One socket and what belongs to it.
type Link = {
  socket: SocketLike;
  controller: AbortController;
  opened: boolean;
  ready: boolean;
  cancelHeartbeat?: () => void;
  cancelReadyTimeout?: () => void;
  cancelStable?: () => void;
};

export function createConnection(options: ConnectionOptions): Connection {
  const create =
    options.createSocket ??
    ((url: string) => new WebSocket(url) as unknown as SocketLike);
  const listeners = new Set<() => void>();
  const liveListeners = new Set<(frame: LiveFrame) => void>();

  let link: Link | null = null;
  let delivery: Delivery | null = null;
  let status: ConnectionStatus = "idle";
  let stoppedBy: string | null = null;
  // The cursor when there is no delivery.
  let keptCursor = 0;
  // Losses since a socket last held.
  let attempt = 0;
  let cancelRetry: (() => void) | null = null;
  let cancelGrace: (() => void) | null = null;
  let state: ConnectionState = {
    status,
    catchingUp: false,
    stoppedBy,
    cursor: keptCursor,
  };

  const report = (error: unknown) => console.error(error);
  const safely = (call: () => void) => {
    try {
      call();
    } catch (error) {
      report(error);
    }
  };
  const after = (seconds: number, label: string, fn: () => void) =>
    options.timers.after(Math.round(seconds * 1000), fn, label);

  // Told last, after every internal change: a listener may call start or stop.
  function emit(): void {
    const next: ConnectionState = {
      status,
      catchingUp: delivery?.catchingUp() ?? false,
      stoppedBy,
      cursor: delivery?.cursor() ?? keptCursor,
    };
    if (
      next.status === state.status &&
      next.catchingUp === state.catchingUp &&
      next.stoppedBy === state.stoppedBy &&
      next.cursor === state.cursor
    ) {
      return;
    }
    state = next;
    for (const listener of [...listeners]) safely(listener);
  }

  function makeDelivery(start: number): Delivery {
    // A delivery that was replaced changes nothing.
    const made: Delivery = createDelivery(start, {
      catchUp: options.catchUp,
      onEvents: options.onEvents,
      reload: options.reload,
      report,
      changed: () => {
        if (delivery === made) emit();
      },
      drop: (reason) => {
        if (delivery === made) drop(reason);
      },
      sessionEnded: () => {
        // The hook of the API client has reported the 401 (R17).
        if (delivery === made) stopSelf("session_ended", null);
      },
    });
    return made;
  }

  // Takes the socket away: its timers, its handlers, its request and its queue.
  // The handlers become empty functions and not null, because a socket of Node
  // throws on an error that nothing listens to.
  function release(old: Link): void {
    link = null;
    old.cancelHeartbeat?.();
    old.cancelReadyTimeout?.();
    old.cancelStable?.();
    const ignore = () => {};
    old.socket.onopen = ignore;
    old.socket.onmessage = ignore;
    old.socket.onclose = ignore;
    old.socket.onerror = ignore;
    old.controller.abort();
    delivery?.detach();
  }

  function startGrace(): void {
    cancelGrace?.();
    cancelGrace = after(OFFLINE_GRACE_SECONDS, "grace", () => {
      cancelGrace = null;
      if (status !== "connecting") return;
      status = "offline";
      emit();
    });
  }

  function scheduleRetry(): void {
    const last = RECONNECT_DELAYS_SECONDS.length - 1;
    const base = RECONNECT_DELAYS_SECONDS[Math.min(attempt, last)]!;
    const factor =
      1 - RECONNECT_JITTER + 2 * RECONNECT_JITTER * options.random();
    attempt += 1;
    cancelRetry = after(base * factor, "retry", () => {
      cancelRetry = null;
      open();
      emit();
    });
  }

  // The socket is gone for a reason that is tried again. `offline` stays
  // `offline` until the next `ready` (R15).
  function lost(): void {
    scheduleRetry();
    if (status === "online") {
      status = "connecting";
      startGrace();
    }
    emit();
  }

  function drop(reason: string): void {
    if (!link) return;
    const old = link;
    release(old);
    safely(() => old.socket.close(4000, reason));
    lost();
  }

  function closeSocket(): void {
    if (!link) return;
    const old = link;
    release(old);
    safely(() => old.socket.close(1000, ""));
  }

  function cancelWaits(): void {
    cancelRetry?.();
    cancelRetry = null;
    cancelGrace?.();
    cancelGrace = null;
  }

  // A stop the connection makes itself: only `start` opens it again (R12).
  function stopSelf(by: string, code: string | null): void {
    closeSocket();
    cancelWaits();
    status = "stopped";
    stoppedBy = by;
    emit();
    if (code !== null) options.onUnauthenticated(code);
  }

  function open(): void {
    let socket: SocketLike;
    try {
      socket = create(options.url);
    } catch (error) {
      report(error);
      scheduleRetry();
      return;
    }
    const mine: Link = {
      socket,
      controller: new AbortController(),
      opened: false,
      ready: false,
    };
    link = mine;
    socket.onopen = () => {
      if (link !== mine) return;
      mine.opened = true;
      restartHeartbeat(mine);
      mine.cancelReadyTimeout = after(
        READY_TIMEOUT_SECONDS,
        "ready-timeout",
        () => drop("ready_timeout"),
      );
    };
    socket.onmessage = (message) => {
      if (link === mine) receive(mine, message.data);
    };
    socket.onclose = (closed) => {
      if (link !== mine) return;
      const action = closeAction(closed.code, closed.reason);
      if (action.kind === "stop") {
        stopSelf(action.stoppedBy, action.report);
        return;
      }
      release(mine);
      lost();
    };
    socket.onerror = () => {}; // a close follows
  }

  // Restarted by every frame (R13).
  function restartHeartbeat(mine: Link): void {
    mine.cancelHeartbeat?.();
    mine.cancelHeartbeat = after(HEARTBEAT_TIMEOUT_SECONDS, "heartbeat", () =>
      drop("heartbeat_timeout"),
    );
  }

  function receive(mine: Link, data: unknown): void {
    restartHeartbeat(mine);
    if (typeof data !== "string") return;
    let frame: unknown;
    try {
      frame = JSON.parse(data);
    } catch {
      return;
    }
    const type = (frame as { type?: unknown } | null)?.type;
    if (type === "ping") {
      safely(() => mine.socket.send(JSON.stringify({ type: "pong" })));
    } else if (type === "ready") {
      const parsed = readyFrameSchema.safeParse(frame);
      if (parsed.success && !mine.ready) ready(mine, parsed.data.eventNumber);
    } else if (type === "event") {
      if (!mine.ready) return;
      const parsed = eventFrameSchema.safeParse(frame);
      if (parsed.success) delivery!.push(parsed.data.event);
      else delivery!.badFrame();
    } else if (type === "live") {
      const parsed = liveFrameSchema.safeParse(frame);
      if (!parsed.success) return;
      for (const listener of [...liveListeners]) {
        if (link !== mine) return; // never after a stop
        safely(() => listener(parsed.data));
      }
    }
  }

  function ready(mine: Link, eventNumber: number): void {
    mine.ready = true;
    mine.cancelReadyTimeout?.();
    mine.cancelStable = after(RECONNECT_STABLE_SECONDS, "stable", () => {
      attempt = 0;
    });
    cancelGrace?.();
    cancelGrace = null;
    status = "online";
    stoppedBy = null;
    delivery!.attach(eventNumber, mine.controller.signal);
    emit();
  }

  return {
    start(number) {
      // The recovery after `replaced` starts from the cursor: the delivery is
      // kept, so a call that is still running is waited for.
      const keep = status === "stopped" && delivery?.cursor() === number;
      closeSocket();
      cancelWaits();
      if (!keep) {
        delivery?.close();
        delivery = makeDelivery(number);
      }
      attempt = 0;
      status = "connecting";
      stoppedBy = null;
      startGrace();
      open();
      emit();
    },
    stop() {
      if (status === "idle") return;
      closeSocket();
      cancelWaits();
      if (delivery) {
        keptCursor = delivery.cursor();
        delivery.close();
        delivery = null;
      }
      status = "idle";
      stoppedBy = null;
      emit();
    },
    retryNow() {
      if (!cancelRetry) return;
      cancelRetry();
      cancelRetry = null;
      open();
      emit();
    },
    suspect() {
      if (link?.opened) drop("offline");
    },
    send(frame) {
      if (!link?.ready) return false;
      try {
        link.socket.send(JSON.stringify(frame));
        return true;
      } catch {
        return false;
      }
    },
    subscribeLive(listener) {
      liveListeners.add(listener);
      return () => {
        liveListeners.delete(listener);
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
  };
}
