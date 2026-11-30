# TOKI-148 Set up Claude for the mobile app: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use cl-dev:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A Claude session that works on `apps/mobile` loads `.claude/rules/mobile.md` by itself, and `CLAUDE.md` names it with the other area rule files.

**Architecture:** One new rule file in the shape of `.claude/rules/web.md` (front matter `paths`, title, two-line preface, "This project", "External standard"), and one sentence of "Claude configuration" in `CLAUDE.md`. No code, setting, hook or command changes.

**Spec:** `docs/specs/2026-11-27-mobile-claude-setup-design.md` (R1 to R18). Intent: `docs/intents/mobile-claude-setup.md`.

## Before the build

- The open questions of the intent and the four areas of concern of the spec were put to the product owner again on 2026-11-30, each with its recorded answer; all still hold. TOKI-146 is merged (PR #461), so `apps/mobile` exists on `main` (concern 1).

## Facts of `main` the rule file states (R8, R14)

- The Metro configuration is `apps/mobile/metro.config.js`, an ES module: `apps/mobile/package.json` sets `"type": "module"`, and no `.cjs` file or lint block for one exists.
- `experiments.typedRoutes` is on in `apps/mobile/app.config.ts`; Expo's own `apps/mobile/.gitignore` (ignoring `expo-env.d.ts`) is committed as Expo writes it.
- The device check runs on the Android emulator for now; the iOS run is deferred (`docs/plans/TOKI-146.md`, Task 4).
- The scripts of `@toki/mobile` are `start`, `ios`, `android` and `typecheck`; the rule file lists the first three only (R12).

## External standard (R13)

Six rules (at most eight), from five pages, each link checked to open (HTTP 200) on 2026-11-30: development builds (`docs.expo.dev/develop/development-builds/introduction/`), Continuous Native Generation (`docs.expo.dev/workflow/continuous-native-generation/`), `npx expo install` (`docs.expo.dev/more/expo-cli/#install`), Expo Router core concepts (`docs.expo.dev/router/basics/core-concepts/`), React Native performance overview (`reactnative.dev/docs/performance`).

## AC to step to check

| AC | Task | Check |
| :---- | :---- | :---- |
| R1 to R3 | 1 | read the front matter, title, preface and the two section headings; every bullet has a `Source:` line |
| R4, R14 | 1, 3 | `grep` each repository path and script name of the rule file in the tree; each link opens |
| R5 to R12 | 1 | read the rule file against the spec |
| R13 | 1 | count the bullets of "External standard" (at most 8) |
| R15, R16 | 2, 3 | `git diff --stat main`: only `.claude/rules/mobile.md`, `CLAUDE.md` and this plan; the `CLAUDE.md` diff is one sentence |
| R17 | 3 | `pnpm format:check` |
| R18 | 4 | two fresh `claude -p` sessions (Read tool only): one reads a file under `apps/mobile`, the other one under `apps/web`; each lists the rule files loaded |

## Tasks

### Task 1: the rule file (R1 to R14)
- [x] `.claude/rules/mobile.md` with `paths: ["apps/mobile/**"]`.

### Task 2: `CLAUDE.md` (R15)
- [x] Add "`mobile` (the phone app)" to the sentence that lists the area rule files.

### Task 3: checks (R4, R14 to R17)
- [x] The `grep` of every path and script, the link check, `git diff --stat main`, `pnpm format:check`.

### Task 4: the session check (R18)
- [x] On the engineer's Mac, in a worktree of the branch, two fresh `claude -p` sessions with the Read tool only: the one that read `apps/mobile/app.config.ts` listed `mobile.md` among its loaded rules; the one that read only `apps/web/package.json` did not (it listed `ticket.md` and `web.md`).
