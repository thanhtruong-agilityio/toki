import Constants from "expo-constants";
import { buildServerUrl } from "./server-url";

/**
 * The address of the local server for the development build (TOKI-156, R8):
 * the host that Metro served the bundle from, on port 3000, or the variables
 * of server-url.ts. `null` in a release build (R10): a member types the
 * address there (MOB-20).
 *
 * The two variables are read by their full names, which is how Expo finds them
 * and puts their values into the bundle.
 */
export function devServerUrl(): string | null {
  return buildServerUrl(
    Constants.expoConfig?.hostUri,
    {
      EXPO_PUBLIC_TOKI_SERVER_URL: process.env.EXPO_PUBLIC_TOKI_SERVER_URL,
      EXPO_PUBLIC_TOKI_SERVER_PORT: process.env.EXPO_PUBLIC_TOKI_SERVER_PORT,
    },
    __DEV__,
  );
}
