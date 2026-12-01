import { Redirect } from "expo-router";

// The route of the Intl check (TOKI-151, R12). Expo Router registers every
// file under src/app, so this file stays; everything heavy is outside it and is
// reached only inside `if (__DEV__)`, which Metro replaces with `false` in a
// release bundle and then drops, so a release holds no case and no expected file.
export default function IntlCheckRoute() {
  if (__DEV__) {
    const { IntlCheckScreen } =
      require("../../dev/intl-check-screen") as typeof import("../../dev/intl-check-screen");
    return <IntlCheckScreen />;
  }
  return <Redirect href="/" />;
}
