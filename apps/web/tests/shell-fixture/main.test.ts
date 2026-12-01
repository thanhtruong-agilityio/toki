import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { appearanceFromAddress } from "../../scripts/shell-fixture/address";

// The folder this file sat in before the tests moved to tests/: its relative paths still start here.
const SRC_DIR = `${import.meta.dirname}/../../scripts/shell-fixture`;

// R32: the fixture's entry imports the four style sheets before every non-CSS
// import (TOKI-012 R29), the page links the fonts sheet, and it is a second
// entry that only the development server serves.
const dir = SRC_DIR;
const main = readFileSync(resolve(dir, "main.tsx"), "utf8");
const imports = [
  ...main.matchAll(/^import\s+(?:[^"']*from\s+)?["']([^"']+)["'];?$/gm),
].map((m) => m[1]!);

describe("the shell fixture entry (R32)", () => {
  test("imports tokens, base, app and utilities first, in this order", () => {
    expect(imports.slice(0, 4)).toEqual([
      "@toki/tokens/tokens.css",
      "@toki/ui-web/base.css",
      "../../src/app.css",
      "@toki/ui-web/utilities.css",
    ]);
    expect(imports.slice(4).some((source) => source.endsWith(".css"))).toBe(
      false,
    );
  });

  test("calls applyAppearance from the address and sets no storage", () => {
    expect(main).toContain("applyAppearance(appearanceFromAddress(params))");
    expect(main).not.toMatch(/localStorage|sessionStorage|indexedDB/);
  });

  test("reads the look and the scheme with calm and device as the defaults (TOKI-143 R11)", () => {
    const read = (search: string) =>
      appearanceFromAddress(new URLSearchParams(search));
    expect(read("")).toEqual({ look: "calm", scheme: "device" });
    expect(read("?look=classic&scheme=dark")).toEqual({
      look: "classic",
      scheme: "dark",
    });
    expect(read("?look=focus")).toEqual({ look: "focus", scheme: "device" });
    expect(read("?scheme=light")).toEqual({ look: "calm", scheme: "light" });
    expect(read("?look=loud&scheme=sepia")).toEqual({
      look: "calm",
      scheme: "device",
    });
  });

  test("the page loads the entry and links the fonts sheet only", () => {
    const html = readFileSync(resolve(dir, "../../shell-fixture.html"), "utf8");
    expect(html).toContain('src="/scripts/shell-fixture/main.tsx"');
    const sheets = html.match(/<link[^>]+rel="stylesheet"[^>]*>/g) ?? [];
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toContain('href="/assets/fonts/fonts.css"');
  });

  test("the fixture's made-up data holds the More rows (R32)", () => {
    const fixture = readFileSync(resolve(dir, "Fixture.tsx"), "utf8");
    expect(fixture).toMatch(/MORE_ROWS = \[[^\]]*"Preferences"[^\]]*\]/);
    expect(fixture).toContain('data-testid="more-rows"');
  });
});
