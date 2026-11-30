import {
  MESSAGE_PAGE_DEFAULT,
  MESSAGE_PAGE_MAX,
  MessageHistoryResponseSchema,
  canReadConversation,
  type MessageHistoryResponse,
} from "@toki/shared";
import { uuidv7 } from "uuidv7";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import type { ConversationChange } from "../../src/modules/conversations/index.js";
import {
  jsonOf,
  person,
  send,
  type Person,
} from "../conversations/channel-helpers.js";
import { insertMessage } from "../test-rows.js";
import {
  history,
  makeChannel,
  makeDirect,
  messagesUrl,
  post,
} from "./helpers.js";

// Loading the history of a conversation (TOKI-037 R11 to R14).
let recorded: ConversationChange[] = [];
let refuseWith: string | undefined;
const readers = {
  listMentions: vi.fn(async () => new Map<string, unknown>()),
};
let h: Harness;
let ana: Person;
let ben: Person;
let cai: Person;
let admin: Person;
let n = 0;

beforeAll(async () => {
  h = await createHarness({
    changeHandlers: [
      async (_tx, change) => {
        recorded.push(change as ConversationChange);
      },
    ],
    messageDeps: {
      readers,
      canReadConversation: (actor, conv) =>
        refuseWith
          ? { allowed: false, reason: refuseWith as "fact_missing" }
          : canReadConversation(actor, conv),
    },
  });
  ana = await person(h, "history-ana");
  ben = await person(h, "history-ben");
  cai = await person(h, "history-cai");
  admin = await person(h, "history-admin", "admin");
});
afterAll(async () => {
  await h?.close();
});
afterEach(() => {
  recorded = [];
  refuseWith = undefined;
});

const channel = (values: Record<string, unknown> = {}) =>
  makeChannel(h, [ana, ben], { name: `history-${(n += 1)}`, ...values });
const BASE = Date.parse("2026-01-02T00:00:00.000Z");

const bySql = (
  conversationId: string,
  second: number,
  values: Record<string, unknown> = {},
) =>
  insertMessage(h.sql, {
    id: uuidv7(),
    workspace_id: h.workspaceId,
    conversation_id: conversationId,
    author_id: ana.id,
    body: `at ${second}`,
    created_at: new Date(BASE + second * 1000),
    ...values,
  });
// `count` messages one second apart, oldest first.
async function filled(count: number, values: Record<string, unknown> = {}) {
  const id = await channel();
  const ids: string[] = [];
  for (let i = 1; i <= count; i += 1) ids.push(await bySql(id, i, values));
  return { id, ids };
}

async function load(
  conversationId: string,
  query = "",
  who: Person = ana,
): Promise<MessageHistoryResponse> {
  const res = await history(h, who, conversationId, query);
  expect(res.statusCode).toBe(200);
  return MessageHistoryResponseSchema.parse(jsonOf(res));
}
const idsOf = (page: MessageHistoryResponse) => page.messages.map((m) => m.id);

// Reads pages from an anchor until the flag says there is no more.
async function walk(
  conversationId: string,
  direction: "before" | "after",
  from: string,
  limit: number,
) {
  const seen: string[] = [];
  let anchor = from;
  for (let i = 0; i < 200; i += 1) {
    const page = await load(
      conversationId,
      `?limit=${limit}&${direction}=${anchor}`,
    );
    const ids = idsOf(page);
    if (direction === "before") seen.unshift(...ids);
    else seen.push(...ids);
    const more = direction === "before" ? page.hasOlder : page.hasNewer;
    if (!more) return seen;
    anchor = direction === "before" ? ids[0]! : ids.at(-1)!;
  }
  throw new Error("the paging never ended");
}

