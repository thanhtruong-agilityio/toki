#!/usr/bin/env bash
# Checks behind docs/acceptance/design-system.md. No model. Usage (from the repository root):
#   C=<commit of main> bash docs/acceptance/design-system.checks.sh <P1|P1M|U1|U1M|C1|C1M|D1|D1M|R KEY ID...>
#   P1  SC1, machine part: the ticket's browser test of the preview page (e2e/component-preview.spec.ts) run with
#       Chromium and Playwright in a temporary worktree of C: tests passed, failed and skipped (a skipped test is
#       not a pass).
#   P1M the same run with the title of apps/web/preview.html changed in the temporary worktree: at least one test
#       must fail (the pair of P1).
#   U1  SC2, the Undo pattern: the Vitest files of the pattern in apps/web (tests/patterns) and one probe written
#       into the temporary worktree: `useUndo().run` on a pinMessage example shows the toast with an Undo button and
#       the Undo button calls `undo` once. Prints the tests passed, failed, skipped and the probe passed, failed.
#   C1  SC3, the confirmation pattern: the Vitest files of ConfirmDialog (ui-web) and of the patterns (apps/web) and
#       one probe: ConfirmAction names its target, focuses Cancel, calls onConfirm once on Delete and not on Cancel,
#       and hasFormContent tells an empty form from a filled one.
#   D1  SC4, the date rules: the Vitest files of packages/shared/tests/datetime and one probe of formatTime,
#       formatCountdown and validateDateTime on one example each.
#   U1M, C1M, D1M  the same run with one change in the pattern (the temporary worktree only): at least one test or
#       probe must fail.
#   R   re-runs rows of a QA record at C: `V=C bash docs/qa/<KEY>.checks.sh <ID...>`; the lines go in the evidence
#       file and say whether a QA requirement still holds at C.
# One line for each check: counts and words; no secret and no tool output. Everything runs in ONE temporary folder
# (BASE, exported as TMPDIR); the last line shows that no worktree, process or folder is left and that the
# repository is unchanged. It reads no `.env`, creates none, and writes nothing to GitHub. The browser is the
# Chromium that Playwright has cached; the Playwright config of C fixes the ports 5173 and 3000 and the script
# never stops a process that holds them (Blocked).
set -uo pipefail
C="${C:-}"
[ -n "$C" ] || { echo "C=<commit> is required" >&2; exit 2; }
CH=$(git rev-parse --verify -q "$C^{commit}") || { echo "unknown commit $C" >&2; exit 2; }
BASE=$(mktemp -d); export TMPDIR="$BASE"
BASENAME=$(basename "$BASE")
before_wt=$(git worktree list | wc -l | tr -d ' ')
before_status=$(git status --porcelain | shasum | cut -d' ' -f1)
WT=""; PIDS=""
kill_tree() { local c; for c in $(pgrep -P "$1" 2>/dev/null); do kill_tree "$c"; done; kill "$1" >/dev/null 2>&1; wait "$1" 2>/dev/null; }
sweep() { pkill -f "$BASENAME" >/dev/null 2>&1; sleep 0.3; pkill -9 -f "$BASENAME" >/dev/null 2>&1; }
cleanup() {
  local p alive=0 folder=removed w s
  for p in $PIDS; do kill_tree "$p"; done
  sweep
  [ -n "$WT" ] && git worktree remove --force "$WT" >/dev/null 2>&1
  rm -rf "$BASE"; git worktree prune >/dev/null 2>&1
  [ -d "$BASE" ] && folder=left
  alive=$(pgrep -f "$BASENAME" 2>/dev/null | wc -l | tr -d ' ')
  w=$(git worktree list | wc -l | tr -d ' '); s=$(git status --porcelain | shasum | cut -d' ' -f1)
  echo "CLEAN worktrees $([ "$w" = "$before_wt" ] && echo same || echo changed) status $([ "$s" = "$before_status" ] && echo same || echo changed) processes $alive temporary-folder $folder"
}
trap cleanup EXIT

N22=""; NEED22=0
if ! node --version 2>/dev/null | grep -q '^v22\.'; then
  N22=$(ls -d "$HOME"/.nvm/versions/node/v22*/bin 2>/dev/null | tail -1); [ -n "$N22" ] || NEED22=1
