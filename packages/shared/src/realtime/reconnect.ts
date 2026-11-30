// The numbers of the client's connection (TOKI-039, Design "Limits"). The log
// fixes the delays, the grace and the retention; the others are technical.
export const RECONNECT_DELAYS_SECONDS = [1, 2, 5, 10, 30] as const;
export const RECONNECT_JITTER = 0.2;
export const RECONNECT_STABLE_SECONDS = 10;
export const READY_TIMEOUT_SECONDS = 10;
export const OFFLINE_GRACE_SECONDS = 3;
export const CATCH_UP_QUEUE_MAX = 2_000;
export const CATCH_UP_REPEAT_FAILURES = 2;
