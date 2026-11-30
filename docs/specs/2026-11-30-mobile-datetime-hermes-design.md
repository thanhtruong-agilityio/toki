# Check the date and time rules on the phone's JavaScript engine design

Date: 2026-11-30 · Status: draft for review
Intent: docs/intents/mobile-datetime-hermes.md (Huy Nguyen)
Ticket: TOKI-151

## Goal
The shared date and time rules (TOKI-094) and the number format of `@toki/i18n` use `Intl` with a named IANA zone and the `en-GB` and `vi` languages. Their tests run only under Node, which ships full ICU data. The phone app runs the same code on Hermes, whose `Intl` depends on the platform. This work runs the same cases on Hermes in the development build on the Android emulator (the iOS run comes later, concern 7), compares each result with Node's, records the outcome, and closes any gap with an `Intl` polyfill that only `apps/mobile` loads. Engineers then know, before MOB-08 to MOB-18 build screens, whether the app needs a polyfill and what it costs.

## Scope
- In:
  - A fixed table of cases (functions, instants, zones, languages) that covers every requirement of the date and time rules that reads `Intl`, and `formatNumber` of `@toki/i18n`.
  - A Node script that runs the cases and writes the expected results to a committed file.
  - A development-only screen in `apps/mobile` that runs the same cases on Hermes and reports each difference.
  - One run on an Android emulator, recorded in `docs/mobile-intl-check.md`. The run on an iOS simulator is deferred (concern 7).
  - An `Intl` polyfill loaded only by `apps/mobile`, if a case fails, and its added size.
- Out (not now):
  - Running the Vitest files themselves on Hermes (concern 1). The test harness: MOB-07. Mobile CI: MOB-06.
  - i18n on native (MOB-17) and any screen a member sees.
  - Any change to `packages/shared`, `packages/i18n` or the web app, unless a case shows a bug that Node also has (concern 3).
  - `Intl.Collator` in `packages/client-core/src/conversations/names.ts`: it is recorded as three record-only cases (R6), but a gap there is left to MOB-21 (concern 6).
- Change to the skeleton (TOKI-146): that spec makes `src/app/index.tsx` the only screen (its R6) and sets `"main"` to `expo-router/entry` (its Layout). This ticket deliberately adds a second, development-only route (R10, R12) and, only when a polyfill is needed, changes `"main"` to `./index.ts` (R15). The TOKI-146 spec and QA record describe the app as that ticket built it and are not re-run; `docs/mobile-intl-check.md` names this exception.

