#!/usr/bin/env bash
# Checks behind the automated rows of docs/qa/TOKI-147.md. No model. Network: the package registry
# through `pnpm install --frozen-lockfile` (served from the pnpm store when it is warm), also inside
# the parity container. It writes nothing to GitHub.
# Usage (from the repository root): V=cad9884 [OUT=<folder>] bash docs/qa/TOKI-147.checks.sh
# Every row runs in ONE temporary worktree of V under Node 22, removed at the end. The browser rows
# use a copy of the Playwright config with free ports, so a running local app is not touched. The
# parity rows need Docker and the Playwright image of the lock file. No `.env` is read or created.
# One output line for each row: "<ID> passed failed skipped", or the values named next to the row.
# With OUT set, the reports and the browser screenshots are copied there.
set -uo pipefail
V="${V:-cad9884}"
OUT="${OUT:-}"
# The merge commit of the ticket (PR #502); the diff rows compare it with its parent.
MERGE=76bc276

BASE=$(mktemp -d)
WT="$BASE/wt"
cleanup() {
  git worktree remove --force "$WT" >/dev/null 2>&1
  rm -rf "$BASE"
  git worktree prune >/dev/null 2>&1
}
trap cleanup EXIT

N22=$(ls -d "$HOME"/.nvm/versions/node/v22*/bin 2>/dev/null | tail -1)
NODEPATH="${N22:+$N22:}$PATH"
run() { (cd "$WT" && env -i PATH="$NODEPATH" HOME="$HOME" TMPDIR="$BASE" "$@"); }
pn() { run corepack pnpm "$@"; }

git worktree add --detach "$WT" "$V" >/dev/null 2>&1 || { echo "no worktree of $V (Blocked)"; exit 1; }
pn install --frozen-lockfile >"$BASE/install.log" 2>&1 || { echo "install failed (Blocked)"; tail -20 "$BASE/install.log"; exit 1; }
echo "VERSION $(git -C "$WT" rev-parse --short HEAD)"

# ---- sum.mjs: "passed failed skipped" of the tests of a report that match a file and a title ----
cat >"$BASE/sum.mjs" <<'JS'
import fs from "node:fs";
const [, , kind, report, fileRe, titleRe] = process.argv;
const F = new RegExp(fileRe), T = new RegExp(titleRe);
const data = JSON.parse(fs.readFileSync(report, "utf8"));
let p = 0, f = 0, s = 0;
if (kind === "vt") {
  for (const file of data.testResults) {
    if (!F.test(file.name)) continue;
    // A file that fails to load has no test: count it as a failure.
    if (file.status === "failed" && file.assertionResults.length === 0) f++;
    for (const t of file.assertionResults) {
      if (!T.test(t.fullName)) continue;
      if (t.status === "passed") p++;
      else if (t.status === "failed") f++;
      else s++;
    }
  }
} else {
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      const title = [...titles, spec.title].join(" ");
      if (!F.test(spec.file) || !T.test(title)) continue;
      for (const t of spec.tests) {
        if (t.status === "expected") p++;
        else if (t.status === "skipped") s++;
        else f++; // unexpected or flaky
      }
    }
    for (const child of suite.suites ?? []) walk(child, [...titles, child.title]);
  };
  for (const suite of data.suites) walk(suite, []);
}
console.log(`${p} ${f} ${s}`);
JS
sum() { PATH="$NODEPATH" node "$BASE/sum.mjs" "$@" 2>/dev/null || echo "no report (Blocked)"; }

# ---- unit rows: one Vitest run over the files of the rows ----
VT="$BASE/vitest.json"
pn exec vitest run \
  apps/web/tests/layout/sections.test.ts \
  packages/ui-web/tests/layout/AppShell.test.tsx \
  apps/web/tests/routes/app-layout.test.tsx \
  apps/web/tests/layout/RailActions.test.tsx \
  apps/web/tests/account/account-entries.test.tsx \
  apps/web/tests/account/account-menu.test.tsx \
  packages/ui-web/tests/components/Menu/menuPlace.test.ts \
  apps/web/tests/account/settings-dialog.test.tsx \
  apps/web/tests/account/signed-in-devices.test.tsx \
  apps/web/tests/main-imports.test.ts \
  packages/ui-web/tests/icons/icons.test.tsx \
  --reporter=json --outputFile="$VT" >"$BASE/vitest.log" 2>&1
