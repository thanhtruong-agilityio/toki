// What the dev server passes to the server: the API, the health check and the
// websocket (TOKI-038 R28). The production proxy is a rule of its own.
export const devProxy = (target: string) => ({
  "/api/v1": target,
  "/healthz": target,
  "/ws": { target, ws: true },
});
