import { canPostInConversation, canReadConversation } from "@toki/shared";
import { uuidv7 } from "uuidv7";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../auth/test-harness.js";
import {
  jsonOf,
  person,
  send,
  type Person,
} from "../conversations/channel-helpers.js";
import {
  makeChannel,
  makeDirect,
  messagesUrl,
  post,
  stored,
} from "./helpers.js";

// Who may send (TOKI-037 R1, R2, R6, R7).
let refuseWith: { read?: string; post?: string } = {};
let h: Harness;
let ana: Person;
let ben: Person;
let cai: Person;
let admin: Person;
let rooms: Record<"public" | "private" | "dm" | "group", string>;

beforeAll(async () => {
  h = await createHarness({
    messageDeps: {
      canReadConversation: (actor, conv) =>
        refuseWith.read
          ? { allowed: false, reason: refuseWith.read as "fact_missing" }
          : canReadConversation(actor, conv),
      canPostInConversation: (actor, conv) =>
        refuseWith.post
          ? { allowed: false, reason: refuseWith.post as "fact_missing" }
          : canPostInConversation(actor, conv),
    },
  });
  ana = await person(h, "access-ana");
  ben = await person(h, "access-ben");
  cai = await person(h, "access-cai");
  admin = await person(h, "access-admin", "admin");
  rooms = {
    public: await makeChannel(h, [ana, ben]),
    private: await makeChannel(h, [ana, ben], { is_private: true }),
    dm: await makeDirect(h, [ana, ben]),
    group: await makeDirect(h, [ana, ben, cai]),
  };
});
afterAll(async () => {
  await h?.close();
});
afterEach(() => {
  refuseWith = {};
});

const kinds = ["public", "private", "dm", "group"] as const;

async function refused(
  who: Person,
  conversationId: string,
  status: number,
  code: string,
) {
  const before = await stored(h, conversationId);
  const res = await post(h, who, conversationId);
  expect(res.statusCode).toBe(status);
  expect(jsonOf(res).error.code).toBe(code);
  // The details of a 500 are the shared handler's: the id of the request.
  if (status !== 500) expect(jsonOf(res).error).not.toHaveProperty("details");
  expect(await stored(h, conversationId)).toEqual(before);
}

describe("members send (R6)", () => {
  it.each(kinds)("R6: a member of a %s conversation sends", async (kind) => {
    expect((await post(h, ben, rooms[kind])).statusCode).toBe(201);
  });
});

describe("everyone else is refused (R1, R2, R6)", () => {
  it("R2: a person who has not joined a public channel gets 403, then sends after joining", async () => {
    const id = await makeChannel(h, [ana]);
    await refused(cai, id, 403, "forbidden");
    await send(h, cai, "POST", `/api/v1/channels/${id}/join`);
    expect((await post(h, cai, id)).statusCode).toBe(201);
  });

  it.each(["private", "dm"] as const)(
    "R1: a person outside a %s conversation gets 404, an Admin too",
    async (kind) => {
      await refused(cai, rooms[kind], 404, "not_found");
      await refused(admin, rooms[kind], 404, "not_found");
    },
  );

  it("R1: a person outside a group gets 404", async () => {
    await refused(admin, rooms.group, 404, "not_found");
  });

  it("R1: an unknown conversation answers the same 404", async () => {
    const unknown = await post(h, ana, uuidv7());
    const hidden = await post(h, cai, rooms.private);
    expect(unknown.statusCode).toBe(404);
    expect(jsonOf(unknown).error.code).toBe(jsonOf(hidden).error.code);
    expect(jsonOf(unknown).error.message).toBe(jsonOf(hidden).error.message);
  });

  it("R1: a request without a session is 401 and reads no conversation", async () => {
    const before = h.statements.length;
    const res = await h.call({
      method: "POST",
      url: messagesUrl(rooms.public),
      payload: { id: uuidv7(), text: "Test message" },
    });
    expect(res.statusCode).toBe(401);
    expect(
      h.statements.slice(before).filter((q) => /"conversations"/.test(q)),
    ).toEqual([]);
  });

  it.each([
    ["a Member", () => ana],
    ["an Admin", () => admin],
  ])("R6: %s gets 409 in an archived channel", async (_name, who) => {
    const id = await makeChannel(h, [ana, admin], {
      archived_at: new Date("2026-01-02T00:00:00Z"),
    });
    await refused(who(), id, 409, "channel_archived");
  });

  it.each(["fact_missing", "unknown_role"])(
    "R2: %s of a permission function is 500 and logged as an error",
    async (reason) => {
      for (const which of ["read", "post"] as const) {
        refuseWith = { [which]: reason };
        const mark = h.logText().length;
        await refused(ana, rooms.public, 500, "internal_error");
        expect(h.logText().slice(mark)).toContain('"level":50');
      }
    },
  );
});

describe("a direct message with a deactivated person (R7)", () => {
  async function setStatus(who: Person, status: string) {
    await h.sql`update users set status = ${status} where id = ${who.id}`;
  }

  it("R7: refuses a send and sends again after the person is active", async () => {
    const dee = await person(h, "access-dee");
    const id = await makeDirect(h, [ana, dee]);
    await setStatus(dee, "deactivated");
    await refused(ana, id, 409, "conversation_read_only");
    await setStatus(dee, "active");
    expect((await post(h, ana, id)).statusCode).toBe(201);
  });

  it("R7: a group with a deactivated person stays writable", async () => {
    const eli = await person(h, "access-eli");
    const id = await makeDirect(h, [ana, ben, eli]);
    await setStatus(eli, "deactivated");
    expect((await post(h, ana, id)).statusCode).toBe(201);
  });
});
