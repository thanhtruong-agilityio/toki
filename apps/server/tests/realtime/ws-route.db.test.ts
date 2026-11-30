import { ErrorResponseSchema } from "@toki/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createHarness, type Harness } from "../auth/test-harness.js";
import { fakeMail } from "../fake-mail.js";

// The one route outside /api/v1 besides the health check (TOKI-038 R1, R6,
// R29).
let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h?.close();
});

describe("the route /ws", () => {
  it("R1: is the only path outside /api/v1 besides /healthz", () => {
    const top = h.app
      .printRoutes({ commonPrefix: false })
      .split("\n")
      .flatMap((line) => /^[├└]── (\S+)/.exec(line)?.[1] ?? []);
    expect(top).toContain("/ws");
    expect(
      top.filter(
        (path) =>
          !["/healthz", "/ws"].includes(path) && !path.startsWith("/api"),
      ),
    ).toEqual([]);
  });

  it("R1: another path outside /api/v1 is still refused", () => {
    const app = buildApp({
      config: h.config,
      db: h.db,
      mail: fakeMail().layer,
    });
    expect(() => app.get("/outside", async () => ({}))).toThrow(/\/api\/v1/);
  });

  it("R6: a plain GET answers 400 bad_request in the error format", async () => {
    const res = await h.call({ method: "GET", url: "/ws" });
    expect(res.statusCode).toBe(400);
    const body = ErrorResponseSchema.parse(JSON.parse(res.body));
    expect(body.error.code).toBe("bad_request");
  });

  it("R29: exists when the app has a database and a way to listen", () => {
    expect(h.app.gateway).toBeDefined();
    expect(h.app.hasRoute({ method: "GET", url: "/ws" })).toBe(true);
  });

  it.each([
    ["a database and no way to listen", true],
    ["neither", false],
  ])("R29: does not exist with %s", async (_label, withDb) => {
    const app = buildApp({
      config: h.config,
      mail: fakeMail().layer,
      ...(withDb ? { db: h.db } : {}),
    });
    await app.ready();
    expect(app.gateway).toBeUndefined();
    expect((await app.inject({ url: "/ws" })).statusCode).toBe(404);
    await app.close();
  });
});