fi
NODEPATH="${N22:+$N22:}$PATH"
nodebin() { PATH="$NODEPATH" node "$@"; }
pnenv() { local envs=(); while [ "$1" != "--" ]; do envs+=("$1"); shift; done; shift; ( cd "$WT" && env -i PATH="$NODEPATH" HOME="$HOME" TMPDIR="$BASE" ${envs[@]+"${envs[@]}"} corepack pnpm "$@" ); }
INSTALL_RC=""
ensure() {
  [ "$NEED22" = 1 ] && return 1
  if [ -z "$WT" ]; then
    mkdir -p "$BASE/wt0"; git worktree add --detach "$BASE/wt0/wt" "$CH" >/dev/null 2>&1 || return 1
    WT="$BASE/wt0/wt"
  fi
  if [ -z "$INSTALL_RC" ]; then pnenv -- install --frozen-lockfile >/dev/null 2>&1; INSTALL_RC=$?; fi
  [ "$INSTALL_RC" = 0 ]
}
need() { ensure && return 0; echo "$1 needs Node 22 and an installed worktree of ${CH:0:7} (Blocked)"; return 1; }
reset_wt() { ( cd "$WT" && git checkout -q -- . && git clean -fdq ); }
# mut <file> <perl expression>: changes a file of the worktree; true when it changed
mut() { perl -0pi -e "$2" "$WT/$1"; ( cd "$WT" && ! git diff --quiet -- "$1" ); }
portbusy() { python3 -c 'import socket,sys; s = socket.socket(); s.settimeout(1); r = s.connect_ex(("127.0.0.1", int(sys.argv[1]))); print("busy" if r == 0 else "free")' "$1"; }
put() { mkdir -p "$(dirname "$WT/$1")"; cat > "$WT/$1"; }

SUM="$BASE/sum.mjs"
cat > "$SUM" <<'JS'
// node sum.mjs pw|vt <report.json> [title regex]: prints "passed failed skipped" of the tests that match.
import fs from "node:fs";
const [, , kind, file, re] = process.argv;
const R = new RegExp(re || ".");
let p = 0, f = 0, s = 0;
const data = JSON.parse(fs.readFileSync(file, "utf8"));
if (kind === "pw") {
  const walk = (suite, path) => {
    const here = suite.file && suite.title === suite.file ? path : path.concat(suite.title);
    for (const spec of suite.specs || []) {
      if (!R.test(here.concat(spec.title).join(" > "))) continue;
      for (const t of spec.tests || []) {
        const last = t.results.length ? t.results[t.results.length - 1].status : "none";
        if (t.status === "expected" && last === "passed") p++;
        else if (t.status === "skipped") s++;
        else f++;
      }
    }
    for (const c of suite.suites || []) walk(c, here);
  };
  for (const top of data.suites || []) walk(top, []);
} else {
  for (const tr of data.testResults || []) {
    for (const t of tr.assertionResults || []) {
      if (!R.test((t.ancestorTitles || []).concat(t.title).join(" > "))) continue;
      if (t.status === "passed") p++; else if (t.status === "failed") f++; else s++;
    }
  }
}
console.log(`${p} ${f} ${s}`);
JS
sumpw() { nodebin "$SUM" pw "$BASE/pw-$1.json" "${2:-}"; }
sumvt() { nodebin "$SUM" vt "$BASE/vt-$1.json" "${2:-}"; }

