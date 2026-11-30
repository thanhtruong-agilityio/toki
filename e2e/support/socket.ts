import type { BrowserContext, Page } from "@playwright/test";

// The signed-in app opens `/ws` (TOKI-039). A stubbed run has no session on a server: the socket
// opens here and stays silent. A context covers every page of it.
export async function stubSocket(target: Page | BrowserContext): Promise<void> {
  await target.routeWebSocket(/\/ws$/, () => {});
}
