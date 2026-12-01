import { Redirect } from "expo-router";

// The route of the server check (TOKI-156, R11). Expo Router registers every
// file under src/app, so this file stays; the screen is reached only inside
// `if (__DEV__)`, which Metro replaces with `false` in a release bundle and
// then drops, so a release holds no text of the screen.
export default function ServerCheckRoute() {
  if (__DEV__) {
    const { ServerCheckScreen } =
      require("../../dev/server-check-screen") as typeof import("../../dev/server-check-screen");
    return <ServerCheckScreen />;
  }
  return <Redirect href="/" />;
}
