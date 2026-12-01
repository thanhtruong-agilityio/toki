# TOKI-152 List the accounts, ids and secrets the phone app needs: Implementation Plan

**Goal:** One reference document, `docs/mobile-config.md`, lists every account, identifier and secret the phone app needs, with its owner, where it is kept and whether it can be replaced.

**Architecture:** Documents only. A new file laid out like `docs/environment-config.md`, and one sentence in that file that points to it. No code, setting, hook or command changes.

**Spec:** `docs/specs/2026-11-30-mobile-config-design.md` (R1 to R22). Intent: `docs/intents/mobile-config.md`.

## Before the build

- The open questions of the intent and the six areas of concern of the spec were put to the product owner again on 2026-12-01, each with its recorded answer; all still hold.

## AC to step to check

| AC | Task | Check |
| :---- | :---- | :---- |
| R1 to R18, R22 | 1 | read `docs/mobile-config.md` against the spec |
| R19 | 2 | `git diff main -- docs/environment-config.md`: one added sentence |
| R20 | 3 | `git diff main \| grep -nE 'BEGIN\|-----\|[A-Za-z0-9+]{40,}={0,2}\|@[a-z0-9-]+\.'`, every match reviewed |
| R21 | 3 | `pnpm format:check` |

## Tasks

### Task 1: the document (R1 to R18, R22)
- [x] `docs/mobile-config.md` with the sections Adding a value, Inventory, External values and How mobile secrets are kept.

### Task 2: the pointer (R19)
- [x] One sentence in `docs/environment-config.md`.

### Task 3: checks (R19 to R21)
- [x] The diff search, `git diff main -- docs/environment-config.md`, `pnpm format:check`.
