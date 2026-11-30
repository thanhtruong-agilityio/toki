import { EVENT_RETENTION_DAYS } from "@toki/shared";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { pruneEvents, recordEvent } from "../../src/modules/realtime/index.js";
import { FakeSocket } from "./fake-socket.js";
import {
  createGatewayHarness,
  silentListen,
  until,
  type GatewayHarness,
} from "./gateway-harness.js";
import { gate, hold, waitForLockOf } from "./helpers.js";

// The drain of the log and the sends (TOKI-038 R13, R14, R19).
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

async function scene(over: Parameters<GatewayHarness["gateway"]>[0] = {}) {
  const lan = await h.user();
  const room = await h.channel([lan]);
  const g = h.gateway(over);
  const { socket } = await h.connect(g, lan);
  return { lan, room, g, socket };
}

const input = (room: string) => ({
  workspaceId: h.workspace,
  scope: "conversation" as const,
  conversationId: room,
  type: "test.note",
  payload: {},
  at: new Date(h.clock.now()),
});

describe("after the commit only (R13, R14)", () => {
  it("R13: sends nothing of a change that rolled back, and one of a change that committed", async () => {
    const { room, g, socket } = await scene();
    const first = hold(h.db, (tx) => recordEvent(tx, input(room)));
    await first.result;
    await first.rollback();
    await g.signal(h.workspace);
    expect(socket.numbers()).toEqual([]);
    expect(g.registry.workspace(h.workspace)!.position).toBe(0);
    await h.note(room);
    await until(() => socket.numbers().length === 1);
    expect(socket.numbers()).toEqual([1]);
  });

  it("R14: sends in the order of the numbers when a second writer waits for the first", async () => {
    const { room, g, socket } = await scene();
    const a = hold(h.db, (tx) => recordEvent(tx, input(room)));
    await a.result;
    const b = hold(h.db, (tx) => recordEvent(tx, input(room)));
    await waitForLockOf(h.sql, await b.pid);
    await g.signal(h.workspace);
    expect(socket.numbers()).toEqual([]);
    await a.commit();
    await until(() => socket.numbers().length === 1);
    expect(socket.numbers()).toEqual([1]);
    await b.result;
    await b.commit();
    await until(() => socket.numbers().length === 2);
    expect(socket.numbers()).toEqual([1, 2]);
  });

  it("R14: drains what was written while the listening connection was lost", async () => {
    const { room, socket } = await scene();
    const [row] = await h.sql<{ pid: number }[]>`
      select pid from pg_stat_activity
      where datname = current_database() and query ilike 'listen %'`;
    await h.sql`select pg_terminate_backend(${row!.pid})`;
    await h.note(room);
    await until(() => socket.numbers().length === 1);
    expect(socket.numbers()).toEqual([1]);
  });

  it("R14: a sweep 30 seconds after the last drain repairs a lost signal", async () => {
    const quiet = silentListen();
    const { room, g, socket } = await scene({ listen: quiet.listen });
    await h.note(room);
    h.clock.advance(29_000);
    await g.sweep();
    expect(socket.numbers()).toEqual([]);
    h.clock.advance(1_000);
    await g.sweep();
    expect(socket.numbers()).toEqual([1]);
  });

  it("R14: drains again when the listening connection says it is back", async () => {
    const quiet = silentListen();
    const { room, socket } = await scene({ listen: quiet.listen });
    await h.note(room);
    quiet.reconnect();
    await until(() => socket.numbers().length === 1);
  });

  it("R14: reads in batches and sends each event once", async () => {
    const quiet = silentListen();
    const { room, g, socket } = await scene({ listen: quiet.listen });
    await h.db.transaction(async (tx) => {
      for (let i = 0; i < 450; i += 1) await recordEvent(tx, input(room));
    });
    const before = h.statements.length;
    await g.signal(h.workspace);
    expect(socket.numbers()).toEqual(
      Array.from({ length: 450 }, (_, i) => i + 1),
    );
    expect(
      h.statements.slice(before).filter((s) => /from "events"/.test(s)),
    ).toHaveLength(3);
    // Writing 450 events one by one is the slow part of this test.
  }, 60_000);

  it("R14: a signal during a drain makes it run once more", async () => {
    const quiet = silentListen();
    const held = gate();
    const reached = gate();
    let wait = false;
    const { room, g, socket } = await scene({
      listen: quiet.listen,
      beforeRead: async () => {
        if (!wait) return;
        wait = false;
        reached.open();
        await held.promise;
      },
    });
    await h.note(room);
    wait = true;
    const first = g.signal(h.workspace);
    await reached.promise;
    const second = g.signal(h.workspace);
    expect(second).toBe(first);
    held.open();
    await second;
    expect(socket.numbers()).toEqual([1]);
  });

  it("R14: a first connection after the workspace was idle and pruned sends nothing old", async () => {
    const { lan, room, g, socket } = await scene();
    socket.hangUp();
    await h.note(room);
    await h.note(room);
    h.clock.advance((EVENT_RETENTION_DAYS + 1) * 86_400_000);
    await pruneEvents(h.db, { before: new Date(h.clock.now() - 86_400_000) });
    const again = await h.connect(g, lan);
    expect(again.socket.frames()[0]).toEqual({
      type: "ready",
      eventNumber: 2,
    });
    await h.note(room);
    await g.signal(h.workspace);
    expect(again.socket.numbers()).toEqual([3]);
  });

  it("R15: a drain left over from a closed workspace sends nothing a second time", async () => {
    const quiet = silentListen();
    const held = gate();
    const reached = gate();
    let wait = false;
    const { room, g, socket } = await scene({
      listen: quiet.listen,
      beforeRead: async () => {
        if (!wait) return;
        wait = false;
        reached.open();
        await held.promise;
      },
    });
    const minh = await h.user();
    await h.sql`insert into conversation_members (conversation_id, user_id, workspace_id, created_at)
      values (${room}, ${minh}, ${h.workspace}, now())`;
    await h.note(room);
    wait = true;
    const old = g.signal(h.workspace);
    await reached.promise;
    // The last connection closes and another person starts.
    socket.hangUp();
    const next = await h.connect(g, minh);
    await h.note(room);
    await g.signal(h.workspace);
    held.open();
    await old;
    expect(next.socket.numbers()).toEqual([2]);
    expect(g.registry.workspace(h.workspace)!.position).toBe(2);
  });

  it("R14: a read that fails keeps the position, and the next signal repairs it", async () => {
    const quiet = silentListen();
    const { room, g, socket } = await scene({ listen: quiet.listen });
    await h.note(room);
    await h.sql`alter table events rename to events_away`;
    try {
      await g.signal(h.workspace);
      expect(socket.closed).toBeNull();
      expect(g.registry.workspace(h.workspace)!.position).toBe(0);
      expect(h.logged.some((l) => l.level === "error")).toBe(true);
    } finally {
      await h.sql`alter table events_away rename to events`;
    }
    await g.signal(h.workspace);
    expect(socket.numbers()).toEqual([1]);
  });

  it("R15: a workspace event and a user event reach their people", async () => {
    const quiet = silentListen();
    const { lan, g, socket } = await scene({ listen: quiet.listen });
    const other = await h.connect(g, await h.user());
    await h.write({ scope: "user", userId: lan });
    await h.write({ scope: "workspace" });
    await g.signal(h.workspace);
    expect(socket.numbers()).toEqual([1, 2]);
    expect(other.socket.numbers()).toEqual([2]);
  });
});

