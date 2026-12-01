// Test of scripts/intl-expected.ts (TOKI-151, R7 to R9): the committed expected
// file matches what the cases give under Node, `--check` exits 1 and names the
// case when the file differs, says when the Node data changed, and a wrong call
// exits 2. Run by `pnpm test`, so a stale expected file fails there.
//
//   node --test apps/mobile/scripts/intl-expected.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

const mobile = path.resolve(import.meta.dirname, "..");
const committed = path.join(mobile, "src/dev/intl-expected.json");
const scratch = mkdtempSync(path.join(tmpdir(), "intl-expected-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

function run(args, env = {}) {
  const result = spawnSync(
    "pnpm",
    ["exec", "tsx", "scripts/intl-expected.ts", ...args],
    {
      cwd: mobile,
      env: { ...process.env, ...env },
      encoding: "utf8",
    },
  );
  return { code: result.status, text: `${result.stdout}${result.stderr}` };
}

function copyWith(change) {
  const file = path.join(
    scratch,
    `expected-${Math.random().toString(36).slice(2)}.json`,
  );
  const json = JSON.parse(readFileSync(committed, "utf8"));
  change(json);
  writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
  return file;
}

const firstCase = () =>
  Object.keys(JSON.parse(readFileSync(committed, "utf8"))).find((k) =>
    k.startsWith("toki-intl-case"),
  );

test("the committed expected file matches the results under Node (R8)", () => {
  const { code, text } = run(["--check"]);
  assert.equal(code, 0, text);
});

test("--check exits 1 and names a case whose expected value was changed (R8)", () => {
  const id = firstCase();
  const file = copyWith((json) => {
    json[id] = { value: "changed by hand" };
  });
  const { code, text } = run(["--check"], { TOKI_INTL_EXPECTED_FILE: file });
  assert.equal(code, 1);
  assert.ok(text.includes(id), text);
});

test("--check names a case that is missing from the file (R8)", () => {
  const id = firstCase();
  const file = copyWith((json) => {
    delete json[id];
  });
  const { code, text } = run(["--check"], { TOKI_INTL_EXPECTED_FILE: file });
  assert.equal(code, 1);
  assert.ok(text.includes(id), text);
});

test("--check says that the Node data changed when the versions differ (R8)", () => {
  const id = firstCase();
  const file = copyWith((json) => {
    json[id] = { value: "changed by hand" };
    json.node = { node: "0.0.0", icu: "0.0", tz: "1999a" };
  });
  const { code, text } = run(["--check"], { TOKI_INTL_EXPECTED_FILE: file });
  assert.equal(code, 1);
  assert.ok(/Node data changed/.test(text), text);
});

test("a call with an unknown option exits 2 and writes nothing (R8)", () => {
  const file = path.join(scratch, "never-written.json");
  const { code, text } = run(["--bogus"], { TOKI_INTL_EXPECTED_FILE: file });
  assert.equal(code, 2);
  assert.ok(/Usage/.test(text), text);
  assert.throws(() => readFileSync(file));
});
