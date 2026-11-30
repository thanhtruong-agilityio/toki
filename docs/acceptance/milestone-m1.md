# Acceptance: milestone M1
Milestone: M1
Outcomes: claude-project-setup, environment-config, repo-foundation, design-system

## Exit check
Source: the exit check of milestone M1 in the Blueprint plan, copied as written, then split into four yes-or-no parts without changing its meaning (spec concern 1):

> pnpm dev runs, CI is green, and the component preview page passes its browser test (prototype class names, resolved colours in both looks, accent, density, the 719 and 720 px rules, fonts loaded, no sideways scroll at 360, 900 and 1280 px) and its by-eye comparison with the prototype is recorded in the pull request.

- EC1. `pnpm dev` runs.
- EC2. CI is green.
- EC3. The component preview page passes its browser test. The browser test covers: prototype class names, resolved colours in both looks, accent, density, the 719 and 720 px rules, fonts loaded, no sideways scroll at 360, 900 and 1280 px.
- EC4. Its by-eye comparison with the prototype is recorded in the pull request. The pull request is the one that delivered the preview page (TOKI-016, #148); the comparison is a comment or a section of the description (spec concern 2).

## Results
The parts are read from the outcome records, which name their own commit; the part that needs a check of its own (EC4) is read with `gh` at the head of `main` on 2026-11-30, `1d682d5`. This record reads the outcome records as they are and does not re-judge them.

| EC | Evidence | Verdict | Reason |
|---|---|---|---|
| EC1 | SC1 of `docs/acceptance/repo-foundation.md` (line A1 of `docs/acceptance/repo-foundation.evidence.txt`, read at fda229a) | Accepted | SC1 of I01 is Accepted: the BA's own run of `pnpm dev` at fda229a started its processes, two of them listening on a TCP port, and none was left after the script stopped it. |
| EC2 | SC2 of `docs/acceptance/repo-foundation.md` (lines A2, A2W and A3 of the evidence file, read at fda229a) | Accepted | SC2 of I01 is Accepted: the latest completed run of `ci.yml` on `main` at fda229a concluded success with 7 of 7 jobs success. This record did not read CI again at a later commit. |
| EC3 | SC1 of `docs/acceptance/design-system.md`, machine part (lines P1 and P1M of `docs/acceptance/design-system.evidence.txt`, read at 77d1f47) | Not accepted | At 77d1f47 the browser test of the preview page passes 121, fails 0 and skips 4, and a changed title makes one test fail (P1M). The 4 skipped tests are `test.fixme`: the fonts section, its prototype line, the seven `.woff2` responses and the six screenshots. "Fonts loaded" is in the list this part names, and no test shows it at 77d1f47, so the part is not shown; a skipped test is not a pass. SC1 of I02 is Not accepted. |
| EC4 | Pull request #148 (TOKI-016), read with `gh` at 1d682d5 | Not accepted | Blocked: no by-eye comparison is recorded. The description of #148 says the by-eye record is "to be signed by the reviewer" and holds no filled table; its only comment is a code review that says the browser tests were not run, and the pull request has no submitted review. The follow-up pull request #500 (TOKI-016 reopened) is open, a draft, and its by-eye tables are empty. |

## Verdict
Not accepted
By: BA, pending Thanh Truong (drafted by Claude on 2026-11-30 from the four outcome records and the pull request of EC4)

Reason: the milestone is Accepted only when every outcome is Accepted and every part of the exit check has evidence (spec R4, concern 3, no exception). Two of the four outcomes are not accepted (`repo-foundation`, `design-system`) and two of the four parts are not shown (EC3, EC4):
- `claude-project-setup` (I16): Accepted. `environment-config` (I17): Accepted.
- `repo-foundation` (I01): Not accepted. Its three criteria are met at fda229a (EC1 and EC2 rest on them); the verdict follows the rule that the QA rows of its tickets must pass.
- `design-system` (I02): Not accepted. SC2, SC3 and SC4 are Accepted; SC1 is not, because its by-eye part is Blocked and four browser tests are `test.fixme`.
- EC3 and EC4 have the same cause: the fonts and the by-eye comparison of the preview page, which pull request #500 is meant to deliver.

## Result notes
- EC4 can be shown when the by-eye tables of pull request #500 (or a later pull request the BA names) are filled by a person other than the author; the spec names #148, so the BA decides whether a later pull request counts.
- EC1 and EC2 were read at fda229a and not repeated at the head of `main`; the CI state of `main` today is not part of this record.
- The commit of EC3 is 77d1f47 (the run of the I02 record), not the head of `main`; `main` has moved since.
- This record changes no outcome record, no QA record and no ticket on the tracker beyond its own.
