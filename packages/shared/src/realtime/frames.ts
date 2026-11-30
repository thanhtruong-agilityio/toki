// The frames of the websocket (TOKI-038 R12): JSON text, one object each, with
// a `type`. Not strict: a client built earlier ignores a key it does not know.
import { z } from "zod";

// The envelope of an event. `kind` is any string, so an older client accepts a
// kind that is newer than itself; the data of a kind is checked by the registry
// of events.ts, which is not part of the frame.
export const eventObjectSchema = z.object({
  number: z.number().int(),
  kind: z.string(),
  conversationId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  data: z.record(z.string(), z.unknown()),
});
export type EventObject = z.infer<typeof eventObjectSchema>;

export const readyFrameSchema = z.object({
  type: z.literal("ready"),
  eventNumber: z.number().int().nonnegative(),
});
export const eventFrameSchema = z.object({
  type: z.literal("event"),
  event: eventObjectSchema,
});
// A notice with no number, which is not in the log.
export const liveFrameSchema = z.object({
  type: z.literal("live"),
  kind: z.string(),
  data: z.record(z.string(), z.unknown()),
});
export type LiveFrame = z.infer<typeof liveFrameSchema>;
export const pingFrameSchema = z.object({ type: z.literal("ping") });
export const pongFrameSchema = z.object({ type: z.literal("pong") });

export const serverFrameSchema = z.discriminatedUnion("type", [
  readyFrameSchema,
  eventFrameSchema,
  liveFrameSchema,
  pingFrameSchema,
]);
export type ServerFrame = z.infer<typeof serverFrameSchema>;
