# QA record: TOKI-153
Ticket: TOKI-153
Spec: docs/specs/2026-11-30-mobile-boundary-rules-design.md
Version: c70134a (the merge commit of PR #531)
Environment: rows T1 to T13, T15 and T17 ran in a clone of the repository at the Version (Linux, Node 22, pnpm 12.21.0, `pnpm install --frozen-lockfile`), lint rows through `ESLint.lintText` with the real `eslint.config.js`; T14 and the type check half of T17 read the CI jobs of the merge commit; T16 reads `git diff`

Role: Dev is Huy Nguyen with Claude. QA is Huy Nguyen. Claude drafted the rows; the QA approved all 17 in chat on 2026-12-02 before any row was run. Claude ran every row for the QA.

The output of each row is in `docs/qa/TOKI-153.evidence.txt`, under the heading of its ID.

## Test matrix
| ID | Requirement | Layer | Steps | Expected | Evidence | Priority | Approved | Result | Run |
|---|---|---|---|---|---|---|---|---|---|
| T1 | R1 | command | Lint a made-up `apps/mobile/src/x.ts` that imports `react-dom`, `@toki/ui-web`, and `../../packages/ui-web/src/a` | each import is reported, message names the mobile boundary | docs/qa/TOKI-153.evidence.txt, T1 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T2 | R2 | command | Lint made-up files in `apps/mobile` importing `@toki/web`, `x/apps/web/y`, `../../web/src/foo`, `./../web`; and `../../src/../web/x` | the first four are reported; the last is not caught (left to review, as the spec states) | docs/qa/TOKI-153.evidence.txt, T2 | P1 | QA Huy Nguyen, 2026-12-02 | Fail | Claude for QA Huy Nguyen, 2026-12-02 |
| T3 | R3 | command | Lint a made-up `apps/mobile` file importing `@toki/platform/web` and `../../packages/platform/src/web/x` | both reported | docs/qa/TOKI-153.evidence.txt, T3 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T4 | R4 | command | Lint the forms of T1 to T3 as `import type`, `import("...")` and import of a template literal | every form is reported | docs/qa/TOKI-153.evidence.txt, T4 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T5 | R5 | command | Lint made-up files in `client-core`, `shared`, `i18n`, `tokens` src and a `platform` interface file importing `react-native`, `react-native-svg`, `@react-native/x`, `@react-native-async-storage/y`, `expo`, `expo-notifications`, `@expo/vector-icons`; and a file at `packages/platform/src/native/x.ts` importing `expo-notifications` | all reported except the native build file, which reports nothing | docs/qa/TOKI-153.evidence.txt, T5 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T6 | R6 | command | Lint made-up files in `client-core`, `shared`, `i18n`, `tokens`, `ui-web`, `apps/web`, `apps/server` and a `platform` interface file importing `@toki/platform/native` and a path into `packages/platform/src/native` | all reported | docs/qa/TOKI-153.evidence.txt, T6 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T7 | R7 | command | Lint made-up files in `ui-web` and `apps/web` importing a package of R5 | reported | docs/qa/TOKI-153.evidence.txt, T7 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T8 | R8 | command | Lint a made-up `packages/ui-native/src/x.ts` importing each of the nine device modules | each reported with a message that says to go through `platform` | docs/qa/TOKI-153.evidence.txt, T8 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T9 | R9 | command | Lint a `ui-native` file with `import { Vibration } from "react-native"` | reported; `import { View }` is not | docs/qa/TOKI-153.evidence.txt, T9 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T10 | R10 | command | Lint a `ui-native` file importing `@toki/platform/web` and `@toki/platform/native`; and one importing `@toki/platform` | the first two reported; the third not | docs/qa/TOKI-153.evidence.txt, T10 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T11 | R11 | command | Lint each new block's banned import with an `eslint-disable-next-line` comment above it; read `linterOptions` of each new block in `eslint.config.js` | still reported (and the comment reported); every new block sets `noInlineConfig: true`; a test file under each is not reported | docs/qa/TOKI-153.evidence.txt, T11 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T12 | R12 | command | `grep` the cases of `tools/lint-rules/mobile-boundary.test.mjs` for each banned form; run `node --test tools/lint-rules/mobile-boundary.test.mjs`; remove the `apps/mobile` block's match in a scratch copy and run again | all cases pass; the scratch copy fails (mutation), so the tests would catch a missing block | docs/qa/TOKI-153.evidence.txt, T12 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T13 | R13 | command | Read the allowed cases of the test file; lint `apps/mobile` importing `@toki/shared` and `react-native`, and `ui-native` importing `@toki/platform` and `View` | nothing reported | docs/qa/TOKI-153.evidence.txt, T13 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T14 | R14 | command | Read `test:lint-rules` in the root `package.json`; run `pnpm test` at the Version, or read the CI `tests` job on the merge commit | the new test file is in `test:lint-rules`; `pnpm test` exits 0 | docs/qa/TOKI-153.evidence.txt, T14 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T15 | R15 | command | Run the three existing lint-rule tests and `pnpm lint` at the Version; `git diff <base> <Version> --stat -- tools/lint-rules` | the three tests pass and are unchanged; `pnpm lint` exits 0 | docs/qa/TOKI-153.evidence.txt, T15 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T16 | R16 | command | `git diff <base> <Version> -- CLAUDE.md` | one numbered item added for the mobile rules; the three existing items unchanged word for word | docs/qa/TOKI-153.evidence.txt, T16 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T17 | R17 | command | `pnpm typecheck` and `pnpm format:check` at the Version | both exit 0 | docs/qa/TOKI-153.evidence.txt, T17 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |

## Not covered
- None: every requirement R1 to R17 has a row.

## Result notes
- T2: Fail on 2026-12-02. Four of the five forms are reported as expected. The fifth, `../../src/../web/x` (a climb through another folder first), is also reported, while the row and spec R2 say it is not caught and is left to review. The code is stricter than the spec: the relative form of `eslint.config.js` (`relativeWebRegex`, `^\.{1,2}/(.*/)?web(/|$)`) matches a `web` segment after any path, and its comment says so. Nothing is missing from the boundary; the spec sentence and the row are out of date. The fix is a spec change, not a code change: R2 and its design line say the form is also caught, and T2 is run again.
- T16: the diff has one numbered item added and the heading line `Three rules, enforced by lint` changed to `Four rules`, which the added item needs; the three existing items are unchanged word for word.
- T17: `pnpm typecheck` fails locally only in `apps/server`, which #531 does not touch (the sandbox install lacks the `@fastify/websocket` type augmentation); the other eight packages pass, and the CI `type check` job on the Version is success. `pnpm format:check` exits 0.