describe("the latest, older and newer messages (R11)", () => {
  let id: string;
  let ids: string[];
  beforeAll(async () => {
    ({ id, ids } = await filled(120));
  }, 30_000);

  it("R11: answers the newest page, oldest first", async () => {
    const page = await load(id);
    expect(idsOf(page)).toEqual(ids.slice(-MESSAGE_PAGE_DEFAULT));
    expect([page.hasOlder, page.hasNewer]).toEqual([true, false]);
  });

  it("R11: reads every message once backwards", async () => {
    const latest = await load(id, "?limit=20");
    const older = await walk(id, "before", latest.messages[0]!.id, 20);
    expect([...older, ...idsOf(latest)]).toEqual(ids);
  });

  it("R11: reads every message once forwards", async () => {
    expect([ids[0]!, ...(await walk(id, "after", ids[0]!, 20))]).toEqual(ids);
  });

  it("R11: says there is more on the side of the anchor", async () => {
    const before = await load(id, `?limit=5&before=${ids[60]}`);
    expect(idsOf(before)).toEqual(ids.slice(55, 60));
    expect([before.hasOlder, before.hasNewer]).toEqual([true, true]);
    const after = await load(id, `?limit=5&after=${ids[60]}`);
    expect(idsOf(after)).toEqual(ids.slice(61, 66));
    expect([after.hasOlder, after.hasNewer]).toEqual([true, true]);
  });

  it("R11: ends without a flag on the page that reaches the end exactly", async () => {
    const before = await load(id, `?limit=5&before=${ids[5]}`);
    expect(idsOf(before)).toEqual(ids.slice(0, 5));
    expect(before.hasOlder).toBe(false);
    const after = await load(id, `?limit=5&after=${ids[114]}`);
    expect(idsOf(after)).toEqual(ids.slice(115));
    expect(after.hasNewer).toBe(false);
  });

  it("R11: answers the two empty pages", async () => {
    expect(await load(id, `?before=${ids[0]}`)).toEqual({
      messages: [],
      hasOlder: false,
      hasNewer: true,
    });
    expect(await load(id, `?after=${ids.at(-1)}`)).toEqual({
      messages: [],
      hasOlder: true,
      hasNewer: false,
    });
  });

  it("R11: accepts the largest page", async () => {
    expect(
      (await load(id, `?limit=${MESSAGE_PAGE_MAX}`)).messages,
    ).toHaveLength(MESSAGE_PAGE_MAX);
  });

  it("R11: answers an empty conversation", async () => {
    expect(await load(await channel())).toEqual({
      messages: [],
      hasOlder: false,
      hasNewer: false,
    });
  });

  it.each([
    "?limit=0",
    `?limit=${MESSAGE_PAGE_MAX + 1}`,
    `?before=${uuidv7()}&after=${uuidv7()}`,
    `?around=${uuidv7()}&after=${uuidv7()}`,
    "?cursor=x",
    "?before=abc",
  ])("R11: refuses %s", async (query) => {
    const res = await history(h, ana, id, query);
    expect(res.statusCode).toBe(400);
    expect(jsonOf(res).error.code).toBe("validation_failed");
  });

  it.each(["before", "after", "around"])(
    "R11: answers 404 for a %s anchor that is not in the main list",
    async (mode) => {
      const other = await channel();
      const elsewhere = await bySql(other, 1);
      const reply = await bySql(id, 500, { parent_id: ids[0] });
      const unknownRoom = await history(h, ana, uuidv7());
      for (const anchor of [elsewhere, uuidv7(), reply]) {
        const res = await history(h, ana, id, `?${mode}=${anchor}`);
        expect(res.statusCode).toBe(404);
        expect(jsonOf(res).error.message).toBe(
          jsonOf(unknownRoom).error.message,
        );
      }
    },
  );
});

