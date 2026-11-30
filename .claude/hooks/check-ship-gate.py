#!/usr/bin/env python3
"""PreToolUse hook (Bash): the cl-dev ship gate for this repository's branch names.

The cl-dev plugin runs `dev-state gate-ship` before `gh pr create` only on a branch
named exactly `feat/<key>`. Branches here are `<type>/<ticket>-<slug>` (CLAUDE.md),
so this hook takes the ticket key from that name and, when the ticket has a state
file (docs/plans/<KEY>.state.json), runs the same gate. It only ever adds a refusal
or a question; it never approves a call, and `git push` is not gated.

  refuse (exit 2)  gate-ship fails
  ask              the only failure is a verifier FAIL that the state file records as
                   accepted (`verifier.accepted`, a note): the question shows the note.
                   Also when the gate cannot be answered: dev-state is not installed,
                   or the command does not say plainly which branch or folder it uses
  silent (exit 0)  not a `gh pr create`, no ticket in the branch name, no state
                   file, or the gate passes

The command is read as text: `gh pr create` inside `bash -c`, inside quotes, in a
heredoc, behind an alias or made with `gh api` is not seen, and without python3
nothing runs. It is a guard against the common mistake, not a proof.

Test: bash .claude/hooks/check-ship-gate.test.sh
"""
import glob
import json
import os
import re
import shlex
import subprocess
import sys

SEPARATORS = ";&|()`\n"
TICKET_BRANCH = re.compile(r"^[a-z]+/([a-z]+-[0-9]+)(?:-|$)", re.I)
HEREDOC = re.compile(r"(?<!<)<<(?!<)-?[ \t]*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1")
LOOKS_LIKE_CREATE = re.compile(r"\bgh\b[\s\S]*\bpr\b[\s\S]*\b(create|new)\b")
ASSIGNMENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")
BEFORE_A_COMMAND = {"command", "exec", "nohup", "if", "then", "else", "elif", "while", "do", "!", "{"}
# These take arguments of their own before the command they run.
WRAPPERS = {"env", "gtimeout", "nice", "sudo", "time", "timeout"}
NOTE_LIMIT = 800
# Flags of `gh pr create` that take a value, so a value is never read as a flag.
VALUE_FLAGS = {"-a", "--assignee", "-b", "--body", "-B", "--base", "-F", "--body-file", "-l", "--label",
               "-m", "--milestone", "-p", "--project", "--recover", "-r", "--reviewer", "-R", "--repo",
               "-t", "--title", "-T", "--template"}


def refuse(message):
    print(message, file=sys.stderr)
    sys.exit(2)


def question(reason):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "ask",
                                             "permissionDecisionReason": "ship gate: " + reason}}))


def strip_heredocs(text):
    """Drop heredoc bodies: a PR description is data, and its quotes break the parser."""
    kept, waiting = [], []
    for line in text.split("\n"):
        if waiting:
            if line.strip() == waiting[0]:
                waiting.pop(0)
            continue
        if line.lstrip().startswith("#"):
            continue
        kept.append(line)
        waiting += [m.group(2) for m in HEREDOC.finditer(line)]
    return text if waiting else "\n".join(kept)


def tokens(command):
    text = strip_heredocs(command.replace("\\\n", " "))
    lexer = shlex.shlex(text, posix=True, punctuation_chars=SEPARATORS)
    lexer.whitespace = " \t\r"
    lexer.whitespace_split = True
    lexer.commenters = ""
    return list(lexer)


def change_dir(current, words):
    target = words[1] if len(words) > 1 else "~"
    if current is None or target == "-" or "$" in target:
        return None
    path = os.path.normpath(os.path.join(current, os.path.expanduser(target)))
    return path if os.path.isdir(path) else None


def create_arguments(words):
    """The arguments after `gh pr create`, or None when the words are another command."""
    found, i = [], 1
    while i < len(words) and len(found) < 2:
        if words[i] in ("-R", "--repo"):
            i += 2
            continue
        if not words[i].startswith("-"):
            found.append(words[i])
        i += 1
    if found not in (["pr", "create"], ["pr", "new"]) or "--help" in words:
        return None
    return words[i:]


def head_branches(args):
    heads, i = [], 0
    while i < len(args):
        word = args[i]
        value = None
        if word in ("-H", "--head"):
            value = args[i + 1] if i + 1 < len(args) else ""
            i += 1
        elif word.startswith("--head="):
            value = word[len("--head="):]
        elif word.startswith("-H") and not word.startswith("--"):
            value = word[2:].lstrip("=")
        elif word in VALUE_FLAGS:
            i += 1
        if value is not None:
            heads.append(value.split(":", 1)[-1])
        i += 1
    return heads


def pull_requests(command, start):
    """One (folder, head branches, branch changed before it) per `gh pr create`."""
    found, folder, saved, switched, words = [], start, [], False, []
    for token in tokens(command) + ["\n"]:
        if token == "" or token.strip(SEPARATORS):
            words.append(token)
            continue
        while words and (ASSIGNMENT.match(words[0]) or words[0] in BEFORE_A_COMMAND):
            words.pop(0)
        if words and words[0] in WRAPPERS:
            inner = [i for i, w in enumerate(words) if os.path.basename(w) == "gh"]
            words = words[inner[0]:] if inner else []
        if words and words[0] == "cd":
            folder = change_dir(folder, words)
        elif words[:2] == ["git", "switch"] or (words[:2] == ["git", "checkout"] and "--" not in words):
            switched = True
        elif words and os.path.basename(words[0]) == "gh":
            args = create_arguments(words)
            if args is not None:
                found.append((folder, head_branches(args), switched))
        words = []
        for char in token:
            if char == "(":
                saved.append(folder)
            elif char == ")" and saved:
                folder = saved.pop()
    return found


