# TOKI-134 Acceptance of milestone M1 - implementation plan

**Goal:** M1 gets its milestone record `docs/acceptance/milestone-m1.md`: the Blueprint exit check as written, one result per part with evidence and the commit it was read at, and a verdict drafted by Claude and marked pending the BA.

**Spec:** `docs/specs/2026-11-25-milestone-m1-acceptance-design.md` (R1 to R8), all four concerns decided. Tier S: documents only, no script or format change. Branch `docs/toki-134-milestone-m1-acceptance`.

## Design
- Header `Milestone: M1`, `Outcomes:` the four slugs. Sections `## Exit check` (EC1 to EC4, split as concern 1), `## Results` (EC, Evidence, Verdict, Reason), `## Verdict`, `## Result notes`.
- EC1, EC2 read from SC1 and SC2 of `repo-foundation.md`; EC3 from the machine part of SC1 of `design-system.md`; EC4 from the pull request that delivered the preview page (#148, TOKI-016), read with `gh` at the head of `main`.
- The record reads the outcome records and does not re-judge them. A part without evidence is Not accepted and the reason says it is Blocked.
- Verdict follows R4: Accepted only when all four outcomes are Accepted and every part has evidence.
- Then `acceptance-ready.sh milestone-m1`, `trace.sh` (commit only the milestone rows), the six script tests.

## AC -> step -> test
| Req | Step | Test |
| :---- | :---- | :---- |
| R1, R2 | write the record with the four parts | `acceptance-ready.sh milestone-m1` reports no gap |
| R3, R5 | each Evidence cell names a record or a line and a commit | read the cells |
| R4 | verdict by rule, marked pending | `acceptance-ready.sh` |
| R6, R7 | `trace.sh`, keep only the milestone rows | `git diff` shows one added file and the traceability rows |
| R8 | no secret, no tracker change beyond this ticket | read the diff |

## What can break (riskiest first)
1. A part cited as met without evidence: EC4 is read from the pull request itself, not from memory.
2. `trace.sh` rewriting unrelated rows: commit only the milestone rows.
