import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

// The signals of `pg_notify` on one channel. `onSignal` gets the payload of
// each; `onReconnect` runs when the listening connection was lost and is back,
// because the signals of the gap are gone.
export type Listen = (
  channel: string,
  onSignal: (payload: string) => void,
  onReconnect: () => void,
) => Promise<{ close(): Promise<void> }>;

// postgres.js listens on a connection of its own, apart from the pool, and
// calls `onlisten` after the first LISTEN too: only a later call is a reconnect.
export function listenWith(client: postgres.Sql): Listen {
  return async (channel, onSignal, onReconnect) => {
    let first = true;
    const subscription = await client.listen(channel, onSignal, () => {
      if (first) first = false;
      else onReconnect();
    });
    return {
      close: async () => {
        await subscription.unlisten();
      },
    };
  };
}

// Builds a client from the value it is given and reads no environment. The
// connection opens on the first query, so an unreachable Postgres does not
// stop the caller from starting. Each module imports its own tables.
export function createDb(connection: string) {
  const client = postgres(connection);
  return {
    db: drizzle(client),
    listen: listenWith(client),
    close: () => client.end(),
  };
}

export type Db = ReturnType<typeof createDb>["db"];
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
// What a function that reads or writes takes first: the database, or an open
// transaction when the caller wants its work to commit or roll back with it.
export type DbClient = Db | Tx;
