# Run the mobile app against a local server design

Date: 2026-11-30 · Status: approved
Intent: docs/intents/mobile-local-server.md (Huy Nguyen)
Ticket: TOKI-156

## Goal
`pnpm start:local` runs the server on `127.0.0.1`, which the web app reaches through the Vite proxy but a phone cannot reach, and the mobile app has no setting that says where the server is. This work adds a LAN mode to `pnpm start:local` that makes the local server reachable from the Android emulator and from an Android phone on the same Wi-Fi, gives the development build a server address taken from the address it loaded its bundle from, and adds a development-only check screen that calls `/healthz`. The MM2 tickets can then try every mobile screen against real local data. Android is verified first; the iPhone and the iOS simulator are verified later (concern 7).

## Scope
- In:
  - A `--lan` option of `pnpm start:local`: the server listens on every interface for that run only, and the command prints the address the app uses.
  - Finding the computer's LAN address, with an override.
  - `apps/mobile/src/dev/server-address.ts`: the server address of the development build.
  - A development-only route `apps/mobile/src/app/dev/server-check.tsx` that calls `/healthz` and shows the answer.
  - Cases of `scripts/local-run.test.sh` for the new option, and the README, `CLAUDE.md` and `.claude/rules/mobile.md` lines for it.
- Out (not now):
  - The server address screen a member types into (MOB-20) and any address in a release build.
  - A shared test server reachable from outside the local network (MM2), HTTPS on the local server, and mobile CI (MOB-06).
  - Starting Metro or building the app from `pnpm start:local` (concern 1).
  - The run on the iOS simulator and an iPhone (concern 7).
  - Any change to the server code, `APP_ORIGIN` or `.env.example` (concern 6).
- Change to the skeleton (TOKI-146): that spec makes `src/app/index.tsx` the only screen (its R6). This ticket deliberately adds a second, development-only route; TOKI-146's spec and QA record describe the app as that ticket built it and are not re-run.

## Requirements
- R1. `pnpm start:local --lan` does everything `pnpm start:local` does (TOKI-106, R8 to R17), and starts the server with `SERVER_HOST=0.0.0.0` set in the environment of the server process only; `.env` is not changed. Check: with a fake `pnpm` that records its environment, the server is started with `SERVER_HOST=0.0.0.0` and `.env` is byte-for-byte unchanged.
- R2. `pnpm start:local` with no option behaves exactly as before: the server keeps the `SERVER_HOST` of `.env`, and no new line is printed. Check: every existing case of `scripts/local-run.test.sh` passes unchanged.
- R3. With `--lan`, the command finds the computer's LAN address (an IPv4 address that is not a loopback or link-local address): the variable `TOKI_LAN_HOST` when it is set, else on macOS the first address of `ipconfig getifaddr en0` then `en1`, else on Linux the first address of `hostname -I`. The Linux pick is a best guess: on a computer with Docker or a VPN the first address can be a bridge or tunnel address, so R5 names where the address came from and how to replace it. Check: one case per source, with fakes of `ipconfig` and `hostname`.
- R4. When no LAN address is found, or `TOKI_LAN_HOST` is set to a value that is not an IPv4 address, the command says so in one sentence, says how to set `TOKI_LAN_HOST`, starts nothing and exits 1. Check: with fakes that return nothing, and with `TOKI_LAN_HOST=not-an-ip`, nothing is started and the exit code is 1.
- R5. With `--lan`, after the web app answers, the command prints three more lines: the server address for a phone on the same Wi-Fi (`http://<LAN address>:<SERVER_PORT>`), followed by where the address came from (`TOKI_LAN_HOST`, `en0`, `en1` or `hostname -I`) and that `TOKI_LAN_HOST` replaces it, the address the Android emulator uses (`http://10.0.2.2:<SERVER_PORT>`), and a sentence that the server can be reached by every device on this network until Ctrl+C. Check: the output holds the three lines with the faked address, its source and the default port.
- R6. An unknown option makes the command print its usage, start nothing and exit 2. Check: `pnpm start:local --nope` exits 2 and the fake `docker` records no call.
- R7. `--lan` keeps every guard of TOKI-106: it refuses when `NODE_ENV` is anything other than `development` (R17 there), prints no value from `.env` (R16 there), and checks the ports (R12 there). Check: the `NODE_ENV=production` case and the no-value case of the existing test also run with `--lan`.
- R8. `apps/mobile/src/dev/server-address.ts` exports `devServerUrl()`, which returns `http://<host>:<port>`: the host is the host part of the address Metro served the bundle from (`Constants.expoConfig?.hostUri`), and the port is `3000`, or the value of `EXPO_PUBLIC_TOKI_SERVER_PORT` when it is set. The address is built by a pure function `buildServerUrl(hostUri, env, dev)` in `apps/mobile/src/dev/server-url.ts`, which imports nothing from Expo or React Native, so Vitest runs it under Node before MOB-07 adds the app's test harness. This ticket adds no Vitest configuration and no `test` script to `apps/mobile`: the root `pnpm test` runs the file through the `apps/*` project of `vitest.config.ts`, which treats a matched folder with no configuration as a project, and `pnpm vitest run apps/mobile/tests/dev` runs it alone. Check: a unit test of `buildServerUrl` with the host URIs `10.0.2.2:8081`, `192.168.1.20:8081` and `localhost:8081`.
- R9. `EXPO_PUBLIC_TOKI_SERVER_URL`, when set at bundle time, replaces the address of R8 as a whole. Check: the same unit test with the variable set.
- R10. `devServerUrl()` returns `null` when `__DEV__` is `false`, so a release build has no server address and still needs MOB-20. Check: the unit test with `__DEV__` set to `false`.
- R11. The route `apps/mobile/src/app/dev/server-check.tsx` renders its screen only when `__DEV__` is true, reaching it through `if (__DEV__) require(...)` (as TOKI-151 does), and otherwise redirects to `/`. The screen shows the address of R8 or R9, calls `GET /healthz` there with a timeout of 5 seconds, and shows either `ok` with the time taken, or the error text. Check: `npx expo export --platform android` and `--platform ios` (release by default) hold no text of the screen; the Android run of R13 shows `ok`.
- R12. The Android development build allows plain `http://` because the debug build of a React Native app sets `usesCleartextTraffic` in its debug manifest; this ticket adds no Android network setting, and a release build keeps refusing plain `http://`. Check: `npx expo prebuild -p android --no-install` in a scratch copy shows `android:usesCleartextTraffic="true"` in `android/app/src/debug/AndroidManifest.xml` and not in `src/main`; the scratch copy is not committed (concern 5).
- R13. The check is run on the Android emulator: `pnpm start:local --lan`, then `pnpm --filter @toki/mobile android`, then the route `/dev/server-check` shows `ok`. `docs/mobile-local-server.md` records the date, the commit, the emulator's API level, the host that Metro gave in `hostUri`, the address shown and the result shown.
- R14. The same check is run on an Android phone on the same Wi-Fi, recorded in the same file with the phone's model and Android version; when no Android phone is at hand when the ticket is tested, the file says so and the QA record lists R14 under "Not covered" with that reason, so the ticket can be done; the product owner adds the run to the file when a phone is available (concern 7).
- R15. `README.md` (quick start), `.claude/rules/mobile.md` (Commands) and the `pnpm start:local` row of "Common commands" in `CLAUDE.md` describe `--lan`, the two addresses of R5 and the route `/dev/server-check`.
- R16. `pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm format:check` exit 0 at the root.

