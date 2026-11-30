import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createGatewayHarness,
  silentListen,
  type GatewayHarness,
} from "./gateway-harness.js";

// The cost of one event does not grow with the people it does not concern
// (TOKI-038 R18).
let h: GatewayHarness;
beforeAll(async () => {
  h = await createGatewayHarness();
});
afterAll(async () => {
  await h?.close();
});

describe("one event among 400 connected people (R18)", () => {
  it("R18: one read, one serialisation, 200 sends of one string and no other connection visited", async () => {
    const inside: string[] = [];
    for (let i = 0; i < 200; i += 1) inside.push(await h.user());
    const room = await h.channel(inside);
    let serialised = 0;
    const g = h.gateway({
      listen: silentListen().listen,
      serialise: (frame) => {
        serialised += 1;
        return JSON.stringify(frame);
      },
    });
    const listeners = [];
    for (const id of inside) listeners.push(await h.connect(g, id));
    const outside = [];
    for (let i = 0; i < 200; i += 1) {
      const id = await h.user();
      await h.channel([id]);
      outside.push(await h.connect(g, id));
    }
    await h.note(room);
    serialised = 0;
    g.registry.stats.visited = 0;
    const before = h.statements.length;
    await g.signal(h.workspace);
    const sent = listeners.map((l) => l.socket.sent.at(-1)!);
    expect(listeners.every((l) => l.socket.sent.length === 2)).toBe(true);
    expect(new Set(sent).size).toBe(1);
    expect(outside.every((o) => o.socket.sent.length === 1)).toBe(true);
    expect(serialised).toBe(1);
    expect(g.registry.stats.visited).toBe(200);
    expect(h.statements.slice(before)).toHaveLength(1);
    expect(h.statements.at(-1)).toMatch(/from "events"/);
  }, 60_000);
});
