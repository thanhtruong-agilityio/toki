// The one connection of the web app and the only place that wires it
// (TOKI-039 R19, R20): the address, the start and stop with the session, the
// browser's online and offline, and the recovery of a replaced tab. `client.ts`
// imports nothing from here.
import {
  createConnection,
  getSessionState,
  markSignedIn,
  reportUnauthenticated,
  subscribeSession,
  type Connection,
  type ConversationStore,
  type SessionStore,
  type SignInCalls,
  type Timers,
} from "@toki/client-core";
import { CATCH_UP_LIMIT_MAX } from "@toki/shared";
import { getAuthServices } from "./auth/services";
import { api, conversations, timers } from "./client";

export const REPLACED_RETRY_SECONDS = 30;

export const socketUrl = (page: { protocol: string; host: string }) =>
  `${page.protocol === "https:" ? "wss" : "ws"}://${page.host}/ws`;

type Store = Pick<
  ConversationStore,
  "getState" | "subscribe" | "getEventNumber" | "getUser"
>;

// Until the sync engine (TOKI-040) gives its own reload: a new first load, and
// the number it answered with (R19 b).
export const interimReload =
  (store: Store & Pick<ConversationStore, "refresh">) =>
  async (): Promise<number> => {
    await store.refresh();
    const { error } = store.getState();
    if (error) throw error;
    return store.getEventNumber();
  };

export const connection = createConnection({
  url: socketUrl(window.location),
  timers,
  random: Math.random,
  catchUp: (after, signal) =>
    api.events.after(after, { limit: CATCH_UP_LIMIT_MAX }, signal),
  // The sync engine (TOKI-040) applies the events; nothing does until then.
  onEvents: () => {},
  reload: interimReload(conversations),
  onUnauthenticated: reportUnauthenticated,
});

export type RealtimeParts = {
  connection: Pick<
    Connection,
    "start" | "stop" | "retryNow" | "suspect" | "getState" | "subscribe"
  >;
  store: Store;
  session: Pick<
    SessionStore,
    | "getSessionState"
    | "subscribeSession"
    | "markSignedIn"
    | "reportUnauthenticated"
  >;
  readSession: SignInCalls["readSession"];
  timers: Timers;
  target: Pick<Window, "addEventListener" | "removeEventListener">;
};

// One read of the session after `replaced`, until it has an answer.
type Recovery = { reading: boolean; cancel: (() => void) | null };

// Returns the way to unbind.
export function wireRealtime(parts: RealtimeParts): () => void {
  const { connection, store, session, timers, target } = parts;
  let recovery: Recovery | null = null;

  const signedInId = () => {
    const state = session.getSessionState();
    return state.status === "signedIn" ? state.user.id : null;
  };

  // The connection runs for the signed-in person whose data the store holds.
  function sync(): void {
    const user = signedInId();
    const { status } = store.getState();
    const held = store.getUser()?.id;
    if (
      user === null ||
      status === "idle" ||
      (held !== undefined && held !== user)
    ) {
      connection.stop();
    } else if (
      status === "ready" &&
      held === user &&
      connection.getState().status === "idle"
    ) {
      connection.start(store.getEventNumber());
    }
  }

  function endRecovery(): void {
    recovery?.cancel?.();
    recovery = null;
  }

  async function read(mine: Recovery): Promise<void> {
    if (mine.reading) return;
    mine.cancel?.();
    mine.cancel = null;
    mine.reading = true;
    const result = await parts.readSession();
    // The session or the connection moved on while the read ran.
    if (recovery !== mine) return;
    mine.reading = false;
    if (result.kind === "ok") {
      if (result.user.id === store.getUser()?.id) {
        connection.start(connection.getState().cursor);
      } else {
        session.markSignedIn(result.user);
      }
    } else if (result.kind === "unauthenticated") {
      session.reportUnauthenticated(result.code);
    } else {
      mine.cancel = timers.after(
        REPLACED_RETRY_SECONDS * 1000,
        () => void read(mine),
        "replaced-retry",
      );
    }
  }

  // A sign-in in this browser replaced the cookie session: no 401 will come, so
  // the tab asks who is signed in now.
  function watch(): void {
    if (connection.getState().stoppedBy !== "replaced") {
      endRecovery();
      return;
    }
    if (recovery) return;
    recovery = { reading: false, cancel: null };
    void read(recovery);
  }

  const online = () => {
    connection.retryNow();
    if (recovery?.cancel) void read(recovery);
  };
  const offline = () => connection.suspect();

  const unsubscribe = [
    session.subscribeSession(sync),
    store.subscribe(sync),
    connection.subscribe(watch),
  ];
  target.addEventListener("online", online);
  target.addEventListener("offline", offline);
  sync();

  return () => {
    for (const stop of unsubscribe) stop();
    target.removeEventListener("online", online);
    target.removeEventListener("offline", offline);
    endRecovery();
  };
}

// Called once by `main.tsx`, before the app is mounted.
export function bindRealtime(): void {
  wireRealtime({
    connection,
    store: conversations,
    session: {
      getSessionState,
      subscribeSession,
      markSignedIn,
      reportUnauthenticated,
    },
    readSession: () => getAuthServices().calls.readSession(),
    timers,
    target: window,
  });
}
