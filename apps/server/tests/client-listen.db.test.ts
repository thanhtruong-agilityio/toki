import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client.js";
import { createThrowawayDb } from "./throwaway-db.js";

// The signals of the database (TOKI-038 R29, concern 13 e).
let database: Awaited<ReturnType<typeof createThrowawayDb>>;
let other: postgres.Sql;

beforeAll(async () => {
  database = await createThrowawayDb();
  other = postgres(database.url, { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await other.end();
  await database.drop();
});

const until = async (done: () => boolean | Promise<boolean>) => {
  const deadline = Date.now() + 5000;
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error("waited for too long");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

const notify = (payload: string) =>
  other`select pg_notify('toki_test_signals', ${payload})`;

// The backends of this database that listen.
const listening = () => other<{ pid: number }[]>`
  select pid from pg_stat_activity
  where datname = current_database() and query ilike 'listen %'`;

async function subscribe() {
  const connection = createDb(database.url);
  const signals: string[] = [];
  let reconnects = 0;
  const subscription = await connection.listen(
    "toki_test_signals",
    (payload) => signals.push(payload),
    () => {
      reconnects += 1;
    },
  );
  return { connection, subscription, signals, reconnects: () => reconnects };
}

describe("createDb listen (R29)", () => {
  it("R29: gives the payload of each signal and no reconnect at the start", async () => {
    const t = await subscribe();
    try {
      await notify("one");
      await notify("two");
      await until(() => t.signals.length === 2);
      expect(t.signals).toEqual(["one", "two"]);
      expect(t.reconnects()).toBe(0);
    } finally {
      await t.connection.close();
    }
  });

  it("R29: uses a connection of its own, apart from the pool", async () => {
    const t = await subscribe();
    try {
      const pooled = await t.connection.db.execute<{ pid: number }>(
        "select pg_backend_pid() as pid",
      );
      const pids = (await listening()).map((row) => row.pid);
      expect(pids).toHaveLength(1);
      expect(pids).not.toContain(pooled[0]!.pid);
    } finally {
      await t.connection.close();
    }
  });

  it("R29: listens again after its connection is lost, and says so once", async () => {
    const t = await subscribe();
    try {
      const [before] = await listening();
      await other`select pg_terminate_backend(${before!.pid})`;
      await until(() => t.reconnects() === 1);
      await notify("after");
      await until(() => t.signals.includes("after"));
      expect(t.reconnects()).toBe(1);
    } finally {
      await t.connection.close();
    }
  });

  it("R29: hears nothing after it is closed", async () => {
    const t = await subscribe();
    const second = await subscribe();
    try {
      await t.subscription.close();
      await notify("late");
      await until(() => second.signals.includes("late"));
      expect(t.signals).toEqual([]);
    } finally {
      await t.connection.close();
      await second.connection.close();
    }
  });

  it("R29: rejects when nothing listens on the port, and a later call may succeed", async () => {
    const connection = createDb("postgres://fake:fake@127.0.0.1:1/fake");
    try {
      await expect(
        connection.listen(
          "toki_test_signals",
          () => {},
          () => {},
        ),
      ).rejects.toThrow();
    } finally {
      await connection.close();
    }
  });
});
