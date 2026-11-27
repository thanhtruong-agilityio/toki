import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pageQuery } from "../../src/modules/messages/history.js";
import { createMigratedDb } from "../migrated-db.js";
import {
  insertConversation,
  insertUser,
  insertWorkspace,
} from "../test-rows.js";

// The statements of the history route use the index of the main list, with no
// sort (TOKI-036 R11, TOKI-037 R12).
let t: Awaited<ReturnType<typeof createMigratedDb>>;
let conversation: string;
let anchor: string;

beforeAll(async () => {
  t = await createMigratedDb();
  const ws = await insertWorkspace(t.sql);
  const author = await insertUser(t.sql, { workspace_id: ws });
  const conversations: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    conversations.push(
      await insertConversation(t.sql, {
        workspace_id: ws,
        created_by: author,
      }),
    );
  }
  conversation = conversations[0]!;
  await t.sql`
    insert into messages (id, workspace_id, conversation_id, author_id, kind, body, created_at)
    select gen_random_uuid(), ${ws}, (${conversations}::uuid[])[1 + i % 40], ${author},
           'user', 'root', timestamptz '2026-01-01' + make_interval(secs => i)
    from generate_series(1, 18000) as i`;
  await t.sql`analyze messages`;
  const [middle] = await t.sql<{ id: string }[]>`
    select id from messages where conversation_id = ${conversation}
    order by created_at, id offset 200 limit 1`;
  anchor = middle!.id;
}, 60_000);
afterAll(async () => {
  await t?.close();
});

type Node = {
  "Node Type": string;
  "Index Name"?: string;
  "Index Cond"?: string;
  Plans?: Node[];
};
const nodesOf = (node: Node): Node[] => [
  node,
  ...(node.Plans ?? []).flatMap(nodesOf),
];

describe("the plans of a history page", () => {
  it.each(["latest", "before", "after"] as const)(
    "R12: %s uses the main-list index with no sort",
    async (mode) => {
      const { sql, params } = pageQuery(t.db, conversation, {
        mode,
        anchor,
        take: 51,
      }).toSQL();
      const [row] = await t.sql.unsafe<{ "QUERY PLAN": { Plan: Node }[] }[]>(
        `explain (format json) ${sql}`,
        params as string[],
      );
      const nodes = nodesOf(row!["QUERY PLAN"][0]!.Plan);
      expect(nodes.map((n) => n["Node Type"])).not.toContain("Sort");
      const scan = nodes.find(
        (n) => n["Index Name"] === "messages_conversation_main_idx",
      );
      expect(scan).toBeDefined();
      // The anchor bounds the scan itself, not a filter after it.
      if (mode !== "latest") {
        expect(scan!["Index Cond"]).toContain("ROW(");
      }
    },
  );
});
