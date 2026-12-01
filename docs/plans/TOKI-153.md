# TOKI-153 Keep the package boundaries when the phone app joins: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use cl-dev:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Lint fails when mobile code breaks a package boundary: `apps/mobile` imports web code, a portable package, `ui-web` or `apps/web` imports `react-native` or Expo, anything but `apps/mobile` imports the native build of `platform`, or `ui-native` reaches a device module without `platform`. The web rules keep their results.

**Architecture:** New helpers and four new blocks in `eslint.config.js` (apps/mobile, ui-native, apps/web, apps/server), additions to the three existing blocks that use import bans (rule 1 for the portable packages and for the platform interface files, and ui-web), one test file `tools/lint-rules/mobile-boundary.test.mjs`, and the "Boundary rules" section of `CLAUDE.md`. No source file of a package changes.

**Spec:** `docs/specs/2026-11-30-mobile-boundary-rules-design.md` (R1 to R17). Intent: `docs/intents/mobile-boundary-rules.md`.

## Before the build

- The open questions of the intent and the five areas of concern of the spec were put to the product owner again on 2026-12-01, each with its recorded answer; all still hold. TOKI-146 is merged, so `apps/mobile` exists on `main`.
- Three review nits of the spec that are not on `main` are part of this plan, as its planning thread asked: (1) the interface files of `platform` also ban a relative `./native` import, mirroring `relativeWebRegex`; (2) a use through a copy of the namespace (`RN.Vibration`) is left to review and said so in the config; (3) R2 uses the existing `relativeWebRegex`, with a test of its false positive.

## Decisions

1. **R2 with `relativeWebRegex`** (`^\.{1,2}/(.*/)?web(/|$)`), not the narrower regex of the spec. It reports `../../web/x`, `./../web` and `../../src/../web/x`, and has one false positive: a folder of `apps/mobile` itself named `web` (`./components/web/x`). The test documents it, and the block's comment says `apps/mobile` keeps no folder named `web`.
2. **`import * as RN from "react-native"` in `ui-native` is reported.** ESLint reports a namespace import when a pattern names `importNames`, because `Vibration` could come through it. A use through a default import (`RN.Vibration`) is not seen and is left to review (R9).
3. **The phone runtime is one regex,** `^(react-native(-[^/]*)?|@react-native(-[^/]*)?|expo(-[^/]*)?|@expo)(/|$)`, for the import rule and, as a selector, for `import()`. A folder or package that only contains the words (`my-expo`, `native`) is allowed.
4. **The block of `apps/web` and the block of `apps/server` are new and separate** from their other blocks, because ESLint keeps the last setting of a rule for a file, and the server's only other block holds `toki/module-entry`.
5. **`packages/platform/src/native/**` is left out of rule 1,** as `src/web` is, so MOB-11 can import Expo modules there.

## AC to step to check

| AC | Task | Check |
| :---- | :---- | :---- |
| R1 to R4 | 1, 2 | `mobile-boundary.test.mjs`, the apps/mobile cases (four forms for each banned target) |
| R5, R7 | 1, 2 | the cases for the portable packages, the platform interface files, `ui-web` and `apps/web` |
| R6 | 1, 2 | the cases for the native build, for each of the eight file kinds, and for `./native` |
| R8 to R10 | 1, 2 | the `ui-native` cases on `packages/ui-native/src/button.tsx` |
| R11 | 1, 2 | one `eslint-disable` case per new block; the test-file cases |
| R12, R13 | 2 | each banned form fails; one allowed case per block |
| R14, R15 | 3 | `pnpm run test:lint-rules`; the other three lint-rule tests unchanged; `pnpm lint` |
| R16 | 3 | `git diff main -- CLAUDE.md` |
| R17 | 3 | `pnpm typecheck`, `pnpm format:check` |

## Tasks

### Task 1: the blocks (R1 to R11)
- [ ] The helpers and blocks in `eslint.config.js`; the native build of `platform` left out of rule 1.

### Task 2: the tests (R12, R13)
- [ ] `tools/lint-rules/mobile-boundary.test.mjs`; its entry in `test:lint-rules`.

### Task 3: the documents and the checks (R14 to R17)
- [ ] `CLAUDE.md` (Boundary rules), `.claude/rules/packages.md`, `.claude/rules/tooling.md` and `.claude/rules/mobile.md`.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm run test:lint-rules`, `pnpm test`, `pnpm build`, `pnpm size`.
