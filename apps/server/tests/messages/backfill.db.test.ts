import { spawn } from "node:child_process";
import path from "node:path";
import { sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readHistory } from "../../src/modules/messages/history.js";
import { backfillGeneralJoinLines } from "../../src/modules/messages/index.js";
import { createMigratedDb } from "../migrated-db.js";
import {
  insertConversation,
  insertConversationMember,
  insertMessage,
  insertUser,
  insertWorkspace,
} from "../test-rows.js";
import { gate, waitForWaiters } from "./races.js";

// The "joined" lines of the people who joined #general before the writer
// existed (TOKI-037 R26).
const serverDir = path.resolve(import.meta.dirname, "../..");
const repoRoot = path.resolve(serverDir, "../..");

let t: Awaited<ReturnType<typeof createMigratedDb>>;
beforeAll(async () => {
  t = await createMigratedDb();
});
afterAll(async () => {
  await t?.close();
});

const joinedAt = (day: number) => new Date(Date.UTC(2026, 0, day, 8));

// A workspace whose #general has four member rows made by SQL, the first of
// them its creator.
async function world(db = t) {
  const ws = await insertWorkspace(db.sql);
  const people: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    people.push(await insertUser(db.sql, { workspace_id: ws }));
  }
  const general = await insertConversation(db.sql, {
    workspace_id: ws,
    created_by: people[0]!,
    name: "general",
    is_general: true,
  });
  for (const [i, user_id] of people.entries()) {
    await insertConversationMember(db.sql, {
      conversation_id: general,
      user_id,
      workspace_id: ws,
      created_at: joinedAt(i + 1),
    });
  }
  return { ws, people, general };
}

const lines = (conversationId: string, db = t) =>
  db.sql<
    {
      author_id: string;
      system_type: string;
      system_user_ids: string[];
      body: string;
      created_at: Date;
    }[]
  >`select author_id, system_type, system_user_ids, body, created_at from messages
    where conversation_id = ${conversationId} and kind = 'system'
    order by created_at, id`;

const counts = async () => {
  const [row] = await t.sql`select
    (select count(*) from users)::int as users,
    (select count(*) from conversations)::int as conversations,
    (select count(*) from conversation_members)::int as members,
    (select count(*) from events)::int as events,
    (select count(*) from event_counters)::int as counters`;
  return row;
};

describe("backfillGeneralJoinLines (R26)", () => {
  it("R26: writes one line for each member but the creator, at the time of the member row, once", async () => {
    const w = await world();
    const before = await counts();
    expect(await backfillGeneralJoinLines(t.db, { workspaceId: w.ws })).toBe(3);
    expect(await lines(w.general)).toEqual(
      w.people.slice(1).map((id, i) => ({
        author_id: id,
        system_type: "member_joined",
        system_user_ids: [id],
        body: "",
        created_at: joinedAt(i + 2),
      })),
    );
    expect(await counts()).toEqual(before);
    expect(await backfillGeneralJoinLines(t.db, { workspaceId: w.ws })).toBe(0);
    expect(await lines(w.general)).toHaveLength(3);
  });

  it("R26: skips a person who already has a line", async () => {
    const w = await world();
    await insertMessage(t.sql, {
      id: uuidv7(),
      workspace_id: w.ws,
      conversation_id: w.general,
      author_id: w.people[2]!,
      kind: "system",
      system_type: "member_joined",
      system_user_ids: [w.people[2]!],
      body: "",
      created_at: joinedAt(3),
    });
    expect(await backfillGeneralJoinLines(t.db, { workspaceId: w.ws })).toBe(2);
    expect(await lines(w.general)).toHaveLength(3);
  });

  it("R26: puts the lines among the messages in order of time", async () => {
    const w = await world();
    await insertMessage(t.sql, {
      id: uuidv7(),
      workspace_id: w.ws,
      conversation_id: w.general,
      author_id: w.people[0]!,
      created_at: new Date(Date.UTC(2026, 0, 2, 20)),
    });
    await backfillGeneralJoinLines(t.db, { workspaceId: w.ws });
    const page = await readHistory(t.db, w.general, { limit: 50 }, {});
    expect(
      page.messages.map((m) => [m.kind, m.system?.userIds[0] ?? m.authorId]),
    ).toEqual([
      ["system", w.people[1]],
      ["user", w.people[0]],
      ["system", w.people[2]],
      ["system", w.people[3]],
    ]);
  });

  it("R26: two runs at the same moment write each line once", async () => {
    const w = await world();
    const held = gate();
    const release = gate();
    // Inserts wait while reads go on: a run that does not wait for the other
    // would read no line before either has written one.
    const holder = t.connect().db.transaction(async (tx) => {
      await tx.execute(sql`lock table messages in share mode`);
      held.open();
      await release.opened;
    });
    await held.opened;
    const runs = Promise.all(
      [t.connect(), t.connect()].map((c) =>
        backfillGeneralJoinLines(c.db, { workspaceId: w.ws }),
      ),
    );
    await waitForWaiters(t, 2);
    release.open();
    await holder;
    expect((await runs).sort()).toEqual([0, 3]);
    expect(await lines(w.general)).toHaveLength(3);
  });

  it("R26: leaves nothing when it fails after the second insert", async () => {
    const w = await world();
    await t.sql.unsafe(`
      create function fail_third_line() returns trigger language plpgsql as $$
      begin
        if (select count(*) from messages where conversation_id = new.conversation_id) >= 2 then
          raise exception 'stop here';
        end if;
        return new;
      end $$;
      create trigger fail_third_line before insert on messages
        for each row execute function fail_third_line()`);
    try {
      await expect(
        backfillGeneralJoinLines(t.db, { workspaceId: w.ws }),
      ).rejects.toThrow();
      expect(await lines(w.general)).toEqual([]);
    } finally {
      await t.sql.unsafe(
        `drop trigger fail_third_line on messages; drop function fail_third_line()`,
      );
    }
  });
});

