// What the sources of the connection may not hold (TOKI-039 R7, R21), found by a
// search. Each search is first shown to find a planted line. The folder is in
// client-core, whose type check has no Node types, so the search lives here.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const folder = join(
  import.meta.dirname,
  "../../../packages/client-core/src/realtime",
);
const files = readdirSync(folder)
  .filter((name) => !name.endsWith(".test.ts") && name !== "test-support.ts")
  .map((name) => [name, readFileSync(join(folder, name), "utf8")] as const);

// The quoted strings that hold a space: a sentence. The message of an Error is
// shown by no screen. Each string is read whole, from its quote to the same one.
function sentences(text: string): string[] {
  const code = text.replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
  const strings = /(new Error\(\s*)?("(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)/g;
  return [...code.matchAll(strings)]
    .filter((found) => !found[1] && /\s/.test(found[2]!.slice(1, -1)))
    .map((found) => found[2]!);
}

describe("the sources of the connection", () => {
  it("R7: are read", () => {
    expect(files.map(([name]) => name).sort()).toEqual([
      "close-table.ts",
      "connection.ts",
      "delivery.ts",
      "types.ts",
    ]);
  });

  it.each([
    ["window", /\bwindow\b/],
    ["document", /\bdocument\b/],
    ["navigator", /\bnavigator\b/],
    ["location", /\blocation\b/],
    ["Date.now(", /Date\.now\(/],
    ["new Date(", /new Date\(/],
  ])("R7: never name %s", (word, pattern) => {
    expect(`const x = ${word});`).toMatch(pattern);
    expect(files.filter(([, text]) => pattern.test(text))).toEqual([]);
  });

  it("R21: hold no sentence", () => {
    expect(sentences('t("Offline now"); a("x") | b("y")')).toEqual([
      '"Offline now"',
    ]);
    expect(sentences('new Error("no socket here"); // "a b"')).toEqual([]);
    expect(files.flatMap(([, text]) => sentences(text))).toEqual([]);
  });
});
