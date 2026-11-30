import { describe, expect, it } from "vitest";
import {
  applyToSnapshot,
  createRegistry,
  type Snapshot,
} from "../../src/modules/realtime/registry.js";
import { FakeSocket } from "./fake-socket.js";

// Who listens to what (TOKI-038 R9, R10, R11, R15, R18, R22).
let ids = 0;

function setup() {
  const registry = createRegistry();
  function connect(
    accountId: string,
    conversations: string[] = [],
    options: {
      workspaceId?: string;
      mapNumber?: number;
      position?: number;
    } = {},
  ) {
    const state = registry.beginHandshake(options.workspaceId ?? "w", 0);
    state.position ??= options.position ?? options.mapNumber ?? 0;
    const snapshot: Snapshot = {
      conversations: new Set(conversations),
      mapNumber: options.mapNumber ?? 0,
    };
    ids += 1;
    const made = registry.register(
      state,
      {
        id: `n${ids}`,
        accountId,
        sessionId: `s${ids}`,
        now: ids,
        socket: new FakeSocket(),
      },
      snapshot,
    );
    registry.endHandshake(state);
    return { ...made, state };
  }
  return { registry, connect };
}

const event = (
  number: number,
  type: string,
  payload: object,
  to: { conversationId?: string; userId?: string; workspaceId?: string } = {
    conversationId: "c1",
  },
) => ({
  workspaceId: to.workspaceId ?? "w",
  number,
  scope: (to.conversationId
    ? "conversation"
    : to.userId
      ? "user"
      : "workspace") as "conversation" | "user" | "workspace",
  conversationId: to.conversationId ?? null,
  userId: to.userId ?? null,
  type,
  payload: payload as Record<string, unknown>,
  createdAt: new Date(0),
});

const who = (list: { accountId: string }[]) =>
  list.map((c) => c.accountId).sort();

describe("the audience of an event (R15)", () => {
  it("R15: a conversation event goes to its listeners, a user event to the person, a workspace event to the workspace", () => {
    const { registry, connect } = setup();
    connect("lan", ["c1"]);
    connect("lan", ["c1"]);
    connect("minh", ["c2"]);
    connect("far", ["c1x"], { workspaceId: "w2" });
    expect(who(registry.recipients(event(1, "message.created", {})))).toEqual([
      "lan",
      "lan",
    ]);
    expect(
      who(
        registry.recipients(
          event(2, "settings.changed", {}, { userId: "minh" }),
        ),
      ),
    ).toEqual(["minh"]);
    expect(
      who(registry.recipients(event(3, "status.changed", {}, {}))),
    ).toEqual(["lan", "lan", "minh"]);
  });

  it("R7: a connection receives nothing at or below the number it started after", () => {
    const { registry, connect } = setup();
    connect("lan", ["c1"], { mapNumber: 5 });
    expect(registry.recipients(event(5, "message.created", {}))).toEqual([]);
    expect(registry.recipients(event(6, "message.created", {}))).toHaveLength(
      1,
    );
  });

  it("R7: starts after the larger of the position and the number of the map", () => {
    const { connect } = setup();
    expect(
      connect("a", [], { position: 9, mapNumber: 4 }).connection.after,
    ).toBe(9);
    const behind = setup();
    expect(
      behind.connect("a", [], { position: 3, mapNumber: 8 }).connection.after,
    ).toBe(8);
  });

  it("R18: looks at the listeners of a conversation only", () => {
    const { registry, connect } = setup();
    for (let i = 0; i < 50; i += 1) connect(`in${i}`, ["c1"]);
    for (let i = 0; i < 50; i += 1) connect(`out${i}`, ["c2"]);
    registry.stats.visited = 0;
    expect(registry.recipients(event(1, "message.created", {}))).toHaveLength(
      50,
    );
    expect(registry.stats.visited).toBe(50);
  });
});

