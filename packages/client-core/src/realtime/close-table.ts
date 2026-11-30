// What the connection does for each close of the socket (TOKI-039 R12). The
// codes and reasons are the websocket's (TOKI-038, "Closing, codes and
// reasons").
import { CLOSE_CODES, CLOSE_REASONS } from "@toki/shared";

export type CloseAction =
  | { kind: "retry" }
  // `report` is the code given to `onUnauthenticated`, or null for none.
  | { kind: "stop"; stoppedBy: string; report: string | null };

const REPORTED: readonly string[] = [
  CLOSE_REASONS.unauthenticated,
  CLOSE_REASONS.sessionEnded,
  CLOSE_REASONS.accountDeactivated,
];
// This browser asked for the end, or holds a newer session.
const QUIET: readonly string[] = [
  CLOSE_REASONS.signedOut,
  CLOSE_REASONS.replaced,
];

export function closeAction(code: number, reason: string): CloseAction {
  if (code === CLOSE_CODES.unauthorised) {
    if (QUIET.includes(reason)) {
      return { kind: "stop", stoppedBy: reason, report: null };
    }
    const known = REPORTED.includes(reason)
      ? reason
      : CLOSE_REASONS.unauthenticated;
    return { kind: "stop", stoppedBy: known, report: known };
  }
  if (code === CLOSE_CODES.tooManyConnections) {
    return {
      kind: "stop",
      stoppedBy: CLOSE_REASONS.tooManyConnections,
      report: null,
    };
  }
  return { kind: "retry" };
}
