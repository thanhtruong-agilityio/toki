import Fastify, { LogController } from "fastify";
import { randomUUID } from "node:crypto";
import type { Writable } from "node:stream";
import { API_PREFIX, registerApi, type RegisterRoutes } from "./api/index.js";
import { systemClock, type Clock } from "@toki/shared";
import type { Config } from "./config.js";
import type { Db, DbClient, Listen } from "./db/client.js";
import {
  clientErrorHandler,
  frameworkErrors,
  registerErrorHandling,
} from "./errors.js";
import {
  bootstrapRoutes,
  inReadSnapshot,
  type BootstrapDeps,
} from "./bootstrap/index.js";
import { registerHealth } from "./health.js";
import {
  checkSession,
  listInvalidSessionIds,
  onSessionsEnded,
  registerAuthHooks,
  registerAuthRoutes,
} from "./modules/auth/index.js";
import {
  channelRoutes,
  createRecordChange,
  directRoutes,
  listConversationIdsOfUser,
  readConversationForEvents,
  type ChangeHandler,
  type ChannelDepsInput,
} from "./modules/conversations/index.js";
import { createMailLayer, type MailLayer } from "./modules/mail/index.js";
import {
  getAccountsByIds,
  listPeople,
  onMemberChanged,
  registerMembersRoutes,
  type JoinHooks,
} from "./modules/members/index.js";
import {
  createSystemLineHandler,
  listLastMessageTimes,
  messageRoutes,
  type MessageDepsInput,
} from "./modules/messages/index.js";
import {
  createConversationEventHandler,
  lockEventCounter,
  registerEventsRoute,
  registerGateway,
  type Gateway,
  type GatewayDeps,
} from "./modules/realtime/index.js";

declare module "fastify" {
  interface FastifyInstance {
    // The mail layer (TOKI-021). Modules that send mail call it through the app.
    mail: MailLayer;
    // The websocket (TOKI-038); there with a database and a way to listen.
    gateway?: Gateway;
  }
}

export type BuildAppOptions = {
  // Passed in; a module receives it from the app and never imports it.
  config: Config;
  // Lets a test capture the log.
  logStream?: Writable;
  // Runs inside the /api/v1 scope before the app is ready.
  registerRoutes?: RegisterRoutes;
  // A mail layer to use instead of the real one; a test passes a fake so that
  // no test of another module needs an SMTP server or mail values (R21).
  mail?: MailLayer;
  // The database. With it the app registers the sign-in module and every
  // /api/v1 route needs a session unless it says otherwise (TOKI-022 R24); a
  // test of another area builds the app without it.
  db?: Db;
  // The signals of the database. With it and `db` the app serves the websocket
  // (TOKI-038 R29).
  listen?: Listen;
  // Test seams of the websocket. Only a test passes them (TOKI-038).
  gatewaySeams?: Pick<GatewayDeps, "afterSnapshot">;
  // The clock the auth module reads (TOKI-008 R19); the system clock by default.
  clock?: Clock;
  // Replaces the recording of a change or a read of the channel routes. Only
  // a test passes it (TOKI-029).
  channelDeps?: Partial<
    Pick<
      ChannelDepsInput,
      "getAccountsByIds" | "recordChange" | "getConversationFacts"
    >
  >;
  // Handlers of a change that run after the system-line handler and before the
  // event handler. Only a test passes them, to record a change or to fail after
  // it (TOKI-037).
  changeHandlers?: readonly ChangeHandler[];
  // Gives or replaces a dependency of the message routes. Only a test passes it
  // (TOKI-037).
  messageDeps?: Partial<MessageDepsInput>;
  // Replaces a read of the bootstrap route. Only a test passes it (TOKI-031).
  bootstrapDeps?: BootstrapDeps;
  // Test seams of the accept route of the Join page. Only a test passes it (TOKI-097).
  joinHooks?: JoinHooks;
};

