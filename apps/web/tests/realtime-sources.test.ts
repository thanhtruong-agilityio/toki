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
    .filter((found) => {
      // The code inside `${...}` is not part of the string.
      const text = found[2]!.slice(1, -1).replace(/\$\{[^}]*\}/g, "");
      return !found[1] && /\s/.test(text);
    })
    .map((found) => found[2]!);
}

// R7 asks for the whole package.
const packageSrc = join(
  import.meta.dirname,
  "../../../packages/client-core/src",
);
const packageFiles = readdirSync(packageSrc, {
  recursive: true,
  encoding: "utf8",
})
  .filter(
    (name) => /\.ts$/.test(name) && !/(\.test|test-support)\.ts$/.test(name),
  )
  .map((name) => [name, readFileSync(join(packageSrc, name), "utf8")] as const);

describe("the sources of the connection", () => {
  it("R7: are read", () => {
    expect(files.map(([name]) => name).sort()).toEqual([
      "close-table.ts",
      "connection.ts",
      "delivery.ts",
      "types.ts",
    ]);
  });

  it("R7: the search reads the whole package", () => {
    const names = packageFiles.map(([name]) => name);
    expect(names).toContain("api/client.ts");
    expect(names).toContain("conversations/store.ts");
    expect(names).toContain("realtime/connection.ts");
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
    expect(
      packageFiles.filter(([, text]) => pattern.test(text)).map(([n]) => n),
    ).toEqual([]);
  });

  it("R21: hold no sentence", () => {
    expect(sentences('t("Offline now"); a("x") | b("y")')).toEqual([
      '"Offline now"',
    ]);
    expect(sentences('new Error("no socket here"); // "a b"')).toEqual([]);
    expect(sentences("`${a ? b : c}://host`")).toEqual([]);
    expect(files.flatMap(([, text]) => sentences(text))).toEqual([]);
  });
});

describe("the one wiring of the connection (TOKI-039 R20, R21)", () => {
  const src = join(import.meta.dirname, "../src");
  const app = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => [name, readFileSync(join(src, name), "utf8")] as const);
  const holding = (pattern: RegExp) =>
    app.flatMap(([name, text]) =>
      [...text.matchAll(new RegExp(pattern, "g"))].map(() => name),
    );

  it("R20: makes one connection, in realtime.ts", () => {
    expect("createConnection({").toMatch(/\bcreateConnection\(/);
    expect(holding(/\bcreateConnection\(/)).toEqual(["realtime.ts"]);
  });

  it("R20: subscribes to the live frames in no other file", () => {
    expect("connection.subscribeLive(f)").toMatch(/subscribeLive\(/);
    expect(
      holding(/subscribeLive\(/).filter((name) => name !== "realtime.ts"),
    ).toEqual([]);
  });

  it("R20: client.ts imports nothing from realtime.ts", () => {
    const imports = /from\s+["']\.\/realtime["']/;
    expect('import { connection } from "./realtime";').toMatch(imports);
    expect(app.find(([name]) => name === "client.ts")![1]).not.toMatch(imports);
  });

  // The first load has a size limit (TOKI-007 R7), so the wiring is loaded
  // beside it. A static import anywhere would put it back into the first load.
  it("R20: no file loads realtime.ts with the first load", () => {
    const imports = /from\s+["'][./]*\/realtime["']/;
    expect('import { bindRealtime } from "./realtime";').toMatch(imports);
    expect('import { connection } from "../realtime";').toMatch(imports);
    expect(app.filter(([, text]) => imports.test(text))).toEqual([]);
  });

  it("R20: main.tsx loads it once, binds it and reports a failure", () => {
    const main = app.find(([name]) => name === "main.tsx")![1];
    expect(holding(/import\(\s*["']\.\/realtime["']\s*\)/)).toEqual([
      "main.tsx",
    ]);
    const load = main.search(/import\(\s*["']\.\/realtime["']\s*\)/);
    expect(load).toBeLessThan(main.indexOf("createRoot(document"));
    const chain = main.slice(
      load,
      main.indexOf(";", main.indexOf(".catch(", load)),
    );
    expect(chain).toContain("bindRealtime()");
    expect(chain).toContain("console.error(error)");
  });

  it("R21: realtime.ts holds no sentence", () => {
    const text = app.find(([name]) => name === "realtime.ts")![1];
    expect(sentences(text)).toEqual([]);
  });
});
