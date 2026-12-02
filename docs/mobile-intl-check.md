# Intl check on Hermes

The record of the check that the shared date and time rules and `formatNumber` give on Hermes the results they give under Node. Spec: [`docs/specs/2026-11-30-mobile-datetime-hermes-design.md`](specs/2026-11-30-mobile-datetime-hermes-design.md) (TOKI-151).

## Result

All 846 cases match on the Android emulator, and none differs. No polyfill is needed for the tested API level (36); the API levels between the minimum supported level (24) and 36 are not checked. The ticket adds no dependency to the app.

The three record-only cases (`Intl.Collator("vi", { sensitivity: "accent" })`, R6) are not counted. They gave `-1` for `"a"`/`"á"` and `1` for `"đ"`/`"d"` and for `"Ánh"`/`"anh"`, the same signs as Node. A gap there would be left to MOB-21 (`client-core` for apps).

## Run

| | |
| :-- | :-- |
| Date | 2026-12-01 |
| Commit | `d3fdacf` (tip of `feat/toki-151-mobile-intl-check`) |
| Device | Android emulator `toki_pixel` (Pixel 7), image `system-images;android-36;default;arm64-v8a` |
| OS version | Android 16, API level 36 |
| Minimum supported API level | 24 (`minSdkVersion` in the merged debug manifest of the generated Android project) |
| Hermes version | `260318099.0.5`, as the app reported it |
| Build | the development build `dev.toki.mobile`, Metro in development mode |
| Route | `toki://dev/intl-check`, opened with `adb shell am start -a android.intent.action.VIEW -d "toki://dev/intl-check" dev.toki.mobile` |

The console line of the route (the same in the Metro log and in `logcat`, tag `ReactNativeJS`):

```
{"intlCheck":{"platform":"android","osVersion":36,"hermes":"260318099.0.5","cases":846,"failing":[],"recordOnly":{"toki-intl-case-0844-collatorCompare":{"value":-1},"toki-intl-case-0845-collatorCompare":{"value":1},"toki-intl-case-0846-collatorCompare":{"value":1}}}}
```

The summary the route showed on screen: `846 cases, 846 match, 0 differ`, with the three record-only cases listed apart.

The expected results were written under Node 22.23.5 (ICU 78.3, time zone data 2026e).

## Release bundles

`npx expo export --platform ios` and `--platform android` (release) hold no case id (`toki-intl-case`) and no marker of the expected file (`toki-intl-expected-file`). The same export with `--dev` holds 847 and 1 hits, so the search can find them.

## iOS

The iOS simulator run is deferred until a Mac with room for the macOS update and the Xcode version Expo SDK 58 needs is available. It is added then, with the same route and cases (spec concern 7).

## Running it again

After an upgrade of the Expo SDK, React Native or Hermes, open the route on a development build and read the console line. `pnpm --filter @toki/mobile intl:expected --check` says whether the expected file still matches Node. The route is development-only: a release build redirects to `/`.

## Exception to the skeleton

The TOKI-146 spec makes `src/app/index.tsx` the only screen. This ticket adds a second, development-only route (`src/app/dev/intl-check.tsx`). The TOKI-146 spec and QA record describe the app as that ticket built it and are not run again.
