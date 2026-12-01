import { describe, expect, it } from "vitest";
import {
  CATCH_UP_GAP_MAX,
  CATCH_UP_LIMIT_DEFAULT,
  CATCH_UP_LIMIT_MAX,
  CATCH_UP_QUEUE_MAX,
  CATCH_UP_REPEAT_FAILURES,
  ErrorCodes,
  OFFLINE_GRACE_SECONDS,
  READY_TIMEOUT_SECONDS,
  RECONNECT_DELAYS_SECONDS,
  RECONNECT_JITTER,
  RECONNECT_STABLE_SECONDS,
  catchUpAnswerSchema,
  catchUpQuerySchema,
} from "../../src/index.js";

const event = {
  number: 4,
  kind: "x.y",
  conversationId: null,
  createdAt: "2026-11-30T01:02:03.004Z",
  data: {},
};

describe("the query of the missed events (R1)", () => {
  it("R1: takes after alone, with a limit of 200", () => {
    expect(catchUpQuerySchema.parse({ after: "0" })).toEqual({
      after: 0,
      limit: 200,
    });
  });

  it("R1: takes the largest after and the largest limit", () => {
    expect(
      catchUpQuerySchema.parse({ after: "9007199254740991", limit: "500" }),
    ).toEqual({ after: 9_007_199_254_740_991, limit: 500 });
  });

  it.each([
    {},
    { after: "" },
    { after: "-1" },
    { after: "1.5" },
    { after: "abc" },
    { after: "1e3" },
    { after: ["1", "2"] },
    { after: "9007199254740992" },
    { after: "9007199254740993" },
    { after: "1", limit: "0" },
    { after: "1", limit: "501" },
    { after: "1", limit: "" },
    { after: "1", x: "1" },
  ])("R1: refuses %j", (query) => {
    expect(catchUpQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe("the answer of the missed events (R2)", () => {
  it("R2: parses a page with an event of a kind it does not know", () => {
    const page = { events: [event], through: 4, hasMore: false };
    expect(catchUpAnswerSchema.parse(page)).toEqual(page);
  });

  it("R2: refuses an event whose number is a string", () => {
    const page = {
      events: [{ ...event, number: "4" }],
      through: 4,
      hasMore: false,
    };
    expect(catchUpAnswerSchema.safeParse(page).success).toBe(false);
  });
});

describe("the limits of a reconnect", () => {
  it("R6, R11: holds the numbers of the spec", () => {
    expect({
      RECONNECT_DELAYS_SECONDS,
      RECONNECT_JITTER,
      RECONNECT_STABLE_SECONDS,
      READY_TIMEOUT_SECONDS,
      OFFLINE_GRACE_SECONDS,
      CATCH_UP_QUEUE_MAX,
      CATCH_UP_REPEAT_FAILURES,
      CATCH_UP_LIMIT_DEFAULT,
      CATCH_UP_LIMIT_MAX,
      CATCH_UP_GAP_MAX,
    }).toEqual({
      RECONNECT_DELAYS_SECONDS: [1, 2, 5, 10, 30],
      RECONNECT_JITTER: 0.2,
      RECONNECT_STABLE_SECONDS: 10,
      READY_TIMEOUT_SECONDS: 10,
      OFFLINE_GRACE_SECONDS: 3,
      CATCH_UP_QUEUE_MAX: 2_000,
      CATCH_UP_REPEAT_FAILURES: 2,
      CATCH_UP_LIMIT_DEFAULT: 200,
      CATCH_UP_LIMIT_MAX: 500,
      CATCH_UP_GAP_MAX: 5_000,
    });
  });

  it("R6: names the code of an expired number", () => {
    expect(ErrorCodes.eventsExpired).toBe("events_expired");
  });
});
