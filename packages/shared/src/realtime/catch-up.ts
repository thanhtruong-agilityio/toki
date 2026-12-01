// The request that returns the events a client missed (TOKI-039 R1, R2, R6).
import { z } from "zod";
import { eventObjectSchema } from "./frames.js";

export const CATCH_UP_LIMIT_DEFAULT = 200;
export const CATCH_UP_LIMIT_MAX = 500;
export const CATCH_UP_GAP_MAX = 5_000;

// A query value: digits only, then the range, so "" and "1.5" are refused and a
// long number cannot round into a valid one.
const digits = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));

export const catchUpQuerySchema = z.strictObject({
  after: digits(0, Number.MAX_SAFE_INTEGER),
  limit: digits(1, CATCH_UP_LIMIT_MAX).default(CATCH_UP_LIMIT_DEFAULT),
});

// The envelope of each event only, so a client takes a kind it does not know.
export const catchUpAnswerSchema = z.object({
  events: z.array(eventObjectSchema),
  through: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});
export type CatchUpAnswer = z.infer<typeof catchUpAnswerSchema>;