# ---- the probes (written into the temporary worktree; the repository is not changed) -------------------------
probe_undo() { put apps/web/tests/patterns/zz-probe-undo.test.tsx <<'TS'
// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Providers } from "../support/providers";
import { setConnectionCheck } from "../../src/patterns/online";
import { useUndo } from "../../src/patterns/useUndo";

let run!: ReturnType<typeof useUndo>["run"];
function Harness() { run = useUndo().run; return null; }
afterEach(() => setConnectionCheck(null));

describe("PROBE undo", () => {
  it("PROBE undo: the toast shows Undo and Undo calls undo once", async () => {
    setConnectionCheck(() => true);
    render(<Providers><Harness /></Providers>);
    const perform = vi.fn();
    const undo = vi.fn();
    let outcome: string | undefined;
    await act(async () => { outcome = await run({ action: "pinMessage", text: "Pinned to conversation", perform, undo }); });
    expect(outcome).toBe("done");
    expect(perform).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Pinned to conversation")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Undo" })); });
    expect(undo).toHaveBeenCalledTimes(1);
  });
});
TS
}
probe_confirm() { put apps/web/tests/patterns/zz-probe-confirm.test.tsx <<'TS'
// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Providers } from "../support/providers";
import { ConfirmAction } from "../../src/patterns/ConfirmAction";
import { hasFormContent } from "../../src/patterns/formContent";
import { setConnectionCheck } from "../../src/patterns/online";

afterEach(() => setConnectionCheck(null));
function show() {
  setConnectionCheck(() => true);
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(<Providers><ConfirmAction action="deleteOwnMessage" open title="Delete this message?" description="It will be removed." target="Lan's message" confirmLabel="Delete" onConfirm={onConfirm} onCancel={onCancel} /></Providers>);
  return { onConfirm, onCancel };
}
describe("PROBE confirm", () => {
  it("PROBE confirm: the target is named and Cancel has the focus", () => {
    show();
    expect(screen.getByText("Lan's message")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });
  it("PROBE confirm: Delete calls onConfirm once and Cancel does not", () => {
    const a = show();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(a.onConfirm).not.toHaveBeenCalled();
    expect(a.onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(a.onConfirm).toHaveBeenCalledTimes(1);
  });
  it("PROBE confirm: an empty form is told from a filled one", () => {
    expect(hasFormContent({ a: "  ", b: [] })).toBe(false);
    expect(hasFormContent({ a: " x " })).toBe(true);
  });
});
TS
}
probe_date() { put packages/shared/tests/datetime/zz-probe-date.test.ts <<'TS'
import { describe, expect, it } from "vitest";
import { formatCountdown, formatTime, validateDateTime } from "../../src/index.js";

const HCM = "Asia/Ho_Chi_Minh";
const now = Date.UTC(2026, 10, 10, 5, 0); // Tue 10 Nov 2026, 12:00 in Ho Chi Minh
const env = { now, timeZone: HCM };
describe("PROBE date", () => {
  it("PROBE date: the time and the countdown are written as the rules say", () => {
    expect(formatTime(now, HCM)).toBe("12:00");
    expect(formatCountdown(65_000)).toBe("01:05");
  });
  it("PROBE date: a future time is ok, a past one is past, a made-up day is invalid", () => {
    expect(validateDateTime({ date: "2026-11-11", time: "09:00" }, env)).toEqual({ ok: true, at: Date.UTC(2026, 10, 11, 2, 0) });
    expect(validateDateTime({ date: "2026-11-10", time: "11:00" }, env)).toEqual({ ok: false, reason: "past" });
    expect(validateDateTime({ date: "2026-02-30", time: "09:00" }, env)).toEqual({ ok: false, reason: "invalid", field: "date" });
  });
});
TS
}

vt_run() { # <name> <package folder> <files...>
  local name="$1" pkg="$2"; shift 2
  rm -f "$BASE/vt-$name.json"
  pnenv -- --filter "./$pkg" exec vitest run "$@" --reporter=json --outputFile="$BASE/vt-$name.json" > "$BASE/vt-$name.out" 2>&1
  [ -s "$BASE/vt-$name.json" ]
}

# ---- SC1: the preview page ------------------------------------------------------------------------------------
E2E="e2e/component-preview.spec.ts"
pw_run() { # <name>
  rm -f "$BASE/pw-$1.json"
  pnenv PLAYWRIGHT_JSON_OUTPUT_NAME="$BASE/pw-$1.json" -- exec playwright test "$E2E" --reporter=json > "$BASE/pw-$1.out" 2>&1
  [ -s "$BASE/pw-$1.json" ]
}
pw_ports() { local p; for p in 5173 3000; do [ "$(portbusy "$p")" = busy ] && { echo "$1 port $p is busy and the script never stops another process (Blocked)"; return 1; }; done; return 0; }
p1() {
  need P1 || return; pw_ports P1 || return
  pw_run full || { echo "P1 the browser test wrote no report (Blocked)"; return; }
  echo "P1 $(sumpw full)"
}
p1m() {
  need P1M || return; pw_ports P1M || return
  git -C "$WT" cat-file -e "HEAD:apps/web/preview.html" 2>/dev/null || { echo "P1M no apps/web/preview.html (Blocked)"; return; }
  mut apps/web/preview.html 's/<title>Toki component preview<\/title>/<title>Changed<\/title>/' || { echo "P1M the change did not apply (Blocked)"; return; }
  pw_run mut || { reset_wt; echo "P1M the browser test wrote no report (Blocked)"; return; }
  reset_wt
  echo "P1M $(sumpw mut)"
}

# ---- SC2, SC3, SC4: the patterns --------------------------------------------------------------------------------
u1_run() { # <name>
  probe_undo
  vt_run "$1" apps/web tests/patterns/useUndo.test.tsx tests/patterns/actions.test.ts tests/patterns/zz-probe-undo.test.tsx
}
c1_run() {
  probe_confirm
  vt_run "$1-w" apps/web tests/patterns/ConfirmAction.test.tsx tests/patterns/formContent.test.ts tests/patterns/useFormGuard.test.tsx tests/patterns/zz-probe-confirm.test.tsx || return 1
  vt_run "$1-u" packages/ui-web tests/components/ConfirmDialog/ConfirmDialog.test.tsx
}
d1_run() {
  probe_date
  vt_run "$1" packages/shared tests/datetime
}
u1() { need U1 || return; u1_run u1 || { echo "U1 the Vitest run wrote no report (Blocked)"; return; }; echo "U1 tests $(sumvt u1 '^(?!.*PROBE)') probe $(sumvt u1 'PROBE' | awk '{print $1, $2}')"; }
u1m() {
  need U1M || return
  mut apps/web/src/patterns/actions.ts 's/(pinMessage: \{ pattern: )"undo"/$1"none"/' || { echo "U1M the change did not apply (Blocked)"; return; }
  u1_run u1m || { reset_wt; echo "U1M the Vitest run wrote no report (Blocked)"; return; }
  reset_wt
  echo "U1M tests $(sumvt u1m '^(?!.*PROBE)' | awk '{print $2}') failed probe $(sumvt u1m 'PROBE' | awk '{print $2}') failed"
}
c1() {
  need C1 || return
  c1_run c1 || { echo "C1 the Vitest run wrote no report (Blocked)"; return; }
  local wt wp ut; wt=$(sumvt c1-w '^(?!.*PROBE)'); wp=$(sumvt c1-w 'PROBE' | awk '{print $1, $2}'); ut=$(sumvt c1-u)
  echo "C1 patterns $wt ConfirmDialog $ut probe $wp"
}
c1m() {
  need C1M || return
  mut apps/web/src/patterns/ConfirmAction.tsx 's/if \(ensureOnline\(\)\) onConfirm\(\);/if (ensureOnline()) { void onConfirm; }/' || { echo "C1M the change did not apply (Blocked)"; return; }
  c1_run c1m || { reset_wt; echo "C1M the Vitest run wrote no report (Blocked)"; return; }
  reset_wt
  echo "C1M patterns $(sumvt c1m-w '^(?!.*PROBE)' | awk '{print $2}') failed probe $(sumvt c1m-w 'PROBE' | awk '{print $2}') failed"
}
d1() { need D1 || return; d1_run d1 || { echo "D1 the Vitest run wrote no report (Blocked)"; return; }; echo "D1 tests $(sumvt d1 '^(?!.*PROBE)') probe $(sumvt d1 'PROBE' | awk '{print $1, $2}')"; }
d1m() {
  need D1M || return
  mut packages/shared/src/datetime/validate.ts 's/return resolved.at <= env.now/return resolved.at <= env.now - 1e9/' || { echo "D1M the change did not apply (Blocked)"; return; }
  d1_run d1m || { reset_wt; echo "D1M the Vitest run wrote no report (Blocked)"; return; }
  reset_wt
  echo "D1M tests $(sumvt d1m '^(?!.*PROBE)' | awk '{print $2}') failed probe $(sumvt d1m 'PROBE' | awk '{print $2}') failed"
}

r() {
  local key="$1"; shift
  [ -f "docs/qa/$key.checks.sh" ] || { echo "R no checks script for $key (Blocked)"; return; }
  V="$CH" bash "docs/qa/$key.checks.sh" "$@" 2>&1 | grep -v '^CLEAN' | sed "s/^/R $key /"
}

mode="${1:-}"; [ $# -gt 0 ] && shift
case "$mode" in
  P1) p1;; P1M) p1m;; U1) u1;; U1M) u1m;; C1) c1;; C1M) c1m;; D1) d1;; D1M) d1m;; R) r "$@";;
  *) echo "usage: C=<commit> bash docs/acceptance/design-system.checks.sh <P1|P1M|U1|U1M|C1|C1M|D1|D1M|R KEY ID...>" >&2; exit 2;;
esac
