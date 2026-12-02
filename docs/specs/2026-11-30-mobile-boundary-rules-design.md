# Keep the package boundaries when the phone app joins design

Date: 2026-11-30 · Status: draft for review
Intent: docs/intents/mobile-boundary-rules.md (Huy Nguyen)
Ticket: TOKI-153

## Goal
Lint keeps the web's package boundaries, but nothing stops the phone app from importing web code, nothing keeps `react-native` and Expo out of the shared packages, and `ui-native` will have no rule that sends device features through `platform`. This work adds three lint blocks to `eslint.config.js`, with tests that lint sample code through the real configuration, so each mobile boundary fails `pnpm lint` the day it is broken. The web rules keep their results.

## Scope
- In:
  - A block for `apps/mobile`: no `ui-web`, no `react-dom`, no file of `apps/web`, no web build of `platform`.
  - Additions to the rule 1 blocks (`client-core`, `shared`, `i18n`, `tokens`, and the interface files of `platform`): no React Native or Expo package, and no native build of `platform`.
  - Additions to the `ui-web` block and a new `apps/web` ban: no React Native or Expo package.
  - A block for `packages/ui-native/src`: device modules only through `platform`, added now (concern 1).
  - A test file `tools/lint-rules/mobile-boundary.test.mjs` and its entry in `test:lint-rules`.
  - The "Boundary rules" section of `CLAUDE.md`.
- Out (not now):
  - Creating `packages/ui-native` (MOB-12) or the native build of `platform` (MOB-11).
  - A rule for `apps/mobile` screens on device modules (concern 3).
  - Mobile CI (MOB-06), which runs `pnpm lint` on mobile code.

## Requirements
- R1. A file under `apps/mobile` that imports `react-dom`, `@toki/ui-web` or a path with a `ui-web` segment fails `pnpm lint` with a message that names the mobile boundary.
- R2. A file under `apps/mobile` that imports `@toki/web`, an import text that contains the segment `apps/web`, or a relative import text that climbs with `../` (optionally after a leading `./`) and then names a `web` folder (`../../web/src/foo`, `./../web`), fails `pnpm lint`; lint matches the import text and does not resolve paths, so `apps/mobile` keeps no folder of its own named `web`, and a path that climbs through another folder first (`../../src/../web/x`) is caught too, because the pattern accepts any folders between the climb and `web`.
- R3. A file under `apps/mobile` that imports `@toki/platform/web` or a path into `packages/platform/src/web` fails `pnpm lint`.
- R4. The bans of R1 to R3 also catch `import()` with a string or a template literal, and `import type`.
- R5. A source file of `client-core`, `shared`, `i18n` or `tokens`, or an interface file of `platform`, that imports `react-native`, a package whose name starts with `react-native-`, `@react-native/` or `@react-native-`, `expo`, a package whose name starts with `expo-`, or `@expo/`, fails `pnpm lint` (concern 4). The native build of `platform` (`packages/platform/src/native/**`) is not an interface file: it is left out of this block, as the web build (`packages/platform/src/web/**`) already is, so MOB-11 can import Expo modules there.
- R6. A source file of `client-core`, `shared`, `i18n`, `tokens`, `ui-web`, `apps/web` or `apps/server`, or an interface file of `platform`, that imports `@toki/platform/native` or a path into `packages/platform/src/native`, fails `pnpm lint` (concern 5).
- R7. A source file of `ui-web` or `apps/web` that imports a package of R5 fails `pnpm lint`.
- R8. A source file under `packages/ui-native/src` that imports one of these device modules fails `pnpm lint` with a message that says to go through `platform`: `expo-notifications`, `@react-native-async-storage/async-storage`, `expo-secure-store`, `expo-file-system`, `expo-document-picker`, `expo-image-picker`, `expo-av`, `expo-audio`, `expo-haptics` (concern 2).
- R9. A source file under `packages/ui-native/src` that imports `Vibration` from `react-native` fails `pnpm lint` with the same message.
- R10. A source file under `packages/ui-native/src` that imports `@toki/platform/web` or `@toki/platform/native` fails `pnpm lint`; it imports `@toki/platform` only.
- R11. Every new block sets `linterOptions: { noInlineConfig: true }`, so an `eslint-disable` comment cannot silence it, and leaves test files out, as the web blocks do.
- R12. Each banned form of R1 to R10 has a case in `tools/lint-rules/mobile-boundary.test.mjs` that lints made-up code through the real `eslint.config.js` at a path in the package and expects the rule to report it, including the relative forms of R2 (`../../web/x` and `./../web`), an `apps/web` file and an `apps/server` file that import `@toki/platform/native`, and an allowed case: a file at `packages/platform/src/native/x.ts` that imports `expo-notifications` reports nothing.
- R13. The test file also has, for each block, one case of allowed code that reports nothing: `apps/mobile` importing `@toki/shared` and `react-native`; `ui-native` importing `@toki/platform` and `react-native` `View`.
- R14. `test:lint-rules` in the root `package.json` runs the new test file, and `pnpm test` exits 0.
- R15. The existing tests `platform-boundary.test.mjs`, `module-entry.test.mjs` and `icon-only-button-name.test.mjs` pass unchanged, and `pnpm lint` exits 0 on `main`'s code.
- R16. The "Boundary rules" section of `CLAUDE.md` adds the mobile rules in one numbered item and keeps the three existing items word for word.
- R17. `pnpm typecheck` and `pnpm format:check` exit 0.

