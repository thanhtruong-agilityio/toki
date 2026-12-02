// Writes, or checks, the expected results of the Intl cases under Node
// (TOKI-151, R7 to R9). Run it with `pnpm --filter @toki/mobile intl:expected`.
//
//   intl:expected            write src/dev/intl-expected.json
//   intl:expected --check    exit 0 when the committed file matches, 1 when not
//
// Exit codes: 0 done or matching, 1 differs (or the two zone runs differ, or a
// failure), 2 a wrong call. Written to standard error: every message.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runAllCases, sameResult, type CaseResult } from "../src/dev/run-cases";
import { INTL_CASES } from "../src/dev/intl-cases";

// The file the script writes, and `--check` reads. TOKI_INTL_EXPECTED_FILE
// points the script at another file; the test of this script uses it to check
// a file that has been changed by hand.
const EXPECTED_FILE = process.env["TOKI_INTL_EXPECTED_FILE"]
  ? path.resolve(process.env["TOKI_INTL_EXPECTED_FILE"])
  : path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../src/dev/intl-expected.json",
    );
const MARKER = "toki-intl-expected-file";
const ZONES = ["UTC", "Pacific/Auckland"];

function fail(code: number, message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

/** The results of one run in the machine zone `timeZone`. */
function runInZone(timeZone: string): Record<string, CaseResult> {
  const output = execFileSync(
    process.execPath,
    [...process.execArgv, fileURLToPath(import.meta.url), "--emit"],
    {
      env: { ...process.env, TZ: timeZone },
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  return JSON.parse(output) as Record<string, CaseResult>;
}

function nodeVersions() {
  const { node, icu, tz } = process.versions as Record<string, string>;
  return { node, icu, tz };
}

const args = process.argv.slice(2);

if (args.length === 1 && args[0] === "--emit") {
  // Child run: the results on standard output, nothing else.
  process.stdout.write(JSON.stringify(runAllCases()));
  process.exit(0);
}

const check = args.length === 1 && args[0] === "--check";
if (args.length > 0 && !check) {
  fail(2, "Usage: intl:expected [--check]");
}

// R9: the cases read no machine zone, so two machine zones give one result.
const [utc, auckland] = ZONES.map(runInZone) as [
  Record<string, CaseResult>,
  Record<string, CaseResult>,
];
const zoneDiffers = INTL_CASES.filter(
  (c) => !sameResult(utc[c.id] as CaseResult, auckland[c.id] as CaseResult),
).map((c) => c.id);
if (zoneDiffers.length > 0) {
  fail(
    1,
    `A case reads the machine zone (TZ=UTC and TZ=Pacific/Auckland differ):\n${zoneDiffers.join("\n")}`,
  );
}

const next = {
  marker: MARKER,
  node: nodeVersions(),
  ...utc,
};
const text = `${JSON.stringify(next, null, 2)}\n`;

if (!check) {
  writeFileSync(EXPECTED_FILE, text);
  process.stderr.write(
    `Wrote ${path.relative(process.cwd(), EXPECTED_FILE)}: ${INTL_CASES.length} cases.\n`,
  );
  process.exit(0);
}

let committed: Record<string, unknown>;
try {
  committed = JSON.parse(readFileSync(EXPECTED_FILE, "utf8")) as Record<
    string,
    unknown
  >;
} catch {
  fail(1, "src/dev/intl-expected.json is missing or is not JSON.");
}
const ids = new Set(INTL_CASES.map((c) => c.id));
const different = INTL_CASES.filter(
  (c) =>
    committed[c.id] === undefined ||
    !sameResult(committed[c.id] as CaseResult, utc[c.id] as CaseResult),
).map((c) => c.id);
const extra = Object.keys(committed).filter(
  (key) => key !== "marker" && key !== "node" && !ids.has(key),
);
if (committed["marker"] !== MARKER) different.push("marker");
if (different.length > 0 || extra.length > 0) {
  const lines = [
    "src/dev/intl-expected.json differs from the results under Node:",
    ...different,
    ...extra.map((id) => `${id} (not a case any more)`),
  ];
  const was = committed["node"] as Record<string, string> | undefined;
  const now = nodeVersions();
  if (
    !was ||
    was.node !== now.node ||
    was.icu !== now.icu ||
    was.tz !== now.tz
  ) {
    lines.push(
      `The Node data changed (file: ${JSON.stringify(was)}, now: ${JSON.stringify(now)}).`,
      "Regenerate the file with `pnpm --filter @toki/mobile intl:expected` and review its diff in the pull request; no code needs to change.",
    );
  }
  fail(1, lines.join("\n"));
}
process.stderr.write(
  `intl-expected.json matches: ${INTL_CASES.length} cases.\n`,
);
