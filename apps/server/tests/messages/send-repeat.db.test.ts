import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import type { Change } from "../../src/modules/conversations/index.js";
import {
  jsonOf,
  person,
  type Person,
} from "../conversations/channel-helpers.js";
import { insertMessage } from "../test-rows.js";
import { makeChannel, makeDirect, post, stored } from "./helpers.js";

// The same id again (TOKI-037 R5).
let calls: Change[] = [];
let h: Harness;
let ana: Person;
let ben: Person;
beforeAll(async () => {
  h = await createHarness({
    changeHandlers: [
      async (_tx, change) => {
        calls.push(change);
      },
    ],
  });
  ana = await person(h, "repeat-ana");
  ben = await person(h, "repeat-ben");
});
afterAll(async () => {
  await h?.close();
});
beforeEach(() => {
  calls = [];
});

async function sent(members = [ana, ben], values = {}) {
  const channel = await makeChannel(h, members, values);
  const body = { id: uuidv7(), text: "First text" };
  const res = await post(h, ana, channel, body);
  expect(res.statusCode).toBe(201);
  calls = [];
  return { channel, body, first: jsonOf(res).message };
}

describe("a repeat stores nothing (R5)", () => {
  it("R5: answers 200 with the stored message and records nothing", async () => {
    const { channel, body, first } = await sent();
    h.clock.advance(1000);
    const res = await post(h, ana, channel, body);
    expect(res.statusCode).toBe(200);
    expect(jsonOf(res).message).toEqual(first);
    expect(await stored(h, channel)).toHaveLength(1);
    expect(calls).toEqual([]);
  });

  it("R5: does not compare the text", async () => {
    const { channel, body } = await sent();
    const res = await post(h, ana, channel, { ...body, text: "Other text" });
    expect(res.statusCode).toBe(200);
    expect(jsonOf(res).message.text).toBe("First text");
  });

  it("R5: gives the message as it stands after an edit", async () => {
    const { channel, body } = await sent();
    await h.sql`update messages set body = 'Edited', edited_at = ${new Date(h.clock.now())} where id = ${body.id}`;
    const res = await post(h, ana, channel, body);
    expect(res.statusCode).toBe(200);
    expect(jsonOf(res).message).toMatchObject({
      text: "Edited",
      editedAt: new Date(h.clock.now()).toISOString(),
    });
  });

  it("R5: refuses the id in another conversation, from another author and of a system line", async () => {
    const { channel, body } = await sent();
    const elsewhere = await makeChannel(h, [ana, ben]);
    const line = await insertMessage(h.sql, {
      id: uuidv7(),
      workspace_id: h.workspaceId,
      conversation_id: channel,
      author_id: ana.id,
      kind: "system",
      system_type: "member_joined",
      system_user_ids: [ana.id],
      body: "",
    });
    const answers = [
      await post(h, ana, elsewhere, body),
      await post(h, ben, channel, body),
      await post(h, ana, channel, { id: line, text: "x" }),
    ];
    for (const res of answers) {
      expect(res.statusCode).toBe(409);
      expect(jsonOf(res).error.code).toBe("message_id_in_use");
      expect(jsonOf(res).error).not.toHaveProperty("details");
      expect(jsonOf(res).error.message).toBe(jsonOf(answers[0]!).error.message);
    }
    expect(await stored(h, elsewhere)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("R5: answers a repeat after the channel was archived, and refuses a new id", async () => {
    const { channel, body } = await sent();
    await h.sql`update conversations set archived_at = ${new Date(h.clock.now())} where id = ${channel}`;
    expect((await post(h, ana, channel, body)).statusCode).toBe(200);
    const fresh = await post(h, ana, channel);
    expect(fresh.statusCode).toBe(409);
    expect(jsonOf(fresh).error.code).toBe("channel_archived");
  });

  it("R5: answers a repeat into a direct message whose other person was deactivated", async () => {
    const dee = await person(h, "repeat-dee");
    const id = await makeDirect(h, [ana, dee]);
    const body = { id: uuidv7(), text: "Before" };
    expect((await post(h, ana, id, body)).statusCode).toBe(201);
    await h.sql`update users set status = 'deactivated' where id = ${dee.id}`;
    expect((await post(h, ana, id, body)).statusCode).toBe(200);
  });

  it.each([
    ["public", false, 403],
    ["private", true, 404],
  ])(
    "R5: refuses a repeat by a person who left a %s channel",
    async (_name, isPrivate, status) => {
      const { channel, body } = await sent([ana, ben], {
        is_private: isPrivate,
      });
      await h.sql`delete from conversation_members where conversation_id = ${channel} and user_id = ${ana.id}`;
      expect((await post(h, ana, channel, body)).statusCode).toBe(status);
    },
  );
});