## Design
### Blocks
- `apps/mobile`: a new block, files `apps/mobile/**/${sourceFiles}` without test files and without `apps/mobile/ios/**` and `apps/mobile/android/**`. It uses `@typescript-eslint/no-restricted-imports` with the groups `react-dom`, `**/ui-web`, `@toki/ui-web`, `@toki/web`, `**/apps/web`, `**/apps/web/**`, a `regex` pattern `^(\./)?(\.\./)+web(/|$)` for the relative form, and the web platform group, and `no-restricted-syntax` for `import()` with the same targets, built with the helpers that already exist (`webPlatformSyntax`).
- Rule 1 blocks: `rule1Block` gains a shared list `nativeImports` (R5) and `nativePlatformImports` (R6), added to its patterns and syntax, so both blocks that use it get them. The `platform` block adds `packages/platform/src/native/**` to its `ignores`, next to `platformWebSrc`, so the native build is linted by neither rule 1 nor R5.
- `ui-web`: the existing block gains `nativeImports` and `nativePlatformImports`. `apps/web`: a new small block with `nativeImports` and `nativePlatformImports`, because `apps/web` already may import the web build of `platform` but never the native one. `apps/server`: its only block today holds `toki/module-entry` and bans no import, so a new block for `apps/server/src/**/${sourceFiles}` adds `no-restricted-imports` with `nativePlatformImports` and `no-restricted-syntax` for the `import()` forms. It bans the native build only; whether the server also bans the web build is left as it is today (not banned), outside this ticket.
- `ui-native`: a new block, files `packages/ui-native/src/**/${sourceFiles}`, with the device module list of R8 as one group, `Vibration` through the `importNames` form of the `react-native` path, and both platform builds banned. It matches no file until MOB-12 creates the package; the tests prove it on made-up paths.

### Messages
Each message starts with the boundary's name, as the web ones do: `mobile boundary: …`, `client-core boundary: … so the web can reuse them`, `ui-native boundary: reach device features through @toki/platform`.

### Test file
`mobile-boundary.test.mjs` follows `platform-boundary.test.mjs`: an `ESLint` instance on the root, `lintText` with a `filePath` under the package, and a filter on the boundary rule ids. A path such as `packages/ui-native/src/button.tsx` need not exist for `lintText`.

## Testing
- R1 to R13 are checked by the test file, one case per banned form and one allowed case per block.
- R11 is checked by one case per new block with an `eslint-disable-next-line` comment above a banned import, which still reports (and reports the comment).
- R14, R15 and R17 are checked by running `pnpm test`, `pnpm lint`, `pnpm typecheck` and `pnpm format:check` at the root.
- R16 is checked with `git diff main -- CLAUDE.md`.
- No data of a member is used.

## Data safety
- No secret, token or personal path is added. The test code is made up.

## How each constraint in the intent is met
| Constraint | Met by |
| :---- | :---- |
| Blueprint ticket MOB-04: `ui-native` through `platform`; `apps/mobile` never imports `ui-web` or `apps/web`; `react-native` out of `client-core`, `shared`, `tokens`, `i18n`. Size S | R8 to R10; R1 to R4; R5. |
| Milestone MM1, outcome IM01: "lint blocks a boundary violation in mobile code" | R12: each banned form is shown failing. |
| A boundary is changed only in `eslint.config.js` and `tools/lint-rules/` | Design "Blocks"; `CLAUDE.md` only describes them (R16). |
| A warning fails `pnpm lint`; inline configuration is off | R11. |
| The tests of a lint rule sit beside it | R12: `tools/lint-rules/mobile-boundary.test.mjs`. |
| The web rules keep their results | R15, R16. |
| Needs TOKI-146; needed by MOB-06 | The `apps/mobile` block lints the files TOKI-146 adds; built after its code is merged. |
| Not in this ticket: MOB-11, MOB-12 to MOB-14, MOB-06 | Scope "Out". |

## Open questions from the intent
- Does this ticket add the `ui-native` rule now, or does the ticket that creates `ui-native` add it? Answered: concern 1 records the decision.
- Which device features count for the `ui-native` rule? Answered: concern 2 records the decision.
- Does `apps/mobile` itself get a rule like `ui-native`? Answered: concern 3 records the decision.
- How is a package that needs the phone's runtime told apart from a portable one? Answered: concern 4 records the decision.
- Does only `apps/mobile` import the native build of `platform`? Answered: concern 5 records the decision.

## Areas of concern
1. `packages/ui-native` does not exist, so a block for it lints nothing yet, and the ticket that creates it could forget to add one. Decided: add the block now and prove it with tests on made-up paths (R8 to R10, R12); MOB-12 then starts with the rule in place. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
2. The web's four features (notifications, storage, service worker, audio) do not map one to one: a phone has no service worker, and has files, secure storage and haptics. Decided: name the device modules one by one (R8, R9); a module added later is added to the list by the ticket that first uses it through `platform`. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
3. `apps/web` may call browser features directly, because the app is where the platform build is chosen. Decided: the same for `apps/mobile`: no device module rule for its screens, so the app can wire the native build of `platform`; screens are thin and their components live in `ui-native`. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
4. A list of names can miss a package that needs the phone's runtime under another name. Decided: the name list of R5 (`react-native`, `react-native-*`, `@react-native/*`, `@react-native-*`, `expo`, `expo-*`, `@expo/*`), which covers the packages the Expo SDK installs; review catches the rest, as it does for file picking on the web. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
5. The native build of `platform` comes with MOB-11. Decided: ban `@toki/platform/native` now in the portable packages, `ui-web` and `ui-native` (R6, R10), mirroring the web build; only `apps/mobile` may import it. Decided by Huy Nguyen (product owner) on 2026-11-30, as recommended. Owner: Huy Nguyen (product owner).
