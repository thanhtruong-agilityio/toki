import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bearer, makeSession } from "../auth/session-fixtures.js";
import { createHarness, ORIGIN, type Harness } from "../auth/test-harness.js";
import { person } from "../conversations/channel-helpers.js";
import { makeChannel, post } from "../messages/helpers.js";
import { until } from "./gateway-harness.js";
import { listenOn, openClient, refusal } from "./ws-client.js";

// What the log of a whole run holds (TOKI-038 R5).
let h: Harness;
let url: string;
beforeAll(async () => {
  h = await createHarness();
  url = await listenOn(h);
});
afterAll(async () => {
  await h?.close();
});

describe("the log of connections (R5)", () => {
  it("R5: holds no cookie, token, query, address or text of a message, and one open and one close line each", async () => {
    const lan = await person(h, "safety-lan");
    const token = await makeSession(h, lan.id);
    const cookie = lan.headers.cookie.split("=")[1]!;
    const room = await makeChannel(h, [lan]);
    const withToken = await openClient(
      `${url}?q=query-words`,
      bearer(token.secret),
    );
    const withCookie = await openClient(url, {
      ...lan.headers,
      origin: ORIGIN,
    });
    await withToken.ready();
    await withCookie.ready();
    await refusal(`${url}?q=other-query`, {
      ...lan.headers,
      origin: "https://evil.example",
    });
    expect(
      (
        await post(h, lan, room, {
          id: "0190f6a0-0000-7000-8000-0000000000c1",
          text: "message-words",
        })
      ).statusCode,
    ).toBe(201);
    await until(() => withToken.events().length === 1);
    const ids = h.app.gateway!.registry.connections().map((c) => c.id);
    withToken.socket.send("frame-words");
    await withToken.closed();
    withCookie.close();
    await until(() => h.app.gateway!.registry.connections().length === 0);
    const text = h.logText();
    for (const secret of [
      token.secret,
      cookie,
      "query-words",
      "other-query",
      "safety-lan@example.com",
      "message-words",
      "frame-words",
    ]) {
      expect(text).not.toContain(secret);
    }
    const lines = text
      .split("\n")
      .filter(Boolean)
      .map(
        (line) => JSON.parse(line) as { msg: string; connectionId?: string },
      );
    expect(ids).toHaveLength(2);
    for (const id of ids) {
      expect(
        lines.filter((l) => l.connectionId === id).map((l) => l.msg),
      ).toEqual(["connection opened", "connection closed"]);
    }
  });
});
