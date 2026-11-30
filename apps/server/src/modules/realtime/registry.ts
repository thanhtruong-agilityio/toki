import { MAX_CONNECTIONS_PER_PERSON, type EventKind } from "@toki/shared";
import type { StoredEvent } from "./append.js";
import { MAP_EFFECTS, type MapEffect } from "./kinds.js";

// What the gateway keeps in memory (TOKI-038 R8 to R11, R15, R18, R22): the
// connections, the map of each connected person, the indexes the audience is
// read from and the position of each workspace in the log. Every function here
// is synchronous, so a drain that applies a batch and a handshake that
// registers can never see half of each other. Keep it so: no `await`.

// What the gateway needs of a socket of `ws`.
export type Socket = {
  readonly bufferedAmount: number;
  send(data: string): void;
  close(code: number, reason: string): void;
  terminate(): void;
  on(
    event: "message",
    listener: (data: Buffer, isBinary: boolean) => void,
  ): unknown;
  on(event: "close", listener: (code: number, reason: Buffer) => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
};

// No cookie, token or other secret (R11).
export type Connection = {
  id: string;
  accountId: string;
  workspaceId: string;
  sessionId: string;
  openedAt: number;
  lastFrameAt: number;
  lastPingAt: number;
  // The number the connection started after: nothing up to it is sent (R7).
  after: number;
  // The times of the client frames of the last seconds (R25).
  frameTimes: number[];
  socket: Socket;
};

// The map of a person as it is read at the first connection (R8).
export type Snapshot = { conversations: Set<string>; mapNumber: number };

type PersonMap = Snapshot & { connections: Set<Connection> };

export type WorkspaceState = {
  id: string;
  // The last number the drain delivered; null while the first snapshot runs.
  position: number | null;
  connections: Set<Connection>;
  // Handshakes in progress: they keep the state, and so the position (R14).
  handshakes: number;
  // The drain in progress, and whether another must follow it.
  running: Promise<void> | null;
  again: boolean;
  lastDrainAt: number;
};

export type Audience =
  { conversationId: string } | { userId: string } | { workspace: true };

const effectOf = (event: StoredEvent): MapEffect | null =>
  Object.hasOwn(MAP_EFFECTS, event.type)
    ? MAP_EFFECTS[event.type as EventKind](event)
    : null;

function change(conversations: Set<string>, effect: MapEffect): boolean {
  const had = conversations.has(effect.conversationId);
  if (effect.action === "give") {
    conversations.add(effect.conversationId);
    return !had;
  }
  conversations.delete(effect.conversationId);
  return had;
}

// The effect of an event on a map that no connection uses yet (Design,
// "Connection start", step 4).
export function applyToSnapshot(
  snapshot: Snapshot,
  accountId: string,
  event: StoredEvent,
): void {
  if (event.number <= snapshot.mapNumber) return;
  const effect = effectOf(event);
  if (effect?.people.includes(accountId)) {
    change(snapshot.conversations, effect);
  }
  snapshot.mapNumber = event.number;
}

export function createRegistry() {
  const connections = new Map<string, Connection>();
  const people = new Map<string, PersonMap>();
  // The reverse index: a conversation to the connections that listen to it.
  const listeners = new Map<string, Set<Connection>>();
  const workspaces = new Map<string, WorkspaceState>();
  // The connections looked at to find an audience (R18).
  const stats = { visited: 0 };

  function listen(conversationId: string, connection: Connection) {
    let set = listeners.get(conversationId);
    if (!set) listeners.set(conversationId, (set = new Set()));
    set.add(connection);
  }

  function unlisten(conversationId: string, connection: Connection) {
    const set = listeners.get(conversationId);
    set?.delete(connection);
    if (set?.size === 0) listeners.delete(conversationId);
  }

  function visit(set: Iterable<Connection> | undefined): Connection[] {
    const out = [...(set ?? [])];
    stats.visited += out.length;
    return out;
  }

  function dropIfUnused(state: WorkspaceState) {
    if (state.connections.size > 0 || state.handshakes > 0) return;
    if (workspaces.get(state.id) === state) workspaces.delete(state.id);
  }

  return {
    stats,
    workspace: (id: string) => workspaces.get(id),
    workspaces: () => [...workspaces.values()],
    isCurrent: (state: WorkspaceState) => workspaces.get(state.id) === state,
    connections: () => [...connections.values()],
    isRegistered: (connection: Connection) =>
      connections.get(connection.id) === connection,
    hasMap: (accountId: string) => people.has(accountId),
    mapOf: (accountId: string) => [
      ...(people.get(accountId)?.conversations ?? []),
    ],

    beginHandshake(workspaceId: string, now: number): WorkspaceState {
      let state = workspaces.get(workspaceId);
      if (!state) {
        state = {
          id: workspaceId,
          position: null,
          connections: new Set(),
          handshakes: 0,
          running: null,
          again: false,
          lastDrainAt: now,
        };
        workspaces.set(workspaceId, state);
      }
      state.handshakes += 1;
      return state;
    },

    endHandshake(state: WorkspaceState): void {
      state.handshakes -= 1;
      dropIfUnused(state);
    },

    // Registers a connection. A map that exists wins over the snapshot. Past the
    // limit of a person it names the oldest, which the caller closes (R10).
    register(
      state: WorkspaceState,
      input: {
        id: string;
        accountId: string;
        sessionId: string;
        now: number;
        socket: Socket;
      },
      snapshot: Snapshot | null,
    ): { connection: Connection; evicted: Connection | null } {
      let map = people.get(input.accountId);
      if (!map) {
        if (!snapshot) throw new Error("A first connection needs a snapshot.");
        map = {
          conversations: new Set(snapshot.conversations),
          mapNumber: snapshot.mapNumber,
          connections: new Set(),
        };
        people.set(input.accountId, map);
      }
      const connection: Connection = {
        id: input.id,
        accountId: input.accountId,
        workspaceId: state.id,
        sessionId: input.sessionId,
        openedAt: input.now,
        lastFrameAt: input.now,
        lastPingAt: input.now,
        after: Math.max(state.position ?? 0, map.mapNumber),
        frameTimes: [],
        socket: input.socket,
      };
      connections.set(connection.id, connection);
      map.connections.add(connection);
      state.connections.add(connection);
      for (const id of map.conversations) listen(id, connection);
      // A set keeps the order of the additions: the first is the oldest.
      const evicted =
        map.connections.size > MAX_CONNECTIONS_PER_PERSON
          ? map.connections.values().next().value!
          : null;
      return { connection, evicted };
    },

    // False when the connection is not registered (a second close).
    remove(connection: Connection): boolean {
      if (connections.get(connection.id) !== connection) return false;
      connections.delete(connection.id);
      const map = people.get(connection.accountId)!;
      map.connections.delete(connection);
      for (const id of map.conversations) unlisten(id, connection);
      if (map.connections.size === 0) people.delete(connection.accountId);
      const state = workspaces.get(connection.workspaceId);
      if (state) {
        state.connections.delete(connection);
        dropIfUnused(state);
      }
      return true;
    },

    // The change of the maps that an event brings, only above the number of each
    // map: below it the snapshot holds it already (R9).
    apply(event: StoredEvent): void {
      const effect = effectOf(event);
      if (!effect) return;
      for (const accountId of effect.people) {
        const map = people.get(accountId);
        if (!map || event.number <= map.mapNumber) continue;
        if (!change(map.conversations, effect)) continue;
        const update = effect.action === "give" ? listen : unlisten;
        for (const connection of map.connections) {
          update(effect.conversationId, connection);
        }
      }
    },

    // Who receives an event, by its scope (R15). Call `apply` first.
    recipients(event: StoredEvent): Connection[] {
      const set =
        event.scope === "conversation"
          ? listeners.get(event.conversationId!)
          : event.scope === "user"
            ? people.get(event.userId!)?.connections
            : workspaces.get(event.workspaceId)?.connections;
      return visit(set).filter((c) => c.after < event.number);
    },

    // Who receives a live notice (R27). A null workspace is every workspace.
    audience(workspaceId: string | null, audience: Audience): Connection[] {
      if ("conversationId" in audience) {
        return visit(listeners.get(audience.conversationId));
      }
      if ("userId" in audience) {
        return visit(people.get(audience.userId)?.connections);
      }
      return visit(
        workspaceId === null
          ? connections.values()
          : workspaces.get(workspaceId)?.connections,
      );
    },

    listens(connection: Connection, conversationId: string): boolean {
      return (
        connections.get(connection.id) === connection &&
        people.get(connection.accountId)!.conversations.has(conversationId)
      );
    },
  };
}

export type Registry = ReturnType<typeof createRegistry>;
