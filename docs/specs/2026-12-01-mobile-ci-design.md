# Check the mobile app in CI design

Date: 2026-12-01 · Status: approved
Intent: docs/intents/mobile-ci.md (Huy Nguyen)
Ticket: TOKI-157

## Goal

CI type-checks, lints and tests `apps/mobile` only through the root scripts, and nothing in CI proves that Metro can still bundle the app or that the Android app can be built and signed. This work adds a `mobile` job to the CI workflow that bundles the app for Android and iOS with `expo export` and runs the date and time check of TOKI-151 on every pull request that touches the app, and a workflow that an engineer starts by hand to build a signed Android app on GitHub Actions and download it. The signed build reads its secrets only from the GitHub environment `mobile-signing`, which only the default branch can use. The iOS build on a macOS runner is left to a later ticket (concern 4).

## Scope

- In:
  - A `mobile` job in `.github/workflows/ci.yml` and a `mobile` check in `.github/scripts/changed.sh`, with its cases in `changed.test.sh`.
  - The root script `pnpm mobile:check` and the `check` script of `apps/mobile`: `expo export` for Android and iOS, offline, then `intl:expected --check`.
  - A new workflow `.github/workflows/mobile-build.yml`, started by hand, with one job `android` that builds a signed release APK and AAB and keeps them as an artifact.
  - The `mobile-signing` environment limited to `main`, set by the product owner and recorded in `docs/mobile-config.md`.
  - The lines for the new job, workflow and script in `CLAUDE.md`, `.claude/rules/workflows.md`, `.claude/rules/mobile.md` and `docs/mobile-config.md`.
- Out (not now):
  - A Gradle build on every pull request (concern 2).
  - Starting the Android build on a push to `main` (concern 3).
  - The iOS build on a macOS runner (concern 4).
  - An unsigned build while the signing secrets do not exist (concern 5).
  - The mobile test harness (MOB-07), store uploads and their credentials, push credentials, and creating the accounts, the certificate or the keystore (MOB-02, concern 3).

## Requirements