export function buildApp({
  config,
  logStream,
  registerRoutes,
  mail,
  db,
  listen,
  gatewaySeams,
  clock = systemClock,
  channelDeps,
  changeHandlers = [],
  messageDeps,
  bootstrapDeps,
  joinHooks,
}: BuildAppOptions) {
  if (!mail && !config.mail) {
    throw new Error("buildApp needs `mail` or `config.mail`");
  }
  const app = Fastify({
    logger: {
      level: config.server.logLevel,
      ...(logStream ? { stream: logStream } : {}),
    },
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: () => randomUUID(),
    // The address the limit of R56 counts: X-Forwarded-For is read only from
    // the trusted proxy; otherwise the address of the connection.
    trustProxy: config.auth?.trustedProxy ?? false,
    frameworkErrors,
    clientErrorHandler,
  });

  // Every route is under /api/v1, except /healthz and the websocket
  // (TOKI-038 R1).
  const outside = new Set(["/healthz", "/ws"]);
  app.addHook("onRoute", (route) => {
    if (!outside.has(route.url) && !route.url.startsWith(`${API_PREFIX}/`)) {
      throw new Error(`Route ${route.url} is outside ${API_PREFIX}`);
    }
  });

  // One completion line per request: method, path without query, status,
  // duration and request id (bound by the request logger). Nothing else.
  app.addHook("onResponse", async (request, reply) => {
    const path = request.url.split("?")[0];
    const level = path === "/healthz" ? "debug" : "info";
    request.log[level](
      {
        method: request.method,
        path,
        status: reply.statusCode,
        durationMs: Math.round(reply.elapsedTime),
      },
      "request completed",
    );
  });

  // The layer is on the app before any route is registered. A layer built here
  // is closed with the app (no connection stays open after SIGTERM); a layer
  // passed in belongs to the caller.
  if (mail) {
    app.decorate("mail", mail);
  } else if (config.mail) {
    const built = createMailLayer({
      config: config.mail,
      logger: {
        info: (obj, msg) => app.log.info(obj, msg),
        warn: (obj, msg) => app.log.warn(obj, msg),
      },
      production: config.server.env === "production",
    });
    app.decorate("mail", built.layer);
    app.addHook("onClose", async () => {
      await built.close();
    });
  }

  registerErrorHandling(app);
  registerHealth(app);
  if (db) {
    if (!config.auth) throw new Error("buildApp needs `config.auth` with `db`");
    const auth = config.auth;
    registerAuthHooks(app, { db, clock, config: auth });
    // What a change causes (TOKI-037 R18): the system line first; the event
    // handler last, because it takes the counter lock (TOKI-038 R20).
    const recordChange = createRecordChange([
      createSystemLineHandler({ getAccountsByIds }),
      ...changeHandlers,
      createConversationEventHandler({
        readConversationForEvents: (tx, conversationId, personIds) =>
          readConversationForEvents(tx, conversationId, personIds, {
            listLastMessageTimes,
          }),
      }),
    ]);
    // The conversations a person listens to: the websocket and the missed events
    // answer to the same list (TOKI-039 R3).
    const listConversationIds = (client: DbClient, userId: string) =>
      listConversationIdsOfUser(client, userId, { listLastMessageTimes });
    if (listen) {
      app.decorate(
        "gateway",
        registerGateway(app, {
          appOrigin: auth.appOrigin,
          db,
          clock,
          listen,
          checkSession,
          listInvalidSessionIds,
          onSessionsEnded,
          onMemberChanged,
          listPeople,
          getAccountsByIds,
          listConversationIdsOfUser: listConversationIds,
          ...gatewaySeams,
        }),
      );
    }
    registerApi(app, async (scope) => {
      registerAuthRoutes(scope, { db, mail: app.mail, config: auth });
      registerMembersRoutes(scope, {
        db,
        mail: app.mail,
        clock,
        appOrigin: auth.appOrigin,
        development: auth.development,
        joinHooks,
        recordChange,
      });
      await scope.register(
        channelRoutes({
          db,
          clock,
          getAccountsByIds,
          recordChange,
          ...channelDeps,
        }),
      );
      await scope.register(
        directRoutes({
          db,
          clock,
          getAccountsByIds,
          listLastMessageTimes,
          recordChange,
        }),
      );
      await scope.register(
        messageRoutes({
          db,
          clock,
          getAccountsByIds,
          recordChange,
          lockEventCounter,
          ...messageDeps,
        }),
      );
      await scope.register(
        bootstrapRoutes({ db, listLastMessageTimes, ...bootstrapDeps }),
      );
      registerEventsRoute(scope, {
        snapshot: (fn) => inReadSnapshot(db, fn),
        getAccountsByIds,
        listConversationIdsOfUser: listConversationIds,
      });
      await registerRoutes?.(scope);
    });
  } else {
    registerApi(app, registerRoutes);
  }
  return app;
}
