# Intent: Test the mobile app

Author: Huy Nguyen

## Problem

`apps/mobile` has no test runner of its own. The root `pnpm test` runs Vitest under Node, which can test a pure function of the app (as TOKI-156 does for the server address) but cannot render a React Native component, so no screen or component of the app is tested. No test opens the app on a device either: the date and time check of TOKI-151 and the server check of TOKI-156 are run by hand on the Android emulator, and nothing proves that the development build still starts and shows its first screen after a change. The native components of MOB-12 to MOB-18 and every MM2 screen need a place for their tests before they are built.

## Proposed outcome

- An engineer writes a component test for the app in `apps/mobile/tests/`, rendering React Native components with React Native Testing Library, and `pnpm test` at the root runs it with every other test.
- The same works for `packages/ui-native/tests/` once that package exists.
- An engineer runs one command that opens the development build on the Android emulator and runs an end-to-end flow on it.
- A first smoke flow starts the app on the Android emulator and checks that its first screen shows.
- The existing web and server tests keep their runner, speed and results.

## Affected users and systems

- Users: the engineers who build the app. No member sees this ticket's work. Source: Toki Blueprint, Mobile App Plan, intent IM01.
- Systems: `apps/mobile` (its `package.json` scripts, a test configuration and `apps/mobile/tests/`), the root `vitest.config.ts` and `pnpm test`, a folder for the end-to-end flows, `.claude/rules/mobile.md`, `CLAUDE.md` ("Running tests") and the mobile CI job of TOKI-157. Source: `vitest.config.ts`; `package.json`; TOKI-157 spec.

## Constraints

- Blueprint ticket MOB-07 "Mobile test harness", from web ticket TOKI-008. Scope: "Jest with React Native Testing Library in `apps/mobile/tests` and `packages/ui-native/tests`, an end-to-end runner on a simulator, a first smoke flow". Size M. Source: Toki Blueprint, Mobile App Plan, MM1.
- Milestone: MM1. Outcome: IM01 ("a mobile app in the repository, with the same rules, tooling and CI as the web"). Source: Toki Blueprint, Mobile App Plan.
- The rest of the repository tests with Vitest: the root `pnpm test` runs `vitest run` with one project per folder under `apps/` and `packages/`, and a test file added under a package is picked up with no configuration change. Source: `vitest.config.ts`; TOKI-008 spec, R1 and R12.
- Every test file lives in a folder named `tests` at the root of its workspace, never beside the source it tests. Source: `CLAUDE.md`, "Running tests".
- TOKI-156 puts a Vitest test of a pure function in `apps/mobile/tests/dev/`, run by the root `apps/*` project, before this ticket. Source: TOKI-156 spec, R8.
- The device runner is recommended to open the date and time check route of TOKI-151 (`/dev/intl-check`). Source: TOKI-151 spec, concern 5.
- For now the app is checked on the Android emulator; iOS simulator runs come later. Source: product owner's decision of 2026-11-30.
- `packages/ui-native` does not exist yet; MOB-12 creates it. Source: Toki Blueprint, Mobile App Plan, MM1; the repository tree.
- The mobile CI job (TOKI-157) runs on Linux with no emulator, and builds on demand only. Source: TOKI-157 spec, R3 and concern 2.
- The app runs as a development build, never in Expo Go. Source: TOKI-146 spec, R12.
- Not in this ticket: component tests of components that do not exist yet, mobile CI itself (MOB-06), and iOS simulator runs. Source: Toki Blueprint, Mobile App Plan; product owner's decision of 2026-11-30.

## Open questions

- Do the component tests run on Jest, as the Blueprint names, or on Vitest, which the rest of the repository uses, given that React Native's own test setup assumes Jest?
- Does `pnpm test` at the root run the mobile component tests, or does the app get its own command?
- Which end-to-end runner drives the app on the Android emulator (for example Maestro or Detox), and does it need a build made for testing?
- Does the end-to-end flow run in CI on an Android emulator, or only on the engineer's computer for now, given that the mobile CI job has no emulator?
- Does the first smoke flow also open the TOKI-151 date and time check route and the TOKI-156 server check route?
- Does this ticket create `packages/ui-native/tests/`, or does MOB-12 add it with the package?
