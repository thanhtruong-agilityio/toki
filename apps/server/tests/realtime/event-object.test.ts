import { eventObjectSchema } from "@toki/shared";
import { describe, expect, it } from "vitest";
import { toEventObject } from "../../src/modules/realtime/index.js";

// The one mapping from a row of the log to the event of a frame (TOKI-038 R12).
const row = {
  workspaceId: "w1",
  number: 12,
  scope: "conversation" as const,
  conversationId: "c1",
  userId: null,
  type: "member.left",
  payload: { userId: "u1" },
  createdAt: new Date("2026-11-30T01:02:03.004Z"),
};

describe("toEventObject (R12)", () => {
  it("R12: names the type `kind` and the payload `data`, and nothing of the scope", () => {
    const event = toEventObject(row);
    expect(event).toEqual({
      number: 12,
      kind: "member.left",
      conversationId: "c1",
      createdAt: "2026-11-30T01:02:03.004Z",
      data: { userId: "u1" },
    });
    expect(eventObjectSchema.parse(event)).toEqual(event);
  });

  it("R12: keeps a null conversation", () => {
    expect(
      toEventObject({
        ...row,
        scope: "user",
        conversationId: null,
        userId: "u1",
      }).conversationId,
    ).toBeNull();
  });
});
