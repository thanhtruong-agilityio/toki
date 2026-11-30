import { describe, expect, it } from "vitest";
import {
  CLIENT_FRAMES_MAX,
  CLIENT_FRAMES_WINDOW_SECONDS,
  CLIENT_FRAME_MAX_BYTES,
  CLOSE_CODES,
  CLOSE_REASONS,
  DRAIN_BATCH,
  HEARTBEAT_PING_SECONDS,
  HEARTBEAT_TIMEOUT_SECONDS,
  MAX_CONNECTIONS_PER_PERSON,
  SAFETY_DRAIN_SECONDS,
  SESSION_RECHECK_SECONDS,
  SOCKET_BUFFER_LIMIT_BYTES,
  SWEEP_SECONDS,
  eventObjectSchema,
  pongFrameSchema,
  serverFrameSchema,
} from "../../src/index.js";

const event = {
  number: 4,
  kind: "member.left",
  conversationId: "c1",
  createdAt: "2026-11-30T01:02:03.004Z",
  data: { userId: "u1" },
};

describe("the frames (R12)", () => {
  it.each([
    { type: "ready", eventNumber: 0 },
    { type: "event", event },
    { type: "live", kind: "person.updated", data: {} },
    { type: "ping" },
  ])("R12: parses a $type frame of the server", (frame) => {
    expect(serverFrameSchema.parse(frame)).toEqual(frame);
  });

  it("R12: parses the pong of a client", () => {
    expect(pongFrameSchema.parse({ type: "pong" })).toEqual({ type: "pong" });
  });

  it("R12: an older client accepts a kind it does not know", () => {
    const later = { ...event, kind: "later.kind", conversationId: null };
    expect(eventObjectSchema.parse(later)).toEqual(later);
  });

  it("R12: refuses a number that is not an integer", () => {
    expect(eventObjectSchema.safeParse({ ...event, number: 1.5 }).success).toBe(
      false,
    );
  });
});

describe('the limits (R24, Design "Limits")', () => {
  it("R24: are the numbers of the spec", () => {
    expect({
      HEARTBEAT_PING_SECONDS,
      HEARTBEAT_TIMEOUT_SECONDS,
      SWEEP_SECONDS,
      SAFETY_DRAIN_SECONDS,
      MAX_CONNECTIONS_PER_PERSON,
      SOCKET_BUFFER_LIMIT_BYTES,
      CLIENT_FRAME_MAX_BYTES,
      CLIENT_FRAMES_MAX,
      CLIENT_FRAMES_WINDOW_SECONDS,
      DRAIN_BATCH,
      SESSION_RECHECK_SECONDS,
    }).toEqual({
      HEARTBEAT_PING_SECONDS: 25,
      HEARTBEAT_TIMEOUT_SECONDS: 60,
      SWEEP_SECONDS: 5,
      SAFETY_DRAIN_SECONDS: 30,
      MAX_CONNECTIONS_PER_PERSON: 20,
      SOCKET_BUFFER_LIMIT_BYTES: 1_048_576,
      CLIENT_FRAME_MAX_BYTES: 4096,
      CLIENT_FRAMES_MAX: 50,
      CLIENT_FRAMES_WINDOW_SECONDS: 10,
      DRAIN_BATCH: 200,
      SESSION_RECHECK_SECONDS: 3600,
    });
  });

  it("R24: names the close codes and reasons of the table", () => {
    expect(CLOSE_CODES).toEqual({
      goingAway: 1001,
      serverError: 1011,
      badFrame: 4400,
      unauthorised: 4401,
      slowConsumer: 4408,
      heartbeatTimeout: 4410,
      rateLimited: 4429,
      tooManyConnections: 4430,
    });
    expect(Object.values(CLOSE_REASONS).sort()).toEqual([
      "account_deactivated",
      "bad_frame",
      "going_away",
      "heartbeat_timeout",
      "rate_limited",
      "replaced",
      "server_error",
      "session_ended",
      "signed_out",
      "slow_consumer",
      "too_many_connections",
      "unauthenticated",
    ]);
  });
});