- R1. `.github/scripts/changed.sh mobile` prints `run=true` when the pull request changes a file under `apps/mobile/`, under the folder of a workspace package that `apps/mobile/package.json` depends on (today `packages/shared/` and `packages/i18n/`), or one of the common files that every check already reads; it prints `run=false` otherwise, and `run=true` when there is no base commit. Check: new cases in `.github/scripts/changed.test.sh` for a file of `apps/mobile`, of `packages/shared`, of `packages/i18n`, of `apps/web` only (skip), of `docs` only (skip), and with no `BASE_SHA` (run).
- R2. `changed.test.sh` fails when `apps/mobile/package.json` depends on a `@toki/*` package whose folder is not in the `mobile` list of `changed.sh`, so a new dependency of the app cannot be forgotten. Check: the case passes on the real files and fails on a copy of `package.json` with `@toki/client-core` added.
- R3. `ci.yml` has a job with the name `mobile` on `ubuntu-latest` that, like the other jobs, always starts and reports, runs `changed.sh mobile`, and when it prints `run=true` sets up pnpm and Node from `.nvmrc` with the pnpm cache, runs `pnpm install --frozen-lockfile`, then runs `pnpm mobile:check`. The job has no `needs`, no `continue-on-error`, no job-level `if`, no `environment` and no `secrets` reference. Check: read the job; a pull request run lists `mobile` as its own check.
- R4. The root `package.json` has the script `mobile:check`, which runs `pnpm --filter @toki/mobile check`. Check: `pnpm mobile:check` from the root runs the steps of R5 and R6.
- R5. The `check` script of `apps/mobile` runs `expo export --platform android` and then `expo export --platform ios` with `EXPO_OFFLINE=1`, each into an output folder that git, ESLint and Prettier already ignore, and exits non-zero when either export fails. Check: `pnpm mobile:check` exits 0 on the branch; with the `.js` to `.ts` fallback removed from a scratch copy of `apps/mobile/metro.config.js`, it exits non-zero at the Android export; `git status` is clean after both runs.
- R6. After the two exports, the `check` script runs `pnpm --filter @toki/mobile intl:expected --check` (TOKI-151, R8) and exits non-zero when it does. Check: with one entry of `apps/mobile/src/dev/intl-expected.json` changed in a scratch copy, `pnpm mobile:check` exits non-zero and names the case.
- R7. The type check, lint and unit tests of `apps/mobile` stay in the existing jobs, which already reach it: `type check` runs `pnpm typecheck`, whose `pnpm -r run typecheck` runs the `typecheck` script of `@toki/mobile`; `lint` runs `eslint .` over the whole repository; `tests` runs `vitest run`, whose `apps/*` project picks up `apps/mobile/tests/`. The `mobile` job does not run them again (concern 1). Check: on a scratch branch, a type error in `apps/mobile/src` fails `pnpm typecheck`, an unused variable there fails `pnpm lint`, and a failing test in `apps/mobile/tests/` fails `pnpm test`; `changed.sh typecheck` and `changed.sh tests` print `run=true` for a file of `apps/mobile`.
- R8. No other job of `ci.yml` and no other check of `changed.sh` changes. Check: `git diff main -- .github/workflows/ci.yml` adds only the `mobile` job and its comment line; the existing cases of `changed.test.sh` pass unchanged.
- R9. `.github/workflows/mobile-build.yml` is named `Mobile build`, starts only on `workflow_dispatch` with no inputs, declares `permissions: contents: read`, and has one job `android` that names `environment: mobile-signing`. Check: read the file; it has no `pull_request`, `pull_request_target`, `push` or `schedule` trigger.
- R10. The first step of `android` checks that each of `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS` and `ANDROID_UPLOAD_KEY_PASSWORD` is set; when one or more is empty, it prints the names of the missing secrets (never a value), says that they are added to `mobile-signing` as `docs/mobile-config.md` lists, and fails before any build step, so no unsigned build is made (concern 5). Check: a run of the workflow from `main` before the secrets exist fails at that step and its log names the four secrets.
- R11. With the secrets set, `android` sets up pnpm, Node from `.nvmrc` and Java 17, installs the workspace, runs `expo prebuild --platform android --no-install` in `apps/mobile`, writes the keystore from its base64 secret into `$RUNNER_TEMP`, and runs `./gradlew assembleRelease bundleRelease` with the signing given as `android.injected.signing.*` Gradle properties read from the environment; no signing value is written into `app.config.ts`, a Gradle file or any committed file (concern 7). Check: read the workflow; `git diff main` shows no signing value in `apps/mobile`.
- R12. `android` uploads the release APK and AAB as one artifact named `toki-android-<run number>`, kept 7 days, and deletes the keystore file in a step that runs even when an earlier step failed. Check: a successful run lists the artifact with both files; the delete step has `if: always()`.
- R13. No secret value reaches the log: every secret is passed to a step through `env:`, no step uses `set -x`, no step prints the environment, and Gradle runs without `--info` or `--debug`; the `-P` signing values are read from those variables inside the script, never written as `${{ secrets.* }}` in a `run:` line. Check: read the workflow for `set -x`, `env`, `printenv`, `--info`, `--debug` and `secrets.` inside a `run:` line, and find none. A search of the log proves little, because GitHub masks a registered secret as `***`.
- R14. A successful run writes to its job summary the SHA-256 fingerprint of the certificate that signed the APK (`apksigner verify --print-certs`), which matches the upload certificate kept by the product owner and is not the Android debug certificate. Check: one run from `main` after the secrets are stored; the fingerprint in the summary equals the recorded one (concern 5).
- R15. The environment `mobile-signing` allows deployments only from `main`; the product owner sets it in the repository settings, because it needs an admin. Check: a run of `Mobile build` started from another branch is refused before `android` starts, and the settings page shows the branch rule; the result is recorded in the QA record.
- R16. No job that a pull request starts can read `mobile-signing`: `ci.yml` names no environment and no secret, and `mobile-build.yml` has no pull request trigger. Check: `grep -nE "environment:|secrets\." .github/workflows/ci.yml` prints nothing.
- R17. `docs/mobile-config.md`, which TOKI-152 (MOB-02) creates, ("How mobile secrets are kept") names `mobile-build.yml`, job `android`, as the only reader of the four Android secrets, states the branch rule of R15, says how to start a build (Actions, `Mobile build`, `Run workflow` from `main`) and where to download it, and says that the iOS build job is not built yet and the iOS secrets have no reader until it is.
- R18. `CLAUDE.md` ("Common commands") has a row for `pnpm mobile:check`; `.claude/rules/mobile.md` (Commands) lists it with what it runs; `.claude/rules/workflows.md` describes the `mobile` job and the `Mobile build` workflow, and names `changed.sh mobile`.
- R19. `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `bash .github/scripts/changed.test.sh` exit 0 at the root, and every check of the pull request that delivers this ticket passes, `mobile` included.
- R20. The check `mobile` is added to the required status checks of `main`, next to the existing checks; the product owner sets it in the repository settings, because it needs an admin, after the first pull request run that reports it. Check: the branch protection of `main` lists `mobile`; the result is recorded in the QA record.

## Design

### Files

```
.github/
  workflows/ci.yml              the mobile job (R3)
  workflows/mobile-build.yml    new: Mobile build, workflow_dispatch, job android (R9 to R14)
  scripts/changed.sh            the mobile check (R1)
  scripts/changed.test.sh       the mobile cases and the dependency case (R1, R2)
