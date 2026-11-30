import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listLastMessageTimes } from "../../src/modules/messages/index.js";
import { lastMessageTimesQuery } from "../../src/modules/messages/last-times.js";
import { createMigratedDb } from "../migrated-db.js";
import {
  insertConversation,
  insertMessage,
  insertUser,
  insertWorkspace,
} from "../test-rows.js";

// The newest top-level user message of each conversation (TOKI-037 R19).
let t: Awaited<ReturnType<typeof createMigratedDb>>;
beforeAll(async () => {
  t = await createMigratedDb();
});
afterAll(async () => {
  await t?.close();
});

const at = (minute: number) =>
  new Date(`2026-01-05T08:${String(minute).padStart(2, "0")}:00.000Z`);

describe("listLastMessageTimes (R19)", () => {
  it("R19: counts user messages of the main list only", async () => {
    const ws = await insertWorkspace(t.sql);
    const me = await insertUser(t.sql, { workspace_id: ws });
    const conversation = () =>
      insertConversation(t.sql, { workspace_id: ws, created_by: me });
    const message = (id: string, values: Record<string, unknown>) =>
      insertMessage(t.sql, {
        workspace_id: ws,
        conversation_id: id,
        author_id: me,
        ...values,
      });

    const busy = await conversation();
    const root = await message(busy, { created_at: at(1) });
    await message(busy, { created_at: at(2) });
    // Not in the main list.
    await message(busy, { created_at: at(9), parent_id: root });
    // A system line is not a message of a person.
    await message(busy, {
      created_at: at(10),
      kind: "system",
      system_type: "member_joined",
      system_user_ids: [me],
      body: "",
    });
    const sent = await conversation();
    const other = await message(sent, { created_at: at(3) });
    await message(sent, {
      created_at: at(4),
      parent_id: other,
      also_in_channel: true,
    });
    const lines = await conversation();
    await message(lines, {
      kind: "system",
      system_type: "channel_created",
      system_user_ids: [me],
      body: "",
    });
    const empty = await conversation();

    expect(
      await listLastMessageTimes(t.db, [busy, sent, lines, empty]),
    ).toEqual(
      new Map([
        [busy, at(2)],
        [sent, at(4)],
      ]),
    );
    expect(await listLastMessageTimes(t.db, [empty])).toEqual(new Map());
    expect(await listLastMessageTimes(t.db, [])).toEqual(new Map());
  });
});

type Node = {
  "Node Type": string;
  "Relation Name"?: string;
  "Index Name"?: string;
  "Actual Rows": number;
  Plans?: Node[];
};
const nodesOf = (node: Node): Node[] => [
  node,
  ...(node.Plans ?? []).flatMap(nodesOf),
];

describe("the plan of listLastMessageTimes (R19)", () => {
  it("R19: reads one row of the main-list index for each conversation, however long its history", async () => {
    const ws = await insertWorkspace(t.sql);
    const author = await insertUser(t.sql, { workspace_id: ws });
    const conversations: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      conversations.push(
        await insertConversation(t.sql, {
          workspace_id: ws,
          created_by: author,
        }),
      );
    }
    await t.sql`
      insert into messages (id, workspace_id, conversation_id, author_id, kind, body, created_at)
      select gen_random_uuid(), ${ws}, (${conversations}::uuid[])[1 + i % 4], ${author},
             'user', 'root', timestamptz '2026-01-01' + make_interval(secs => i)
      from generate_series(1, 18000) as i`;
    await t.sql`analyze messages`;

    const { sql, params } = lastMessageTimesQuery(t.db, conversations).toSQL();
    const [row] = await t.sql.unsafe<{ "QUERY PLAN": { Plan: Node }[] }[]>(
      `explain (analyze, format json) ${sql}`,
      params as string[],
    );
    const reads = nodesOf(row!["QUERY PLAN"][0]!.Plan).filter(
      (n) => n["Relation Name"] === "messages",
    );
    expect(reads.map((n) => n["Index Name"])).toEqual([
      "messages_conversation_main_idx",
    ]);
    // Per loop: one loop for each conversation.
    expect(reads[0]!["Actual Rows"]).toBeLessThanOrEqual(1);
  }, 60_000);
});