## Design
### Files
```
scripts/
  start-local.sh          parses --lan; finds the LAN address; sets SERVER_HOST for the server only; prints R5
  lib.sh                  lan_address(): TOKI_LAN_HOST, ipconfig, hostname -I
  local-run.test.sh       new cases R1 to R7, fakes of ipconfig and hostname
apps/mobile/
  src/dev/server-url.ts          the pure buildServerUrl(hostUri, env, dev); no Expo import
  src/dev/server-address.ts      devServerUrl(): reads hostUri, the env and __DEV__, calls buildServerUrl
  src/dev/server-check-screen.tsx the check screen
  src/app/dev/server-check.tsx   the route: require the screen only when __DEV__
  tests/dev/server-url.test.ts   R8 to R10, picked up by the apps/* project of vitest.config.ts
docs/mobile-local-server.md   the records of R13 and R14
```

### Why the bundle's host
The development build already knows how to reach the computer: it loaded its JavaScript from Metro there. On a phone that host is the computer's LAN address. On the Android emulator it is expected to be the LAN address too, which the emulator reaches while the server listens on every interface, or `10.0.2.2`, or `localhost` when Expo set up `adb reverse`; R13 records which one Metro gave. Taking the server's host from the same place means no address is typed or built in for local work, and the same build works on the emulator and on a phone. When the host is `localhost`, the emulator reaches the server only through `adb reverse tcp:3000 tcp:3000`; the screen of R11 then shows the error and the hint to run that command, and the record of R13 states which case the run met.

### Server binding
`start-local.sh` starts `pnpm dev` with `SERVER_HOST=0.0.0.0` exported for that child only. Node's `--env-file` does not replace a variable that is already set, so the server reads the shell value and `.env` stays as it is. The web app and its proxy do not change; Vite keeps listening on `localhost`.

### Errors
- No LAN address -> one sentence with the `TOKI_LAN_HOST` hint, exit 1, nothing started (R4).
- Unknown option -> usage, exit 2, nothing started (R6).
- `/healthz` fails on the phone -> the screen shows the address it called and the error, so the engineer can see a wrong host or a firewall.

## Testing
- R1 to R7 are checked by new cases in `scripts/local-run.test.sh`, in its style: fakes of `docker`, `pnpm`, `node`, `ipconfig` and `hostname` first on `PATH`, no real Docker and no network.
- R8 to R10 are checked by `apps/mobile/tests/dev/server-url.test.ts` (Vitest), on the pure function.
- R11 is checked by the release exports and a search of each bundle for the screen's title text, and by the Android run.
- R12 is checked by the prebuild in a scratch copy.
- R13 and R14 are checked by the Android runs on the Mac and a phone, through Remote Control, recorded in `docs/mobile-local-server.md`.
- R15 is checked with `git diff main -- README.md CLAUDE.md .claude/rules/mobile.md`.
- R16 is checked by running the four commands.
- No data of a member is used; the check calls `/healthz` only.