describe("paging is exact (R12)", () => {
  it("R12: reads 30 messages of one time once each, in the order of the ids", async () => {
    const id = await channel();
    const ids: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      ids.push(await bySql(id, 1, { id: crypto.randomUUID() }));
    }
    ids.sort();
    const latest = await load(id, "?limit=7");
    expect([
      ...(await walk(id, "before", latest.messages[0]!.id, 7)),
      ...idsOf(latest),
    ]).toEqual(ids);
    expect([ids[0]!, ...(await walk(id, "after", ids[0]!, 7))]).toEqual(ids);
  });

  it("R12: keeps times apart that differ below a millisecond", async () => {
    const id = await channel();
    const ids: string[] = [];
    for (const micro of ["000100", "000200", "000300"]) {
      const [row] = await h.sql<{ id: string }[]>`
        insert into messages (id, workspace_id, conversation_id, author_id, kind, body, also_in_channel, created_at)
        values (${crypto.randomUUID()}, ${h.workspaceId}, ${id}, ${ana.id}, 'user', 'm', false,
                ${`2026-01-02 00:00:00.${micro}+00`}::text::timestamptz)
        returning id`;
      ids.push(row!.id);
    }
    expect([ids[0]!, ...(await walk(id, "after", ids[0]!, 1))]).toEqual(ids);
    expect([...(await walk(id, "before", ids[2]!, 1)), ids[2]!]).toEqual(ids);
  });

  it("R12: shows a message inserted between two pages once", async () => {
    const { id, ids } = await filled(6);
    const first = await load(id, `?limit=2&after=${ids[0]}`);
    const late = await bySql(id, 100);
    const rest = await walk(id, "after", first.messages.at(-1)!.id, 2);
    expect([...idsOf(first), ...rest]).toEqual([...ids.slice(1), late]);
  });
});

describe("around a message (R13)", () => {
  let id: string;
  let ids: string[];
  beforeAll(async () => {
    ({ id, ids } = await filled(20));
  });

  it.each([
    ["a middle message", 10, 5, [8, 13], true, true],
    ["the oldest", 0, 5, [0, 3], false, true],
    ["the newest", 19, 5, [17, 20], true, false],
    ["an even limit", 10, 4, [9, 13], true, true],
    ["a limit of one", 10, 1, [10, 11], true, true],
    ["a side that ends exactly", 2, 5, [0, 5], false, true],
    ["a side that is short", 1, 5, [0, 4], false, true],
  ])(
    "R13: returns the sides of %s",
    async (_name, at, limit, [from, to], hasOlder, hasNewer) => {
      const page = await load(id, `?around=${ids[at]}&limit=${limit}`);
      expect(idsOf(page)).toEqual(ids.slice(from, to));
      expect([page.hasOlder, page.hasNewer]).toEqual([hasOlder, hasNewer]);
    },
  );
});

describe("what history holds (R14)", () => {
  it("R14: a person who joins later reads everything (TS-080)", async () => {
    const { id, ids } = await filled(40);
    expect((await history(h, cai, id)).statusCode).toBe(403);
    await send(h, cai, "POST", `/api/v1/channels/${id}/join`);
    const page = await load(id, "?limit=100", cai);
    // The 40 and the line of the join, wherever the test clock puts it.
    expect(
      page.messages.filter((m) => m.kind === "user").map((m) => m.id),
    ).toEqual(ids);
    expect(page.messages.map((m) => m.system?.type)).toContain("member_joined");
    expect(page.messages).toHaveLength(41);
  });

  it.each([
    ["public", false, 403],
    ["private", true, 404],
  ])(
    "R14: a person who left a %s channel reads nothing",
    async (_name, isPrivate, status) => {
      const id = await channel({ is_private: isPrivate });
      await h.sql`delete from conversation_members where conversation_id = ${id} and user_id = ${ben.id}`;
      expect((await history(h, ben, id)).statusCode).toBe(status);
    },
  );

  it("R14: lists roots, lines and replies sent to the channel, and a deleted message with no text", async () => {
    const id = await channel();
    const root = await bySql(id, 1);
    await bySql(id, 2, { parent_id: root });
    const shown = await bySql(id, 3, {
      parent_id: root,
      also_in_channel: true,
    });
    const line = await bySql(id, 4, {
      kind: "system",
      system_type: "member_joined",
      system_user_ids: [ben.id],
      body: "",
    });
    const gone = await bySql(id, 5, {
      deleted_at: new Date(BASE),
      deleted_by: ana.id,
    });
    const page = await load(id);
    expect(idsOf(page)).toEqual([root, shown, line, gone]);
    expect(page.messages[1]!.parentId).toBe(root);
    expect(page.messages[3]).toMatchObject({
      text: null,
      deletedAt: new Date(BASE).toISOString(),
    });
    // A system line is a valid anchor.
    expect(idsOf(await load(id, `?before=${line}`))).toEqual([root, shown]);
  });

  it("R14: an archived channel is read by a member and by nobody else", async () => {
    const id = await channel({ archived_at: new Date(BASE) });
    await bySql(id, 1);
    expect((await load(id)).messages).toHaveLength(1);
    expect((await history(h, cai, id)).statusCode).toBe(403);
  });
});

