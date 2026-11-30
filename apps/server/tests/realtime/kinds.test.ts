import { EVENT_DATA_SCHEMAS } from "@toki/shared";
import { describe, expect, it } from "vitest";
import { EVENT_ROWS } from "../../src/modules/realtime/conversation-events.js";
import { MAP_EFFECTS } from "../../src/modules/realtime/kinds.js";

// The map effect of each kind (TOKI-038 R9, Design "Who hears what").
const row = (type: string, payload: object, userId: string | null = null) => ({
  workspaceId: "w",
  number: 5,
  scope: "conversation" as const,
  conversationId: userId ? null : "c1",
  userId,
  type,
  payload: payload as Record<string, unknown>,
  createdAt: new Date(0),
});
const effect = (event: ReturnType<typeof row>) =>
  MAP_EFFECTS[event.type as keyof typeof MAP_EFFECTS](event);

// The kinds that a table of rows would write and that have no map effect.
function withoutEffect(rows: typeof EVENT_ROWS) {
  const change = {
    type: "x",
    actorId: "a",
    conversationId: "c1",
    userIds: ["u1"],
    at: new Date(0),
    message: {} as never,
  };
  const read = {
    workspaceId: "w",
    entry: {} as never,
    description: null,
    own: new Map(),
  };
  return Object.values(rows)
    .flatMap((make) => make(change, read).map((draft) => draft.kind))
    .filter((kind) => !Object.hasOwn(MAP_EFFECTS, kind));
}

describe("the map effects (R9)", () => {
  it("R9: every kind of the registry has a row, and the reverse", () => {
    expect(Object.keys(MAP_EFFECTS).sort()).toEqual(
      Object.keys(EVENT_DATA_SCHEMAS).sort(),
    );
  });

  it("R20: every kind that the handler writes has a row", () => {
    expect(Object.keys(EVENT_ROWS).length).toBeGreaterThan(0);
    expect(withoutEffect(EVENT_ROWS)).toEqual([]);
  });

  it("R20: a new row of the handler fails until its kind has a map effect", () => {
    const rows = {
      ...EVENT_ROWS,
      made_up: () => [
        { kind: "made.up", scope: "conversation" as const, data: {} },
      ],
    };
    expect(withoutEffect(rows)).toEqual(["made.up"]);
    const effects = MAP_EFFECTS as Record<string, () => null>;
    effects["made.up"] = () => null;
    try {
      expect(withoutEffect(rows)).toEqual([]);
    } finally {
      delete effects["made.up"];
    }
  });

  it.each([
    ["conversation.created", { userIds: ["u1", "u2"] }, ["u1", "u2"]],
    ["member.joined", { userId: "u1" }, ["u1"]],
    ["members.added", { userIds: ["u2"] }, ["u2"]],
  ])("R9: %s gives the conversation", (type, data, people) => {
    expect(effect(row(type, data))).toEqual({
      action: "give",
      conversationId: "c1",
      people,
    });
  });

  it("R9: conversation.appeared gives its conversation to its own person", () => {
    expect(
      effect(
        row("conversation.appeared", { conversation: { id: "c9" } }, "u3"),
      ),
    ).toEqual({ action: "give", conversationId: "c9", people: ["u3"] });
  });

  it.each(["member.left", "member.removed"])(
    "R9: %s takes the conversation from the person",
    (type) => {
      expect(effect(row(type, { userId: "u1" }))).toEqual({
        action: "take",
        conversationId: "c1",
        people: ["u1"],
      });
    },
  );

  it("R9: conversation.left takes it from its own person", () => {
    expect(
      effect(row("conversation.left", { conversationId: "c7" }, "u4")),
    ).toEqual({ action: "take", conversationId: "c7", people: ["u4"] });
  });

  it.each([
    "conversation.updated",
    "conversation.archived",
    "conversation.restored",
    "settings.changed",
    "message.created",
  ])("R9: %s changes no map", (type) => {
    expect(effect(row(type, {}))).toBeNull();
  });
});
