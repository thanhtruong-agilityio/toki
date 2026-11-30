import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A stubbed run that signs a person in must also answer `/ws` (TOKI-039): the
// real server finds no session and closes with 4401, and the app then covers
// the page with 'Your session has ended'.
const e2e = join(import.meta.dirname, "..");
// The two folders that run against a real server.
const REAL = /^(real-server|sign-in-server)\//;
const files = readdirSync(e2e, { recursive: true, encoding: "utf8" })
  .filter(
    (name) =>
      name.endsWith(".ts") && !name.endsWith(".test.ts") && !REAL.test(name),
  )
  .map((name) => [name, readFileSync(join(e2e, name), "utf8")] as const);

// A route that answers the session, alone or with the whole API.
const SIGNS_IN = /auth\/session["'`]|\*\*\/api\/v1\/\*\*/;
const ANSWERS_SOCKET =
  /\b(stubSocket|stubBootstrap|stubSignedIn|stubAuth|stubWorld)\(/;

const missing = (among: readonly (readonly [string, string])[]) =>
  among
    .filter(([, text]) => SIGNS_IN.test(text) && !ANSWERS_SOCKET.test(text))
    .map(([name]) => name);

describe("the stubbed runs and the websocket", () => {
  it("finds a planted file that signs in and leaves the socket open", () => {
    const planted = [
      ["planted.spec.ts", 'await page.route("**/api/v1/auth/session", x);'],
      [
        "fine.spec.ts",
        'await page.route("**/api/v1/**", x); stubSocket(page);',
      ],
    ] as const;
    expect(missing(planted)).toEqual(["planted.spec.ts"]);
  });

  it("answers the socket wherever the session is stubbed", () => {
    expect(files.map(([name]) => name)).toContain("account-menu.spec.ts");
    expect(missing(files)).toEqual([]);
  });
});
