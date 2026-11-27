import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { uuidv7 } from "uuidv7";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import {
  addMemberToGeneral,
  type Change,
} from "../../src/modules/conversations/index.js";
import {
  jsonOf,
  person,
  secondConnection,
  send,
  type Person,
} from "../conversations/channel-helpers.js";
import { makeChannel, makeDirect, post, stored } from "./helpers.js";
import { gate, holdCounter, waitForWaiters, whileHeld } from "./races.js";

// Sends that meet another change (TOKI-037 R5, R7, R8, R20).
let calls: Change[] = [];
// Runs inside the transaction of a change, after the writes, before the commit.
let hook:
  | ((tx: { execute: (q: never) => unknown }, change: Change) => Promise<void>)
  | undefined;
let h: Harness;
let ana: Person;
let ben: Person;
let admin: Person;
let n = 0;

beforeAll(async () => {
  h = await createHarness({
    changeHandlers: [
      async (tx, change) => {
        calls.push(change);
        await hook?.(tx as never, change);
      },
    ],
  });
  ana = await person(h, "race-ana");
  ben = await person(h, "race-ben");
  admin = await person(h, "race-admin", "admin");
});
afterAll(async () => {
  await h?.close();
});
afterEach(() => {
  calls = [];
  hook = undefined;
});

const channel = () =>
  makeChannel(h, [admin, ana, ben], { name: `race-${(n += 1)}` });
const userMessages = async (id: string) =>
  (await stored(h, id)).filter((m) => m.kind === "user");

// Holds the first change of a type inside its transaction while `second` starts
// and waits for a lock of it; then lets both finish.
async function firstThenSecond<A, B>(
  type: Change["type"],
  first: () => Promise<A>,
  second: () => Promise<B>,
): Promise<[A, B]> {
  const inside = gate();
  const release = gate();
  hook = async (_tx, change) => {
    if (change.type !== type) return;
    inside.open();
    await release.opened;
  };
  const a = first();
  await inside.opened;
  const b = second();
  await waitForWaiters(h, 1);
  release.open();
  return [await a, await b];
}

describe("the order of the statements of a send (R1)", () => {
  it("R1: locks, then looks the id up, then inserts", async () => {
    const id = await channel();
    const before = h.statements.length;
    expect((await post(h, ana, id)).statusCode).toBe(201);
    const run = h.statements.slice(before).map((q) => q.toLowerCase());
    const begin = run.findIndex((q) => q.startsWith("begin"));
    const own = run.slice(begin);
    const at = (pattern: RegExp) => own.findIndex((q) => pattern.test(q));
    const users = at(/from "users".*for share/);
    const room = at(/from "conversations".*for share/);
    const lookup = at(/from "messages" where "messages"\."id" =/);
    const insert = at(/^insert into "messages"/);
    expect(users).toBeGreaterThanOrEqual(0);
    expect(room).toBeGreaterThan(users);
    expect(lookup).toBeGreaterThan(room);
    expect(insert).toBeGreaterThan(lookup);
  });
});

describe("a send and an archive (R8)", () => {
  it("R8: a send after the archive is refused", async () => {
    const id = await channel();
    const res = await whileHeld(
      h,
      async (tx) => {
        await tx`select 1 from conversations where id = ${id} for no key update`;
        await tx`update conversations set archived_at = now() where id = ${id}`;
      },
      () => post(h, ana, id),
    );
    expect(res.statusCode).toBe(409);
    expect(jsonOf(res).error.code).toBe("channel_archived");
    expect(await userMessages(id)).toEqual([]);
  });

  it("R8: an archive waits for a send, whose message is stored", async () => {
    const id = await channel();
    const [sent, archived] = await firstThenSecond(
      "message_created",
      () => post(h, ana, id),
      () => send(h, admin, "POST", `/api/v1/channels/${id}/archive`),
    );
    expect(sent.statusCode).toBe(201);
    expect(archived.statusCode).toBe(200);
    expect(await userMessages(id)).toHaveLength(1);
  });
});

describe("a send and the leave of the same person (R8)", () => {
  it("R8: a send after the leave is refused", async () => {
    const id = await channel();
    const res = await whileHeld(
      h,
      async (tx) => {
        await tx`select 1 from conversations where id = ${id} for no key update`;
        await tx`delete from conversation_members where conversation_id = ${id} and user_id = ${ana.id}`;
      },
      () => post(h, ana, id),
    );
    expect(res.statusCode).toBe(403);
    expect(await userMessages(id)).toEqual([]);
  });

  it("R8: a leave waits for a send, whose message is stored", async () => {
    const id = await channel();
    const [sent, left] = await firstThenSecond(
      "message_created",
      () => post(h, ana, id),
      () => send(h, ana, "POST", `/api/v1/channels/${id}/leave`),
    );
    expect(sent.statusCode).toBe(201);
    expect(left.statusCode).toBe(200);
    expect(await userMessages(id)).toHaveLength(1);
  });
});