## Requirements
- R1. A case file `apps/mobile/src/dev/intl-cases.ts` lists the cases as data, each with an id that starts with `toki-intl-case`, the function of `@toki/shared` or `@toki/i18n` it calls, and its arguments.
- R2. The cases call each of `formatTime`, `formatDate`, `formatDay`, `formatDateTime`, `zonedParts`, `utcOffsetMinutes`, `atLocalTime`, `isValidTimeZone`, `validateDateTime`, `validateDateNotPast` and `quickTimeChoices` of `@toki/shared`, and `formatNumber` of `@toki/i18n` with `en` and `vi`.
- R3. The cases use at least these zones: `Asia/Ho_Chi_Minh`, `Asia/Kolkata`, `Asia/Kathmandu`, `Europe/London`, `America/New_York`, `Australia/Lord_Howe`, `Pacific/Chatham`, `Etc/UTC`, and the bad names `Mars/Phobos`, `""` and `+07:00`.
- R4. Every good zone of R3 gets these instants: 31 Dec 2026 23:59 and 1 Jan 2027 00:00 in the zone; 29 Feb 2028; `0`; a negative instant; and `MAX_INSTANT`. The four zones whose clocks change, `Europe/London`, `America/New_York`, `Australia/Lord_Howe` and `Pacific/Chatham`, also get one minute before, at, and one minute after each of their two 2026 changes. The zones with no change (`Asia/Ho_Chi_Minh`, `Asia/Kolkata`, `Asia/Kathmandu`, `Etc/UTC`) get no change instants.
- R5. The cases of `formatNumber` use `0`, `999`, `1000`, `1234567`, `-42` and `3.5`, in `en` and in `vi`.
- R6. Three cases, one per pair, call `Intl.Collator("vi", { sensitivity: "accent" }).compare` on `"a"`/`"á"`, `"đ"`/`"d"` and `"Ánh"`/`"anh"`, so the result of `client-core` sorting is known. These are record-only cases: their results are shown and logged, but a difference from Node is not a failure (R10, R11, R14, R15, R16).
- R7. `pnpm --filter @toki/mobile intl:expected` runs `scripts/intl-expected.ts` under Node 22 with `tsx`, which resolves the relative `.js` imports of `@toki/shared` and `@toki/i18n` to their `.ts` files as the other workspace scripts do (`tsx` is added to the `devDependencies` of `apps/mobile` at the exact version that `apps/server`, `packages/i18n` and `packages/tokens` pin), and writes `apps/mobile/src/dev/intl-expected.json`, one entry per case id with its result as a tagged object (Design), plus a top-level key `"marker": "toki-intl-expected-file"` that no other file holds, and a top-level `"node"` entry with the Node, ICU and time zone data versions that produced it (`process.versions.node`, `.icu`, `.tz`).
- R8. `pnpm --filter @toki/mobile intl:expected --check` exits 0 when the committed file equals what the cases give under Node, 1 when it differs (and names each case id), and 2 on a wrong call. When it exits 1 and the running Node's versions differ from the `"node"` entry, it also says that the Node data changed; the fix is then to regenerate the file with `intl:expected` and review its diff in the pull request, not to change code.
- R9. The script runs the cases with `TZ=UTC` and with `TZ=Pacific/Auckland` and exits 1 when the two runs differ, so no case reads the machine's zone (date-time-rules spec, R17).
- R10. A screen `apps/mobile/src/dev/intl-check-screen.tsx`, opened by the route `apps/mobile/src/app/dev/intl-check.tsx`, runs every case on Hermes and shows the number of cases, the number that match the expected file, and the id, expected value and actual value of each case that does not. The record-only cases of R6 are listed apart, under their own heading, and are not counted as failing.
- R11. The route logs one JSON line to the Metro console with the platform, its OS version, the Hermes version, the number of cases, the list of failing case ids, which leaves out the record-only cases of R6, and the results of those cases in a field of their own.
- R12. The route file renders the screen only when `__DEV__` is true and otherwise redirects to `/`, and it reaches the screen through `if (__DEV__) require(...)`, so a release bundle, where `__DEV__` is `false` and the branch is removed, holds no code of the screen, the case file or the expected file.
- R13. The check is run once on an Android emulator with the SDK's default system image, and `docs/mobile-intl-check.md` records: the date, the commit, the device, the OS version and its API level, the app's minimum supported API level (`minSdkVersion` of the generated Android project), the Hermes version, the console line of R11, and a screenshot of the route.
- R14. When every case other than the record-only cases of R6 matches on Android, `docs/mobile-intl-check.md` states that no polyfill is needed for the tested API level, that levels between the minimum and the tested one are not checked, and the ticket adds no dependency.
- R15. When a case fails (a record-only case of R6 never triggers a polyfill), the fix is a polyfill from `@formatjs` that covers only the failing `Intl` feature (and its locale or zone data), added to `apps/mobile/package.json` alone and loaded from `apps/mobile/src/polyfills.ts`, which a new entry file `apps/mobile/index.ts` imports on its first line before it imports `expo-router/entry`, with `"main"` of `apps/mobile/package.json` changed from `expo-router/entry` to `./index.ts`, so it loads before any code of `@toki/shared`, `@toki/i18n` or `@toki/client-core`.
- R16. After a polyfill is added, the check of R13 is run again on Android and every case other than the record-only cases of R6 matches; those cases are recorded again, as in R13.
- R17. When a polyfill is added, `docs/mobile-intl-check.md` records its packages and versions, and the size of the iOS and Android bundles from `npx expo export` before and after, in kilobytes.
- R18. No file of `packages/shared`, `packages/i18n`, `packages/client-core` or `apps/web` changes, and `packages/shared/package.json` and `packages/i18n/package.json` gain no dependency.
- R19. `pnpm typecheck`, `pnpm lint` and `pnpm format:check` exit 0 at the root.
- R20. The "Commands" list of `.claude/rules/mobile.md` lists `pnpm --filter @toki/mobile intl:expected [--check]`, with what it writes and its exit codes (0 the file matches or was written, 1 it differs or the two zone runs differ, 2 a wrong call).

