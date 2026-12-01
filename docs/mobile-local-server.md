# Mobile app against the local server

The record of the checks that the development build reaches the local server started with `pnpm start:local --lan`. Spec: [`docs/specs/2026-11-30-mobile-local-server-design.md`](specs/2026-11-30-mobile-local-server-design.md) (TOKI-156).

## Android emulator

The route `/dev/server-check` shows `ok`: the development build on the emulator reached `/healthz` of the local server by the LAN address.

| | |
| :-- | :-- |
| Date | 2026-12-01 |
| Commit | `a3b875f` (tip of `feat/toki-156-mobile-local-server`) |
| Emulator | `toki_pixel`, Android 16, API level 36 (`system-images;android-36;default;arm64-v8a`) |
| Server | `pnpm start:local --lan` on the same computer; the services were already up |
| Host Metro gave (`hostUri`) | `192.168.0.9` (the computer's LAN address, port 8081) |
| Address shown | `http://192.168.0.9:3000` |
| Result shown | `ok (593 ms)` |
| Route | `toki://dev/server-check`, opened with `adb shell am start -a android.intent.action.VIEW -d "toki://dev/server-check" dev.toki.mobile` |

Lines that `pnpm start:local --lan` printed after "Toki is running." (R5):

```
  Web app:      http://localhost:5173
  Mail catcher: http://localhost:8025
Sign in with the email in FIRST_ADMIN_EMAIL (in .env). The sign-in code arrives in the mail catcher.
  Server for a phone on the same Wi-Fi: http://192.168.0.9:3000 (address from en1; set TOKI_LAN_HOST to use another one)
  Server for the Android emulator:      http://10.0.2.2:3000
Every device on this network can reach the server until you press Ctrl+C.
```

`/healthz` also answered 200 from the computer itself, on `localhost` and on `192.168.0.9`. `adb reverse` was not needed.

Screenshot of the route: ![The server check route on the Android emulator](mobile-local-server/android.png)

## Android phone

Not run: no Android phone was at hand when the ticket was tested (spec R14). The product owner adds the run here when a phone is available: the phone's model and Android version, the host Metro gave, the address shown, the result and a screenshot, with the phone on the same Wi-Fi as the computer.

## iOS

The iOS simulator and iPhone runs are deferred until a Mac with room for the Xcode version that Expo SDK 58 needs is available (spec concern 7). iOS will need a plain-`http://` exception for the local network in its development build; it is decided when iOS verification starts.

## Exception to the skeleton

The TOKI-146 spec makes `src/app/index.tsx` the only screen. This ticket adds a second, development-only route (`src/app/dev/server-check.tsx`). The TOKI-146 spec and QA record describe the app as that ticket built it and are not run again.