describe("the map follows the log (R9)", () => {
  it("R9: a new member receives the adding event and what follows", () => {
    const { registry, connect } = setup();
    connect("lan");
    connect("lan");
    const added = event(1, "members.added", { userIds: ["lan"] });
    registry.apply(added);
    expect(who(registry.recipients(added))).toEqual(["lan", "lan"]);
    expect(registry.mapOf("lan")).toEqual(["c1"]);
  });

  it("R9: a removed member does not receive the removal of the channel", () => {
    const { registry, connect } = setup();
    connect("lan", ["c1"]);
    connect("minh", ["c1"]);
    const removed = event(1, "member.removed", { userId: "minh" });
    registry.apply(removed);
    expect(who(registry.recipients(removed))).toEqual(["lan"]);
    expect(registry.mapOf("minh")).toEqual([]);
  });

  it("R9: an event at or below the number of a map leaves it", () => {
    const { registry, connect } = setup();
    connect("lan", ["c1"], { mapNumber: 7, position: 0 });
    registry.apply(event(7, "member.left", { userId: "lan" }));
    expect(registry.mapOf("lan")).toEqual(["c1"]);
    registry.apply(event(8, "member.left", { userId: "lan" }));
    expect(registry.mapOf("lan")).toEqual([]);
  });

  it("R9: a repeat of a give or a take changes nothing, and an unknown kind none", () => {
    const { registry, connect } = setup();
    connect("lan", ["c1"]);
    registry.apply(event(1, "member.joined", { userId: "lan" }));
    expect(registry.mapOf("lan")).toEqual(["c1"]);
    registry.apply(event(2, "later.kind", { userId: "lan" }));
    expect(registry.mapOf("lan")).toEqual(["c1"]);
    registry.apply(event(3, "member.left", { userId: "nobody" }));
    expect(registry.recipients(event(4, "message.created", {}))).toHaveLength(
      1,
    );
  });

  it("R9: a snapshot takes the effects of the events above its number", () => {
    const snapshot: Snapshot = { conversations: new Set(), mapNumber: 2 };
    applyToSnapshot(
      snapshot,
      "lan",
      event(2, "member.joined", { userId: "lan" }),
    );
    expect([...snapshot.conversations]).toEqual([]);
    applyToSnapshot(
      snapshot,
      "lan",
      event(3, "member.joined", { userId: "lan" }),
    );
    applyToSnapshot(
      snapshot,
      "lan",
      event(4, "member.joined", { userId: "minh" }, { conversationId: "c2" }),
    );
    expect([...snapshot.conversations]).toEqual(["c1"]);
    expect(snapshot.mapNumber).toBe(4);
    applyToSnapshot(
      snapshot,
      "lan",
      event(5, "member.left", { userId: "lan" }),
    );
    expect([...snapshot.conversations]).toEqual([]);
  });
});

describe("a person's connections (R10, R22)", () => {
  it("R22: two first registrations of one person keep the first map", () => {
    const { registry, connect } = setup();
    connect("lan", ["c1"], { mapNumber: 3 });
    const second = connect("lan", ["c2"], { mapNumber: 6 });
    expect(registry.mapOf("lan")).toEqual(["c1"]);
    expect(second.connection.after).toBe(3);
  });

  it("R10: the 21st connection names the oldest as the one to close", () => {
    const { connect } = setup();
    const made = [];
    for (let i = 0; i < 20; i += 1) made.push(connect("lan"));
    expect(made.every((m) => m.evicted === null)).toBe(true);
    expect(connect("lan").evicted).toBe(made[0]!.connection);
  });

  it("R22: drops the map with the last connection and the position with the last of the workspace", () => {
    const { registry, connect } = setup();
    const one = connect("lan", ["c1"]);
    const two = connect("lan", ["c1"]);
    const other = connect("minh", ["c1"]);
    expect(registry.remove(one.connection)).toBe(true);
    expect(registry.remove(one.connection)).toBe(false);
    expect(registry.hasMap("lan")).toBe(true);
    registry.remove(two.connection);
    expect(registry.hasMap("lan")).toBe(false);
    expect(who(registry.recipients(event(1, "message.created", {})))).toEqual([
      "minh",
    ]);
    expect(registry.workspace("w")).toBe(one.state);
    registry.remove(other.connection);
    expect(registry.workspace("w")).toBeUndefined();
    expect(registry.connections()).toEqual([]);
    expect(registry.recipients(event(2, "message.created", {}))).toEqual([]);
  });

  it("R14: keeps the state while a handshake is open, and makes a new one after", () => {
    const { registry, connect } = setup();
    const first = connect("lan");
    const waiting = registry.beginHandshake("w", 0);
    registry.remove(first.connection);
    expect(registry.workspace("w")).toBe(waiting);
    expect(registry.isCurrent(waiting)).toBe(true);
    registry.endHandshake(waiting);
    expect(registry.isCurrent(waiting)).toBe(false);
    expect(registry.beginHandshake("w", 0)).not.toBe(waiting);
  });

  it("R25: tells whether the person of a connection listens to a conversation", () => {
    const { registry, connect } = setup();
    const { connection } = connect("lan", ["c1"]);
    expect(registry.listens(connection, "c1")).toBe(true);
    expect(registry.listens(connection, "c2")).toBe(false);
    registry.remove(connection);
    expect(registry.listens(connection, "c1")).toBe(false);
  });

  it("R27: resolves a live audience from the indexes", () => {
    const { registry, connect } = setup();
    connect("lan", ["c1"]);
    connect("minh", ["c2"]);
    connect("far", [], { workspaceId: "w2" });
    const reach = (...args: Parameters<typeof registry.audience>) =>
      who(registry.audience(...args));
    expect(reach(null, { conversationId: "c1" })).toEqual(["lan"]);
    expect(reach(null, { userId: "minh" })).toEqual(["minh"]);
    expect(reach("w", { workspace: true })).toEqual(["lan", "minh"]);
    expect(reach(null, { workspace: true })).toEqual(["far", "lan", "minh"]);
    expect(reach(null, { conversationId: "none" })).toEqual([]);
  });
});

describe("what the registry holds (R11)", () => {
  it("R11: these fields only, and no secret", () => {
    const { connect } = setup();
    const { connection } = connect("lan", ["c1"]);
    expect(Object.keys(connection).sort()).toEqual([
      "accountId",
      "after",
      "frameTimes",
      "id",
      "lastFrameAt",
      "lastPingAt",
      "openedAt",
      "sessionId",
      "socket",
      "workspaceId",
    ]);
  });
});
