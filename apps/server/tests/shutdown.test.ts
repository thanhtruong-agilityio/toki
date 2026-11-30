import { describe, expect, it } from "vitest";
import { closeInOrder } from "../src/shutdown.js";

// The order of the close hook of the server (TOKI-038 R26).
describe("closeInOrder (R26)", () => {
  it("R26: stops the sweep and closes the gateway before the pool", async () => {
    const order: string[] = [];
    const step = (name: string) => () => {
      order.push(name);
      return Promise.resolve();
    };
    const slow = (name: string) => () =>
      new Promise<void>((resolve) =>
        setImmediate(() => {
          order.push(name);
          resolve();
        }),
      );
    await closeInOrder({
      abortFirstAdmin: () => order.push("abort"),
      firstAdmin: slow("first admin"),
      stopPruning: slow("pruning"),
      stopSweeping: () => order.push("sweeping"),
      closeGateway: slow("gateway"),
      closePool: step("pool"),
    });
    expect(order).toEqual([
      "abort",
      "first admin",
      "pruning",
      "sweeping",
      "gateway",
      "pool",
    ]);
  });
});
