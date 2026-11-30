import { uuidv7 } from "uuidv7";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import type {
  Change,
  ConversationChange,
} from "../../src/modules/conversations/index.js";
import {
  jsonOf,
  person,
  type Person,
} from "../conversations/channel-helpers.js";
import { makeChannel, makeDirect, post, stored } from "./helpers.js";

// What a send records and which writers and readers it calls (TOKI-037 R10,
// R20, R24, R27). The recording handler stands where the event handler will
// stand; it is the last one.
let calls: Change[] = [];
let failing = false;
let recordedAt: number | undefined;
const delta = {
  mentions: { userIds: [] as string[], channel: true },
  added: [],
  removed: [],
  channelAdded: true,
  channelRemoved: false,
};
const writers = {
  saveMentions: vi.fn(async () => delta),
  linkAttachments: vi.fn(async () => {}),
};
const readers = {
  listReactions: vi.fn(async () => new Map<string, unknown>()),
  listPinned: vi.fn(async () => new Map<string, unknown>()),
  listMentions: vi.fn(async () => new Map<string, unknown>()),
  listFiles: vi.fn(async () => new Map<string, unknown>()),
  readLinkPreviews: vi.fn(async () => new Map<string, unknown>()),
};
let h: Harness;
let ana: Person;
let ben: Person;
let cai: Person;

beforeAll(async () => {
  h = await createHarness({
    changeHandlers: [
      async (_tx, change) => {
        recordedAt ??= h.statements.length;
        calls.push(change);
        if (failing) throw new Error("the recorder failed");
      },
    ],
    messageDeps: { ...writers, readers },
  });
  ana = await person(h, "change-ana");
  ben = await person(h, "change-ben");
  cai = await person(h, "change-cai");
});
afterAll(async () => {
  await h?.close();
});
beforeEach(() => {
  calls = [];
  failing = false;
  recordedAt = undefined;
  vi.clearAllMocks();
});

const types = () => calls.map((c) => c.type);

describe("message_created (R10)", () => {
  it("R10: records one change with the entry of the answer", async () => {
    const channel = await makeChannel(h, [ana, ben]);
    h.clock.advance(1000);
    const res = await post(h, ana, channel);
    expect(res.statusCode).toBe(201);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      type: "message_created",
      actorId: ana.id,
      conversationId: channel,
      userIds: [],
      at: new Date(h.clock.now()),
      message: jsonOf(res).message,
      mentionDelta: delta,
    });
  });

  // After the call the handlers that follow run: the event handler writes the
  // events (TOKI-038 R20), and the send itself writes nothing.
  it("R10: writes nothing but its events after the call", async () => {
    const channel = await makeChannel(h, [ana]);
    expect((await post(h, ana, channel)).statusCode).toBe(201);
    const after = h.statements.slice(recordedAt);
    const commit = after.findIndex((q) => /^commit$/i.test(q));
    expect(commit).toBeGreaterThanOrEqual(0);
    const writes = after
      .slice(0, commit)
      .filter((q) => /^\s*(insert|update|delete)/i.test(q));
    expect(writes.length).toBeGreaterThan(0);
    expect(
      writes.filter((q) => !/^insert into "(event_counters|events)"/i.test(q)),
    ).toEqual([]);
  });

  it("R10: a handler that throws leaves no message", async () => {
    const channel = await makeChannel(h, [ana]);
    failing = true;
    const res = await post(h, ana, channel);
    expect(res.statusCode).toBe(500);
    expect(await stored(h, channel)).toEqual([]);
  });

  it("R10: records nothing for a repeat and for a refusal", async () => {
    const channel = await makeChannel(h, [ana]);
    const body = { id: uuidv7(), text: "Test message" };
    await post(h, ana, channel, body);
    calls = [];
    expect((await post(h, ana, channel, body)).statusCode).toBe(200);
    expect((await post(h, ben, channel)).statusCode).toBe(403);
    expect(calls).toEqual([]);
  });
});

describe("the writers and the readers (R24, R27)", () => {
  it("R24: calls saveMentions once for a stored message and linkAttachments never", async () => {
    const channel = await makeChannel(h, [ana]);
    const body = { id: uuidv7(), text: "Test message" };
    await post(h, ana, channel, body);
    expect(writers.saveMentions).toHaveBeenCalledTimes(1);
    expect(writers.saveMentions).toHaveBeenCalledWith(expect.anything(), {
      conversation: expect.objectContaining({ kind: "public_channel" }),
      actor: { id: ana.id, role: "member" },
      messageId: body.id,
      text: body.text,
    });
    expect(writers.linkAttachments).not.toHaveBeenCalled();
    vi.clearAllMocks();
    await post(h, ana, channel, body);
    await post(h, ben, channel);
    expect(writers.saveMentions).not.toHaveBeenCalled();
    expect(writers.linkAttachments).not.toHaveBeenCalled();
  });

  it("R27: a new message reads mentions and files only; a repeat reads all", async () => {
    const channel = await makeChannel(h, [ana]);
    const body = { id: uuidv7(), text: "Test message" };
    const first = await post(h, ana, channel, body);
    for (const [name, read] of Object.entries(readers)) {
      const expected = name === "listMentions" || name === "listFiles" ? 1 : 0;
      expect(read, name).toHaveBeenCalledTimes(expected);
    }
    expect(readers.listMentions).toHaveBeenCalledWith(expect.anything(), [
      body.id,
    ]);
    vi.clearAllMocks();
    const again = await post(h, ana, channel, body);
    for (const [name, read] of Object.entries(readers)) {
      expect(read, name).toHaveBeenCalledTimes(1);
    }
    expect(jsonOf(again).message).toEqual(jsonOf(first).message);
    expect((calls[0] as ConversationChange).message).toEqual(
      jsonOf(first).message,
    );
  });
});

describe("the reveal of a direct message (R20)", () => {
  it.each([
    ["its creator", 0],
    ["the other person", 1],
  ])(
    "R20: the first message by %s reveals it, then creates the message",
    async (_name, index) => {
      const creator = await person(h, `reveal-creator-${index}`);
      const peer = await person(h, `reveal-peer-${index}`);
      const sender = index === 0 ? creator : peer;
      const id = await makeDirect(h, [creator, peer]);
      const res = await post(h, sender, id);
      expect(res.statusCode).toBe(201);
      expect(types()).toEqual([
        "direct_conversation_appeared",
        "message_created",
      ]);
      const reveal = calls[0] as ConversationChange;
      expect(reveal).toMatchObject({
        actorId: sender.id,
        conversationId: id,
        at: new Date(jsonOf(res).message.createdAt),
      });
      expect([...reveal.userIds].sort()).toEqual([creator.id, peer.id].sort());
      calls = [];
      await post(h, creator, id);
      expect(types()).toEqual(["message_created"]);
    },
  );

  it("R20: a group's first message reveals nothing", async () => {
    const id = await makeDirect(h, [ana, ben, cai]);
    await post(h, ana, id);
    expect(types()).toEqual(["message_created"]);
  });
});