def git(folder, *args):
    p = subprocess.run(["git", "-C", folder] + list(args), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                       universal_newlines=True)
    return p.stdout.strip() if p.returncode == 0 else None


def worktrees(folder):
    """Branch name -> the worktree that has it checked out."""
    result, path = {}, None
    for line in (git(folder, "worktree", "list", "--porcelain") or "").split("\n"):
        if line.startswith("worktree "):
            path = line[len("worktree "):]
        elif line.startswith("branch refs/heads/"):
            result[line[len("branch refs/heads/"):]] = path
    return result


def plans_dir(tree):
    return os.environ.get("DEV_STATE_DIR") or os.path.join(tree, "docs", "plans")


def state_key(tree, key):
    """The key as the state file spells it, or None when the ticket has no state file."""
    plans = plans_dir(tree)
    if os.path.isdir(plans):
        for name in os.listdir(plans):
            if name.lower() == key.lower() + ".state.json":
                return name[:-len(".state.json")]
    return None


def accepted_note(tree, name):
    """The note under `verifier.accepted` of a FAIL, as text, or None when there is none."""
    try:
        with open(os.path.join(plans_dir(tree), name + ".state.json"), encoding="utf-8") as f:
            verifier = json.load(f)["verifier"]
        note = verifier.get("accepted") if verifier.get("result") == "FAIL" else None
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
    if isinstance(note, (dict, list)) and note:
        note = json.dumps(note, ensure_ascii=False)
    if not isinstance(note, str) or not note.strip():
        return None
    note = " ".join(note.split())
    return note if len(note) <= NOTE_LIMIT else note[:NOTE_LIMIT] + "..."


def find_dev_state():
    config = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
    pattern = os.path.join(glob.escape(config), "plugins", "cache", "cl", "cl-dev", "*", "scripts", "dev-state")
    found = [p for p in glob.glob(pattern) if os.access(p, os.X_OK)]

    def version(path):
        return [int(n) for n in re.findall(r"\d+", path.split(os.sep)[-3])]

    return max(found, key=version) if found else None


def check(folder, branch, named, questions):
    match = TICKET_BRANCH.match(branch)
    if not match:
        return
    key = match.group(1).upper()
    top = git(folder, "rev-parse", "--show-toplevel")
    if top is None:
        return
    tree = worktrees(folder).get(branch) if named else top
    if tree is None:
        if state_key(top, key) or git(top, "cat-file", "-e", "%s:docs/plans/%s.state.json" % (branch, key)) is not None:
            questions.append("branch %s is not checked out in any worktree, so the gate of %s cannot be checked." % (branch, key))
        return
    name = state_key(tree, key)
    if name is None:
        return
    dev_state = find_dev_state()
    if dev_state is None:
        questions.append("%s has a state file, but dev-state of the cl-dev plugin was not found." % name)
        return
    p = subprocess.run([dev_state, "gate-ship", name], cwd=tree, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                       universal_newlines=True)
    if p.returncode != 0:
        lines = p.stderr.strip().split("\n")
        # An accepted deviation covers the verifier result alone: with any other reason, refuse.
        verifier_only = p.stderr.strip() == "ship blocked for %s: the verifier result is FAIL" % name
        note = accepted_note(tree, name) if p.returncode == 1 and verifier_only else None
        if note:
            questions.append("%s: the verifier result is FAIL, recorded as accepted in the state file: %s "
                             "Open the pull request from %s anyway?" % (name, note, branch))
            return
        refuse("Opening the pull request of %s from %s is blocked.\n%s\n"
               "Get the plan approved and a verifier PASS first (dev-state approve / verify), then ship.\n"
               "Do not work around this check." % (name, branch, lines[-1]))


def main():
    try:
        event = json.load(sys.stdin)
        command = event["tool_input"]["command"]
    except (ValueError, KeyError, TypeError):
        return
    if not isinstance(command, str) or not re.search(r"\bgh\b", command):
        return
    start = event.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    try:
        found = pull_requests(command, start)
    except ValueError:
        if LOOKS_LIKE_CREATE.search(command):
            question("this command could not be read, so the gate was not checked.")
        return
    questions = []
    for folder, heads, switched in found:
        if folder is None:
            questions.append("cannot tell which folder the pull request is opened from.")
        elif any(not h or "$" in h for h in heads):
            questions.append("cannot read the head branch of this command.")
        elif heads:
            for head in heads:
                check(folder, head, True, questions)
        elif switched:
            questions.append("this command changes the branch before it opens the pull request.")
        else:
            check(folder, git(folder, "symbolic-ref", "--short", "-q", "HEAD") or "", False, questions)
    if questions:
        question(" ".join(questions))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # a broken guard asks; it must not pass silently
        question("the check failed (%s: %s)." % (type(error).__name__, error))