describe("a send and a deactivation (R7, R8)", () => {
  it("R8: a sender who is deactivated while the send waits gets 401", async () => {
    const dee = await person(h, "race-dee");
    const id = await makeChannel(h, [dee], { name: "race-dee" });
    const res = await whileHeld(
      h,
      (tx) => tx`update users set status = 'deactivated' where id = ${dee.id}`,
      () => post(h, dee, id),
    );
    expect(res.statusCode).toBe(401);
    expect(jsonOf(res).error.code).toBe("account_deactivated");
    expect(await stored(h, id)).toEqual([]);
  });

  it("R7: the other person of a direct message who is deactivated while the send waits makes it 409", async () => {
    const eli = await person(h, "race-eli");
    const id = await makeDirect(h, [ana, eli]);
    const res = await whileHeld(
      h,
      (tx) => tx`update users set status = 'deactivated' where id = ${eli.id}`,
      () => post(h, ana, id),
    );
    expect(res.statusCode).toBe(409);
    expect(jsonOf(res).error.code).toBe("conversation_read_only");
    expect(await stored(h, id)).toEqual([]);
  });
});

describe("two sends and a newcomer in #general (R8)", () => {
  it("R8: finish without a deadlock", async () => {
    const general = await makeChannel(h, [ana, ben], {
      name: "general",
      is_general: true,
    });
    const newcomer = await h.addUser("race-newcomer@example.com");
    const joinClient = secondConnection(h);
    try {
      let join: Promise<boolean> | undefined;
      const results = await whileHeld(
        h,
        holdCounter(h),
        () => {
          join = drizzle(joinClient).transaction((tx) =>
            addMemberToGeneral(tx, {
              workspaceId: h.workspaceId,
              userId: newcomer,
              createdAt: new Date(h.clock.now()),
            }),
          );
          return Promise.all([post(h, ana, general), post(h, ben, general)]);
        },
        2,
      );
      expect(await join).toBe(true);
      expect(results.map((r) => r.statusCode)).toEqual([201, 201]);
      expect(h.logText()).not.toContain("40P01");
    } finally {
      await joinClient.end();
    }
  });
});

describe("the isolation level (R8)", () => {
  it("R8: a send runs at read committed", async () => {
    const id = await channel();
    let level: unknown;
    hook = async (tx) => {
      const rows = (await tx.execute(
        sql`show transaction_isolation` as never,
      )) as { transaction_isolation: string }[];
      level = rows[0]!.transaction_isolation;
    };
    expect((await post(h, ana, id)).statusCode).toBe(201);
    expect(level).toBe("read committed");
  });
});

describe("two requests with one id at the same moment (R5)", () => {
  it("R5: the same body leaves one row and answers 201 and 200", async () => {
    const id = await channel();
    const body = { id: uuidv7(), text: "Twice" };
    const results = await whileHeld(
      h,
      holdCounter(h),
      () => Promise.all([post(h, ana, id, body), post(h, ana, id, body)]),
      2,
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 201]);
    expect(jsonOf(results[0]!).message).toEqual(jsonOf(results[1]!).message);
    expect(await stored(h, id)).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it("R5: two members leave one row and answer 201 and 409", async () => {
    const id = await channel();
    const body = { id: uuidv7(), text: "Twice" };
    const results = await whileHeld(
      h,
      holdCounter(h),
      () => Promise.all([post(h, ana, id, body), post(h, ben, id, body)]),
      2,
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(await stored(h, id)).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });
});

describe("two first messages of a direct message (R20)", () => {
  it("R20: one reveal", async () => {
    const cai = await person(h, "race-cai");
    const id = await makeDirect(h, [ana, cai]);
    const results = await whileHeld(
      h,
      holdCounter(h),
      () => Promise.all([post(h, ana, id), post(h, cai, id)]),
      2,
    );
    expect(results.map((r) => r.statusCode)).toEqual([201, 201]);
    expect(
      calls.filter((c) => c.type === "direct_conversation_appeared"),
    ).toHaveLength(1);
    expect(calls.filter((c) => c.type === "message_created")).toHaveLength(2);
  });
});
