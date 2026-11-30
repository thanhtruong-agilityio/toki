// Test-only: two requests that meet. Nothing sleeps for a result: each wait is
// for a number of connections that wait on a lock, read from pg_stat_activity.
import type { Harness } from "../auth/test-harness.js";
import { secondConnection } from "../conversations/channel-helpers.js";

export type Other = ReturnType<typeof secondConnection>;

export async function waitForWaiters(
  h: Pick<Harness, "sql">,
  n: number,
  timeoutMs = 5000,
) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const [w] = await h.sql<{ n: number }[]>`
      select count(*)::int as n from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`;
    if (w!.n >= n) return;
    if (Date.now() > deadline) throw new Error(`fewer than ${n} ever waited`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

// A gate that one side holds closed until the other has seen what it must see.
export function gate() {
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  return { open, opened };
}

// Runs `hold` in a transaction on a second connection and keeps it open while
// `requests` starts and `waiters` connections wait; then commits and returns
// what the requests answered.
export async function whileHeld<T>(
  h: Harness,
  hold: (tx: Other) => Promise<unknown>,
  requests: () => Promise<T>,
  waiters = 1,
  beforeCommit: () => void = () => {},
): Promise<T> {
  const other = secondConnection(h);
  try {
    const release = gate();
    const held = gate();
    const holder = other.begin(async (tx) => {
      await hold(tx as unknown as Other);
      held.open();
      await release.opened;
    });
    await Promise.race([held.opened, holder]);
    const pending = requests();
    await waitForWaiters(h, waiters);
    beforeCommit();
    release.open();
    await holder;
    return await pending;
  } finally {
    await other.end();
  }
}

// Holds the counter lock of the workspace as `lockEventCounter` takes it.
export const holdCounter = (h: Harness) => async (tx: Other) => {
  await tx`insert into event_counters (workspace_id, last_number)
    values (${h.workspaceId}, 0) on conflict (workspace_id) do nothing`;
  await tx`select last_number from event_counters
    where workspace_id = ${h.workspaceId} for no key update`;
};
