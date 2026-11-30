// The numbers and close codes of the websocket (TOKI-038, Design "Limits" and
// "Closing, codes and reasons"). The log fixes none of the numbers.
export const HEARTBEAT_PING_SECONDS = 25;
export const HEARTBEAT_TIMEOUT_SECONDS = 60;
export const SWEEP_SECONDS = 5;
export const SAFETY_DRAIN_SECONDS = 30;
export const MAX_CONNECTIONS_PER_PERSON = 20;
export const SOCKET_BUFFER_LIMIT_BYTES = 1_048_576;
export const CLIENT_FRAME_MAX_BYTES = 4_096;
export const CLIENT_FRAMES_MAX = 50;
export const CLIENT_FRAMES_WINDOW_SECONDS = 10;
export const DRAIN_BATCH = 200;
export const SESSION_RECHECK_SECONDS = 3_600;

// A client frame that is too big is closed by the library with 1009.
export const CLOSE_CODES = {
  goingAway: 1001,
  serverError: 1011,
  badFrame: 4400,
  unauthorised: 4401,
  slowConsumer: 4408,
  heartbeatTimeout: 4410,
  rateLimited: 4429,
  tooManyConnections: 4430,
} as const;

export const CLOSE_REASONS = {
  goingAway: "going_away",
  serverError: "server_error",
  badFrame: "bad_frame",
  unauthenticated: "unauthenticated",
  sessionEnded: "session_ended",
  accountDeactivated: "account_deactivated",
  signedOut: "signed_out",
  replaced: "replaced",
  slowConsumer: "slow_consumer",
  heartbeatTimeout: "heartbeat_timeout",
  rateLimited: "rate_limited",
  tooManyConnections: "too_many_connections",
} as const;
