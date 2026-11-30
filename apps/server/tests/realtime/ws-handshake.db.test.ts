import { ErrorResponseSchema } from "@toki/shared";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { recordEvent } from "../../src/modules/realtime/index.js";
import { createHarness, ORIGIN, type Harness } from "../auth/test-harness.js";
import { DAY, bearer, makeSession } from "../auth/session-fixtures.js";
import { until } from "./gateway-harness.js";
import { listenOn, openClient, refusal, type Client } from "./ws-client.js";

// The handshake over a real port (TOKI-038 R1 to R5, R12).
let h: Harness;
let url: string;
const open: Client[] = [];
beforeAll(async () => {
  h = await createHarness();
  url = await listenOn(h);
});
afterAll(async () => {
  await h?.close();
});
afterEach(async () => {
  for (const client of open.splice(0)) client.close();
  await until(() => h.app.gateway!.registry.connections().length === 0);
});

let n = 0;
const user = (values: Record<string, unknown> = {}) =>
  h.addUser(`ws-${(n += 1)}@example.com`, values);
async function client(
  headers: Record<string, string> = {},
  address: string = url,
) {
  const made = await openClient(address, headers);
  open.push(made);
  return made;
}
const connections = () => h.app.gateway!.registry.connections();

describe("the session of a connection (R2)", () => {
  it("R2: accepts a cookie session from the cookie and a token session from the header", async () => {
    const id = await user();
    const cookie = await makeSession(h, id, { transport: "cookie" });
    const token = await makeSession(h, id, { transport: "token" });
    await (await client(h.withCookie(cookie.secret))).ready();
    await (await client(bearer(token.secret))).ready();
    expect(connections().map((c) => [c.accountId, c.sessionId])).toEqual([
      [id, cookie.id],
      [id, token.id],
    ]);
  });

  it("R2: refuses a secret that is sent the other way", async () => {
    const id = await user();
    const cookie = await makeSession(h, id, { transport: "cookie" });
    const token = await makeSession(h, id, { transport: "token" });
    for (const headers of [h.withCookie(token.secret), bearer(cookie.secret)]) {
      expect(await (await client(headers)).closed()).toEqual({
        code: 4401,
        reason: "unauthenticated",
      });
    }
  });

  it("R2: sets the time of last use like any request", async () => {
    const session = await makeSession(h, await user(), { idleMs: 5 * DAY });
    await (await client(bearer(session.secret))).ready();
    const [row] =
      await h.sql`select last_used_at from sessions where id = ${session.id}`;
    expect((row!.last_used_at as Date).getTime()).toBe(h.clock.now());
  });
});

describe("a request without a valid session (R3)", () => {
  const cases: [string, string, () => Promise<Record<string, string>>][] = [
    ["no session", "unauthenticated", async () => ({})],
    [
      "an unknown secret",
      "unauthenticated",
      async () => bearer("nothing-here"),
    ],
    [
      "an ended session",
      "session_ended",
      async () =>
        bearer(
          (await makeSession(h, await user(), { endedAs: "signed_out" }))
            .secret,
        ),
    ],
    [
      "an idle session",
      "session_ended",
      async () =>
        bearer(
          (await makeSession(h, await user(), { idleMs: 31 * DAY })).secret,
        ),
    ],
    [
      "a deactivated account",
      "account_deactivated",
      async () => {
        const id = await user();
        const session = await makeSession(h, id);
        await h.sql`update users set status = 'deactivated' where id = ${id}`;
        return bearer(session.secret);
      },
    ],
  ];
  it.each(cases)(
    "R3: %s closes with 4401 %s and no frame",
    async (_label, reason, headers) => {
      const refused = await client(await headers());
      expect(await refused.closed()).toEqual({ code: 4401, reason });
      expect(refused.frames).toEqual([]);
      expect(connections()).toEqual([]);
    },
  );
});

describe("the origin of a connection (R4)", () => {
  it("R4: refuses another origin before the upgrade", async () => {
    const session = await makeSession(h, await user(), { transport: "cookie" });
    for (const origin of ["https://evil.example", "null"]) {
      const answer = await refusal(url, {
        ...h.withCookie(session.secret),
        origin,
      });
      expect(answer.status).toBe(403);
      expect(
        ErrorResponseSchema.parse(JSON.parse(answer.body)).error.code,
      ).toBe("origin_not_allowed");
    }
    expect(connections()).toEqual([]);
  });

  it("R4: accepts the origin of the app and a request with none", async () => {
    const session = await makeSession(h, await user(), { transport: "cookie" });
    const headers = h.withCookie(session.secret);
    await (await client({ ...headers, origin: ORIGIN })).ready();
    await (await client(headers)).ready();
  });
});

describe("what the log holds (R5)", () => {
  it("R5: reads no query string for the session", async () => {
    const session = await makeSession(h, await user());
    const refused = await client({}, `${url}?token=${session.secret}`);
    expect(await refused.closed()).toEqual({
      code: 4401,
      reason: "unauthenticated",
    });
  });

  it("R5: no secret, query or address, and one line to open and one to close", async () => {
    const id = await h.addUser("quiet@example.com");
    const session = await makeSession(h, id);
    const before = h.logText().length;
    const connected = await client(
      bearer(session.secret),
      `${url}?note=query-words`,
    );
    await connected.ready();
    const [connection] = connections();
    connected.socket.close(1000, "client-words");
    await until(() => connections().length === 0);
    const text = h.logText().slice(before);
    for (const secret of [
      session.secret,
      "query-words",
      "client-words",
      "quiet@example.com",
    ]) {
      expect(h.logText()).not.toContain(secret);
    }
    const lines = text
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((line) => line.connectionId === connection!.id);
    expect(lines.map((line) => line.msg)).toEqual([
      "connection opened",
      "connection closed",
    ]);
    expect(lines[1]).toMatchObject({ code: 1000, reason: "", level: 30 });
    expect(lines[1]!.durationMs).toBe(0);
  });
});

describe("what a client receives (R12)", () => {
  it("R12: an event of a change, and a kind it does not know, and stays open", async () => {
    const id = await user();
    const session = await makeSession(h, id);
    const connected = await client(bearer(session.secret));
    const start = await connected.ready();
    await h.db.transaction((tx) =>
      recordEvent(tx, {
        workspaceId: h.workspaceId,
        scope: "user",
        userId: id,
        type: "later.kind",
        payload: { anything: 1 },
        at: new Date(h.clock.now()),
      }),
    );
    await until(() => connected.events().length === 1);
    expect(connected.events()[0]).toMatchObject({
      number: start + 1,
      kind: "later.kind",
      conversationId: null,
      data: { anything: 1 },
    });
    expect(connected.end()).toBeNull();
  });
});
