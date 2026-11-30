#!/usr/bin/env bash
# Tests for check-ship-gate.py. Usage: bash .claude/hooks/check-ship-gate.test.sh
# Each case feeds a tool call as JSON on standard input and checks the decision:
#   pass    exit 0, nothing on standard output
#   ask     exit 0, a permissionDecision "ask" on standard output
#   refuse  exit 2
# The cases run against a stand-in for `dev-state gate-ship` in a throw-away Claude
# configuration folder, so they need neither the plugin nor the network. The last
# cases run against the installed cl-dev plugin and are skipped when it is absent.
set -uo pipefail

here=$(cd "$(dirname "$0")" && pwd)
hook="$here/check-ship-gate.py"
work=$(cd "$(mktemp -d)" && pwd -P)
trap 'rm -rf "$work"' EXIT
unset DEV_STATE_DIR

pass=0
fail=0
ok() { echo "ok   $1"; pass=$((pass + 1)); }
no() { echo "FAIL $1"; fail=$((fail + 1)); }

# The stand-in: the exit codes and the message of `dev-state gate-ship`, without
# the hash of the plan.
fake="$work/config/plugins/cache/cl/cl-dev/0.4.0/scripts"
mkdir -p "$fake"
cat > "$fake/dev-state" <<'SH'
#!/usr/bin/env bash
[ "$1" = gate-ship ] || exit 2
file="$(git rev-parse --show-toplevel)/docs/plans/$2.state.json"
[ -f "$file" ] || { echo "dev-state: no state file for $2" >&2; exit 2; }
why=$(jq -r '[if .plan_approved then empty else "the plan is not approved" end,
  if .verifier.result == "PASS" then empty else "the verifier result is \(.verifier.result // "None")" end]
  | join("; ")' "$file") || exit 1
[ -z "$why" ] && { echo "ship gate ok"; exit 0; }
echo "ship blocked for $2: $why" >&2
exit 1
SH
chmod +x "$fake/dev-state"

# state <tree> <KEY> <approved> <verifier json>
state() {
  mkdir -p "$1/docs/plans"
  jq -n --arg k "$2" --argjson a "$3" --argjson v "$4" '{key:$k,plan_approved:$a,verifier:$v}' \
    > "$1/docs/plans/$2.state.json"
}
g() { git -C "$1" -c user.email=test@example.invalid -c user.name=test "${@:2}"; }

repo="$work/proj"
mkdir -p "$repo"
g "$repo" init -q
g "$repo" symbolic-ref HEAD refs/heads/main
state "$repo" TOKI-147 true '{"result":"FAIL","round":2}'
state "$repo" TOKI-150 true '{"result":"PASS","round":1}'
state "$repo" TOKI-143 false '{"result":null,"round":0}'
g "$repo" add -A
g "$repo" commit -qm init
on() { g "$repo" switch -q -C "$1"; }

