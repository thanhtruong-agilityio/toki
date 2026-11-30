import { describe, expect, it, vi } from "vitest";
import { fakeTimers } from "./test-support";

// The fake timers of the connection's tests (TOKI-039 R7, R18).
describe("the fake timers", () => {
  it("R7: records the label a timer was asked with", () => {
    const clock = fakeTimers();
    clock.timers.after(1, () => {}, "retry");
    clock.timers.after(2, () => {});
    expect(clock.pending().map((e) => e.label)).toEqual(["retry", undefined]);
  });

  it("R18: pending holds only what was neither fired nor cancelled", () => {
    const clock = fakeTimers();
    clock.timers.after(1, () => {}, "a");
    const cancel = clock.timers.after(2, () => {}, "b");
    clock.timers.after(3, () => {}, "c");
    cancel();
    clock.fire("a");
    expect(clock.pending().map((e) => e.ms)).toEqual([3]);
  });

  it("R7: gives the delays of one label", () => {
    const clock = fakeTimers();
    clock.timers.after(1, () => {}, "a");
    clock.timers.after(2, () => {}, "b");
    clock.timers.after(3, () => {}, "a");
    expect(clock.delays("a")).toEqual([1, 3]);
    expect(clock.delays()).toEqual([1, 2, 3]);
  });

  it("R7: fires the oldest pending timer of a label, once", () => {
    const clock = fakeTimers();
    const first = vi.fn();
    const second = vi.fn();
    clock.timers.after(1, first, "a");
    clock.timers.after(2, second, "a");
    clock.fire("a");
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 0]);
    clock.fire("a");
    clock.fire("a");
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 1]);
  });

  it("R7: still fires the nth timer by its number", () => {
    const clock = fakeTimers();
    const fn = vi.fn();
    clock.timers.after(1, fn);
    clock.timers.after(2, () => {});
    clock.fire(0);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
