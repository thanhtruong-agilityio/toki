import { describe, expect, it } from "vitest";
import { closeAction } from "./close-table";

// What each close of the socket means (TOKI-039 R12).
describe("the close table", () => {
  it.each(["unauthenticated", "session_ended", "account_deactivated"])(
    "R12: 4401 %s stops and reports the reason",
    (reason) => {
      expect(closeAction(4401, reason)).toEqual({
        kind: "stop",
        stoppedBy: reason,
        report: reason,
      });
    },
  );

  it.each(["signed_out", "replaced"])(
    "R12: 4401 %s stops and reports nothing",
    (reason) => {
      expect(closeAction(4401, reason)).toEqual({
        kind: "stop",
        stoppedBy: reason,
        report: null,
      });
    },
  );

  it.each(["", "x"])(
    "R12: 4401 with the reason '%s' is reported as unauthenticated",
    (reason) => {
      expect(closeAction(4401, reason)).toEqual({
        kind: "stop",
        stoppedBy: "unauthenticated",
        report: "unauthenticated",
      });
    },
  );

  it("R12: 4430 stops and reports nothing", () => {
    expect(closeAction(4430, "too_many_connections")).toEqual({
      kind: "stop",
      stoppedBy: "too_many_connections",
      report: null,
    });
  });

  it.each([1000, 1001, 1006, 1009, 1011, 4400, 4408, 4410, 4429, 4999])(
    "R12: %i is tried again",
    (code) => {
      expect(closeAction(code, "going_away")).toEqual({ kind: "retry" });
    },
  );
});