# run <command> [cwd] [project dir]; sets code, out and err
run() {
  local cwd=${2:-$repo} dir=${3:-${2:-$repo}} json
  json=$(jq -cn --arg c "$1" --arg d "$cwd" '{tool_name:"Bash",cwd:$d,tool_input:{command:$c}}')
  out=$(printf '%s' "$json" | CLAUDE_CONFIG_DIR="$work/config" CLAUDE_PROJECT_DIR="$dir" python3 "$hook" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
}
# expect <name> <pass|ask|refuse> <word of the message or ""> <command> [cwd] [project dir]
expect() {
  local name=$1 want=$2 word=$3 got message
  shift 3
  run "$@"
  if [ "$code" -eq 2 ]; then
    got=refuse message=$err
  elif [ "$code" -eq 0 ] && [ -z "$out" ]; then
    got=pass message=""
  elif [ "$code" -eq 0 ] && [ "$(printf '%s' "$out" | jq -r '.hookSpecificOutput.permissionDecision' 2>/dev/null)" = ask ]; then
    got=ask message=$(printf '%s' "$out" | jq -r '.hookSpecificOutput.permissionDecisionReason')
  else
    got="exit $code, printed '$out'" message=$err
  fi
  if [ "$got" != "$want" ]; then
    no "$name: $got, wanted $want ($message)"
  elif [ -n "$word" ] && ! printf '%s' "$message" | grep -qF -- "$word"; then
    no "$name: message lacks '$word': $message"
  else
    ok "$name"
  fi
}

create='gh pr create --title x --body y'

echo "# branch names"
on docs/toki-147-pause-choices-notes
expect "slug branch, verifier FAIL" refuse "the verifier result is FAIL" "$create"
expect "refusal names the ticket" refuse "TOKI-147" "$create"
on feat/toki-147-rail-menu-settings
expect "feat slug branch, verifier FAIL" refuse "TOKI-147" "$create"
on feat/toki-147
expect "branch with no slug, verifier FAIL" refuse "TOKI-147" "$create"
on Fix/TOKI-147-upper-case
expect "upper case branch name" refuse "TOKI-147" "$create"
on feat/toki-150-quick-links
expect "approved and PASS" pass "" "$create"
on docs/toki-143-notes
expect "plan not approved" refuse "the plan is not approved" "$create"
on docs/toki-999-no-state
expect "ticket with no state file" pass "" "$create"
on claude/charming-banach-a46671
expect "branch with no ticket" pass "" "$create"
on spec/sidebar-picture
expect "spec branch with no ticket" pass "" "$create"
on docs/toki-1470-other-ticket
expect "a longer number is another ticket" pass "" "$create"

echo "# an accepted verifier deviation"
on docs/toki-147-pause-choices-notes
note='Round 3 left five differences from the plan; the Dev asked for the PR.'
accepted() { # <approved> <result> <accepted json>
  state "$repo" TOKI-147 "$1" "$(jq -cn --arg r "$2" --argjson a "$3" '{result:(if $r == "" then null else $r end),round:2,accepted:$a}')"
}
accepted true FAIL "$(jq -cn --arg n "$note" '$n')"
expect "accepted note asks" ask "$note" "$create"
expect "the question names the ticket and the FAIL" ask "TOKI-147: the verifier result is FAIL" "$create"
accepted true FAIL '{"by":"developer","items":["races.ts not named in the plan"],"on":"2026-11-30"}'
expect "accepted object asks and shows its items" ask "races.ts not named in the plan" "$create"
accepted true FAIL "$(jq -cn '"x" * 5000')"
run "$create"
if [ "$(printf '%s' "$out" | wc -c)" -lt 1500 ]; then ok "a long note is cut"; else no "a long note is not cut"; fi
for empty in '""' '"   "' 'false' 'true' 'null' '{}' '[]'; do
  accepted true FAIL "$empty"
  expect "accepted $empty is no note" refuse "TOKI-147" "$create"
done
accepted false FAIL '"note"'
expect "accepted note, plan not approved" refuse "the plan is not approved" "$create"
accepted true "" '"note"'
expect "accepted note, verifier never ran" refuse "the verifier result is None" "$create"
accepted true PASS '"note"'
expect "accepted note on a PASS" pass "" "$create"
accepted true FAIL '"note"'
g "$repo" checkout -q -- docs/plans/TOKI-147.state.json
g "$repo" branch -f docs/toki-143-second main
g "$repo" worktree add -q "$work/wt143" docs/toki-143-second
accepted true FAIL '"note"'
expect "accepted does not cover another refused ticket" refuse "TOKI-143" \
  "$create && $create --head docs/toki-143-second"
g "$repo" checkout -q -- docs/plans/TOKI-147.state.json

echo "# commands"
on docs/toki-147-pause-choices-notes
expect "git push is not gated" pass "" 'git push github HEAD'
expect "gh pr view is not gated" pass "" 'gh pr view 5'
expect "gh pr list --search create" pass "" 'gh pr list --search create'
expect "git status" pass "" 'git status'
expect "double quoted mention" pass "" 'git commit -m "docs: explain gh pr create"'
expect "single quoted mention" pass "" "echo 'gh pr create'"
expect "gh pr new" refuse "TOKI-147" 'gh pr new --fill'
expect "global repo flag" refuse "TOKI-147" 'gh -R owner/repo pr create --fill'
expect "quoted repo flag" refuse "TOKI-147" 'gh --repo "owner/repo" pr create --fill'
expect "repo flag after pr" refuse "TOKI-147" 'gh pr -R owner/repo create --fill'
expect "assignment before gh" refuse "TOKI-147" 'GH_PAGER=cat gh pr create --fill'
expect "after a push" refuse "TOKI-147" 'git push -u github HEAD && gh pr create --fill'
expect "indented in a script" refuse "TOKI-147" $'set -e\n  gh pr create --fill'
expect "line continuation" refuse "TOKI-147" $'gh pr \\\n  create --fill'
expect "inside a substitution" refuse "TOKI-147" 'url=$(gh pr create --fill)'
expect "help opens nothing" pass "" 'gh pr create --help'
expect "comment with an apostrophe" refuse "TOKI-147" $'# it\'s time\ngh pr create --fill'
expect "a body that starts like a flag" refuse "TOKI-147" 'gh pr create --title x --body "-H main"'
expect "behind timeout" refuse "TOKI-147" 'timeout 60 gh pr create --fill'
expect "behind env with a flag" refuse "TOKI-147" 'env -u GH_TOKEN gh pr create --fill'
expect "behind nice" refuse "TOKI-147" 'nice -n 5 gh pr create --fill'
expect "mention in a body of several lines" pass "" $'git commit -m "docs: notes\n\ngh pr create is gated"'
expect "body of several lines with headings" refuse "TOKI-147" \
  $'gh pr create --title t --body "## What\n- it\'s done\n\n## Risk\nnone"'
expect "full path of gh" refuse "TOKI-147" '/opt/homebrew/bin/gh pr create --fill'
expect "heredoc body with an apostrophe" refuse "TOKI-147" \
  $'gh pr create --title x --body "$(cat <<\'EOF\'\nIt\'s done\nEOF\n)"'

echo "# which working tree"
on main
failing="$work/wt failing"
g "$repo" worktree add -q "$failing" -b docs/toki-147-qa-record
expect "event cwd is the failing worktree" refuse "TOKI-147" "$create" "$failing" "$repo"
expect "event cwd is clean, project dir is not" pass "" "$create" "$repo" "$failing"
expect "cd to the failing worktree" refuse "TOKI-147" "cd \"$failing\" && $create" "$repo"
expect "single quoted cd" refuse "TOKI-147" "cd '$failing' && $create" "$repo"
expect "relative cd" refuse "TOKI-147" "cd '../wt failing' && $create" "$repo"
expect "cd after the create" pass "" "$create && cd \"$failing\"" "$repo"
expect "cd to a variable" ask "which folder" "cd \"\$TREE\" && $create" "$repo"
expect "cd in a subshell does not carry on" pass "" "(cd \"$failing\" && ls) && $create" "$repo"
expect "cd then create in a subshell" refuse "TOKI-147" "(cd \"$failing\" && $create)" "$repo"
expect "switch before create" ask "changes the branch" "git switch other && $create" "$repo"
expect "--head branch of another worktree" refuse "TOKI-147" "$create --head docs/toki-147-qa-record" "$repo"
expect "--head= form" refuse "TOKI-147" "$create --head=docs/toki-147-qa-record" "$repo"
expect "-H form" refuse "TOKI-147" "$create -H docs/toki-147-qa-record" "$repo"
expect "quoted --head" refuse "TOKI-147" "$create --head \"docs/toki-147-qa-record\"" "$repo"
expect "owner:branch head" refuse "TOKI-147" "$create --head owner:docs/toki-147-qa-record" "$repo"
expect "--head with no ticket, from a failing tree" pass "" "$create --head chore/tidy-up" "$failing"
expect "--head variable" ask "head branch" "$create --head \"\$BRANCH\"" "$repo"
g "$repo" branch -q docs/toki-150-not-checked-out
expect "--head branch checked out nowhere" ask "not checked out" "$create --head docs/toki-150-not-checked-out" "$repo"
expect "--head of a ticket with no state anywhere" pass "" "$create --head docs/toki-999-nothing" "$repo"

echo "# when the gate cannot answer"
on docs/toki-147-pause-choices-notes
printf 'not json' > "$repo/docs/plans/TOKI-147.state.json"
expect "broken state file" refuse "TOKI-147" "$create"
g "$repo" checkout -q -- docs/plans/TOKI-147.state.json
mv "$fake/dev-state" "$work/dev-state.away"
expect "dev-state not found" ask "dev-state" "$create"
on docs/toki-999-no-state
expect "dev-state not found, no state file" pass "" "$create"
mv "$work/dev-state.away" "$fake/dev-state"
out=$(printf 'not json' | CLAUDE_CONFIG_DIR="$work/config" CLAUDE_PROJECT_DIR="$repo" python3 "$hook" 2>&1)
code=$?
if [ "$code" -eq 0 ] && [ -z "$out" ]; then ok "input that is not JSON"; else no "input that is not JSON: exit $code $out"; fi
on docs/toki-147-pause-choices-notes
expect "unbalanced quote" ask "could not be read" "$create --title \"open"
expect "unbalanced quote in another command" pass "" 'echo "gh is great'

echo "# the entry in .claude/settings.json"
settings="$here/../settings.json"
entry=$(jq -r '.hooks.PreToolUse[] | select(.matcher == "Bash") | .hooks[].command | select(contains("check-ship-gate"))' "$settings")
if [ -n "$entry" ]; then ok "registered for Bash"; else no "registered for Bash"; fi
# registered <name> <expected exit> <project dir>
registered() {
  local json
  json=$(jq -cn --arg c "$create" --arg d "$repo" '{cwd:$d,tool_input:{command:$c}}')
  printf '%s' "$json" | CLAUDE_CONFIG_DIR="$work/config" CLAUDE_PROJECT_DIR="$3" bash -c "${entry:-exit 99}" >/dev/null 2>&1
  code=$?
  if [ "$code" -eq "$2" ]; then ok "$1"; else no "$1: exit $code, wanted $2"; fi
}
on docs/toki-147-pause-choices-notes
mkdir -p "$work/with space/.claude/hooks"
cp "$hook" "$work/with space/.claude/hooks/"
registered "the entry refuses a failing ticket" 2 "$work/with space"
registered "the entry passes when the file is absent" 0 "$work/nowhere"

echo "# the installed cl-dev plugin"
real=${CLAUDE_CONFIG_DIR:-$HOME/.claude}
if ls "$real"/plugins/cache/cl/cl-dev/*/scripts/dev-state >/dev/null 2>&1; then
  tree="$work/real"
  mkdir -p "$tree/docs/plans"
  g "$tree" init -q
  g "$tree" symbolic-ref HEAD refs/heads/docs/toki-147-real
  g "$tree" commit -q --allow-empty -m init
  echo "plan" > "$tree/docs/plans/TOKI-147.md"
  hash=$(shasum -a 256 "$tree/docs/plans/TOKI-147.md" | cut -d' ' -f1)
  real_state() { # <verifier result>
    jq -n --arg h "$hash" --arg r "$1" '{plan_approved:true,plan_hash:$h,verifier:{result:$r,round:1}}' \
      > "$tree/docs/plans/TOKI-147.state.json"
  }
  real_run() { # <name> <expected exit>
    printf '%s' "$(jq -cn --arg c "$create" --arg d "$tree" '{cwd:$d,tool_input:{command:$c}}')" |
      CLAUDE_CONFIG_DIR="$real" CLAUDE_PROJECT_DIR="$tree" python3 "$hook" >/dev/null 2>&1
    code=$?
    if [ "$code" -eq "$2" ]; then ok "$1"; else no "$1: exit $code, wanted $2"; fi
  }
  real_state FAIL; real_run "real gate-ship, FAIL" 2
  real_state PASS; real_run "real gate-ship, PASS" 0
  accept() { jq '.verifier.accepted = "kept by the Dev"' "$tree/docs/plans/TOKI-147.state.json" > "$work/s" &&
    cp "$work/s" "$tree/docs/plans/TOKI-147.state.json"; }
  real_ask() { # <name>
    out=$(printf '%s' "$(jq -cn --arg c "$create" --arg d "$tree" '{cwd:$d,tool_input:{command:$c}}')" |
      CLAUDE_CONFIG_DIR="$real" CLAUDE_PROJECT_DIR="$tree" python3 "$hook" 2>/dev/null)
    if printf '%s' "$out" | grep -qF '"permissionDecision": "ask"' && printf '%s' "$out" | grep -qF "kept by the Dev"
    then ok "$1"; else no "$1: printed '$out'"; fi
  }
  real_state FAIL; accept; real_ask "real gate-ship, accepted FAIL"
  echo "changed" >> "$tree/docs/plans/TOKI-147.md"; real_run "real gate-ship, accepted FAIL, plan changed" 2
  real_state PASS; real_run "real gate-ship, plan changed after approval" 2
else
  echo "skip the installed plugin is absent"
fi

echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