package.json                    the script mobile:check (R4)
apps/mobile/package.json        the script check (R5, R6)
docs/mobile-config.md           the reader of the Android secrets, the branch rule, how to run a build (R17)
CLAUDE.md, .claude/rules/mobile.md, .claude/rules/workflows.md   (R18)
```

### The mobile job

The job follows the pattern of the other jobs of `ci.yml`: one root script, Node from `.nvmrc`, no secret, and steps skipped by `changed.sh` when the pull request touches nothing the app depends on. A job of its own keeps the bundle check visible as one required check, and keeps the web jobs at their current speed: a pull request that touches only `apps/web` or `apps/server` skips the steps of `mobile`. `EXPO_OFFLINE=1` stops the Expo CLI from calling Expo's servers, so the export needs no account and no network beyond the package install. About 30 seconds per platform on Linux, as measured in the TOKI-146 review.

### The Android build

```
workflow_dispatch (from main)
  -> job android, environment mobile-signing (refused on another branch)
     1. check the four secrets are set          -> else fail, names only (R10)
     2. pnpm, Node, Java 17, install
     3. expo prebuild --platform android --no-install (apps/mobile/android, not committed)
     4. keystore base64 -> $RUNNER_TEMP/upload.keystore
     5. gradlew assembleRelease bundleRelease -P android.injected.signing.*
     6. apksigner fingerprint -> job summary (R14)
     7. upload APK + AAB, 7 days (R12)
     8. always: delete the keystore file
