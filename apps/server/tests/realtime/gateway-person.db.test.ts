import { personUpdatedSchema } from "@toki/shared";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createMemberHarness, type MemberHarness } from "../members/setup.js";
import type { FakeSocket } from "./fake-socket.js";
import {
  createGatewayHarness,
  silentListen,
  until,
  type GatewayHarness,
} from "./gateway-harness.js";
import { bearer, makeSession } from "../auth/session-fixtures.js";
import { listenOn, openClient, type Client } from "./ws-client.js";

// The live notice of a changed person (TOKI-038 R17).
let h: MemberHarness;
let url: string;
let g: GatewayHarness;
const open: Client[] = [];
beforeAll(async () => {
  h = await createMemberHarness();
  url = await listenOn(h);
  g = await createGatewayHarness();
});
afterAll(async () => {
  await h?.close();
  await g?.close();
});
afterEach(async () => {
  for (const client of open.splice(0)) client.close();
  await until(() => h.app.gateway!.registry.connections().length === 0);
  await g.reset();
});

let n = 0;
const mail = () => `person-${(n += 1)}@example.com`;

async function connect(userId: string) {
  const session = await makeSession(h, userId);
  const client = await openClient(url, bearer(session.secret));
  open.push(client);
  await client.ready();
  return client;
}
const notices = (client: Client) =>
  client.frames.flatMap((f) => (f.type === "live" ? [f] : []));
// Everything sent before this marker has arrived once the marker has.
async function settled(...clients: Client[]) {
  h.app.gateway!.publishLive({ workspace: true }, "test.marker", {});
  for (const client of clients) {
    await until(() => notices(client).some((f) => f.kind === "test.marker"));
  }
  return clients.map((client) =>
    notices(client).filter((f) => f.kind === "person.updated"),
  );
}

describe("a changed person (R17)", () => {
  it("R17: a role change reaches the person and the Admins, and no other Member", async () => {
    const admin = await h.admin(mail());
    const second = await h.admin(mail());
    const target = await h.person(mail());
    const bystander = await h.person(mail());
    const clients = [
      await connect(admin.id),
      await connect(second.id),
      await connect(target.id),
      await connect(bystander.id),
    ];
    const events = await h.sql`select count(*)::int as n from events`;
    const res = await h.post(admin, `/members/${target.id}/role`, {
      role: "admin",
    });
    expect(res.statusCode).toBe(200);
    await until(() =>
      clients
        .slice(0, 3)
        .every((c) => notices(c).some((f) => f.kind === "person.updated")),
    );
    const heard = await settled(...clients);
    expect(heard.map((list) => list.length)).toEqual([1, 1, 1, 0]);
    expect(personUpdatedSchema.parse(heard[0]![0]!.data)).toEqual({
      userId: target.id,
      role: "admin",
      status: "active",
    });
    expect(await h.sql`select count(*)::int as n from events`).toEqual(events);
    const later = await connect(admin.id);
    expect((await settled(later))[0]).toEqual([]);
  });

  it("R17: a deactivation and a reactivation reach every person once", async () => {
    const admin = await h.admin(mail());
    const target = await h.person(mail());
    const member = await h.person(mail());
    const clients = [await connect(admin.id), await connect(member.id)];
    for (const [action, status, count] of [
      ["deactivate", "deactivated", 1],
      ["reactivate", "active", 2],
    ] as const) {
      const res = await h.post(admin, `/members/${target.id}/${action}`);
      expect(res.statusCode).toBe(200);
      await until(() =>
        clients.every(
          (c) =>
            notices(c).filter((f) => f.kind === "person.updated").length ===
            count,
        ),
      );
      const heard = await settled(...clients);
      for (const list of heard) {
        expect(list).toHaveLength(count);
        expect(list.at(-1)!.data).toEqual({
          userId: target.id,
          role: "member",
          status,
        });
      }
    }
  });

  const report = (targetId: string) => {
    for (const listener of g.changed) {
      listener({
        kind: "role_changed",
        targetId,
        after: { role: "member", status: "active" },
      });
    }
  };
  const live = (socket: FakeSocket) =>
    socket.frames().filter((f) => f.type === "live");

  it("R17: a read that fails is logged and nothing throws", async () => {
    const gateway = g.gateway({
      listen: silentListen().listen,
      listPeople: () => Promise.reject(new Error("with secret-words")),
    });
    const id = await g.user();
    const { socket } = await g.connect(gateway, id);
    report(id);
    await until(() => g.logged.some((l) => l.level === "error"));
    expect(live(socket)).toEqual([]);
    expect(socket.closed).toBeNull();
    expect(JSON.stringify(g.logged)).not.toContain("secret-words");
  });

  it("R17: two quick changes of a person arrive in their order", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const admin = await g.user({ role: "admin" });
    const target = await g.user();
    const gateway = g.gateway({
      listen: silentListen().listen,
      // The role change reads the people too, and that read is slow.
      listPeople: async () => {
        await held;
        return [{ id: admin, role: "admin", status: "active" }];
      },
    });
    const { socket } = await g.connect(gateway, admin);
    report(target);
    for (const listener of g.changed) {
      listener({
        kind: "account_deactivated",
        targetId: target,
        after: { role: "member", status: "deactivated" },
      });
    }
    // Long enough for the second report to overtake the first.
    await new Promise((resolve) => setTimeout(resolve, 100));
    release();
    await until(() => live(socket).length === 2);
    expect(
      live(socket).map((f) => (f.type === "live" ? f.data.status : "")),
    ).toEqual(["active", "deactivated"]);
  });

  it("R17: reads nothing while nobody is connected", async () => {
    let reads = 0;
    g.gateway({
      listen: silentListen().listen,
      getAccountsByIds: async () => {
        reads += 1;
        return [];
      },
    });
    report(await g.user());
    expect(reads).toBe(0);
  });
});
