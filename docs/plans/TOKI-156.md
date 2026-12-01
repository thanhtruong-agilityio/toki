# TOKI-156 Run the mobile app against a local server: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use cl-dev:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** `pnpm start:local --lan` makes the local server reachable from the Android emulator and from an Android phone on the same Wi-Fi, and the development build finds it without a typed address.

**Architecture:** A `--lan` option in `scripts/start-local.sh` with a `lan_address` helper in `scripts/lib.sh`; a pure `buildServerUrl` and a thin `devServerUrl` in `apps/mobile/src/dev`; a development-only route `/dev/server-check` that calls `/healthz`. No change to the server, `APP_ORIGIN` or `.env.example`.

**Spec:** `docs/specs/2026-11-30-mobile-local-server-design.md` (R1 to R16). Intent: `docs/intents/mobile-local-server.md`.

## Before the build

- The open questions of the intent and the seven areas of concern of the spec were put to the product owner again on 2026-12-01, each with its recorded answer; all still hold.

## Decisions of the build

- The LAN address comes from `TOKI_LAN_HOST`; when that is set and is not a LAN IPv4 address, nothing else is tried. Otherwise `ipconfig getifaddr en0`, then `en1` when `ipconfig` exists, then the first usable IPv4 address of `hostname -I`; a loopback, link-local or `0.` address never counts. The tool that is missing is skipped, so no operating system name is read.
- An unknown option is refused before anything else is checked (R6).
- The route needs a static `require` (as in TOKI-151, R12): `@typescript-eslint/no-require-imports` is turned off for that one route file in `eslint.config.js`, in its own block at the end of the file.
- When a run of this worktree is already going and `--lan` is given, the command adds one sentence that the run may not have been started with `--lan`; the run is not touched.

## AC to step to check

| AC | Task | Check |
| :---- | :---- | :---- |
| R1 to R7 | 1 | `bash scripts/local-run.test.sh`: the cases marked 156; removing `SERVER_HOST=0.0.0.0` from the script makes the R1 case fail |
| R8 to R10 | 2 | `pnpm vitest run apps/mobile/tests/dev` |
| R11 | 2, 4 | `npx expo export --platform ios` and `--platform android`: no `Calling /healthz` in either release bundle, one in a `--dev` export; the Android run |
| R12 | 3 | `npx expo prebuild -p android --no-install` in a scratch copy (deleted afterwards) |
| R13, R14 | 5 | the runs on the Android emulator and a phone, recorded in `docs/mobile-local-server.md` |
| R15 | 3 | `git diff main -- README.md CLAUDE.md .claude/rules/mobile.md` |
| R16 | 6 | `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` |

## Tasks

### Task 1: the command (R1 to R7)
- [x] `--lan`, `lan_address`, the cases of `scripts/local-run.test.sh`.

### Task 2: the app (R8 to R11)
- [x] `server-url.ts`, `server-address.ts`, `server-check-screen.tsx`, the route, the Vitest file.

### Task 3: the checks of the build and the docs (R12, R15)
- [x] Release exports, the prebuild in a scratch copy, README, `CLAUDE.md`, the two rule files.

### Task 4: the Android emulator run (R13)
- [ ] `pnpm start:local --lan`, `pnpm --filter @toki/mobile android`, the route shows `ok`.

### Task 5: the phone run and the record (R14)
- [ ] The run on an Android phone, or the statement that none was at hand; `docs/mobile-local-server.md`.

### Task 6: checks (R16)
- [ ] The four root commands.
