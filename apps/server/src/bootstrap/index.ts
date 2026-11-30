// The first-load answer (TOKI-031). A folder outside modules/: it reads the
// workspace, members and conversations modules through their index.ts only,
// and no module imports it.
export { bootstrapRoutes } from "./routes.js";
export type { BootstrapDeps } from "./build.js";
// The one read-only snapshot; `app.ts` also lends it to another route
// (TOKI-039).
export { inReadSnapshot } from "./read-tx.js";
