# QA record: TOKI-151
Ticket: TOKI-151
Spec: docs/specs/2026-11-30-mobile-datetime-hermes-design.md
Version: 1a1df8a (the merge commit of PR #534)
Environment: rows T1 to T9, T12 and T18 to T20 ran in a clone of the repository at the Version (Linux, Node 22.23.5, pnpm 12.21.0, `pnpm install --frozen-lockfile`); T10 and T11 read the run on the Android emulator of 2026-12-01 (Pixel 7, Android 16, API 36, development build `dev.toki.mobile`) at d3fdacf, whose app source is the Version's; T13 and T14 read `docs/mobile-intl-check.md` and `git diff` at the Version

Role: Dev is Huy Nguyen with Claude. QA is Huy Nguyen. Claude drafted the rows; the QA approved all 17 in chat on 2026-12-02 before any row was run. Claude ran every row for the QA.

The output of each row is in `docs/qa/TOKI-151.evidence.txt`, under the heading of its ID.

## Test matrix
| ID | Requirement | Layer | Steps | Expected | Evidence | Priority | Approved | Result | Run |
|---|---|---|---|---|---|---|---|---|---|
| T1 | R1 | command | Read `apps/mobile/src/dev/intl-cases.ts`; count ids and check their prefix | every case has an id starting `toki-intl-case`, a function name and arguments as data | docs/qa/TOKI-151.evidence.txt, T1 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T2 | R2 | command | List the distinct `fn` values among the cases | all of formatTime, formatDate, formatDay, formatDateTime, zonedParts, utcOffsetMinutes, atLocalTime, isValidTimeZone, validateDateTime, validateDateNotPast, quickTimeChoices, formatNumber (en and vi) | docs/qa/TOKI-151.evidence.txt, T2 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T3 | R3 | command | List the zones used by the cases | the 8 good zones and the bad names `Mars/Phobos`, `""` and `+07:00` | docs/qa/TOKI-151.evidence.txt, T3 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T4 | R4 | command | For each good zone list its instants; for each of the 4 zones with changes check the three instants around both 2026 changes | the six fixed instants per zone; the four DST zones have change-1min, change, change+1min twice; the other four have none | docs/qa/TOKI-151.evidence.txt, T4 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T5 | R5 | command | List the formatNumber cases | values 0, 999, 1000, 1234567, -42, 3.5 in `en` and `vi` | docs/qa/TOKI-151.evidence.txt, T5 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T6 | R6 | command | List the collatorCompare cases and their `recordOnly` flag | three cases (a/á, đ/d, Ánh/anh), all record-only | docs/qa/TOKI-151.evidence.txt, T6 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T7 | R7 | command | `pnpm --filter @toki/mobile intl:expected`, then read the top of the written file; read `tsx` in `apps/mobile/package.json` | file written with `marker` `toki-intl-expected-file`, a `node` entry (node, icu, tz), one entry per case id; `tsx` pinned at 4.23.15 like the other workspaces | docs/qa/TOKI-151.evidence.txt, T7 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T8 | R8 | command | `intl:expected --check`; change one expected value in a copy and run with `TOKI_INTL_EXPECTED_FILE`; run with `--bogus` | exit 0; exit 1 naming the case id (and "Node data changed" when versions differ); exit 2 | docs/qa/TOKI-151.evidence.txt, T8 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T9 | R9 | command | Read the script's zone runs; run `--check` | the cases run under `TZ=UTC` and `TZ=Pacific/Auckland` and exit 1 if they differ; the check passes | docs/qa/TOKI-151.evidence.txt, T9 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T10 | R10 | manual | On the Android emulator, open the route; read the screen | cases, matches and any difference are shown; record-only cases listed apart | docs/qa/TOKI-151.evidence.txt, T10 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen on the Android emulator, 2026-12-01 (d3fdacf) |
| T11 | R11 | manual | Read the console line in the Metro log or logcat | one JSON line with platform, OS version, Hermes version, case count, `failing` list and the record-only results | docs/qa/TOKI-151.evidence.txt, T11 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen on the Android emulator, 2026-12-01 (d3fdacf) |
| T12 | R12 | command | `npx expo export --platform ios` and `--platform android`; search each bundle for `toki-intl-case` and `toki-intl-expected-file`; the same with `--dev` as control | none in either release bundle; both found in the `--dev` export; the route file redirects to `/` outside `__DEV__` | docs/qa/TOKI-151.evidence.txt, T12 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T13 | R13 | command | Read `docs/mobile-intl-check.md` | date, commit, device, OS and API level, minimum API level (24), Hermes version, console line and the summary text of the route | docs/qa/TOKI-151.evidence.txt, T13 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T14 | R14 | command | Read the record's Result section and `git diff` of `apps/mobile/package.json` | says no polyfill is needed for API 36, levels 24 to 36 not checked; no dependency added except `tsx` and `@types/node` as dev dependencies | docs/qa/TOKI-151.evidence.txt, T14 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T18 | R18 | command | `git diff --stat <base> <Version> -- packages apps/web` | empty | docs/qa/TOKI-151.evidence.txt, T18 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T19 | R19 | command | `pnpm typecheck`, `pnpm lint`, `pnpm format:check` at the Version | all exit 0 | docs/qa/TOKI-151.evidence.txt, T19 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T20 | R20 | command | Read the Commands list of `.claude/rules/mobile.md`; run the command with and without `--check` | the line lists the script, what it writes and exit codes 0/1/2; both runs behave as described | docs/qa/TOKI-151.evidence.txt, T20 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |

## Not covered
- R15. No case failed, so no polyfill was added and no `index.ts` or `polyfills.ts` exists.
- R16. No polyfill was added, so there is no second run to make.
- R17. No polyfill was added, so there are no bundle sizes to compare.

## Result notes
- T10, T11: the Android emulator run is the one of 2026-12-01, made at d3fdacf, the tip of the ticket branch before the merge. No file of `apps/mobile/src`, `apps/mobile/app.config.ts` or any package differs between d3fdacf and the Version (the diff is in the evidence); the later changes are the script test, tsconfigs, `vitest.config.ts` and `package.json`. The run was not repeated on the emulator at the Version. The QA may ask for it.
- T3: the cases also name `Etc/GMT+12` and `asia/ho_chi_minh`, two inputs of `isValidTimeZone`; the eight good zones and the three bad names are all present.
- T19: `pnpm typecheck` fails locally only in `apps/server`, which #534 does not touch (the sandbox install lacks the `@fastify/websocket` type augmentation); the other packages pass, and the CI `type check` job on the Version is success. `pnpm lint` and `pnpm format:check` exit 0.
