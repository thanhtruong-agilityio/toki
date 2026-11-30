import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { onClientFrame } from "../../src/modules/realtime/hub.js";
import {
  createGatewayHarness,
  silentListen,
  type GatewayHarness,
} from "./gateway-harness.js";

// The frames of a client and the handlers of later tickets (TOKI-038 R25, R27).
let h: GatewayHarness;
const removers: (() => void)[] = [];
beforeAll(async () => {
  h = await createGatewayHarness();
});
afterAll(async () => {
  await h?.close();
});
afterEach(async () => {
  for (const remove of removers.splice(0)) remove();
  await h.reset();
});

async function connected() {
  const lan = await h.user();
  const room = await h.channel([lan]);
  const g = h.gateway({ listen: silentListen().listen });
  const made = await h.connect(g, lan);
  return { lan, room, g, ...made };
}
const handled = (type: string) => {
  const calls: unknown[][] = [];
  removers.push(
    onClientFrame(type, (...args) => {
      calls.push(args);
    }),
  );
  return calls;
};

describe("what a client may send (R25)", () => {
  it.each([
    ["text that is not JSON", "not json", false],
    ["a list", "[1]", false],
    ["a string", '"type"', false],
    ["null", "null", false],
    ["an object with no type", "{}", false],
    ["a type that is not a string", '{"type":1}', false],
    ["bytes", '{"type":"pong"}', true],
  ])("R25: %s closes with 4400", async (_label, text, isBinary) => {
    const { socket, g } = await connected();
    socket.say(text, isBinary);
    expect(socket.closed).toEqual({ code: 4400, reason: "bad_frame" });
    expect(g.registry.connections()).toEqual([]);
  });

  it("R25: more than 50 frames in 10 seconds closes with 4429", async () => {
    const { socket } = await connected();
    for (let i = 0; i < 50; i += 1) socket.say({ type: "pong" });
    h.clock.advance(10_000);
    for (let i = 0; i < 50; i += 1) socket.say({ type: "pong" });
    expect(socket.closed).toBeNull();
    socket.say({ type: "pong" });
    expect(socket.closed).toEqual({ code: 4429, reason: "rate_limited" });
  });

  it("R25: handles nothing of a connection that was closed", async () => {
    const { socket } = await connected();
    const calls = handled("test.after");
    socket.say("not json");
    socket.say({ type: "test.after" });
    expect(calls).toEqual([]);
  });

  it("R25: ignores a type it does not know", async () => {
    const { socket } = await connected();
    socket.say({ type: "test.unknown" });
    expect(socket.closed).toBeNull();
  });

  it("R25: drops a frame that names a conversation the person does not listen to, with no answer", async () => {
    const { socket, room } = await connected();
    const other = await h.channel([await h.user()]);
    const calls = handled("test.room");
    const sent = socket.sent.length;
    socket.say({ type: "test.room", conversationId: other });
    socket.say({ type: "test.room", conversationId: "no-such" });
    expect(calls).toEqual([]);
    expect(socket.sent).toHaveLength(sent);
    expect(socket.closed).toBeNull();
    socket.say({ type: "test.room", conversationId: room });
    expect(calls).toHaveLength(1);
  });
});

describe("the handler of a later ticket (R27)", () => {
  it("R27: gets the account, the frame, the check and the connection", async () => {
    const { lan, room, g, socket, connection } = await connected();
    const second = await h.connect(g, lan);
    const calls = handled("test.made");
    socket.say({ type: "test.made", n: 1 });
    second.socket.say({ type: "test.made", n: 2 });
    expect(calls.map((c) => [c[0], c[1], c[3]])).toEqual([
      [lan, { type: "test.made", n: 1 }, connection!.id],
      [lan, { type: "test.made", n: 2 }, second.connection!.id],
    ]);
    const canListen = calls[0]![2] as (id: string) => boolean;
    expect(canListen(room)).toBe(true);
    expect(canListen("another")).toBe(false);
  });

  it("R27: runs a handler of three parameters", async () => {
    const { lan, room, socket } = await connected();
    const heard: [string, boolean][] = [];
    const relay = (
      accountId: string,
      _frame: Record<string, unknown>,
      canListen: (conversationId: string) => boolean,
    ) => {
      heard.push([accountId, canListen(room)]);
    };
    removers.push(onClientFrame("test.three", relay));
    socket.say({ type: "test.three" });
    expect(heard).toEqual([[lan, true]]);
  });

  it.each([
    [
      "throws",
      () => {
        throw new Error("with secret-words");
      },
    ],
    ["rejects", () => Promise.reject(new Error("with secret-words"))],
  ])(
    "R27: a handler that %s is logged without the frame and closes nothing",
    async (_label, handler) => {
      const { socket } = await connected();
      removers.push(onClientFrame("test.bad", handler));
      socket.say({ type: "test.bad", words: "secret-words" });
      await new Promise((resolve) => setImmediate(resolve));
      expect(socket.closed).toBeNull();
      expect(h.logged.filter((l) => l.level === "error")).toHaveLength(1);
      expect(JSON.stringify(h.logged)).not.toContain("secret-words");
    },
  );
});