## Data safety
The server is reachable by every device on the local network while `--lan` runs. It holds development data only, and the command refuses to run outside `development` (R7). No value of `.env` is printed or written by this work.

## How each constraint in the intent is met
| Constraint | Met by |
| :---- | :---- |
| Blueprint ticket MOB-05: the dev build on a simulator or a phone talks to the local server by its LAN address, started with one command. Size S | R1, R3 and R5 give one command and the LAN address; R8 and R11 let the app use it; R13 and R14 check it. |
| Milestone MM1, outcome IM01 | MM2 screens can run against the local server. |
| Needs MOB-03 (`apps/mobile` exists) | `apps/mobile` is on `main`; this ticket adds a file under `src/dev` and one route. |
| Needed by the MM2 tickets | R8 gives them `devServerUrl()`. |
| One app in the stores; MOB-20 builds the address screen | R10: no address in a release build. |
| Header-token sign-in already accepted | No server change; the check calls `/healthz` only. |
| The `Origin` rule lets a request with no `Origin` through | Concern 6: no change to `APP_ORIGIN`. |
| The local run stays as TOKI-106 built it | R2 and R7. |
| The sign-in code arrives in the local mail catcher | Unchanged; R5 adds lines after the existing ones. |
| Verified on Android first; iOS later | R13 and R14 on Android; concern 7. |
| The development build runs on the engineer's own computer | R13 and R14 run through Remote Control on the Mac. |
| Not in this ticket: MOB-20, a shared test server, MOB-06, HTTPS | Scope "Out". |

## Open questions from the intent
- Is the LAN mode a flag of `pnpm start:local` or a separate command, and does it also start the Expo bundler? Answered: concern 1 records the decision.
- How does the script find the computer's LAN address, and what does it do with several interfaces or none? Answered: concern 2 records the decision.
- How does the development build get the server address? Answered: concern 3 records the decision.
- Does the server listen on every interface only while the LAN mode runs, and how is that kept to development? Answered: concern 4 records the decision.
- Which Android setting allows plain `http://` to the local server in the development build only, and how is it kept out of a release build? Answered: concern 5 records the decision.
- Does the emulator use `10.0.2.2` (or `adb reverse`) while a phone uses the LAN address, and does the command print both? Answered: concern 3 records the decision.
- Does `APP_ORIGIN` need any change for the app? Answered: concern 6 records the decision.

## Areas of concern
1. A separate command would duplicate the guards of `start:local`, and starting Metro from it would mix two long-running processes in one terminal, which TOKI-146 kept apart (Metro is not started by `pnpm dev`). Decided: a `--lan` option of `pnpm start:local` (R1); Metro and the build stay `pnpm --filter @toki/mobile android` in a second terminal, which the printed lines name. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
2. A computer can have Wi-Fi, Ethernet and VPN interfaces, and the first one is not always the one the phone shares. Decided: `TOKI_LAN_HOST` first, then `en0` and `en1` on macOS, then the first address of `hostname -I` on Linux; none found stops the command with the hint (R3, R4). The emulator does not need it, because it reaches the computer at `10.0.2.2`. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
3. An `EXPO_PUBLIC_` address must be set before each bundle and differs between the emulator and a phone, and a value in the app configuration would be committed. Decided: take the host from the address Metro served the bundle from, so the emulator gets `10.0.2.2` and a phone the LAN address with no setting (R8); `EXPO_PUBLIC_TOKI_SERVER_URL` overrides it (R9); the command prints both addresses (R5) so a failure can be compared. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
4. Listening on every interface exposes the development server to the whole network. Decided: only while `--lan` runs, through the server process's environment (R1), never in `.env`, with the `NODE_ENV` guard of TOKI-106 (R7) and a printed warning (R5). Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
5. A network security configuration or `usesCleartextTraffic` written by this ticket could reach a release build. Decided: add no Android setting; rely on the debug manifest that React Native generates, which allows plain `http://` in the development build only, and check it (R12). Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
6. The server refuses a write whose `Origin` differs from `APP_ORIGIN`, and lets a request with no `Origin` through; React Native's `fetch` on Android sends no `Origin`. Decided: no change to `APP_ORIGIN` or the server; the first MM2 ticket that sends a write from the app confirms it. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
7. For now the project verifies the app on Android only; iOS is verified later, when a Mac with room for the Xcode version that Expo SDK 58 needs is available. Decided: this ticket runs on the Android emulator and an Android phone (R13, R14); `docs/mobile-local-server.md` states that the iOS simulator and iPhone runs are deferred, and that iOS will need a plain-`http://` exception for the local network in its development build, decided when iOS verification starts. Decided by Huy Nguyen (product owner) on 2026-12-01, as recommended. Owner: Huy Nguyen (product owner).
