# Intent: Run the mobile app against a local server

Author: Huy Nguyen

## Problem

`pnpm start:local` starts the server and the web app on the engineer's computer, and the web app reaches the server through the Vite proxy on `localhost`. The mobile app has no such path. The server listens on `127.0.0.1` by default (`SERVER_HOST`), so a phone on the same network cannot reach it, and the app has no setting that says where the server is. Android also refuses plain `http://` requests (cleartext traffic) unless the app allows them, and the Android emulator reaches the computer at its own alias `10.0.2.2`, not at `localhost`. Until this is solved, no mobile screen can be tried against real data, and every MM2 ticket (sign-in, members, conversations) needs it.

## Proposed outcome

- One command starts the local server so that the mobile development build can reach it, and prints the address the app uses.
- The development build on the Android emulator reaches the local server and gets an answer from `/healthz`.
- The development build on an Android phone on the same Wi-Fi reaches the local server by the computer's LAN address.
- The address is a development setting only. It is not built into a release build, and it does not replace the server address screen of MOB-20.
- The web app and `pnpm start:local` behave as before for an engineer who does not run the mobile app.

## Affected users and systems

- Users: the engineers who build and try the app. No member sees this ticket's work. Source: Toki Blueprint, Mobile App Plan, intent IM01.
- Systems: the local run scripts (`scripts/start-local.sh`, `scripts/lib.sh`, `scripts/local-run.test.sh`), the server configuration (`SERVER_HOST`, `APP_ORIGIN`) only as read through the development `.env`, `apps/mobile` (its app configuration and the place that holds the server address), and `README.md`. Source: TOKI-106 spec, Layout; `apps/server/src/config.ts`.

## Constraints

- Blueprint ticket MOB-05 "Run the app against a local server", from web tickets TOKI-003 and TOKI-106. Scope: "The dev build on a simulator or a phone talks to the local server by its LAN address, started with one command". Size S. Source: Toki Blueprint, Mobile App Plan, MM1, area Repository foundation.
- Milestone: MM1 "Mobile foundation and design system". Outcome: IM01. Source: Toki Blueprint, Mobile App Plan.
- Needs: MOB-03 (`apps/mobile` exists). Source: Toki Blueprint, Mobile App Plan, MM1.
- Needed by: the MM2 tickets, which "need a test server that a real phone can reach (MOB-05 covers the local one)". Source: Toki Blueprint, Mobile App Plan, notes.
- One app in the stores; the person types the server address on first launch, and MOB-20 builds that screen. This ticket does not build it. Source: Toki Blueprint, Mobile App Plan, decision Q1.
- The app signs in with a header token (`Authorization: Bearer`), which the server already accepts. Source: `apps/server/src/modules/auth/sessions.ts`; Toki Blueprint, Roadmap, phase 3 groundwork.
- The server refuses a write request whose `Origin` header differs from `APP_ORIGIN`, and lets a request with no `Origin` through. Source: `apps/server/src/modules/auth/guards.ts`, rule R46 of the auth spec.
- The one-command local run stays as TOKI-106 built it: Bash scripts, `NODE_ENV` must be `development`, no value from `.env` is printed, ports 3000 and 5173, the services are never reset. Source: TOKI-106 spec, R11, R12, R16, R17.
- The sign-in code arrives in the local mail catcher, as on the web. Source: TOKI-106 spec, R14.
- For now the app is verified on Android only (the emulator and an Android phone); the iOS simulator and an iPhone are verified later, when a Mac with room for the Xcode version that Expo SDK 58 needs is available. Source: product owner's decision of 2026-11-30.
- The development build runs on the engineer's own computer; there is no cloud device. Source: Toki Blueprint, Mobile App Plan, MM1 exit check.
- Not in this ticket: the server address screen (MOB-20), a shared test server reachable from outside the local network (MM2), CI for mobile (MOB-06), and HTTPS on the local server. Source: Toki Blueprint, Mobile App Plan, MM1 and MM2.

## Open questions

- Is the LAN mode a flag of `pnpm start:local` (for example `--lan`) or a separate command (for example `pnpm start:mobile`), and does it also start the Expo bundler?
- How does the script find the computer's LAN address, and what does it do when there are several network interfaces or none?
- How does the development build get the server address: an `EXPO_PUBLIC_` variable read at bundle time, a value in the app configuration, or the address the bundler was loaded from?
- Does the server listen on every interface (`0.0.0.0`) only while the LAN mode runs, and how does the command keep that from reaching any setup other than development?
- Which Android setting allows plain `http://` to the local server in the development build only (for example `usesCleartextTraffic` or a network security configuration limited to local addresses), and how is it kept out of a release build?
- Does the emulator use `10.0.2.2` (or `adb reverse`) while a phone uses the LAN address, and does the command print both?
- Does `APP_ORIGIN` need any change for the app, given that the app sends no `Origin` header?
