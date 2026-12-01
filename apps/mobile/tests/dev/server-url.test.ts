import { describe, expect, it } from "vitest";
import { buildServerUrl } from "../../src/dev/server-url";

// TOKI-156, R8 to R10.
describe("buildServerUrl", () => {
  it.each([
    ["10.0.2.2:8081", "http://10.0.2.2:3000"],
    ["192.168.1.20:8081", "http://192.168.1.20:3000"],
    ["localhost:8081", "http://localhost:3000"],
  ])("takes the host of %s and port 3000 (R8)", (hostUri, expected) => {
    expect(buildServerUrl(hostUri, {}, true)).toBe(expected);
  });

  it("takes the port from EXPO_PUBLIC_TOKI_SERVER_PORT (R8)", () => {
    expect(
      buildServerUrl(
        "192.168.1.20:8081",
        { EXPO_PUBLIC_TOKI_SERVER_PORT: "4100" },
        true,
      ),
    ).toBe("http://192.168.1.20:4100");
  });

  it("ignores a port that is not a number (R8)", () => {
    for (const port of ["", "abc", "30 00", "123456", "-1"]) {
      expect(
        buildServerUrl(
          "10.0.2.2:8081",
          { EXPO_PUBLIC_TOKI_SERVER_PORT: port },
          true,
        ),
      ).toBe("http://10.0.2.2:3000");
    }
  });

  it("reads a host with a path, a scheme or brackets (R8)", () => {
    expect(buildServerUrl("192.168.1.20:8081/--/x", {}, true)).toBe(
      "http://192.168.1.20:3000",
    );
    expect(buildServerUrl("exp://192.168.1.20:8081", {}, true)).toBe(
      "http://192.168.1.20:3000",
    );
    expect(buildServerUrl("[::1]:8081", {}, true)).toBe("http://[::1]:3000");
  });

  it("returns null when Metro gave no host (R8)", () => {
    expect(buildServerUrl(undefined, {}, true)).toBeNull();
    expect(buildServerUrl(null, {}, true)).toBeNull();
    expect(buildServerUrl("", {}, true)).toBeNull();
    expect(buildServerUrl(":8081", {}, true)).toBeNull();
  });

  it("lets EXPO_PUBLIC_TOKI_SERVER_URL replace the whole address (R9)", () => {
    const env = { EXPO_PUBLIC_TOKI_SERVER_URL: "http://10.1.1.1:4000" };
    expect(buildServerUrl("192.168.1.20:8081", env, true)).toBe(
      "http://10.1.1.1:4000",
    );
    expect(buildServerUrl(undefined, env, true)).toBe("http://10.1.1.1:4000");
  });

  it("drops a trailing slash of EXPO_PUBLIC_TOKI_SERVER_URL (R9)", () => {
    for (const url of ["http://10.1.1.1:4000/", "http://10.1.1.1:4000///"]) {
      expect(
        buildServerUrl(
          "192.168.1.20:8081",
          { EXPO_PUBLIC_TOKI_SERVER_URL: url },
          true,
        ),
      ).toBe("http://10.1.1.1:4000");
    }
  });

  it("returns null in a release build, whatever the variables say (R10)", () => {
    expect(buildServerUrl("192.168.1.20:8081", {}, false)).toBeNull();
    expect(
      buildServerUrl(
        "192.168.1.20:8081",
        { EXPO_PUBLIC_TOKI_SERVER_URL: "http://x:1" },
        false,
      ),
    ).toBeNull();
  });
});
