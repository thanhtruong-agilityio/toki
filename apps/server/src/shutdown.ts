// The order of the close hook of the server (TOKI-038 R26). Nothing may use the
// database after the pool is closed: the first set-up, the pruning, the sweep
// and the websocket stop first.
export async function closeInOrder(parts: {
  abortFirstAdmin(): void;
  firstAdmin(): Promise<unknown>;
  stopPruning(): Promise<void>;
  stopSweeping(): void;
  closeGateway(): Promise<void>;
  closePool(): Promise<void>;
}): Promise<void> {
  parts.abortFirstAdmin();
  await parts.firstAdmin();
  await parts.stopPruning();
  parts.stopSweeping();
  await parts.closeGateway();
  await parts.closePool();
}