```

The release APK is for installing on a phone; the AAB is the form Google Play takes, kept for the upload ticket. Both are signed with the upload key (MOB-02, R12). The Gradle properties `android.injected.signing.store.file`, `.store.password`, `.key.alias` and `.key.password` sign the build without changing the generated native folder, which is never committed (TOKI-146, R13).

### Errors

- A secret is missing -> the names, the place to add them, fail before building (R10).
- A run from a branch other than `main` -> GitHub refuses the environment and the job does not start (R15).
- The export fails -> the `mobile` check fails with Metro's message, which names the file it could not resolve (R5).

## Testing

- R1, R2 and R8 are checked by `bash .github/scripts/changed.test.sh`.
- R3 and R16 are checked by reading the workflow and by the run of the delivering pull request.
- R4 to R6 are checked by running `pnpm mobile:check`, and by the two scratch changes of R5 and R6 (not committed).
- R7 is checked by the three scratch changes on a scratch branch, run locally (not pushed).
- R9 to R13 are checked by reading `mobile-build.yml` and by a run from `main` after the merge: before the secrets exist it fails at R10's step.
- R14 and the success parts of R11 and R12 are checked by one run from `main` after the product owner stores the secrets (concern 5).
- R15 is checked by a run from another branch, after the product owner sets the branch rule.
- R17 and R18 are checked with `git diff main` of the named files.
- R20 is checked in the settings of `main`, after the product owner adds the check.
- R19 is checked by running the five commands and by the checks of the pull request.
- No member data is used. No secret value is written in the QA record, a pull request or a chat; R14 records a certificate fingerprint, which is public.

## How each constraint in the intent is met

| Constraint | Met by |
| :--- | :--- |
| Blueprint ticket MOB-06 "Mobile CI": typecheck, lint and unit tests in the existing workflow, a build check per pull request, iOS and Android builds on GitHub Actions on demand. Size M | R7 (existing jobs), R3 to R6 (build check), R9 to R14 (Android on demand); the iOS build is concern 4. |
| Milestone MM1, outcome IM01, exit check "CI builds iOS and Android" | Android: R9 to R14. iOS: concern 4 leaves it to a later ticket, so this part of the exit check stays open. |
| Needs MOB-03, MOB-02, MOB-04 | `apps/mobile` exists; R10 and R17 use MOB-02's names and `docs/mobile-config.md`; R7 relies on the lint rules of MOB-04 through `pnpm lint`. |
| Builds on our own GitHub Actions, macOS runner for iOS, no hosted build service | R9: GitHub Actions. The macOS runner comes with the iOS ticket (concern 4). |
| CI runs one root script per job, uses no secret, every job always starts and reports; `changed.sh` skips | R3, R4, R1. The secrets are read only in `mobile-build.yml`, a separate workflow (R16). |
| Secrets only in `mobile-signing`, limited to the default branch, named only in the signing jobs | R9, R15, R16. |
| Native folders generated by `expo prebuild`, never committed | R11: prebuild in the run; R5 leaves git clean. |
| `expo export` for iOS and Android with `EXPO_OFFLINE=1` (TOKI-146 review) | R5. |
| `intl:expected --check` on every pull request (TOKI-151, concern 5) | R6; concern 6. |
| Android first; iOS later | R9 to R14 build Android; concern 4. |
| Workflow rules: no pull request text in `run:` except through `env:` | `ci.yml` adds no pull request text; `mobile-build.yml` has no inputs and passes secrets through `env:` (R13). |
| Not in this ticket: MOB-07, store uploads, push credentials, creating accounts | Scope "Out". |

## Open questions from the intent

- Do the mobile checks become new jobs of `ci.yml`, or steps added to the existing jobs, and how does `changed.sh` decide that a pull request touches mobile? Answered: concern 1 records the decision.
- Does the per-pull-request build check stop at `expo export`, or also build the Android app (Gradle, debug, unsigned) on every pull request, given the extra minutes? Answered: concern 2 records the decision.
- Are the on-demand builds started by hand only (`workflow_dispatch`), or also on every push to `main`? Answered: concern 3 records the decision.
- Is the iOS build on the macOS runner in this ticket, even though iOS device checks are deferred, given its runner minutes cost more? Answered: concern 4 records the decision.
- Does an on-demand build without the signing secrets (which do not exist yet) produce an unsigned build, or wait until MOB-02's values are in hand? Answered: concern 5 records the decision.
- Does this ticket run `intl:expected --check` of TOKI-151 on every pull request, or leave it until that ticket is built? Answered: concern 6 records the decision.

## Areas of concern

1. Steps added to the existing jobs would slow the web checks, and a second run of the type check, lint and tests would add minutes for nothing, since the root scripts already reach `apps/mobile`. Decided: one new job `mobile` for the checks that only the app needs (the two exports and the date and time check, R3 to R6); the type check, lint and tests of the app stay in the existing jobs, which already run them (R7); `changed.sh mobile` reads `apps/mobile/` and the folders of the workspace packages the app depends on, and a test keeps that list in step with `apps/mobile/package.json` (R1, R2). Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
2. A Gradle build on every pull request would catch a broken native build sooner, but adds several minutes to every pull request that touches the app. Decided: the per-pull-request check stops at `expo export` (R5); a broken native build is found by the on-demand build (R11) or on the emulator. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
3. A build on every push to `main` would keep a fresh APK, but spends minutes on commits that change nothing in the app and needs the signing secrets on every merge. Decided: started by hand only, through `workflow_dispatch` (R9); a push trigger can be added later. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
4. The iOS build needs a macOS runner and the iOS signing secrets, and iOS checks on devices are deferred. Leaving it out means the IM01 exit check "CI builds iOS and Android" is met for Android only. Decided: no iOS build in this ticket; `docs/mobile-config.md` says the iOS build job is not built yet (R17); the product owner adds a mobile ticket to the Blueprint for the iOS build on a macOS runner, and the IM01 exit check stays open for iOS until that ticket is done. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
5. The signing secrets do not exist yet (MOB-02, concern 3), so no signed build can run when this ticket is built. Decided: no unsigned build is made; the workflow is built and merged now, and fails with the names of the missing secrets until they are stored (R10); the QA rows of R11 (success), R12 (success) and R14 are Blocked until the product owner stores the four Android secrets, so the ticket stays `in-qa` until then. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
6. `intl:expected --check` exists only once TOKI-151 is built. Decided: the `mobile` job runs it on every pull request (R6), and development of this ticket starts after TOKI-151 is merged, so the script exists, and after TOKI-152 is merged, so `docs/mobile-config.md` exists for R17. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
7. A signing configuration written by a config plugin or into `app.config.ts` would put signing paths into the app's configuration and could reach a local build. Decided: sign only in the workflow, through the `android.injected.signing.*` Gradle properties, with the keystore in `$RUNNER_TEMP`, deleted at the end of every run (R11, R12). Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
8. The repository is public, so the artifact of a build can be downloaded by any signed-in GitHub user while it is kept. The APK holds no secret and no server address (the member types it, MOB-20), and the upload key is not in it. Decided: accept this and keep the artifact 7 days, as the other artifacts of CI (R12). Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
9. The branch rule of `mobile-signing` and the required checks of `main` are repository settings that need an admin, and cannot be set by a pull request. Decided: the product owner sets both when the ticket is developed (R15, R20), and the QA record holds the checks; `docs/mobile-config.md` states it (R17). Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
