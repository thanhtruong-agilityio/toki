// GET /api/v1/events (TOKI-039 R1). The session check has run, as for every
// route of the API. It writes nothing and takes no lock.
import { catchUpQuerySchema, ErrorCodes } from "@toki/shared";
import type { FastifyInstance } from "fastify";
import type { Tx } from "../../db/client.js";
import { AppError } from "../../errors.js";
import { readMissedEvents, type MissedEventsDeps } from "./missed-events.js";

export type EventsRouteDeps = MissedEventsDeps & {
  // Runs the reads in one read-only transaction at repeatable read.
  snapshot: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
  getAccountsByIds: (
    tx: Tx,
    ids: readonly string[],
  ) => Promise<{ id: string; workspaceId: string }[]>;
};

export function registerEventsRoute(
  scope: FastifyInstance,
  deps: EventsRouteDeps,
): void {
  scope.get("/events", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const { after, limit } = catchUpQuerySchema.parse(request.query);
    const userId = request.account!.id;
    const answer = await deps.snapshot(async (tx) => {
      const [facts] = await deps.getAccountsByIds(tx, [userId]);
      if (!facts) {
        throw new Error("The workspace of the account was not found.");
      }
      const { workspaceId } = facts;
      return readMissedEvents(tx, { workspaceId, userId, after, limit }, deps);
    });
    if (!answer) {
      throw new AppError(
        410,
        ErrorCodes.eventsExpired,
        "The events after this number can no longer be served.",
      );
    }
    return answer;
  });
}
