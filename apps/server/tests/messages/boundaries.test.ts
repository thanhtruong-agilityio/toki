import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { sourceFiles } from "../source-files.js";

// The messages module writes no event (TOKI-037 R10): it imports nothing of
// `realtime` and names none of its writers. The search is first shown to find a
// planted line.
const src = fileURLToPath(
  new URL("../../src/modules/messages", import.meta.url),
);
const files = sourceFiles(src, false).map(
  (path) => [relative(src, path), readFileSync(path, "utf8")] as const,
);

const pattern =
  /from\s+["'][^"']*realtime[^"']*["']|\bappendEvent\b|\brecordEvent\b/;
const offenders = (among: readonly (readonly [string, string])[]) =>
  among.filter(([, text]) => pattern.test(text)).map(([path]) => path);

describe("the messages module and the event log (R10)", () => {
  it("R10: reads the source of the module", () => {
    expect(files.map(([path]) => path)).toContain("send.ts");
  });

  it.each([
    'import { lockEventCounter } from "../realtime/index.js";',
    "await recordEvent(tx, input);",
    "await appendEvent(tx, input);",
  ])("R10: finds a planted line: %s", (line) => {
    expect(offenders([["planted.ts", line]])).toEqual(["planted.ts"]);
  });

  it("R10: no file imports realtime or calls a writer of events", () => {
    expect(offenders(files)).toEqual([]);
  });
});
