# TOKI-151 Check the date and time rules on the phone's JavaScript engine: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use cl-dev:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The shared date and time rules and `formatNumber` run on Hermes in the development build on the Android emulator, each result is compared with Node's, and a polyfill is added only if a case fails.

**Architecture:** A case table (`src/dev/intl-cases.ts`), a runner shared by Node and Hermes (`src/dev/run-cases.ts`), a Node script that writes and checks the expected file (`scripts/intl-expected.ts`), a development-only screen reached by `src/app/dev/intl-check.tsx`, and the record `docs/mobile-intl-check.md`. No file of `packages/` or `apps/web` changes.

**Spec:** `docs/specs/2026-11-30-mobile-datetime-hermes-design.md` (R1 to R20). Intent: `docs/intents/mobile-datetime-hermes.md`.

## Before the build

- The open questions of the intent and the seven areas of concern of the spec were put to the product owner again on 2026-12-01, each with its recorded answer; all still hold. TOKI-146 is merged, so `apps/mobile` exists on `main`.

## Decisions of the build

- Imports inside `apps/mobile/src` have no `.js` suffix: Metro's fallback for `.js` to `.ts` applies to files under `packages/` only.
- `MAX_INSTANT` is written again in the case file, because `@toki/shared` does not export it and R18 forbids changing it.
- The route needs a static `require` (R12). `@typescript-eslint/no-require-imports` is turned off for that one file in `eslint.config.js`; the check that a release bundle holds none of the screen is the marker search of R12.
- `apps/mobile/tsconfig.json` gains `"types": ["node"]` and includes `scripts`, so the script is type-checked; `@types/node` and `tsx` are pinned in `devDependencies` at the versions the other workspaces use.
- The expected file keeps the case ids as top-level keys beside `marker` and `node`.
- A review asked for a test of the script and for Node types in `scripts/` only: `scripts/intl-expected.test.mjs` (a `node:test` file, run by the root `pnpm test`, which also runs `--check`; `TOKI_INTL_EXPECTED_FILE` points the script at a changed copy), `scripts/tsconfig.json` with the Node types (the app's own `tsconfig.json` has none, and its `typecheck` runs both), and `apps/mobile/vitest.config.ts`, which limits Vitest to `tests/`.

## AC to step to check

| AC | Task | Check |
| :---- | :---- | :---- |
| R1 to R6 | 1 | read the case file against the spec |
| R7 to R9 | 2 | run the script; change one expected value and see `--check` exit 1 and name the case; an unknown option exits 2 |
| R10 to R13 | 3, 5 | the Android run, recorded in `docs/mobile-intl-check.md` |
| R12 | 4 | `npx expo export --platform ios` and `--platform android`, then search each bundle for `toki-intl-case` and `toki-intl-expected-file` |
| R14 to R17 | 5 | read the record and `apps/mobile/package.json` |
| R18 | 6 | `git diff --stat main` |
| R19 | 6 | `pnpm typecheck`, `pnpm lint`, `pnpm format:check` |
| R20 | 2 | read `.claude/rules/mobile.md` and run the command line it gives |

## Tasks

### Task 1: the cases (R1 to R6)
- [x] `src/dev/intl-cases.ts`, `src/dev/run-cases.ts`.

### Task 2: the script and the expected file (R7 to R9, R20)
- [x] `scripts/intl-expected.ts`, the script entry, `src/dev/intl-expected.json`, the line in `.claude/rules/mobile.md`.

### Task 3: the screen and the route (R10 to R12)
- [x] `src/dev/intl-check-screen.tsx`, `src/app/dev/intl-check.tsx`.

### Task 4: the release check (R12)
- [x] The two exports and the marker search.

### Task 5: the Android run and the record (R13 to R17)
- [x] Run the route on the emulator; write `docs/mobile-intl-check.md`; add a polyfill only if a case fails.

### Task 6: checks (R18, R19)
- [x] `git diff --stat main`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`.