echo "VITEST exit $?"
echo "TM-01 $(sum vt "$VT" 'layout/sections\.test' 'railSections')"
echo "TM-04 $(sum vt "$VT" 'AppShell\.test' 'a disabled section')"
echo "TM-07 $(sum vt "$VT" 'app-layout\.test' 'for a Member and for an Admin')"
echo "TM-10 $(sum vt "$VT" 'RailActions\.test' '.')"
echo "TM-13 $(sum vt "$VT" 'app-layout\.test' "the card's avatar says Active")"
echo "TM-14 $(sum vt "$VT" '(account-entries|account-menu|menuPlace)\.test' '.')"
echo "TM-20 $(sum vt "$VT" 'settings-dialog\.test' 'the dialog \(R7\)')"
echo "TM-23 $(sum vt "$VT" 'settings-dialog\.test' 'Profile & status \(R8\)')"
echo "TM-25 $(sum vt "$VT" 'signed-in-devices\.test' '.')"
echo "TM-35 $(sum vt "$VT" 'icons\.test' '.')"

# TM-31: "passed failed skipped" of the test, then the lines of the diff of main.tsx.
echo "TM-31 $(sum vt "$VT" 'main-imports\.test' '.') $(git diff "$MERGE^" "$MERGE" -- apps/web/src/main.tsx | wc -l | tr -d ' ')"

# TM-33: the exit code of i18n:check.
pn i18n:check >"$BASE/i18n.log" 2>&1
echo "TM-33 $?"

# TM-38: 1 when the recorded hash is the hash of the prototype.
want=$(awk '{print $1; exit}' "$WT/e2e/parity/prototype.sha256")
got=$(shasum -a 256 "$WT/e2e/prototype/index.html" | awk '{print $1}')
echo "TM-38 $([ -n "$want" ] && [ "$want" = "$got" ] && echo 1 || echo 0)"

# ---- parity rows (before any file of the worktree is added) ----
pn test:e2e:parity >"$BASE/parity.log" 2>&1
PRC=$?
line() { grep -E "prototype\.spec\.ts.*(draws the full rail, the menu and the dialog|the phone keeps its bar)" "$BASE/parity.log" | grep -cE "^ *($1) "; }
# TM-36: "passed failed skipped" of the four prototype tests.
echo "TM-36 $(line '✓|ok') $(line '✘|x') $(line '-')"
# TM-37: exit code, lines about a missing reference, new differences; then the summary of the report.
missing=$(grep -ciE "snapshot doesn't exist|missing reference" "$BASE/parity.log")
summary=$(PATH="$NODEPATH" node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).summary)' "$WT/e2e/assets/parity/report.json" 2>/dev/null)
differs=$(printf '%s' "$summary" | sed -n 's/.*differs \([0-9]*\).*/\1/p')
echo "TM-37 $PRC $missing ${differs:-none}"
echo "PARITY $(grep -E '^ *[0-9]+ (passed|failed|skipped|flaky)' "$BASE/parity.log" | tr -s ' ' | tr '\n' ' ')| $summary"

# ---- browser rows: a copy of the Playwright config with free ports ----
freeport() { PATH="$NODEPATH" node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'; }
WEB=$(freeport); SRV=$(freeport)
perl -pe "s/const WEB_PORT = 5173;/const WEB_PORT = $WEB;/; s/const SERVER_PORT = 3000;/const SERVER_PORT = $SRV;/; s/127\.0\.0\.1:5173/127.0.0.1:$WEB/g; s/(exec vite --host 127\.0\.0\.1)/\$1 --port $WEB --strictPort/" \
  "$WT/playwright.config.ts" >"$WT/playwright.qa.config.ts"
PW="$BASE/pw.json"
pn exec playwright test -c playwright.qa.config.ts --workers=3 \
  e2e/rail-menu-settings.spec.ts e2e/account-menu.spec.ts e2e/app-shell.spec.ts \
  --reporter=json >"$PW" 2>"$BASE/pw.log"
echo "PLAYWRIGHT exit $?"
R='rail-menu-settings\.spec'
echo "TM-02 $(sum pw "$PW" "$R" 'the order of the rail')"
echo "TM-05 $(sum pw "$PW" "$R" 'a disabled section changes nothing')"
# TM-15: the menu tests of this ticket, then every test of the account menu file.
echo "TM-15 $(sum pw "$PW" "$R" 'the menu beside the rail') / $(sum pw "$PW" 'account-menu\.spec' '.')"
echo "TM-21 $(sum pw "$PW" "$R" 'Settings opens on Profile & status|inside a window of 720 by 560')"
# TM-29: the 719 px test, every app shell test, then the lines of the diff of the app shell file.
echo "TM-29 $(sum pw "$PW" "$R" 'a window of 719 px adds nothing') / $(sum pw "$PW" 'app-shell\.spec' '.') $(git diff "$MERGE^" "$MERGE" -- e2e/app-shell.spec.ts | wc -l | tr -d ' ')"

if [ -n "$OUT" ]; then
  mkdir -p "$OUT"
  cp "$VT" "$PW" "$BASE"/*.log "$OUT"/ 2>/dev/null
  cp -R "$WT/e2e/assets/e2e" "$OUT/screens" 2>/dev/null
  cp "$WT/e2e/assets/parity/report.md" "$WT/e2e/assets/parity/report.json" "$OUT"/ 2>/dev/null
fi
