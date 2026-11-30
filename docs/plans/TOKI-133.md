# TOKI-133 Acceptance of the design system - implementation plan

**Goal:** I02 design-system gets an acceptance record that judges its four Success Criteria on one commit `C` of `main`, with the verdict drafted and marked pending until the BA confirms it.

**Spec:** `docs/specs/2026-11-25-design-system-acceptance-design.md` (R1 to R12), all six concerns decided. Tier M. Branch `docs/toki-133-design-system-acceptance`. Documents and one bash script; no existing file changes except `docs/traceability.md` (one row). `C` is the head of `main` when the checks run (named in each evidence cell).

## Design
- **Criteria first.** The BA (Thanh Truong) confirmed SC1 to SC4 as written, in chat, on 2026-11-30, before any official run; `## Confirmed` carries that date.
- **SC1. The component preview page matches the prototype.** Machine part P1: `e2e/component-preview.spec.ts` run with Chromium and Playwright in a temporary worktree of `C` (passed, failed, skipped; a skipped test is not a pass), paired with P1M (the title of `apps/web/preview.html` changed: a test must fail). By-eye part: the QA compares the page with the prototype they hold and pastes the result; until then it is Blocked and SC1 is Not accepted. QA rows of TOKI-009, TOKI-010, TOKI-012 to TOKI-016 are cited only after their re-run at `C` (`R <KEY> <IDs>`) equals their Expected.
- **SC2. The Undo pattern exists.** U1: the Vitest files of the pattern (`useUndo`, `actions`) plus one probe written into the temporary worktree (`run` on `pinMessage` shows the toast with Undo and Undo calls `undo` once); U1M changes `pinMessage` to `none` and tests and probe must fail. QA rows of TOKI-093 for the Undo action, re-run at `C`.
- **SC3. The confirmation pattern exists.** C1: the Vitest files of `ConfirmDialog` and of the patterns, plus a probe (the target is named, Cancel has focus, Delete calls `onConfirm` once, Cancel does not, `hasFormContent` tells empty from filled); C1M removes the `onConfirm` call. QA rows of TOKI-093 for confirmation and unsaved forms, re-run at `C`.
- **SC4. The date-rule pattern exists.** D1: the Vitest files of `packages/shared/tests/datetime` plus a probe (`formatTime`, `formatCountdown`, `validateDateTime` on one example each); D1M shifts the past test. QA rows of TOKI-094, re-run at `C`.
- **Re-runs are not new rows.** `R <KEY> <IDs>` runs a QA script at `C`; a QA row is cited only if its re-run line equals its Expected, otherwise the record says the requirement no longer holds.
- **Failed and Blocked rows (concern 3).** Each failed or Blocked row of the twelve QA records appears once, as bearing on a criterion or not bearing on one; the BA confirms the readings.
- **Verdict.** `Not accepted` is expected (`acceptance-ready.sh` needs all twelve tickets to pass QA); the reason of each criterion is written; `By: BA, pending Thanh Truong`.
- Same discipline as the QA tickets: every claim in the notes has an evidence line; one `BASE` temporary folder; a `CLEAN` last line; two identical runs; a paired run for every check that must fail; no secret; no `.env`.

## AC -> step -> test
| Req | Step | Test |
| :---- | :---- | :---- |
| R1, R2 | 1. BA confirms the four criteria in chat | `Confirmed` in the record names the BA and a date not later than any run |
| R4, R5, R6 | 2. Write `design-system.checks.sh` (P1, U1, C1, D1, `R`, each with its mutation) | mutated runs: the matching line changes; two identical runs |
| R3, R7 | 3. Run the checks, re-run the QA rows at `C`, draft the record | every cell of Evidence names a row or a line and `C` |
| R8, R9 | 4. Verdict drafted (pending), `trace.sh` | the twelve rows of the table show the verdict |
| R10, R11, R12 | 5. Checks | `git diff` shows added files and one traceability row; six script tests pass; no secret; no tracker action beyond this ticket |

## What can break (riskiest first)
1. A QA row cited for a requirement that no longer holds: each cited row is re-run at `C` and compared with its Expected first.
2. The browser test needs the ports 5173 and 3000; the script never stops another process, so a running development server makes P1 Blocked (the QA stops it first).
3. By-eye part depends on the QA: the record stays honest while it is Blocked (SC1 Not accepted, never Accepted).
4. A mutated worktree left behind: one `BASE` folder, the `EXIT` trap and the `CLEAN` line.
