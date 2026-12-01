// A reconnect from the socket to the missed events (TOKI-039, Testing): the real
// connection and API client of client-core against the real server and a real
// database. Only the timers are fakes. The three tests run in order on one
// connection.
import {
  createApiClient,
  createConnection,
  type SocketLike,
} from "@toki/client-core";
import type { EventObject } from "@toki/shared";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
// The fake timers of client-core's own tests; the package does not export them.
import { fakeTimers } from "../../../../packages/client-core/src/api/test-support.js";
import { createHarness, ORIGIN, type Harness } from "../auth/test-harness.js";
import {
  jsonOf,
  newChannelId,
  person,
  send,
  type Person,
} from "../conversations/channel-helpers.js";
import { post } from "../messages/helpers.js";
import { gate } from "./helpers.js";
import { listenOn } from "./ws-client.js";

// A busy machine can take long for the requests and the sign-in of one step.
const STEP_MS = 20_000;

let h: Harness;
let alex: Person; // the one whose connection drops
let minh: Person; // the one who writes meanwhile
let channel: string;
let cookie: string;

const sockets: { socket: WebSocket; texts: string[] }[] = [];
const applied: EventObject[] = [];
const connectionTimers = fakeTimers();
let reloads = 0;
let answered = 0;
// When set, the answer of a catch-up is held until the gate opens.
let held: { promise: Promise<void>; open: () => void } | null = null;
let connection: ReturnType<typeof createConnection>;
let api: ReturnType<typeof createApiClient>;

beforeAll(async () => {
  h = await createHarness();
  const url = await listenOn(h);
  alex = await person(h, "alex");
  minh = await person(h, "minh", "admin");
  channel = newChannelId();
  const made = await send(h, minh, "POST", "/api/v1/channels", {
    id: channel,
    name: "project-launch",
    memberIds: [alex.id],
  });
  expect(made.statusCode, made.body).toBe(201);
  cookie = alex.headers.cookie;

  api = createApiClient({
    timers: fakeTimers().timers,
    baseUrl: url.replace(/^ws/, "http").replace(/\/ws$/, "/api/v1"),
    // Node's fetch keeps no cookie, as a browser would.
    fetch: (input, init) =>
      fetch(input, {
        ...init,
        headers: {
          ...Object.fromEntries(new Headers(init?.headers)),
          cookie,
        },
      }),
  });
  connection = createConnection({
    url,
    timers: connectionTimers.timers,
    random: () => 0.5,
    createSocket: (address) => {
      const socket = new WebSocket(address, {
        headers: { cookie, origin: ORIGIN },
      });
      const texts: string[] = [];
      socket.on("message", (data) => texts.push(String(data)));
      sockets.push({ socket, texts });
      return socket as unknown as SocketLike;
    },
    catchUp: async (after, signal) => {
      const answer = await api.events.after(after, { limit: 500 }, signal);
      answered += 1;
      await held?.promise;
      return answer;
    },
    onEvents: (events) => {
      applied.push(...events);
    },
    reload: async () => {
      reloads += 1;
      return (await api.bootstrap()).eventNumber;
    },
    onUnauthenticated: () => {},
  });
}, STEP_MS);

afterAll(async () => {
  connection?.stop();
  await h?.close();
});

const until = (done: () => boolean) =>
  vi.waitFor(() => expect(done()).toBe(true), {
    timeout: STEP_MS,
    interval: 5,
  });

const say = async (text: string) => {
  const res = await post(h, minh, channel, { id: uuidv7(), text });
  expect(res.statusCode, res.body).toBe(201);
};

const words = () =>
  applied.flatMap((e) =>
    e.kind === "message.created"
      ? [(e.data.message as { text: string }).text]
      : [],
  );

const settled = () =>
  until(() => {
    const state = connection.getState();
    return state.status === "online" && !state.catchingUp;
  });

// The network goes: no close frame, which the connection sees as 1006.
async function cut() {
  sockets.at(-1)!.socket.terminate();
  await until(() => connection.getState().status === "connecting");
}

describe("a reconnect, end to end", { timeout: 3 * STEP_MS }, () => {
  it("R9, R10: applies what was missed and what arrives meanwhile, once and in order", async () => {
    connection.start((await api.bootstrap()).eventNumber);
    await settled();
    await cut();
    await say("one");
    await say("two");
    await say("three");
    held = gate();
    connectionTimers.fire("retry");
    // The answer is on its way back; a fourth message arrives on the socket.
    await until(() => answered === 1);
    await say("four");
    await until(() => sockets.at(-1)!.texts.some((t) => t.includes('"four"')));
    held.open();
    held = null;
    await until(() => words().length >= 4);
    await settled();
    expect(words()).toEqual(["one", "two", "three", "four"]);
    const numbers = applied.map((e) => e.number);
    expect(numbers).toEqual([...new Set(numbers)].sort((a, b) => a - b));
    expect(connection.getState().cursor).toBe(numbers.at(-1));
    expect(reloads).toBe(0);
  });

  it("R6, R16: reloads when the log no longer holds the events", async () => {
    await cut();
    await say("five");
    await say("six");
    await h.sql`delete from events
      where number < (select last_number from event_counters)`;
    connectionTimers.fire("retry");
    await until(() => reloads === 1);
    await settled();
    const last = (await api.bootstrap()).eventNumber;
    expect(connection.getState().cursor).toBe(last);
    expect(words()).toEqual(["one", "two", "three", "four"]);
  });

  it("R12, R20: recovers a tab whose session a sign-in replaced", async () => {
    const { secret } = await h.signIn(alex.email, "cookie", {
      headers: { cookie },
    });
    await until(() => connection.getState().status === "stopped");
    expect(connection.getState().stoppedBy).toBe("replaced");
    await say("seven");
    cookie = h.withCookie(secret).cookie;
    // The read of the session that the app makes: the same person.
    const session = await h.call({
      method: "GET",
      url: "/api/v1/auth/session",
      headers: { cookie },
    });
    expect(jsonOf(session).user).toMatchObject({ id: alex.id });
    connection.start(connection.getState().cursor);
    await until(() => words().includes("seven"));
    await settled();
    expect(words()).toEqual(["one", "two", "three", "four", "seven"]);
  });
});
