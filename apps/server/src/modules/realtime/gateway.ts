import {
  CLIENT_FRAMES_MAX,
  CLIENT_FRAMES_WINDOW_SECONDS,
  CLOSE_CODES,
  CLOSE_REASONS,
  DRAIN_BATCH,
  HEARTBEAT_PING_SECONDS,
  HEARTBEAT_TIMEOUT_SECONDS,
  PERSON_UPDATED_KIND,
  SAFETY_DRAIN_SECONDS,
  SESSION_RECHECK_SECONDS,
  SOCKET_BUFFER_LIMIT_BYTES,
  type Clock,
} from "@toki/shared";
import { randomUUID } from "node:crypto";
import type { Db, DbClient, Listen } from "../../db/client.js";
import { AppError } from "../../errors.js";
import type { StoredEvent } from "./append.js";
import { toEventObject } from "./event-object.js";
import { announce, clientFrameHandler, runningGateways } from "./hub.js";
import { getLastEventNumber, readEventsAfter } from "./read.js";
import {
  applyToSnapshot,
  createRegistry,
  type Audience,
  type Connection,
  type Registry,
  type Snapshot,
  type Socket,
  type WorkspaceState,
} from "./registry.js";

// The websocket of the server (TOKI-038): the handshake after the upgrade, the
// drain of the event log, the sends and the closes. It writes no event and
// reads the log only through `read.ts` (R14). What it needs of other modules is
// given to it (R29).

type Request = {
  headers: Record<string, string | string[] | undefined>;
};

export type GatewayDeps = {
  db: Db;
  clock: Clock;
  listen: Listen;
  log: {
    info(fields: object, message: string): void;
    error(fields: object, message: string): void;
  };
  // The check of a request (`auth`).
  checkSession: (
    db: DbClient,
    request: Request,
  ) => Promise<{
    sessionId: string;
    account: { id: string; workspaceId: string };
  }>;
  listInvalidSessionIds: (
    db: DbClient,
    sessionIds: readonly string[],
    now: Date,
  ) => Promise<Map<string, "session_ended" | "account_deactivated">>;
  onSessionsEnded: (
    listener: (
      ids: string[],
      reason: "signed_out" | "replaced" | "revoked" | "deactivated",
    ) => void,
  ) => () => void;
  // The report of a changed person (`members`).
  onMemberChanged: (
    listener: (change: {
      kind: "role_changed" | "account_deactivated" | "account_reactivated";
      targetId: string;
      after: { role: "member" | "admin"; status: "active" | "deactivated" };
    }) => void,
  ) => () => void;
  listPeople: (
    db: DbClient,
    workspaceId: string,
  ) => Promise<{ id: string; role: string; status: string }[]>;
  getAccountsByIds: (
    db: DbClient,
    ids: readonly string[],
  ) => Promise<{ id: string; workspaceId: string }[]>;
  // The conversations a person listens to (`conversations`).
  listConversationIdsOfUser: (
    tx: DbClient,
    userId: string,
  ) => Promise<string[]>;
  serialise?: (frame: object) => string;
  // Test seams: after the snapshot of a handshake, and before each read of a
  // drain.
  afterSnapshot?: () => Promise<void>;
  beforeRead?: (workspaceId: string) => Promise<void>;
};

export type Gateway = {
  // Everything after the upgrade (Design, "Connection start").
  accept(socket: Socket, request: Request): Promise<void>;
  // A new event may be there. Resolves when the drain it starts or joins ends.
  signal(workspaceId: string): Promise<void>;
  // The work of the timer.
  sweep(): Promise<void>;
  publishLive(
    audience: Audience,
    kind: string,
    data: Record<string, unknown>,
    workspaceId?: string,
  ): void;
  close(): Promise<void>;
  registry: Registry;
};

// What goes to the log of a failure: no message and no parameter of a query,
// which may hold the hash of a secret (R5).
function safeError(error: unknown) {
  const cause = (error as { cause?: unknown })?.cause ?? error;
  return {
    name: (error as Error)?.name,
    code: (cause as { code?: unknown })?.code,
  };
}

const REASONS = new Set<string>(Object.values(CLOSE_REASONS));

// The close reason for each end of a session (R21).
const END_REASONS = {
  deactivated: CLOSE_REASONS.accountDeactivated,
  revoked: CLOSE_REASONS.sessionEnded,
  signed_out: CLOSE_REASONS.signedOut,
  replaced: CLOSE_REASONS.replaced,
} as const;

// How long a shutdown waits for the sockets, the handshakes and the listening.
const CLOSE_LIMIT_MS = 2_000;

