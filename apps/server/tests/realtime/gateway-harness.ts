// Test-only (TOKI-038): the gateway on a real database with fake sockets, a
// test clock and a session check that knows the people of the test.
import { createTestClock } from "@toki/shared";
import { sql as q } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { listenWith, type Listen } from "../../src/db/client.js";
import { AppError } from "../../src/errors.js";
import { listConversationIdsOfUser } from "../../src/modules/conversations/index.js";
import {
  getAccountsByIds,
  listPeople,
} from "../../src/modules/members/index.js";
import { listLastMessageTimes } from "../../src/modules/messages/index.js";
import type { EventInput } from "../../src/modules/realtime/append.js";
import {
  createGateway,
  type Gateway,
  type GatewayDeps,
} from "../../src/modules/realtime/gateway.js";
import { recordEvent } from "../../src/modules/realtime/index.js";
import { createMigratedDb } from "../migrated-db.js";
import {
  insertConversation,
  insertConversationMember,
  insertUser,
  insertWorkspace,
} from "../test-rows.js";
import { FakeSocket } from "./fake-socket.js";

type SessionsListener = Parameters<GatewayDeps["onSessionsEnded"]>[0];
type MemberListener = Parameters<GatewayDeps["onMemberChanged"]>[0];

// A `listen` whose signals the test gives by hand, so that nothing is drained
// unless the test says so.
export function silentListen() {
  let signal: (payload: string) => void = () => {};
  let reconnect: () => void = () => {};
  const state = { calls: 0, closed: 0 };
  const listen: Listen = async (_channel, onSignal, onReconnect) => {
    state.calls += 1;
    signal = onSignal;
    reconnect = onReconnect;
    return {
      close: async () => {
        state.closed += 1;
      },
    };
  };
  return {
    listen,
    state,
    signal: (payload: string) => signal(payload),
    reconnect: () => reconnect(),
  };
}

export const until = async (done: () => boolean | Promise<boolean>) => {
  const deadline = Date.now() + 5000;
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error("waited for too long");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

export async function createGatewayHarness() {
  const t = await createMigratedDb();
  const statements: string[] = [];
  const client = postgres(t.url, {
    max: 12,
    onnotice: () => {},
    debug: (_connection, query) => statements.push(query),
  });
  const db = drizzle(client);
  const clock = createTestClock();
  const workspace = await insertWorkspace(t.sql);
  const gateways: Gateway[] = [];

  const sessions = new Map<
    string,
    { sessionId: string; account: { id: string; workspaceId: string } }
  >();
  const ended = new Set<SessionsListener>();
  const changed = new Set<MemberListener>();
  const logged: { level: string; fields: object; message: string }[] = [];

  const checkSession: GatewayDeps["checkSession"] = async (_db, request) => {
    const found = sessions.get(String(request.headers.authorization));
    if (!found) {
      throw new AppError(401, "unauthenticated", "A session is required.");
    }
    return found;
  };

  function gateway(over: Partial<GatewayDeps> = {}): Gateway {
    const made = createGateway({
      db,
      clock,
      listen: listenWith(client),
      log: {
        info: (fields, message) =>
          logged.push({ level: "info", fields, message }),
        error: (fields, message) =>
          logged.push({ level: "error", fields, message }),
      },
      checkSession,
      listInvalidSessionIds: async () => new Map(),
      onSessionsEnded: (listener) => {
        ended.add(listener);
        return () => ended.delete(listener);
      },
      onMemberChanged: (listener) => {
        changed.add(listener);
        return () => changed.delete(listener);
      },
      listPeople,
      getAccountsByIds,
      listConversationIdsOfUser: (tx, userId) =>
        listConversationIdsOfUser(tx, userId, { listLastMessageTimes }),
      ...over,
    });
    gateways.push(made);
    return made;
  }

  const user = (
    values: Record<string, unknown> = {},
    inWorkspace = workspace,
  ) => insertUser(t.sql, { workspace_id: inWorkspace, ...values });

  // A session of a person: the headers a client would send.
  let issued = 0;
  function signIn(userId: string, inWorkspace = workspace) {
    issued += 1;
    const token = `Bearer test-${issued}`;
    const sessionId = crypto.randomUUID();
    sessions.set(token, {
      sessionId,
      account: { id: userId, workspaceId: inWorkspace },
    });
    return { headers: { authorization: token }, sessionId };
  }

  async function connect(
    on: Gateway,
    userId: string,
    options: { socket?: FakeSocket; workspace?: string } = {},
  ) {
    const socket = options.socket ?? new FakeSocket();
    const session = signIn(userId, options.workspace);
    await on.accept(socket, session);
    const connection = on.registry
      .connections()
      .find((c) => c.socket === socket);
    return { socket, connection, ...session };
  }

  async function channel(members: string[]) {
    const id = await insertConversation(t.sql, {
      workspace_id: workspace,
      created_by: members[0]!,
    });
    for (const user_id of members) {
      await insertConversationMember(t.sql, {
        conversation_id: id,
        user_id,
        workspace_id: workspace,
      });
    }
    return id;
  }

  const write = (over: Partial<EventInput>) =>
    db.transaction((tx) =>
      recordEvent(tx, {
        workspaceId: workspace,
        scope: "workspace",
        type: "test.note",
        payload: {},
        at: new Date(clock.now()),
        ...over,
      }),
    );
  // An event of a conversation that changes no map.
  const note = async (conversationId: string) =>
    (await write({ scope: "conversation", conversationId })).number;
  // The data of an event that gives a conversation.
  const added = async (conversationId: string, userIds: string[]) =>
    (
      await write({
        scope: "conversation",
        conversationId,
        type: "members.added",
        payload: {
          userIds,
          addedBy: userIds[0]!,
          conversation: {
            id: conversationId,
            kind: "channel",
            name: "added",
            topic: null,
            isPrivate: false,
            isGeneral: false,
            memberIds: null,
          },
        },
      })
    ).number;

  const lastNumber = async () => {
    const rows = await db.execute<{ last_number: string }>(
      q`select last_number from event_counters where workspace_id = ${workspace}`,
    );
    return rows[0] ? Number(rows[0].last_number) : 0;
  };

  async function close() {
    await Promise.all(gateways.splice(0).map((g) => g.close()));
    await client.end();
    await t.close();
  }

  // Closes the gateways of one test and empties the log of events.
  async function reset() {
    await Promise.all(gateways.splice(0).map((g) => g.close()));
    await t.sql`truncate events, event_counters`;
    logged.length = 0;
    sessions.clear();
  }

  return {
    ...t,
    db,
    client,
    statements,
    clock,
    workspace,
    logged,
    ended,
    changed,
    checkSession,
    gateway,
    user,
    signIn,
    connect,
    channel,
    write,
    note,
    added,
    lastNumber,
    reset,
    close,
  };
}

export type GatewayHarness = Awaited<ReturnType<typeof createGatewayHarness>>;
