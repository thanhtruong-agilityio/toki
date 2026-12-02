# QA record: TOKI-156
Ticket: TOKI-156
Spec: docs/specs/2026-11-30-mobile-local-server-design.md
Version: 727c468 (the merge commit of PR #535)
Environment: rows T1 to T7 ran on the engineer's Mac mini (macOS, GNU bash 3.2.57) in a worktree at the Version; T8 to T12, T15 and T16 in a clone at the Version (Linux, Node 22, pnpm 12.21.0), the typecheck half of T16 on the Mac; T13 reads `docs/mobile-local-server.md` (the Android emulator run of 2026-12-01 at a3b875f); the CI `tests` job of the merge commit gives `pnpm test`

Role: Dev is Huy Nguyen with Claude. QA is Huy Nguyen. Claude drafted the rows; the QA approved all 15 in chat on 2026-12-02 before any row was run. Claude ran every row for the QA.

The output of each row is in `docs/qa/TOKI-156.evidence.txt`, under the heading of its ID.

## Test matrix
| ID | Requirement | Layer | Steps | Expected | Evidence | Priority | Approved | Result | Run |
|---|---|---|---|---|---|---|---|---|---|
| T1 | R1 | command | `bash scripts/local-run.test.sh` (cases "156 R1"); take `SERVER_HOST=0.0.0.0` out of a scratch copy of `scripts/start-local.sh` and run again | with `--lan` the fake `pnpm dev` gets `SERVER_HOST=0.0.0.0` and `.env` is byte-for-byte unchanged; the scratch copy makes the R1 case fail | docs/qa/TOKI-156.evidence.txt, T1 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T2 | R2 | command | Same test run, cases "156 R2" and every case that existed before | with no option the server gets no `SERVER_HOST`, no emulator address and no warning line is printed; all earlier cases pass unchanged | docs/qa/TOKI-156.evidence.txt, T2 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T3 | R3 | command | Same run, cases "156 R3" | one case per source passes: `TOKI_LAN_HOST`, `en0`, `en1`, `hostname -I`; a link-local `en0` address is skipped | docs/qa/TOKI-156.evidence.txt, T3 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T4 | R4 | command | Same run, cases "156 R4" | no address and each bad `TOKI_LAN_HOST` (not-an-ip, 127.0.0.1, 169.254.1.1, 999.1.1.1, 1.2.3, 1.2.3.4.5, 0.0.0.0): exit 1, one sentence naming `TOKI_LAN_HOST`, nothing started | docs/qa/TOKI-156.evidence.txt, T4 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T5 | R5 | command | Same run, cases "156 R5" | the output holds the phone address with its source, the emulator address `10.0.2.2` and the warning line, with the port of `.env`; a port other than 3000 also names `EXPO_PUBLIC_TOKI_SERVER_PORT` | docs/qa/TOKI-156.evidence.txt, T5 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T6 | R6 | command | Same run, cases "156 R6"; `pnpm start:local --nope` | `--nope`, `--lan --nope` and `-lan` exit 2 with the usage and the fake `docker` records no call | docs/qa/TOKI-156.evidence.txt, T6 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T7 | R7 | command | Same run, cases "156 R7" | `NODE_ENV=production` (shell and `.env`), xtrace and a foreign listener on the server port all refuse or print no value with `--lan` | docs/qa/TOKI-156.evidence.txt, T7 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T8 | R8 | command | `pnpm vitest run apps/mobile/tests/dev`; read `apps/mobile/src/dev/server-url.ts` imports | host URIs `10.0.2.2:8081`, `192.168.1.20:8081`, `localhost:8081` give port 3000; `EXPO_PUBLIC_TOKI_SERVER_PORT` is used; `server-url.ts` imports nothing from Expo or React Native; no Vitest config or `test` script was added for the app by this ticket | docs/qa/TOKI-156.evidence.txt, T8 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T9 | R9 | command | Same Vitest run, the `EXPO_PUBLIC_TOKI_SERVER_URL` cases | the variable replaces the whole address; a trailing slash is dropped | docs/qa/TOKI-156.evidence.txt, T9 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T10 | R10 | command | Same Vitest run, the release-build case | `buildServerUrl(..., false)` is `null` whatever the variables say | docs/qa/TOKI-156.evidence.txt, T10 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T11 | R11 | command | `npx expo export --platform ios` and `--platform android`; search each bundle for `Calling /healthz`; the same with `--dev` as control; read `src/app/dev/server-check.tsx` | none in either release bundle, found in the `--dev` export; the route redirects to `/` outside `__DEV__` | docs/qa/TOKI-156.evidence.txt, T11 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T12 | R12 | command | `npx expo prebuild -p android --no-install` in a scratch copy (deleted afterwards); grep `usesCleartextTraffic` under `android/app/src` | `android:usesCleartextTraffic="true"` in `debug` (and `debugOptimized`) and not in `main` | docs/qa/TOKI-156.evidence.txt, T12 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T13 | R13 | manual | Read `docs/mobile-local-server.md`, Android emulator section | date, commit, API level, the host Metro gave, the address shown and `ok (593 ms)`; the route showed `ok` | docs/qa/TOKI-156.evidence.txt, T13 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 (reading of the run of 2026-12-01) |
| T15 | R15 | command | `git diff <base> <Version> -- README.md CLAUDE.md .claude/rules/mobile.md` | all three describe `--lan`, the two addresses and `/dev/server-check` | docs/qa/TOKI-156.evidence.txt, T15 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T16 | R16 | command | `pnpm typecheck`, `pnpm lint`, `pnpm format:check` at the Version; the CI `tests` job of the merge commit for `pnpm test` | all exit 0 | docs/qa/TOKI-156.evidence.txt, T16 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |

## Not covered
- R14. No Android phone was at hand when the ticket was tested; `docs/mobile-local-server.md` says so, and the product owner adds the run when a phone is available.

## Result notes
- T13: the row is a reading of the record of the emulator run of 2026-12-01 at a3b875f, the tip of the ticket branch; it was not repeated at the Version. The QA may ask for it.
- T16: `pnpm test` is the CI `tests` job on the Version, success. `pnpm typecheck` exits 0 on the Mac for every package.
