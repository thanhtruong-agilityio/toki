# List the accounts, ids and secrets the phone app needs design

Date: 2026-11-30 · Status: draft for review
Intent: docs/intents/mobile-config.md (Huy Nguyen)
Ticket: TOKI-152

## Goal
`docs/environment-config.md` lists what the server and the web app need. The phone app also needs store identifiers, Apple and Google developer accounts, signing material for iOS and Android, and push credentials, and none of these is listed. This work writes one reference document, `docs/mobile-config.md`, with every such value, its owner, whether it is a secret, where it is kept, the GitHub secret that CI reads it from, and whether it can ever be replaced. MOB-06 (mobile CI) and the first store upload then start from a known list.

## Scope
- In:
  - `docs/mobile-config.md`: the inventory of mobile values, the external values with an owner and a status, and how mobile secrets are kept.
  - The names of the GitHub secrets and variables that the mobile builds read, and the GitHub environment that holds them.
  - One line in `docs/environment-config.md` that points to the new file.
- Out (not now):
  - Creating the Apple and Google accounts, the certificate, the provisioning profile or the keystore, and storing any secret in GitHub (concern 3).
  - The workflow that reads the secrets: MOB-06.
  - Store listings, screenshots, review and the first upload, with the upload credentials (an App Store Connect API key for iOS, a Google Play service account for Android): the upload ticket adds them to the inventory and the external values list.
  - The server variables for sending push: the push ticket in the Backlog adds them to `docs/environment-config.md` (concern 5).
  - Any change to the web rows of `docs/environment-config.md` or to `.env.example`.

## Requirements
- R1. `docs/mobile-config.md` exists and has the sections "Inventory", "External values", "How mobile secrets are kept" and "Adding a value".
- R2. The inventory has one row per value and these columns: Name, Purpose, Read by, First needed by, Secret, Kept in, Replaceable, Owner.
- R3. "Name" is the GitHub secret or variable name for a value that CI reads, and a plain description for a value that only a person uses (an account, a store setting).
- R4. "Read by" names the reader: the iOS build job, the Android build job, the app config, a person, or "the server (push ticket)".
- R5. "First needed by" names the ticket or step that first needs the value: MOB-06, the first store upload, or the push ticket.
- R6. "Kept in" is one of: the GitHub environment `mobile-signing` (secret), a GitHub repository variable (not secret), `app.config.ts` (not secret), the team's password manager, or the store console.
- R7. "Replaceable" is `no` for the iOS bundle identifier and the Android package name once an app is published under them, and states what replacing costs for every other row.
- R8. The inventory has one row each for the iOS bundle identifier and the Android package name, both kept in `app.config.ts`, not secret, with the placeholder `dev.toki.mobile` noted until the final ids are chosen (concern 1).
- R9. The inventory has one row each for the Apple Developer Program account and the Google Play Console account, read by a person, kept in the team's password manager.
- R10. The inventory has the iOS signing rows: `APPLE_TEAM_ID` (variable, not secret), `IOS_DIST_CERT_P12_BASE64`, `IOS_DIST_CERT_PASSWORD` and `IOS_PROVISIONING_PROFILE_BASE64` (secrets), each read by the iOS build job.
- R11. The inventory has the Android signing rows: `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS` and `ANDROID_UPLOAD_KEY_PASSWORD` (secrets), each read by the Android build job.
- R12. The Android rows state that the key in CI is an upload key and that Google holds the app signing key through Play App Signing (concern 6).
- R13. The inventory has one row each for the APNs authentication key and the Firebase project with its Android app config, read by "the server (push ticket)", with no variable name yet (concern 5); the push ticket decides whether the Android build also reads the Firebase app config, and adds its place then.
- R14. The external values list has one row per value that someone must supply, with the columns Value needed, Owner, Status (in hand or open) and Needed before, and covers the final app ids, both developer accounts, the iOS certificate and profile, the Android upload key, the push credentials, and the backup holder of R17.
- R15. Every row of the external values list names Huy Nguyen (product owner) as owner, or a role, and has the status `open` when this ticket merges unless the value is already in hand.
- R16. "How mobile secrets are kept" states that every secret a CI build job reads is kept in the GitHub environment `mobile-signing`, and that MOB-06 limits that environment to the default branch and names it only in the jobs that sign a build, so a pull request build cannot read it; the account sign-ins and the push credentials, which no CI job reads yet, are kept in the team's password manager.
- R17. "How mobile secrets are kept" states that each file secret (certificate, profile, keystore) is stored in `mobile-signing` as base64 text; that the original file and its password are also kept in the team's password manager, readable only by the product owner and one backup holder whom the product owner names in the external values list; and that no secret is written in a committed file, a ticket, a pull request, a log or a chat.
- R18. "Adding a value" states that the ticket that needs a new mobile value adds its row in its own pull request, as `docs/environment-config.md` does for variables.
- R19. `docs/environment-config.md` gains one sentence that names `docs/mobile-config.md` for the phone app's values, and no other line of it changes.
- R20. No committed file holds a secret, a certificate, a key, a password or a real account email; a search of the diff for `BEGIN`, `-----`, `.p12`, `.p8` file contents, base64 runs over 40 characters and `@` addresses has every match reviewed by a person, and none is a secret, a key or a real address.
- R21. `pnpm format:check` exits 0.
- R22. The iOS signing rows note that the distribution certificate and the provisioning profile expire one year after they are created, and name the product owner as the person who renews them and updates the secrets in `mobile-signing` before that date.

