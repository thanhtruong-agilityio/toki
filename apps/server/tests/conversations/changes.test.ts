import { describe, expect, it } from "vitest";
import {
  createRecordChange,
  type Change,
  type ChangeHandler,
  type HandlerResult,
} from "../../src/modules/conversations/index.js";
import type { DbClient } from "../../src/db/client.js";

// The list of handlers behind `recordChange` (TOKI-037 R18). No database: the
// handlers get the client they were given and nothing reads it.
const tx = {} as DbClient;
const change: Change = {
  type: "message_created",
  actorId: "a",
  conversationId: "c",
  userIds: [],
  at: new Date("2026-01-05T08:00:00Z"),
};
const message = { id: "m" } as unknown as NonNullable<HandlerResult["message"]>;

describe("createRecordChange (R18)", () => {
  it("R18: runs the handlers in order with the caller's transaction", async () => {
    const seen: string[] = [];
    const handler =
      (name: string): ChangeHandler =>
      async (client, received) => {
        expect(client).toBe(tx);
        await Promise.resolve();
        seen.push(`${name}:${received.type}`);
      };
    await createRecordChange([handler("first"), handler("second")])(tx, change);
    expect(seen).toEqual(["first:message_created", "second:message_created"]);
  });

  it("R18: gives a returned key to the handlers after it", async () => {
    const received: Record<string, unknown>[] = [];
    await createRecordChange([
      async () => ({ message }),
      // A key a later ticket adds needs no change to the list.
      async () => ({ extra: 1 }) as HandlerResult,
      async (_tx, c) => {
        received.push({ ...c });
      },
    ])(tx, change);
    expect(received).toEqual([{ ...change, message, extra: 1 }]);
    expect(change).not.toHaveProperty("message");
  });

  it("R18: leaves the change as it was when a handler returns nothing", async () => {
    const received: Change[] = [];
    await createRecordChange([
      async () => {},
      async (_tx, c) => {
        received.push(c);
      },
    ])(tx, change);
    expect(received[0]).toBe(change);
  });

  it("R18: stops at a handler that throws and hands the error to the caller", async () => {
    const later: Change[] = [];
    const record = createRecordChange([
      async () => {
        throw new Error("the first handler failed");
      },
      async (_tx, c) => {
        later.push(c);
      },
    ]);
    await expect(record(tx, change)).rejects.toThrow(
      "the first handler failed",
    );
    expect(later).toEqual([]);
  });

  it("R18: does nothing with an empty list", async () => {
    await expect(createRecordChange([])(tx, change)).resolves.toBeUndefined();
  });
});
