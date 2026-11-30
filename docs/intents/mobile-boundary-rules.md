# Intent: Keep the package boundaries when the phone app joins

Author: Huy Nguyen

## Problem

Lint enforces the web's package boundaries (TOKI-002): `client-core`, `shared`, `i18n` and `tokens` touch no DOM or browser API; server modules call each other only through their entry file; `ui-web` reaches notifications, storage, the service worker and audio only through `platform`; and only `apps/web` imports the web build of `platform`. The rules live in `eslint.config.js` and `tools/lint-rules/`.

The phone app adds code that these rules do not cover. Nothing stops `apps/mobile` from importing `ui-web` or a file of `apps/web`, which would pull the DOM into the app and fail only when the bundle runs. Nothing stops `react-native` or an Expo module from reaching `client-core`, `shared`, `tokens` or `i18n`, which would break the web build that reuses them. And when `ui-native` exists, nothing will make its components reach device features (notifications, storage, files, sound) through `platform`, as `ui-web` must. A boundary broken this way is found late, by hand, or not at all.

Source: `eslint.config.js` and `tools/lint-rules/` on `main`, 2026-11-30; `CLAUDE.md`, Boundary rules; Toki Blueprint, Mobile App Plan, MOB-04.

## Proposed outcome

- Lint fails when `apps/mobile` imports `ui-web`, `react-dom` or any file of `apps/web`.
- Lint fails when `client-core`, `shared`, `tokens` or `i18n` import `react-native`, an Expo module or another package that needs the phone's runtime.
- Lint fails when `ui-native` uses a device feature directly instead of through `platform`, in the same way as rule 3 for `ui-web`.
- The web rules and their results do not change, and the IM01 check "lint blocks a boundary violation in mobile code" can be shown with a failing example.

## Affected users and systems

- Users: the engineers who build the app and the web app. No member sees this ticket's work. Source: Toki Blueprint, Mobile App Plan, intent IM01.
- Systems: `eslint.config.js`, `tools/lint-rules/` and their tests; `apps/mobile`; `packages/ui-native` once it exists; `packages/client-core`, `shared`, `tokens`, `i18n` and `platform`. Source: Toki Blueprint, Mobile App Plan, MOB-04.

## Constraints

- Blueprint ticket MOB-04 "Boundary rules for mobile", from web ticket TOKI-002. Scope: `ui-native` reaches device features only through `platform`; `apps/mobile` never imports `ui-web` or `apps/web`; `react-native` stays out of `client-core`, `shared`, `tokens`, `i18n`. Size S. Source: Toki Blueprint, Mobile App Plan, MM1, area Foundation.
- Milestone: MM1 "Mobile foundation and design system". Outcome: IM01, "A mobile app in the repository, with the same rules, tooling and CI as the web"; its done check includes "lint blocks a boundary violation in mobile code". Source: Toki Blueprint, Mobile App Plan.
- A boundary is changed only in `eslint.config.js` and `tools/lint-rules/`. Source: `CLAUDE.md`, Boundary rules.
- A lint warning fails `pnpm lint`. Inline configuration is off in the boundary blocks, so an `eslint-disable` comment cannot silence a rule. Source: `CLAUDE.md`, Common commands; `eslint.config.js`.
- The tests of a lint rule sit beside it in `tools/lint-rules/`. Source: `CLAUDE.md`, Running tests.
- The existing web rules, their messages and their tests keep their results. Source: Toki Blueprint, Mobile App Plan, notes on the order of work (the web stays green when shared code changes).
- Needs: the `apps/mobile` skeleton, TOKI-146 (MOB-03). Needed by: MOB-06 (mobile CI), which runs lint on mobile code. Source: Toki Blueprint, Mobile App Plan, MM1.
- Not in this ticket: the native build of `platform` (MOB-11), the `ui-native` components (MOB-12 to MOB-14), mobile CI (MOB-06). Source: Toki Blueprint, Mobile App Plan, MM1.

## Open questions

- `packages/ui-native` does not exist yet. Does this ticket add the `ui-native` rule now, with a test on a sample file, or does the ticket that creates `ui-native` add it?
- Which device features count for the `ui-native` rule: the same four as the web (notifications, storage, service worker, audio), or the React Native and Expo modules for notifications, storage, files, sound and haptics, named one by one?
- Does `apps/mobile` itself get a rule like `ui-native`, or may the app's own screens call device modules directly, as `apps/web` may?
- How is "a package that needs the phone's runtime" told apart from a portable one in `client-core`, `shared`, `tokens` and `i18n`: a list of names (`react-native`, `expo`, `expo-*`, `@react-native/*`), or another test?
- Does only `apps/mobile` import the native build of `platform`, as only `apps/web` imports its web build?