describe("who reads (R1, R2, R6)", () => {
  it("R1: members read every kind of conversation and others do not", async () => {
    const rooms = [
      { id: await channel(), outsider: 403 },
      { id: await channel({ is_private: true }), outsider: 404 },
      { id: await makeDirect(h, [ana, ben]), outsider: 404 },
      { id: await makeDirect(h, [ana, ben, admin]), outsider: 404 },
    ];
    for (const room of rooms) {
      expect((await history(h, ben, room.id)).statusCode).toBe(200);
      const res = await history(h, cai, room.id);
      expect(res.statusCode).toBe(room.outsider);
    }
    // An Admin outside a private channel has no extra right (D-047).
    expect((await history(h, admin, rooms[1]!.id)).statusCode).toBe(404);
  });

  it("R1: a request without a session is 401", async () => {
    const res = await h.call({
      method: "GET",
      url: messagesUrl(await channel()),
    });
    expect(res.statusCode).toBe(401);
  });

  it("R1: reads a direct message whose other person was deactivated", async () => {
    const dee = await person(h, "history-dee");
    const id = await makeDirect(h, [ana, dee]);
    await h.sql`update users set status = 'deactivated' where id = ${dee.id}`;
    expect((await history(h, ana, id)).statusCode).toBe(200);
  });

  it.each(["fact_missing", "unknown_role"])("R2: %s is 500", async (reason) => {
    const id = await channel();
    refuseWith = reason;
    expect((await history(h, ana, id)).statusCode).toBe(500);
  });

  it("R18: the app registers the route", () => {
    expect(
      h.app.hasRoute({
        method: "GET",
        url: "/api/v1/conversations/:id/messages",
      }),
    ).toBe(true);
  });
});

describe("one entry everywhere (R8, R27)", () => {
  it.each(["", "before", "after", "around"])(
    "R8: a page of history %s is one statement on the messages",
    async (mode) => {
      const { id, ids } = await filled(5);
      const before = h.statements.length;
      await load(id, mode ? `?${mode}=${ids[2]}` : "");
      const run = h.statements
        .slice(before)
        .filter((q) => /from "messages"/i.test(q));
      expect(run).toHaveLength(1);
      expect(
        h.statements
          .slice(before)
          .filter((q) =>
            /"(messages|conversations)".*for (share|update|no key update)/i.test(
              q,
            ),
          ),
      ).toEqual([]);
    },
  );

  it("R27: calls a given reader once for a page", async () => {
    const { id, ids } = await filled(50);
    readers.listMentions.mockClear();
    await load(id);
    expect(readers.listMentions).toHaveBeenCalledTimes(1);
    expect(readers.listMentions).toHaveBeenCalledWith(expect.anything(), ids);
  });

  it("R27: the send, the repeat, the history and the change give one entry", async () => {
    const id = await channel();
    const body = { id: uuidv7(), text: "Same everywhere" };
    const first = jsonOf(await post(h, ana, id, body)).message;
    const again = jsonOf(await post(h, ana, id, body)).message;
    const [item] = (await load(id)).messages;
    expect(again).toEqual(first);
    expect(item).toEqual(first);
    expect(recorded[0]!.message).toEqual(first);
  });
});
