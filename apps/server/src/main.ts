import { SWEEP_SECONDS, systemClock } from "@toki/shared";
import { buildApp } from "./app.js";
import { ConfigError, loadProcessConfig } from "./config.js";
import { createDb } from "./db/client.js";
import { ensureFirstAdmin } from "./first-admin.js";
import { startEventPruning } from "./modules/realtime/index.js";
import { closeInOrder } from "./shutdown.js";

// A startup failure is plain text on standard error, one line per variable
// name and never a value; the logger does not exist yet.
let config;
try {
  config = loadProcessConfig([
    "server",
    "database",
    "mail",
    "auth",
    "firstAdmin",
  ]);
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  for (const name of error.names)
    console.error(`${name} is missing or invalid`);
  process.exit(1);
}

const connection = createDb(config.database.url);
const app = buildApp({
  config,
  db: connection.db,
  listen: connection.listen,
});

// The first set-up (TOKI-020). It starts after the server listens, so an
// unreachable database never delays /healthz. One close hook: it stops the
// step from starting a new attempt, waits for the attempt in progress (bounded
// at 10 seconds), and only then closes the connection under it.
const stopFirstAdmin = new AbortController();
let firstAdmin: Promise<unknown> = Promise.resolve();
// The pruning of old events (TOKI-036 R21) starts at the same point and is
// waited for in the same hook, so no run uses a closed connection.
let stopPruning: () => Promise<void> = async () => {};
// The timer of the websocket (TOKI-038 R24) starts there too.
let stopSweeping: () => void = () => {};
app.addHook("onClose", () =>
  closeInOrder({
    abortFirstAdmin: () => stopFirstAdmin.abort(),
    firstAdmin: () => firstAdmin,
    stopPruning: () => stopPruning(),
    stopSweeping: () => stopSweeping(),
    closeGateway: async () => app.gateway?.close(),
    closePool: () => connection.close(),
  }),
);

// The wait of the first set-up; unref'd so it never keeps the process up.
const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms).unref());

// One shutdown path: stop accepting requests, run the close hooks the app has
// registered (a later ticket adds its pool, worker or gateway), exit 0.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    app.close().then(
      () => process.exit(0),
      (error: unknown) => {
        app.log.error({ err: error }, "shutdown failed");
        process.exit(1);
      },
    );
  });
}

try {
  await app.listen({ port: config.server.port, host: config.server.host });
} catch (error) {
  app.log.error({ err: error }, "could not listen");
  process.exit(1);
}

const sweep = setInterval(
  () => void app.gateway?.sweep(),
  SWEEP_SECONDS * 1000,
).unref();
stopSweeping = () => clearInterval(sweep);

firstAdmin = ensureFirstAdmin({
  db: connection.db,
  config: config.firstAdmin,
  clock: systemClock,
  logger: app.log,
  sleep,
  signal: stopFirstAdmin.signal,
});

stopPruning = startEventPruning({
  db: connection.db,
  clock: systemClock,
  schedule: (run, intervalMs) => {
    const timer = setInterval(run, intervalMs).unref();
    return () => clearInterval(timer);
  },
  log: app.log,
});
