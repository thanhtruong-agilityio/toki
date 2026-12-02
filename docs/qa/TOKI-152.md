# QA record: TOKI-152
Ticket: TOKI-152
Spec: docs/specs/2026-11-30-mobile-config-design.md
Version: 85d112d (the merge commit of PR #532)
Environment: every row reads the files of the Version with `git show` in a clone of the repository (Linux, Node 22, pnpm 12.21.0); T21 runs `pnpm format:check` in a checkout at the Version

Role: Dev is Huy Nguyen with Claude. QA is Huy Nguyen. Claude drafted the rows; the QA approved all 22 in chat on 2026-12-02 before any row was run. Claude ran every row for the QA.

The output of each row is in `docs/qa/TOKI-152.evidence.txt`, under the heading of its ID.

## Test matrix
| ID | Requirement | Layer | Steps | Expected | Evidence | Priority | Approved | Result | Run |
|---|---|---|---|---|---|---|---|---|---|
| T1 | R1 | command | List the `## ` headings of `docs/mobile-config.md` | `Adding a value`, `Inventory`, `External values`, `How mobile secrets are kept` all present | docs/qa/TOKI-152.evidence.txt, T1 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T2 | R2 | command | Print the header row of each table under Inventory | every table has the columns Name, Purpose, Read by, First needed by, Secret, Kept in, Replaceable, Owner, in that order | docs/qa/TOKI-152.evidence.txt, T2 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T3 | R3 | command | Read the Name cell of every row | CI-read values are the GitHub secret or variable name; account and store-setting rows are plain descriptions | docs/qa/TOKI-152.evidence.txt, T3 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T4 | R4 | command | List the distinct Read by cells | only: the iOS build job, the Android build job, the app config, a person, the server (push ticket) | docs/qa/TOKI-152.evidence.txt, T4 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T5 | R5 | command | List the distinct First needed by cells | only: MOB-06, the first store upload, the push ticket | docs/qa/TOKI-152.evidence.txt, T5 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T6 | R6 | command | List the distinct Kept in cells | only: `mobile-signing`, a GitHub repository variable, `app.config.ts`, the team's password manager, the store console (or "until then" forms of the password manager) | docs/qa/TOKI-152.evidence.txt, T6 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T7 | R7 | command | Read the Replaceable cell of every row | `no, once published` for both app ids; a stated cost for every other row | docs/qa/TOKI-152.evidence.txt, T7 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T8 | R8 | command | Read the two Store identifiers rows | iOS bundle identifier and Android package name; `app.config.ts`; not secret; placeholder `dev.toki.mobile` noted | docs/qa/TOKI-152.evidence.txt, T8 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T9 | R9 | command | Read the Developer accounts rows | Apple Developer Program and Google Play Console; read by a person; kept in the password manager | docs/qa/TOKI-152.evidence.txt, T9 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T10 | R10 | command | Read the iOS signing rows | `APPLE_TEAM_ID` (variable, not secret), `IOS_DIST_CERT_P12_BASE64`, `IOS_DIST_CERT_PASSWORD`, `IOS_PROVISIONING_PROFILE_BASE64` (secrets), each read by the iOS build job | docs/qa/TOKI-152.evidence.txt, T10 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T11 | R11 | command | Read the Android signing rows | the four `ANDROID_UPLOAD_*` secrets, each read by the Android build job | docs/qa/TOKI-152.evidence.txt, T11 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T12 | R12 | command | Read the text of the Android signing section | says the CI key is an upload key and Google holds the app signing key through Play App Signing | docs/qa/TOKI-152.evidence.txt, T12 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T13 | R13 | command | Read the Push rows and their note | APNs key and Firebase project/app config, read by the server (push ticket), no variable name; the note says the push ticket decides the names and whether Android reads the Firebase config | docs/qa/TOKI-152.evidence.txt, T13 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T14 | R14 | command | Read the External values table | columns Value needed, Owner, Status, Needed before; rows for app ids, both accounts, iOS certificate and profile, Android upload key, push credentials, backup holder | docs/qa/TOKI-152.evidence.txt, T14 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T15 | R15 | command | Read Owner and Status of each External values row | owner Huy Nguyen (product owner) or a role; status `open` | docs/qa/TOKI-152.evidence.txt, T15 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T16 | R16 | command | Read How mobile secrets are kept | secrets read by CI are in `mobile-signing`; MOB-06 limits it to the default branch and names it only in signing jobs; account sign-ins and push credentials are in the password manager | docs/qa/TOKI-152.evidence.txt, T16 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T17 | R17 | command | Read the same section | file secrets stored as base64 in `mobile-signing`; originals and passwords also in the password manager, readable by the product owner and one named backup holder; no secret in a file, ticket, PR, log or chat | docs/qa/TOKI-152.evidence.txt, T17 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T18 | R18 | command | Read Adding a value | the ticket that needs a new value adds its row in its own PR | docs/qa/TOKI-152.evidence.txt, T18 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T19 | R19 | command | `git diff <base> <Version> -- docs/environment-config.md` | one added sentence naming `docs/mobile-config.md`; no other line changed | docs/qa/TOKI-152.evidence.txt, T19 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T20 | R20 | command | Run the R20 search on the diff of #532 against its base and review every match | every match is reviewed; none is a secret, key or real address (the only match is the command quoted in the plan) | docs/qa/TOKI-152.evidence.txt, T20 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T21 | R21 | command | `pnpm format:check` at the Version | exit 0 | docs/qa/TOKI-152.evidence.txt, T21 | P2 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |
| T22 | R22 | command | Read the iOS signing section | certificate and profile expire one year after creation; the product owner renews them and updates `mobile-signing` before that date | docs/qa/TOKI-152.evidence.txt, T22 | P1 | QA Huy Nguyen, 2026-12-02 | Pass | Claude for QA Huy Nguyen, 2026-12-02 |

## Not covered
- None: every requirement R1 to R22 has a row.

## Result notes
- T20: the search of the diff has one match, line 131 of the diff, the R20 command quoted in `docs/plans/TOKI-152.md`; no secret, key or real address.
