import { MessageEntrySchema } from "@toki/shared";
import { describe, expect, it, vi } from "vitest";
import type { DbClient } from "../../src/db/client.js";
import {
  buildMessageEntries,
  buildMessageEntry,
  type EntryReaders,
  type MessageRow,
} from "../../src/modules/messages/entry.js";

// The one builder of a message entry (TOKI-037 R27). No database: the readers
// are fakes and the rows are made by hand.
const db = {} as DbClient;
const uuid = (n: number) =>
  `01930b7e-7a53-7c2e-9f1a-${String(n).padStart(12, "0")}`;

const row = (n: number, values: Partial<MessageRow> = {}): MessageRow => ({
  id: uuid(n),
  workspaceId: uuid(900),
  conversationId: uuid(901),
  authorId: uuid(902),
  kind: "user",
  systemType: null,
  systemUserIds: null,
  body: `Message ${n}`,
  parentId: null,
  alsoInChannel: false,
  editedAt: null,
  deletedAt: null,
  deletedBy: null,
  createdAt: new Date("2026-01-05T08:00:00.000Z"),
  ...values,
});
const line = (n: number) =>
  row(n, {
    kind: "system",
    systemType: "member_joined",
    systemUserIds: [uuid(903)],
    body: "",
  });
const deleted = (n: number) =>
  row(n, {
    deletedAt: new Date("2026-01-05T09:00:00.000Z"),
    deletedBy: uuid(902),
  });

const fakes = () => ({
  listReactions: vi.fn(async () => new Map<string, unknown>()),
  listPinned: vi.fn(async () => new Map<string, unknown>()),
  listMentions: vi.fn(async () => new Map<string, unknown>()),
  listFiles: vi.fn(async () => new Map<string, unknown>()),
  readLinkPreviews: vi.fn(async () => new Map<string, unknown>()),
});

describe("buildMessageEntries (R27)", () => {
  it("R27: calls each reader once for a page, with the user messages that are not deleted", async () => {
    const live = Array.from({ length: 48 }, (_v, i) => row(i + 1));
    const readers = fakes();
    await buildMessageEntries(
      db,
      [...live, deleted(100), line(101)],
      readers satisfies EntryReaders,
    );
    for (const reader of Object.values(readers)) {
      expect(reader).toHaveBeenCalledTimes(1);
      expect(reader).toHaveBeenCalledWith(
        db,
        live.map((r) => r.id),
      );
    }
  });

  it("R27: calls no reader when no message of the call needs one", async () => {
    const readers = fakes();
    await buildMessageEntries(db, [deleted(1), line(2)], readers);
    await buildMessageEntries(db, [], readers);
    for (const reader of Object.values(readers)) {
      expect(reader).not.toHaveBeenCalled();
    }
  });

  it("R27: calls only the readers that are given", async () => {
    const { listMentions } = fakes();
    await buildMessageEntries(db, [row(1)], { listMentions });
    expect(listMentions).toHaveBeenCalledTimes(1);
  });

  it("R15: gives a user message its text and no system", async () => {
    const [entry] = await buildMessageEntries(db, [row(1)]);
    expect(MessageEntrySchema.parse(entry)).toEqual({
      id: uuid(1),
      conversationId: uuid(901),
      kind: "user",
      authorId: uuid(902),
      parentId: null,
      text: "Message 1",
      system: null,
      createdAt: "2026-01-05T08:00:00.000Z",
      editedAt: null,
      deletedAt: null,
    });
  });

  it("R15: gives a system line its type and people and no text", async () => {
    const entry = await buildMessageEntry(db, line(2));
    expect(MessageEntrySchema.parse(entry)).toMatchObject({
      kind: "system",
      text: null,
      system: { type: "member_joined", userIds: [uuid(903)] },
    });
  });

  it("R27: gives a deleted message no text", async () => {
    const entry = await buildMessageEntry(db, deleted(3));
    expect(MessageEntrySchema.parse(entry)).toMatchObject({
      text: null,
      deletedAt: "2026-01-05T09:00:00.000Z",
    });
  });

  it("R15: keeps the parent, the edit time and an empty text", async () => {
    const entry = await buildMessageEntry(
      db,
      row(4, {
        body: "",
        parentId: uuid(5),
        alsoInChannel: true,
        editedAt: new Date("2026-01-05T10:00:00.000Z"),
      }),
    );
    expect(entry).toMatchObject({
      text: "",
      parentId: uuid(5),
      editedAt: "2026-01-05T10:00:00.000Z",
    });
  });

  it("R27: gives the same entry with and without readers", async () => {
    const rows = [row(1), deleted(2), line(3)];
    expect(await buildMessageEntries(db, rows, fakes())).toEqual(
      await buildMessageEntries(db, rows),
    );
  });
});