## Design
### Why a new file
`docs/environment-config.md` is the inventory of environment variables that the server, compose and tests read from `.env`. The mobile values are a different kind: store settings, accounts and CI secrets, read by build jobs and people, never from `.env`. The project's rule is one reference document per topic (`CLAUDE.md`, Where documents live), so the mobile values get `docs/mobile-config.md`, laid out like the web inventory so the two read alike, and the web file points to it in one sentence.

### Where secrets live
A GitHub environment, `mobile-signing`, holds the signing secrets. A job reads an environment's secrets only when it names the environment, and the environment can be limited to the default branch and to manual runs. MOB-06 names it only in the jobs that sign a build on demand; the per-pull-request build check signs nothing. `APPLE_TEAM_ID` is not a secret and is a repository variable.

### Rows in short
| Name | Read by | Secret | Kept in | Replaceable |
| :-- | :-- | :-- | :-- | :-- |
| iOS bundle identifier | app config | no | `app.config.ts` | no, once published |
| Android package name | app config | no | `app.config.ts` | no, once published |
| Apple Developer Program account | a person | yes (sign-in) | password manager | yes, by transferring the app |
| Google Play Console account | a person | yes (sign-in) | password manager | yes, by transferring the app |
| `APPLE_TEAM_ID` | iOS build job | no | repository variable | with the account |
| `IOS_DIST_CERT_P12_BASE64`, `IOS_DIST_CERT_PASSWORD` | iOS build job | yes | `mobile-signing` | yes: revoke and issue a new one |
| `IOS_PROVISIONING_PROFILE_BASE64` | iOS build job | yes | `mobile-signing` | yes: regenerate |
| `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD` | Android build job | yes | `mobile-signing` | yes, through a Play App Signing upload key reset |
| APNs authentication key | the server (push ticket) | yes | password manager until then | yes: revoke and create |
| Firebase project and Android app config | the server (push ticket) | config no, service account yes | password manager until then | yes |

## Testing
- R1 to R18 and R22 are checked by reading `docs/mobile-config.md` against this spec.
- R19 is checked with `git diff main -- docs/environment-config.md`: one added sentence.
- R20 is checked with `git diff main | grep -nE 'BEGIN|-----|[A-Za-z0-9+]{40,}={0,2}|@[a-z0-9-]+\.'`, which leaves out `/` so paths do not match; a person reviews each match, and none is a secret, a key or a real address.
- R21 is checked by running `pnpm format:check`.
- No data of a member is used.

## Data safety
- The document names secrets and their places, never their values. No account email, no team member's personal address, no certificate or key is committed.

## How each constraint in the intent is met
| Constraint | Met by |
| :---- | :---- |
| Blueprint ticket MOB-02: app ids, Apple and Google developer accounts, iOS signing certificates and Android keystore as GitHub secrets, push credentials, each with an owner. Size S | R8 to R13 list each value; R14 and R15 give each an owner. |
| Milestone MM1, outcome IM01 | MOB-06 can build and sign from a known list. |
| One app in the stores serves every company; the ids name the publisher | R8: one fixed pair of ids, chosen under the publisher's domain (concern 1). |
| Builds run on our own GitHub Actions, macOS runner for iOS, not EAS | R10, R11, R16: GitHub secrets read by the build jobs. |
| Secrets live outside git | R17, R20. |
| The list follows the shape of the web inventory and does not change the web rows | Design "Why a new file"; R19. |
| Needs TOKI-146; needed by MOB-06 | R8 replaces the placeholder of TOKI-146 when the ids are chosen; R5 names MOB-06. |
| Not in this ticket: the CI workflow, store listings and upload, sending push | Scope "Out". |

## Open questions from the intent
- What are the final iOS bundle identifier and Android package name, and under which reverse domain? Answered: concern 1 records the decision.
- Who holds the Apple Developer Program and Google Play Console accounts? Answered: concern 2 records the decision.
- Does this ticket create the accounts, certificates and keystore, or only list them? Answered: concern 3 records the decision.
- Where is the Android upload keystore backed up, and who may read it? Answered: concern 4 records the decision.
- Are push credentials listed now, or left to the push ticket? Answered: concern 5 records the decision.
- Does Android use Play App Signing? Answered: concern 6 records the decision.

## Areas of concern
1. The final ids are permanent once an app is published, and they should sit under a reverse domain the publisher owns; the product domain (`APP_DOMAIN`) is still open in `docs/environment-config.md`. Decided: record both ids as open external values, owner Huy Nguyen (product owner), needed before the first store upload; the placeholder `dev.toki.mobile` stays until then. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
2. An app published from a personal developer account shows that person's name in the stores, and moving it to a company later is a transfer. Decided: organization accounts in the publishing company's legal name (Apple needs a D-U-N-S number for that), with Huy Nguyen (product owner) as the owner who sets them up; recorded as open. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
3. Creating the accounts costs money (Apple yearly, Google once) and needs the company's legal details; the certificate and keystore need those accounts first. Decided: this ticket lists every value with an owner and a status, as TOKI-096 did for the domain and the VPS; the values are created before MOB-06 signs its first build. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
4. A lost Android key would block updates if it were the app signing key. Decided: with Play App Signing (concern 6) the key in CI is only an upload key, which Google can reset; keep the keystore file and its passwords in the team's password manager as well as in `mobile-signing`, readable by the product owner and one backup holder the product owner names (R17). Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
5. The APNs key and the Firebase service account are read by the server when it sends push, which is in the Backlog, so their variable names belong to that ticket's server work. Decided: list them now as external values with an owner and no variable name (R13), so the accounts are set up with the rest; the push ticket adds the server variables to `docs/environment-config.md`. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
6. Without Play App Signing, the keystore in CI is the only key that can sign updates, and losing it ends the app's listing. Decided: use Play App Signing; it is Google's default for new apps, and the CI key becomes an upload key (R12). Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
