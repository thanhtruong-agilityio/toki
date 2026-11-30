import { describe, expect, it } from "vitest";
import { devProxy } from "../dev-proxy";

// The paths the dev server of the web app passes to the server (TOKI-038 R28).
// The table is tested on its own: the Vite config reads the repository's .env.
describe("the dev proxy (R28)", () => {
  const target = "http://127.0.0.1:3999";
  const proxy = devProxy(target);

  it("R28: passes /ws with the upgrade to the target of the API", () => {
    expect(proxy["/ws"]).toEqual({ target, ws: true });
    expect(proxy["/api/v1"]).toBe(target);
  });

  it("R28: keeps the paths it had", () => {
    expect(Object.keys(proxy)).toEqual(["/api/v1", "/healthz", "/ws"]);
    expect(proxy["/healthz"]).toBe(target);
  });
});
