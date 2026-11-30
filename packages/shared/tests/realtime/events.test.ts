import { describe, expect, it } from "vitest";
import {
  EVENT_DATA_SCHEMAS,
  PERSON_UPDATED_KIND,
  personUpdatedSchema,
  type EventKind,
} from "../../src/index.js";

const id = (n: number) => `0000000${n}-0000-7000-8000-000000000000`;
const time = "2026-11-30T01:02:03.004Z";

const channel = {
  id: id(1),
  kind: "channel",
  name: "design",
  topic: null,
  isPrivate: false,
  isGeneral: false,
  memberIds: null,
};
const direct = {
  id: id(2),
  kind: "dm",
  name: null,
  topic: null,
  isPrivate: true,
  isGeneral: false,
  memberIds: [id(3), id(4)],
  lastMessageAt: null,
};
const own = { notificationLevel: "all", isMuted: false, isStarred: true };

const SAMPLES: Record<EventKind, object> = {
  "conversation.created": { conversation: channel, userIds: [id(3)] },
  "member.joined": { userId: id(3), conversation: channel },
  "members.added": { userIds: [id(3)], addedBy: id(4), conversation: direct },
  "member.left": { userId: id(3) },
  "member.removed": { userId: id(3), removedBy: id(4) },
  "conversation.left": { conversationId: id(1), reason: "left" },
  "conversation.updated": { topic: null },
  "conversation.archived": {},
  "conversation.restored": { conversation: channel },
  "settings.changed": { conversationId: id(1), ...own },
  "message.created": {
    message: {
      id: id(5),
      conversationId: id(1),
      kind: "user",
      authorId: id(3),
      parentId: null,
      text: "hello",
      system: null,
      createdAt: time,
      editedAt: null,
      deletedAt: null,
    },
  },
  "conversation.appeared": { conversation: { ...direct, ...own } },
};

describe("the event kinds (R12, R20)", () => {
  it("R12: the registry holds the twelve kinds of this ticket", () => {
    expect(Object.keys(EVENT_DATA_SCHEMAS).sort()).toEqual(
      Object.keys(SAMPLES).sort(),
    );
    expect(Object.keys(EVENT_DATA_SCHEMAS)).toHaveLength(12);
  });

  it.each(Object.entries(SAMPLES))(
    "R20: %s parses its data and refuses another key",
    (kind, data) => {
      const schema = EVENT_DATA_SCHEMAS[kind as EventKind];
      expect(schema.parse(data)).toEqual(data);
      expect(schema.safeParse({ ...data, extra: 1 }).success).toBe(false);
    },
  );

  it("R20: the conversation of an event holds no setting of a person", () => {
    const schema = EVENT_DATA_SCHEMAS["conversation.restored"];
    expect(
      schema.safeParse({ conversation: { ...channel, ...own } }).success,
    ).toBe(false);
  });

  it("R17: names the live notice of a changed person", () => {
    expect(PERSON_UPDATED_KIND).toBe("person.updated");
    const data = { userId: id(3), role: "admin", status: "active" };
    expect(personUpdatedSchema.parse(data)).toEqual(data);
  });
});
