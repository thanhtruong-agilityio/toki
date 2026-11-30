import websocket from "@fastify/websocket";
import { CLIENT_FRAME_MAX_BYTES, ErrorCodes } from "@toki/shared";
import type { FastifyInstance } from "fastify";
import { AppError } from "../../errors.js";
import { createGateway, type Gateway, type GatewayDeps } from "./gateway.js";

export type GatewayOptions = Omit<GatewayDeps, "log"> & { appOrigin: string };

// The route of the websocket (TOKI-038 R1, R4, R6) and the gateway behind it.
export function registerGateway(
  app: FastifyInstance,
  { appOrigin, ...deps }: GatewayOptions,
): Gateway {
  const gateway = createGateway({
    ...deps,
    log: {
      info: (fields, message) => app.log.info(fields, message),
      error: (fields, message) => app.log.error(fields, message),
    },
  });
  app.register(async (scope) => {
    await scope.register(websocket, {
      options: { maxPayload: CLIENT_FRAME_MAX_BYTES },
      // The plugin would close every socket with no code of ours (R26).
      preClose: (done: () => void) => {
        gateway.close().then(done, done);
      },
      // The default writes the whole error and ends the socket before the close
      // frame is read. `ws` closes it itself, and the gateway hears the close.
      errorHandler: (_error, _socket, request) => {
        request.log.info({}, "websocket error");
      },
    });
    scope.route({
      method: "GET",
      url: "/ws",
      // Before the upgrade. A GET is exempt from the Origin rule of the API,
      // but a page of another site could open a socket with the cookie (R4).
      onRequest: async (request) => {
        const { origin } = request.headers;
        if (origin !== undefined && origin !== appOrigin) {
          throw new AppError(
            403,
            ErrorCodes.originNotAllowed,
            "The request comes from another origin.",
          );
        }
      },
      // A request that asks for no upgrade (R6).
      handler: async () => {
        throw new AppError(
          400,
          ErrorCodes.badRequest,
          "The request is malformed.",
        );
      },
      wsHandler: (socket, request) => {
        void gateway.accept(socket, request);
      },
    });
  });
  app.addHook("onClose", async () => {
    await gateway.close();
  });
  return gateway;
}
