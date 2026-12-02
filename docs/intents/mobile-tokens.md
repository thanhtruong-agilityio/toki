# Intent: Use the design tokens in the mobile app

Author: Huy Nguyen

## Problem

`@toki/tokens` holds every colour, density, radius and shadow of the three looks (Calm, Focus, Classic) in both schemes, and `getTheme(look, scheme, accent, density?)` already returns them as plain objects that React Native accepts. Nothing in `apps/mobile` uses them: the first screen sets its own sizes and has no colour, nothing tells a component which look, scheme, accent and density are in force, and a shadow is a list of layers that no native style turns into a shadow yet. The font names of the prototype (Bricolage Grotesque, Be Vietnam Pro, JetBrains Mono) are written only in the web's CSS. The native components of MOB-12 to MOB-18 need one place to read the current theme before they are built.

## Proposed outcome

- A component of the app reads the current theme (every value of `getTheme` for the look, scheme, accent and density in force) from one provider, and re-renders when one of them changes.
- The app follows the device's light or dark scheme by default, as the web does with its "device" scheme.
- A shadow of the tokens (`shadow`, `pop`) becomes a native style that shows the same layers on Android.
- The font names of the prototype are available to components as native font family names, ready for the files that MOB-09 bundles.
- The web and the `tokens` package keep their values and their tests.

## Affected users and systems

- Users: the engineers who build the app's components; later every member who uses the app, who sees the same colours as on the web. Source: Toki Blueprint, Mobile App Plan, intent IM02.
- Systems: `apps/mobile` (a theme provider and its hook, the shadow and font mapping, the first screen), `@toki/tokens` (read only), and `.claude/rules/mobile.md`. Source: `packages/tokens/src/theme.ts`; `apps/mobile/src/app/index.tsx`.

## Constraints

- Blueprint ticket MOB-08 "Tokens on React Native", from web ticket TOKI-009. Scope: "A theme provider on `getTheme(look, accent, density)`, shadow layers and font names mapped". Size S. Source: Toki Blueprint, Mobile App Plan, MM1.
- Milestone: MM1. Outcome: IM02 ("native components that match the prototype"; done when the component preview matches the prototype by eye in Calm and Focus, at phone and tablet sizes, in vi and en). Source: Toki Blueprint, Mobile App Plan.
- `getTheme` now takes a scheme as well, `getTheme(look, scheme, accent, density?)`, and there are three looks: Calm, Focus and Classic. Source: `packages/tokens/src/theme.ts`; `packages/tokens/src/tokens.ts`.
- Every exported token value is usable in React Native as it is: lengths are numbers of pixels, colours are `#RRGGBB` or `rgba()` strings, and a shadow is a list of layers `{ x, y, blur, spread, color }`. Source: TOKI-009 spec, R6, R8 and "Decided in this spec".
- `tokens` imports no `react-native` or Expo package; only `apps/mobile` and `packages/ui-native` may. Source: TOKI-153 spec, R5 to R7; `eslint.config.js`.
- The web resolves the scheme `"device"` from the device's setting, and Calm is the default look. Source: `packages/ui-web/src/appearance.ts`; `apps/web/src/main.tsx`.
- `packages/ui-native` does not exist yet; MOB-12 creates it. Source: Toki Blueprint, Mobile App Plan, MM1; the repository tree.
- The font files are bundled by MOB-09; nothing is loaded over the network. Source: Toki Blueprint, Mobile App Plan, MOB-09.
- The person's saved look, accent and density reach the app only after sign-in (MM2). Source: Toki Blueprint, Mobile App Plan, MM2.
- For now the app is checked on the Android emulator; iOS runs come later. Source: product owner's decision of 2026-11-30.
- Not in this ticket: bundling the font files (MOB-09), icons (MOB-10), the components (MOB-12 onward), and reading the person's saved appearance (MM2). Source: Toki Blueprint, Mobile App Plan.

## Open questions

- Does the theme provider live in `apps/mobile` now and move to `packages/ui-native` when MOB-12 creates it, or does this ticket create `ui-native` to hold it?
- Until the person's saved appearance arrives in MM2, which look, accent and density does the app use, and does the scheme follow the device?
- Is a shadow mapped to React Native's `boxShadow` style (several layers, with spread, on the New Architecture), or to `elevation` on Android and the single-layer shadow props on iOS?
- How are the font names given to components: one family name per weight file, as Android needs, or a family and a weight resolved by a helper?
- How is the provider tested before MOB-07's component test runner exists: does this ticket wait for MOB-07, or test the pure mapping functions only?
- Does the first screen start using the theme (background, text colour) as the proof that the provider works on the emulator?