describe("a slow or broken connection (R19)", () => {
  it("R19: is closed with 4408 without the event, and the others receive it", async () => {
    const quiet = silentListen();
    const { room, g, socket } = await scene({ listen: quiet.listen });
    const minh = await h.user();
    await h.sql`insert into conversation_members (conversation_id, user_id, workspace_id, created_at)
      values (${room}, ${minh}, ${h.workspace}, now())`;
    const slow = await h.connect(g, minh);
    slow.socket.bufferedAmount = 1_048_577;
    socket.bufferedAmount = 1_048_576;
    await h.note(room);
    await g.signal(h.workspace);
    expect(slow.socket.closed).toEqual({
      code: 4408,
      reason: "slow_consumer",
    });
    expect(slow.socket.numbers()).toEqual([]);
    expect(socket.numbers()).toEqual([1]);
    expect(socket.closed).toBeNull();
  });

  it("R19: a send that fails closes that socket and goes on with the others", async () => {
    const quiet = silentListen();
    const { lan, room, g, socket } = await scene({ listen: quiet.listen });
    const second = await h.connect(g, lan, { socket: new FakeSocket() });
    socket.failSends = true;
    await h.note(room);
    await g.signal(h.workspace);
    expect(socket.terminated).toBe(true);
    expect(second.socket.numbers()).toEqual([1]);
    expect(g.registry.connections()).toEqual([second.connection]);
  });
});