// A frame of a client is a JSON object with a string `type` (R25).
const isFrame = (
  value: unknown,
): value is Record<string, unknown> & { type: string } =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  typeof (value as { type?: unknown }).type === "string";

// A socket from its upgrade to its close.
type Live = { socket: Socket; closed: Promise<void> };

export function createGateway(deps: GatewayDeps): Gateway {
  const registry = createRegistry();
  const serialise = deps.serialise ?? JSON.stringify;
  let closing: Promise<void> | null = null;
  let isClosing = false;
  let listening: ReturnType<Listen> | null = null;
  const sockets = new Set<Live>();
  const handshakes = new Set<Promise<void>>();
  // What ended while a handshake was in progress, told once and before the
  // connection exists (R21). Emptied when no handshake is left.
  const endedWhileOpening = new Map<string, string>();
  const deactivatedWhileOpening = new Set<string>();

  // LISTEN starts with the first handshake, so a server whose database is not
  // there yet still starts. A failure is tried again by the next handshake.
  function ensureListening() {
    if (!listening) {
      const attempt = deps.listen(
        "toki_events",
        (workspaceId) => void signal(workspaceId),
        // The signals of the gap are gone: drain every workspace.
        () => {
          for (const state of registry.workspaces()) void signal(state.id);
        },
      );
      listening = attempt;
      attempt.catch(() => {
        if (listening === attempt) listening = null;
      });
    }
    return listening;
  }

  // ---- sending and closing

  function drop(
    connection: Connection,
    code: number,
    reason: string,
    closeSocket = true,
  ) {
    if (!registry.remove(connection)) return;
    if (closeSocket) endSocket(connection.socket, code, reason);
    deps.log.info(
      {
        connectionId: connection.id,
        code,
        reason,
        durationMs: deps.clock.now() - connection.openedAt,
      },
      "connection closed",
    );
    announce(
      "closed",
      { connectionId: connection.id, accountId: connection.accountId },
      deps.log,
    );
  }

  function endSocket(socket: Socket, code: number, reason: string) {
    try {
      socket.close(code, reason);
    } catch {
      socket.terminate();
    }
  }

  function failed(connection: Connection) {
    connection.socket.terminate();
    drop(connection, CLOSE_CODES.serverError, CLOSE_REASONS.serverError, false);
  }

  // The gateway queues nothing for a connection that reads too slowly (R19).
  function sendTo(connection: Connection, text: string) {
    if (connection.socket.bufferedAmount > SOCKET_BUFFER_LIMIT_BYTES) {
      drop(connection, CLOSE_CODES.slowConsumer, CLOSE_REASONS.slowConsumer);
      return;
    }
    try {
      connection.socket.send(text);
    } catch {
      failed(connection);
    }
  }

  // ---- the drain

  // One batch with no `await`: the maps, the sends and the position move
  // together (R14, R15, R18).
  function deliver(state: WorkspaceState, batch: readonly StoredEvent[]) {
    for (const event of batch) {
      registry.apply(event);
      const recipients = registry.recipients(event);
      if (recipients.length > 0) {
        const text = serialise({ type: "event", event: toEventObject(event) });
        for (const connection of recipients) sendTo(connection, text);
      }
      state.position = event.number;
    }
  }

  async function drain(state: WorkspaceState): Promise<void> {
    try {
      let more = true;
      while (more) {
        state.again = false;
        await deps.beforeRead?.(state.id);
        const batch = await readEventsAfter(
          deps.db,
          state.id,
          state.position!,
          DRAIN_BATCH,
        );
        // A state that was dropped has a successor with its own drain.
        if (isClosing || !registry.isCurrent(state)) return;
        deliver(state, batch);
        more = batch.length === DRAIN_BATCH || state.again;
      }
    } catch (error) {
      // The events stay in the log and the position does not move.
      deps.log.error({ error: safeError(error) }, "event drain failed");
    } finally {
      // In the same step as the last look at `again`.
      state.running = null;
      state.lastDrainAt = deps.clock.now();
    }
  }

  function signal(workspaceId: string): Promise<void> {
    const state = registry.workspace(workspaceId);
    if (!state || isClosing) return Promise.resolve();
    if (state.position === null || state.running) {
      state.again = true;
      return state.running ?? Promise.resolve();
    }
    const run = drain(state);
    state.running = run;
    return run;
  }

  // ---- sessions that end

  function endSessionsWhere(
    matches: (connection: Connection) => string | undefined,
  ) {
    for (const connection of registry.connections()) {
      const reason = matches(connection);
      if (reason) drop(connection, CLOSE_CODES.unauthorised, reason);
    }
  }

  const unsubscribeSessions = deps.onSessionsEnded((ids, reason) => {
    const text = END_REASONS[reason];
    const ended = new Set(ids);
    if (handshakes.size > 0) {
      for (const id of ended) endedWhileOpening.set(id, text);
    }
    endSessionsWhere((c) => (ended.has(c.sessionId) ? text : undefined));
  });

  // ---- a changed person

  type PersonChange = Parameters<
    Parameters<GatewayDeps["onMemberChanged"]>[0]
  >[0];

  // The live notice of a changed person (R17): everyone hears of a deactivation
  // or a reactivation, and the person and the active Admins of a role change. It
  // has no number; a lost one is repaired by the next load.
  async function tell({ kind, targetId, after }: PersonChange) {
    if (registry.connections().length === 0) return;
    const [account] = await deps.getAccountsByIds(deps.db, [targetId]);
    if (!account) return;
    const data = { userId: targetId, ...after };
    if (kind !== "role_changed") {
      publishLive(
        { workspace: true },
        PERSON_UPDATED_KIND,
        data,
        account.workspaceId,
      );
      return;
    }
    const people = await deps.listPeople(deps.db, account.workspaceId);
    const admins = people.filter(
      (p) => p.role === "admin" && p.status === "active",
    );
    for (const userId of new Set([targetId, ...admins.map((p) => p.id)])) {
      publishLive({ userId }, PERSON_UPDATED_KIND, data);
    }
  }

  // One notice at a time: a role change reads more than a deactivation, and
  // must not arrive after the change that followed it.
  let told: Promise<void> = Promise.resolve();

  const unsubscribeMembers = deps.onMemberChanged((change) => {
    if (change.kind === "account_reactivated") {
      deactivatedWhileOpening.delete(change.targetId);
    }
    // A sign-in that races a deactivation can leave a session that no end
    // reports, so the report of the person closes their connections too.
    if (change.kind === "account_deactivated") {
      if (handshakes.size > 0) deactivatedWhileOpening.add(change.targetId);
      endSessionsWhere((c) =>
        c.accountId === change.targetId
          ? CLOSE_REASONS.accountDeactivated
          : undefined,
      );
    }
    told = told
      .then(() => tell(change))
      .catch((error: unknown) =>
        deps.log.error(
          { targetId: change.targetId, error: safeError(error) },
          "the notice of a changed person failed",
        ),
      );
  });

  // ---- client frames

  function receive(connection: Connection, data: Buffer, isBinary: boolean) {
    // A socket may still hand over frames after its connection was closed.
    if (!registry.isRegistered(connection)) return;
    const now = deps.clock.now();
    connection.lastFrameAt = now;
    connection.frameTimes = connection.frameTimes.filter(
      (at) => now - at < CLIENT_FRAMES_WINDOW_SECONDS * 1000,
    );
    connection.frameTimes.push(now);
    if (connection.frameTimes.length > CLIENT_FRAMES_MAX) {
      drop(connection, CLOSE_CODES.rateLimited, CLOSE_REASONS.rateLimited);
      return;
    }
    let frame: unknown;
    try {
      frame = isBinary ? undefined : JSON.parse(data.toString());
    } catch {
      frame = undefined;
    }
    if (!isFrame(frame)) {
      drop(connection, CLOSE_CODES.badFrame, CLOSE_REASONS.badFrame);
      return;
    }
    const { type, conversationId } = frame;
    if (type === "pong") return;
    // No answer: it never tells that a conversation exists (R25).
    if (
      typeof conversationId === "string" &&
      !registry.listens(connection, conversationId)
    ) {
      return;
    }
    const handler = clientFrameHandler(type);
    if (!handler) return;
    // The frame never goes to the log.
    const report = (error: unknown) =>
      deps.log.error(
        { connectionId: connection.id, type, error: safeError(error) },
        "a client frame handler failed",
      );
    try {
      const result = handler(
        connection.accountId,
        frame,
        (id) => registry.listens(connection, id),
        connection.id,
      );
      void result?.catch(report);
    } catch (error) {
      report(error);
    }
  }

  // ---- the start of a connection

  // The map of a person and the number it is read at, in one snapshot (R8). It
  // takes no lock, so the sends to others go on.
  const readSnapshot = (workspaceId: string, accountId: string) =>
    deps.db.transaction(
      async (tx): Promise<Snapshot> => ({
        conversations: new Set(
          await deps.listConversationIdsOfUser(tx, accountId),
        ),
        mapNumber: await getLastEventNumber(tx, workspaceId),
      }),
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );

  // One read of the events above the number of a snapshot, up to the position.
  async function catchUp(
    state: WorkspaceState,
    accountId: string,
    snapshot: Snapshot,
  ) {
    const batch = await readEventsAfter(
      deps.db,
      state.id,
      snapshot.mapNumber,
      DRAIN_BATCH,
    );
    // Nothing left up to the position: the events there were pruned.
    if (!batch[0] || batch[0].number > state.position!) {
      snapshot.mapNumber = state.position!;
      return;
    }
    for (const event of batch) {
      if (event.number > state.position!) break;
      applyToSnapshot(snapshot, accountId, event);
    }
  }

  function accept(socket: Socket, request: Request): Promise<void> {
    let ended!: () => void;
    const live: Live = {
      socket,
      closed: new Promise<void>((resolve) => (ended = resolve)),
    };
    sockets.add(live);
    socket.on("close", () => {
      sockets.delete(live);
      ended();
    });
    const run = handshake(socket, request).finally(() => {
      handshakes.delete(run);
      if (handshakes.size === 0) {
        endedWhileOpening.clear();
        deactivatedWhileOpening.clear();
      }
    });
    handshakes.add(run);
    return run;
  }

  async function handshake(socket: Socket, request: Request): Promise<void> {
    // Before the first `await`, so nothing the client does is missed. A frame
    // before `ready` is ignored (R25); one that arrives while the connection is
    // being announced waits for the listeners (R31).
    let phase: "handshake" | "opening" | "open" = "handshake";
    let connection: Connection | null = null;
    let gone = false;
    const kept: [Buffer, boolean][] = [];
    socket.on("message", (data, isBinary) => {
      if (phase === "opening") kept.push([data, isBinary]);
      else if (phase === "open") receive(connection!, data, isBinary);
    });
    socket.on("close", (code, reason) => {
      gone = true;
      if (!connection) return;
      // The reason of a client is its own text: only ours go to the log.
      const text = reason.toString();
      drop(connection, code, REASONS.has(text) ? text : "", false);
    });
    socket.on("error", () => {});

    const goAway = () =>
      endSocket(socket, CLOSE_CODES.goingAway, CLOSE_REASONS.goingAway);
    if (isClosing) return goAway();

    let state: WorkspaceState | null = null;
    try {
      let session: Awaited<ReturnType<GatewayDeps["checkSession"]>>;
      try {
        session = await deps.checkSession(deps.db, request);
      } catch (error) {
        if (!(error instanceof AppError) || error.status !== 401) throw error;
        return endSocket(socket, CLOSE_CODES.unauthorised, error.code);
      }
      if (gone) return;
      await ensureListening();
      // Only these three stay: no secret and no account object (R11).
      const { sessionId } = session;
      const { id: accountId, workspaceId } = session.account;
      state = registry.beginHandshake(workspaceId, deps.clock.now());
      let snapshot: Snapshot | null = null;
      if (!registry.hasMap(accountId)) {
        snapshot = await readSnapshot(workspaceId, accountId);
        if (state.position === null) {
          state.position = snapshot.mapNumber;
          // A signal came while there was no position.
          if (state.again) void signal(workspaceId);
        }
        await deps.afterSnapshot?.();
      }
      // The map must reach the position before it is registered, because the
      // drain may have passed it while the snapshot ran. The condition and what
      // follows it run with no `await` between them.
      while (
        snapshot &&
        !isClosing &&
        !registry.hasMap(accountId) &&
        snapshot.mapNumber < state.position!
      ) {
        await catchUp(state, accountId, snapshot);
      }
      if (gone) return;
      if (isClosing) return goAway();
      const over = deactivatedWhileOpening.has(accountId)
        ? CLOSE_REASONS.accountDeactivated
        : endedWhileOpening.get(sessionId);
      if (over) return endSocket(socket, CLOSE_CODES.unauthorised, over);
      const made = registry.register(
        state,
        {
          id: randomUUID(),
          accountId,
          sessionId,
          now: deps.clock.now(),
          socket,
        },
        snapshot,
      );
      connection = made.connection;
      const notice = { connectionId: connection.id, accountId };
      deps.log.info({ connectionId: connection.id }, "connection opened");
      phase = "opening";
      let sent = true;
      try {
        socket.send(
          serialise({ type: "ready", eventNumber: connection.after }),
        );
      } catch {
        sent = false;
      }
      announce("opened", notice, deps.log);
      if (!sent) return failed(connection);
      if (made.evicted) {
        drop(
          made.evicted,
          CLOSE_CODES.tooManyConnections,
          CLOSE_REASONS.tooManyConnections,
        );
      }
      phase = "open";
      for (const frame of kept.splice(0)) receive(connection, ...frame);
    } catch (error) {
      deps.log.error({ error: safeError(error) }, "handshake failed");
      endSocket(socket, CLOSE_CODES.serverError, CLOSE_REASONS.serverError);
    } finally {
      if (state) registry.endHandshake(state);
    }
  }

  // ---- live notices, the timer and the end

  function publishLive(
    audience: Audience,
    kind: string,
    data: Record<string, unknown>,
    workspaceId?: string,
  ) {
    const recipients = registry.audience(workspaceId ?? null, audience);
    if (recipients.length === 0) return;
    const text = serialise({ type: "live", kind, data });
    for (const connection of recipients) sendTo(connection, text);
  }

  // The time of the last recheck of the sessions that succeeded, and the one
  // that is running.
  let checkedAt = deps.clock.now();
  let checking: Promise<void> | null = null;

  // One question for every session, once an hour (R23).
  async function recheck(open: Connection[], now: number) {
    try {
      const invalid = await deps.listInvalidSessionIds(
        deps.db,
        open.map((c) => c.sessionId),
        new Date(now),
      );
      checkedAt = now;
      endSessionsWhere((c) => invalid.get(c.sessionId));
    } catch (error) {
      // The next sweep asks again; nobody is closed for a read that failed.
      deps.log.error({ error: safeError(error) }, "session recheck failed");
    }
  }

  // Null when no recheck is due or one is still running.
  function startRecheck(): Promise<void> | null {
    const now = deps.clock.now();
    if (checking || now - checkedAt < SESSION_RECHECK_SECONDS * 1000) {
      return null;
    }
    const open = registry.connections();
    if (open.length === 0) return null;
    checking = recheck(open, now).finally(() => {
      checking = null;
    });
    return checking;
  }

  function ping() {
    const now = deps.clock.now();
    for (const connection of registry.connections()) {
      if (now - connection.lastPingAt >= HEARTBEAT_PING_SECONDS * 1000) {
        connection.lastPingAt = now;
        sendTo(connection, serialise({ type: "ping" }));
      }
    }
  }

  function closeSilent() {
    const now = deps.clock.now();
    for (const connection of registry.connections()) {
      if (now - connection.lastFrameAt >= HEARTBEAT_TIMEOUT_SECONDS * 1000) {
        drop(
          connection,
          CLOSE_CODES.heartbeatTimeout,
          CLOSE_REASONS.heartbeatTimeout,
        );
      }
    }
  }

  // No sweep waits for the database before it pings, and a read that hangs holds
  // back none of the sweeps that follow. A recheck that this sweep starts goes
  // before the silent connections are closed, so that an idle session closes
  // with its own reason.
  async function sweep(): Promise<void> {
    if (isClosing) return;
    const started = startRecheck();
    ping();
    const now = deps.clock.now();
    const drains = registry
      .workspaces()
      .filter((state) => now - state.lastDrainAt >= SAFETY_DRAIN_SECONDS * 1000)
      .map((state) => signal(state.id));
    if (started) await started;
    if (!isClosing) closeSilent();
    await Promise.all(drains);
  }

  // Waits for the work at most the limit, so that a dead peer or database
  // cannot hold a shutdown.
  async function withinLimit(work: Promise<unknown>) {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      work,
      new Promise((resolve) => {
        timer = setTimeout(resolve, CLOSE_LIMIT_MS);
      }),
    ]);
    clearTimeout(timer);
  }

  async function shutDown() {
    isClosing = true;
    runningGateways.delete(gateway);
    unsubscribeSessions();
    unsubscribeMembers();
    for (const connection of registry.connections()) {
      drop(connection, CLOSE_CODES.goingAway, CLOSE_REASONS.goingAway);
    }
    // Those still in their handshake.
    for (const { socket } of sockets) {
      endSocket(socket, CLOSE_CODES.goingAway, CLOSE_REASONS.goingAway);
    }
    await withinLimit(
      Promise.all([
        listening?.then((subscription) => subscription.close()).catch(() => {}),
        ...handshakes,
        ...[...sockets].map((live) => live.closed),
      ]),
    );
    for (const { socket } of sockets) socket.terminate();
  }

  const gateway: Gateway = {
    accept,
    signal,
    sweep,
    publishLive,
    close: () => (closing ??= shutDown()),
    registry,
  };
  runningGateways.add(gateway);
  return gateway;
}