## Design
### Why compare with Node rather than run the tests
The Vitest files import `vitest` and run under Node. Running them on Hermes would need a test runner inside the app, which is MOB-07's work. The cases instead call the same exported functions with the inputs that the date-time-rules tests use, and compare the result with Node's, which the tests already prove right. A case that matches on Hermes therefore gives the result the tests require.

### Files
```
apps/mobile/
├─ package.json                  adds the script intl:expected; "main" becomes ./index.ts only with a polyfill (R15)
├─ index.ts                      only with a polyfill: imports src/polyfills.ts, then expo-router/entry (R15)
├─ src/polyfills.ts              only with a polyfill: the @formatjs imports (R15)
├─ scripts/intl-expected.ts      runs the cases under Node with tsx (R7); --check
├─ src/dev/intl-cases.ts         the cases (R1 to R6)
├─ src/dev/intl-expected.json    the expected results (R7)
├─ src/dev/run-cases.ts          runs the cases and compares; used by the script and the screen
├─ src/dev/intl-check-screen.tsx the screen (R10, R11)
└─ src/app/dev/intl-check.tsx    the route: a dev-only require of the screen, else a redirect (R12)
docs/mobile-intl-check.md        the record (R13, R14, R17)
```
`run-cases.ts` imports only `@toki/shared`, `@toki/i18n` and the case file, so the same code runs under Node and on Hermes. Each result is stored and compared as a tagged object: `{ "value": <JSON value> }` for a returned value (including `null`), `{ "undefined": true }` when the function returns `undefined`, `{ "negativeZero": true }` for the number `-0` (which JSON would write as `0`), and `{ "error": <message> }` when it throws. Two results match when their JSON texts are equal; a case id missing from the expected file is a failure, never a match.

Expo Router registers every file under `src/app`, at bundle time, so a route file cannot be left out by a runtime check. The route file stays and is tiny; everything heavy sits outside `src/app` and is reached only inside `if (__DEV__)`, which Metro replaces with `false` in a release build and then drops (R12).

### Where the check runs
In the development build on the Android emulator (concern 1); the iOS simulator run is deferred (concern 7). The cloud container has no emulator, so the run happens on the product owner's Mac through Remote Control, with the JDK 17 and Android command-line tools set up for TOKI-146 R11.

### If a polyfill is needed
`@formatjs/intl-getcanonicallocales`, `intl-locale`, `intl-pluralrules`, `intl-numberformat` and `intl-datetimeformat` load in that order, each only when its `shouldPolyfill` says so, with locale data for `en` and `vi` and the zone data `add-golden-tz`. Only the packages for the failing feature are added (R15). The skeleton's `"main"` is `expo-router/entry`; with a polyfill it becomes `./index.ts`, whose first line imports `src/polyfills.ts` and whose second imports `expo-router/entry`, so nothing runs before the polyfill.

## Testing
- R1 to R6 are checked by reading the case file against this spec.
- R7 to R9 are checked by running the script, then changing one expected value by hand and seeing `--check` exit 1 and name the case, then a call with an unknown option exiting 2.
- R10 to R13 are checked by the Android run on the Mac, recorded in `docs/mobile-intl-check.md`.
- R12 is checked by `npx expo export --platform ios` and `--platform android` (release by default) and a search of each bundle for the marker `toki-intl-case`, which every case id starts with, and for the marker `toki-intl-expected-file` of the expected file (R7); neither is found. The route path itself may stay in the bundle.
- R14 to R17 are checked by reading the record and `apps/mobile/package.json`.
- R18 is checked with `git diff --stat main`.
- R19 is checked by running the three commands.
- R20 is checked by reading `.claude/rules/mobile.md` and running the command line it gives, with and without `--check`.
- No data of a member is used; the cases are fixed values.

## Data safety
- The cases and the record hold no secret and no personal data. Screenshots show only case ids and values.

