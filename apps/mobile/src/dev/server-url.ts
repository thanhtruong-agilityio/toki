// The server address of the development build (TOKI-156, R8 to R10), as a
// pure function: it imports nothing from Expo or React Native, so Vitest runs
// it under Node (tests/dev/server-url.test.ts).

/** The two variables that Expo inlines into the bundle (EXPO_PUBLIC_). */
export interface ServerUrlEnv {
  /** Replaces the whole address (R9). */
  EXPO_PUBLIC_TOKI_SERVER_URL?: string | undefined;
  /** The server port; 3000 when unset or not a port (R8). */
  EXPO_PUBLIC_TOKI_SERVER_PORT?: string | undefined;
}

const DEFAULT_PORT = "3000";

/** The host part of `host:port`, `host:port/path` or `[::1]:port`. */
function hostOf(hostUri: string): string | null {
  const withoutScheme = hostUri.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const authority = withoutScheme.split("/")[0] ?? "";
  if (authority.startsWith("[")) {
    const end = authority.indexOf("]");
    return end === -1 ? null : authority.slice(0, end + 1);
  }
  const host = authority.split(":")[0] ?? "";
  return host === "" ? null : host;
}

/**
 * `http://<host>:<port>` for the development build, or `null` when there is no
 * address to give: in a release build (`dev` is false, R10), or when Metro gave
 * no host. `hostUri` is `Constants.expoConfig?.hostUri`, the address the
 * bundle was served from. EXPO_PUBLIC_TOKI_SERVER_URL, when set, is the whole
 * answer (R9), without a trailing slash, so `/healthz` is appended once.
 */
export function buildServerUrl(
  hostUri: string | null | undefined,
  env: ServerUrlEnv,
  dev: boolean,
): string | null {
  if (!dev) return null;
  const whole = env.EXPO_PUBLIC_TOKI_SERVER_URL?.trim();
  if (whole) return whole.replace(/\/+$/, "");
  const host = hostUri ? hostOf(hostUri.trim()) : null;
  if (host === null) return null;
  const port = env.EXPO_PUBLIC_TOKI_SERVER_PORT?.trim();
  return `http://${host}:${port && /^[0-9]{1,5}$/.test(port) ? port : DEFAULT_PORT}`;
}
