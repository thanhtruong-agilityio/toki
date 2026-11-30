import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import { person, type Person } from "../conversations/channel-helpers.js";
import { backfillGeneralJoinLines } from "../../src/modules/messages/index.js";
import { history, makeChannel, makeDirect, post } from "./helpers.js";

// What the message routes log and what they write (TOKI-037 R23, R24).
let h: Harness;
let ana: Person;
let ben: Person;
beforeAll(async () => {
  h = await createHarness();
  ana = await person(h, "safety-ana");
  ben = await person(h, "safety-ben");
});
afterAll(async () => {
  await h?.close();
});

const TEXT = "zebra-lantern-secret-text";

describe("what is written (R24)", () => {
  // Every table of the schema but `messages`, with its number of rows.
  async function counts() {
    const tables = await h.sql<{ name: string }[]>`
      select tablename as name from pg_tables
      where schemaname = 'public' and tablename <> 'messages' order by tablename`;
    const out: Record<string, number> = {};
    for (const { name } of tables) {
      const [row] = await h.sql.unsafe<{ n: number }[]>(
        `select count(*)::int as n from "${name}"`,
      );
      out[name] = row!.n;
    }
    return out;
  }

  const lastNumber = async () => {
    const [counter] = await h.sql`select last_number from event_counters`;
    return Number(counter!.last_number);
  };

  // First in the file: no statement before it made the counter row. The first
  // message of a DM reveals it to its two people and tells the message
  // (TOKI-038 R20).
  it("R24: a send adds a message, its events and the counter row of the workspace", async () => {
    const id = await makeDirect(h, [ana, ben]);
    const before = await counts();
    expect(before.event_counters).toBe(0);
    expect(before.events).toBe(0);
    expect((await post(h, ana, id)).statusCode).toBe(201);
    expect(await counts()).toEqual({
      ...before,
      event_counters: 1,
      events: 3,
    });
    expect(await lastNumber()).toBe(3);
  });

  it("R24: a send in a channel takes one number", async () => {
    const id = await makeChannel(h, [ana], { name: "safety-counter" });
    const before = await lastNumber();
    expect((await post(h, ana, id)).statusCode).toBe(201);
    expect(await lastNumber()).toBe(before + 1);
  });

  it("R24: the backfill writes rows of messages only", async () => {
    await makeChannel(h, [ana, ben], { name: "general", is_general: true });
    const before = await counts();
    expect(
      await backfillGeneralJoinLines(h.db, { workspaceId: h.workspaceId }),
    ).toBe(1);
    expect(await counts()).toEqual(before);
  });
});

describe("the log holds no text of a message (R23)", () => {
  it("R23: not for a send and a request of history", async () => {
    const id = await makeChannel(h, [ana], { name: "safety-log" });
    expect(
      (await post(h, ana, id, { id: uuidv7(), text: TEXT })).statusCode,
    ).toBe(201);
    expect((await history(h, ana, id)).body).toContain(TEXT);
    expect(h.logText()).not.toContain(TEXT);
  });

  it("R23: a database failure logs the code and the constraint only", async () => {
    const id = await makeChannel(h, [ana], { name: "safety-failure" });
    const bad = `${TEXT}-refused`;
    await h.sql.unsafe(
      `alter table messages add constraint safety_test_check check (body <> '${bad}')`,
    );
    try {
      const mark = h.logText().length;
      const res = await post(h, ana, id, { id: uuidv7(), text: bad });
      expect(res.statusCode).toBe(500);
      expect(res.body).not.toContain(bad);
      const log = h.logText().slice(mark);
      expect(log).toContain("23514");
      expect(log).toContain("safety_test_check");
      expect(log).not.toContain(bad);
      expect(log).not.toContain("Failing row");
      expect(log).not.toContain(ana.id);
    } finally {
      await h.sql.unsafe(
        "alter table messages drop constraint safety_test_check",
      );
    }
  });
});

describe("the log of an unexpected failure (R23)", () => {
  let broken: Harness;
  let one: Person;
  let two: Person;
  let refusing = false;
  let direct: string;
  beforeAll(async () => {
    broken = await createHarness({
      messageDeps: {
        canPostInConversation: () =>
          refusing
            ? { allowed: false, reason: "fact_missing" }
            : { allowed: true },
        // The message of this error holds the text, also on a line that looks
        // like a line of a stack.
        saveMentions: async function failingMentions(_tx, input) {
          throw new Error(`no mentions in ${input.text}`);
        },
      },
    });
    one = await person(broken, "safety-one");
    two = await person(broken, "safety-two");
    direct = await makeDirect(broken, [one, two]);
  });
  afterAll(async () => {
    await broken?.close();
  });

  async function failedSend() {
    const mark = broken.logText().length;
    const res = await post(broken, one, direct, {
      id: uuidv7(),
      text: `${TEXT}\n    at ${TEXT}`,
    });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain(TEXT);
    const log = broken.logText().slice(mark);
    expect(log).not.toContain(TEXT);
    return log;
  }

  it("R23: says where the failure happened and holds no text", async () => {
    refusing = false;
    const log = await failedSend();
    expect(log).toContain("at Object.failingMentions ");
    expect(log).toContain("modules/messages/send.ts");
  });

  it("R2: says why a permission function failed", async () => {
    refusing = true;
    expect(await failedSend()).toContain(
      "A permission function refused with fact_missing.",
    );
  });
});