## How each constraint in the intent is met
| Constraint | Met by |
| :---- | :---- |
| Blueprint ticket MOB-19: the shared date and time tests run on the phone's JavaScript engine; an `Intl` polyfill if one fails. Size S | R1 to R13 run the cases of the tests on Hermes; R15 to R17 add the polyfill when one fails. |
| Milestone MM1, outcome IM02 | The record tells MOB-08 to MOB-18 whether a polyfill is in place before they build components. |
| Start MM1 with a short spike on this ticket and on MOB-03 | Scope is one case table, one script, one route and one record. |
| Needs TOKI-146 (MOB-03) | The route lives in the app TOKI-146 creates; the ticket is built after its code is merged. |
| The rules read no clock and no ambient setting (R17 of the date-time-rules spec) | R9 runs the cases in two machine zones. |
| No runtime dependency in `packages/shared`; no global outside the allow list | R15 adds the polyfill to `apps/mobile` only; R18. |
| Times show as `HH:mm`; dates use the module's own name tables | R2 to R4 compare those results exactly. |
| The web app's behaviour and its tests do not change | R18. |
| The app runs as a development build, not in Expo Go | R13 runs the development build. |
| Not in this ticket: MOB-07, MOB-06, MOB-17, any screen | Scope "Out"; the route is development-only (R12). |

## Open questions from the intent
- Where do the tests run on Hermes: inside the development build on a simulator and an emulator, or in the Hermes command-line engine? Answered: concern 1 records the decision.
- Which tests count? Answered: concern 2 records the decision.
- If a test fails, is the fix an `Intl` polyfill loaded only in `apps/mobile`, or a change in the shared module? Answered: concern 3 records the decision.
- Is a polyfill's added app size acceptable, and up to what size? Answered: concern 4 records the decision.
- Does the check stay as a test that later runs in mobile CI, or is it a one-time record? Answered: concern 5 records the decision.

## Areas of concern
1. The Hermes command-line engine runs on Linux and could run in CI, but it is built without the platform `Intl` that the app uses on iOS and Android, so a pass there says nothing about a phone. Running the Vitest files on a phone needs a test runner in the app (MOB-07). Decided: compare the exported functions with Node's results inside the development build, on an Android emulator (Design); the iOS simulator run is deferred (concern 7). Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
2. A chosen subset could miss the case that fails, and the full set is cheap because each case is one call. Decided: every function that reads `Intl` (R2), with the zones and instants of the date-time-rules tests plus the zones with half-hour, 45-minute and 30-minute daylight steps (R3, R4), and `formatNumber` in both languages (R5). Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
3. Changing the shared module to avoid `Intl` would mean shipping zone rules inside `packages/shared`, a runtime dependency that its spec bans (R18 of the date-time-rules spec). Decided: the fix is a `@formatjs` polyfill in `apps/mobile` only (R15); a change to shared code is made only for a bug that Node also shows, in its own ticket. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
4. The size a polyfill adds is not known until a case fails, and the zone data alone can add several hundred kilobytes. Decided: no limit in this ticket; record the size (R17), and if it is over 500 KB per platform, ask the product owner before the ticket is merged. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
5. A one-time record goes stale when the Expo SDK, React Native or Hermes is upgraded. Decided: keep the route and the script, so the check can be run again by hand after an upgrade; it is recommended to MOB-07 that its device runner opens the route, and to MOB-06 that it runs `intl:expected --check` on every pull request; those tickets decide. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
6. `client-core` sorts names with `Intl.Collator("vi")`, which the intent does not name. Decided: record its result as cases (R6) so the gap is known, and leave any fix to MOB-21 ("`client-core` for apps"). Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
7. For now the project verifies the app on the Android emulator only; iOS is verified later, when a Mac with room for the macOS update and the Xcode version that Expo SDK 58 needs is available. Decided: this ticket runs the check on the Android emulator only (R13); `docs/mobile-intl-check.md` states that the iOS simulator run is deferred, and the run is added when iOS verification starts, with the same route and cases. The iOS bundle is still exported for R12 and R17, which needs no simulator. Decided by Huy Nguyen (product owner) on 2026-11-30. Owner: Huy Nguyen (product owner).
