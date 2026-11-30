import { describe, expect, it } from "vitest";
import * as mod from "../../src/modules/auth/index.js";
import * as schema from "../../src/modules/auth/schema.js";

// The names other modules and the app may take from `auth`, extended by every
// later ticket in its own change. It checks that each name is exported and that
// no export is a table definition.
export const EXPORTED_NAMES = [
  "checkSession",
  "createSession",
  "endSessionOfRequest",
  "endSessionsOfUser",
  "getLastUsedAtByUser",
  "listInvalidSessionIds",
  "onSessionsEnded",
  "reportSessionsEnded",
];

describe("the public surface of the auth module (TOKI-038 R2)", () => {
  it.each(EXPORTED_NAMES)("R2: exports %s", (name) => {
    expect(typeof (mod as Record<string, unknown>)[name]).toBe("function");
  });

  it("R2: exports no table definition", () => {
    const tables = new Set<unknown>(Object.values(schema));
    expect(
      Object.entries(mod).filter(([, value]) => tables.has(value)),
    ).toEqual([]);
  });
});