type Result = { code: number | null; out: string; err: string };

function run(
  args: string[],
  databaseUrl: string,
  how: "node" | "pnpm" = "node",
): Promise<Result> {
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    NODE_ENV: "development",
    DATABASE_URL: databaseUrl,
  };
  const entry = path.join(serverDir, "src/cli/backfill-join-lines.ts");
  const child =
    how === "node"
      ? spawn(process.execPath, ["--import", "tsx", entry, ...args], {
          cwd: serverDir,
          env,
          stdio: ["ignore", "pipe", "pipe"],
        })
      : spawn(
          "corepack",
          ["pnpm", "--silent", "backfill:join-lines", ...args],
          { cwd: repoRoot, env, stdio: ["ignore", "pipe", "pipe"] },
        );
  let out = "";
  let err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  return new Promise((resolve) =>
    child.on("exit", (code) => resolve({ code, out, err })),
  );
}

describe("the command backfill:join-lines (R26)", () => {
  // A database of its own: a conversation is never deleted, and the command
  // reads every workspace.
  let c: Awaited<ReturnType<typeof createMigratedDb>>;
  beforeAll(async () => {
    c = await createMigratedDb();
  });
  afterAll(async () => {
    await c?.close();
  });

  it("R26: writes the lines of every workspace and says how many", async () => {
    const first = await world(c);
    const second = await world(c);
    const res = await run([], c.url, "pnpm");
    expect(res.code).toBe(0);
    expect(res.out).toBe("Added 6 joined lines.\n");
    expect(await lines(first.general, c)).toHaveLength(3);
    expect(await lines(second.general, c)).toHaveLength(3);
    expect((await run([], c.url)).out).toBe("Added 0 joined lines.\n");
  }, 60_000);

  it("R26: refuses an argument", async () => {
    const res = await run(["all"], c.url);
    expect(res.code).toBe(2);
    expect(res.out).toBe("");
    expect(res.err).toContain("usage: backfill:join-lines");
  });

  it("R26: fails with the code of the error and nothing else", async () => {
    const broken = new URL(c.url);
    broken.pathname = "/toki_no_such_database";
    const res = await run([], broken.toString());
    expect(res.code).toBe(1);
    expect(res.err).toBe("The backfill failed (3D000).\n");
    expect(res.out).toBe("");
  });

  it("R26: names a missing variable", async () => {
    const res = await run([], "");
    expect(res.code).toBe(1);
    expect(res.err).toContain("DATABASE_URL is missing or invalid");
  });
});
