import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HostSession, type GuestInfo, type HostStatus } from "./HostSession";
import type { Op, Role, SessionState } from "./protocol";

type BackendState = Omit<SessionState, "rev">;

/** Minimal stand-in for the WebSocket the session owns. */
class FakeSocket {
  static instances: FakeSocket[] = [];

  url: string;
  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  receiveRaw(data: string) {
    this.onmessage?.({ data });
  }

  close() {
    this.readyState = 3;
    this.onclose?.();
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
}

const TRACK = {
  id: "t0",
  name: "Drums",
  color: "#ff8a00",
  volume: 0.8,
  pan: 0,
  mute: false,
  solo: false,
  armed: false,
};

const STATE: BackendState = {
  title: "Session",
  transport: { playing: false, recording: false, beats: 0, bpm: 120 },
  tracks: [TRACK],
};

function makeBackend(overrides: { apply?: (op: Op) => boolean | Promise<boolean> } = {}) {
  const calls: Op[] = [];
  let state: BackendState = STATE;
  const backend = {
    calls,
    getState: () => state,
    setState(next: BackendState) {
      state = next;
    },
    apply: (op: Op) => {
      calls.push(op);
      return overrides.apply ? overrides.apply(op) : true;
    },
  };
  return backend;
}

interface SessionOpts {
  onJoinRequest?: (req: { guestId: string; name: string }) => Promise<Role | null> | Role | null;
  onGuestsChanged?: (guests: GuestInfo[]) => void;
  onCode?: (code: string, expiresAt: number) => void;
  onStatus?: (status: HostStatus) => void;
}

function makeSession(backend = makeBackend(), opts: SessionOpts = {}) {
  const session = new HostSession({
    url: "ws://relay.test",
    backend,
    WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
    ...opts,
  });
  return session;
}

const socket = (index = -1) =>
  index < 0 ? FakeSocket.instances.at(-1)! : FakeSocket.instances[index];
const frames = (ws: FakeSocket) => ws.sent as Array<Record<string, unknown>>;
const lastFrame = (ws: FakeSocket) => frames(ws).at(-1)!;
const flush = async (times = 4) => {
  for (let i = 0; i < times; i++) await Promise.resolve();
};

async function liveSession(backend = makeBackend(), opts: SessionOpts = {}) {
  const onStatus = opts.onStatus ?? vi.fn();
  const onCode = opts.onCode ?? vi.fn();
  const session = makeSession(backend, { ...opts, onStatus, onCode });
  const started = session.start();
  const ws = socket();
  ws.open();
  ws.receive({
    t: "host.created",
    sessionId: "s1",
    token: "secret",
    code: "ABCD2345",
    codeExpiresAt: 1000,
  });
  const result = await started;
  return { session, ws, result, onStatus, onCode, backend };
}

beforeEach(() => {
  FakeSocket.instances = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe("HostSession connection", () => {
  it("reports connecting, creates a host and resolves with the code", async () => {
    const onStatus = vi.fn();
    const onCode = vi.fn();
    const session = makeSession(makeBackend(), { onStatus, onCode });
    const started = session.start();

    expect(onStatus).toHaveBeenLastCalledWith("connecting");
    const ws = socket();
    expect(ws.url).toBe("ws://relay.test");
    expect(frames(ws)).toEqual([]);

    ws.open();
    expect(frames(ws)).toEqual([{ t: "host.create" }]);

    ws.receive({
      t: "host.created",
      sessionId: "s1",
      token: "secret",
      code: "ABCD2345",
      codeExpiresAt: 2000,
    });
    await expect(started).resolves.toEqual({ code: "ABCD2345", expiresAt: 2000 });
    expect(session.code).toBe("ABCD2345");
    expect(onCode).toHaveBeenCalledWith("ABCD2345", 2000);
    expect(onStatus).toHaveBeenLastCalledWith("live");
  });

  it("ignores malformed frames and still accepts the next one", async () => {
    const { ws, result } = (() => {
      const session = makeSession();
      const started = session.start();
      const ws = socket();
      ws.open();
      ws.receiveRaw("{not json");
      ws.receiveRaw("null");
      ws.receive({
        t: "host.created",
        sessionId: "s1",
        token: "t",
        code: "ABCD2345",
        codeExpiresAt: 1,
      });
      return { ws, result: started };
    })();

    await expect(result).resolves.toMatchObject({ code: "ABCD2345" });
    expect(frames(ws)).toEqual([{ t: "host.create" }]);
  });

  it("rejects when the relay closes before the host exists", async () => {
    const onStatus = vi.fn();
    const session = makeSession(makeBackend(), { onStatus });
    const started = session.start();
    socket().open();
    socket().close();

    await expect(started).rejects.toThrow("relay unreachable");
    expect(onStatus).toHaveBeenLastCalledWith("connecting");
  });

  it("resumes after a drop and backs off exponentially", async () => {
    vi.useFakeTimers();
    const onStatus = vi.fn();
    const session = makeSession(makeBackend(), { onStatus });
    const started = session.start();
    const first = socket();
    first.open();
    first.receive({
      t: "host.created",
      sessionId: "s1",
      token: "tok",
      code: "ABCD2345",
      codeExpiresAt: 1,
    });
    await started;

    first.close();
    expect(onStatus).toHaveBeenLastCalledWith("reconnecting");

    vi.advanceTimersByTime(499);
    expect(FakeSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(2);

    // A reconnect that never opens doubles the next wait.
    const second = socket();
    second.close();
    vi.advanceTimersByTime(999);
    expect(FakeSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(3);

    const third = socket();
    third.open();
    expect(frames(third)).toEqual([{ t: "host.resume", sessionId: "s1", token: "tok" }]);
  });

  it("caps reconnect backoff at ten seconds", async () => {
    vi.useFakeTimers();
    const session = makeSession();
    const started = session.start();
    socket().open();
    socket().receive({
      t: "host.created",
      sessionId: "s",
      token: "t",
      code: "ABCD2345",
      codeExpiresAt: 1,
    });
    await started;

    // Force the attempt counter high enough that 500 * 2^n exceeds the cap.
    for (let i = 0; i < 6; i++) {
      socket().close();
      vi.advanceTimersByTime(10_000);
    }
    const before = FakeSocket.instances.length;
    socket().close();
    vi.advanceTimersByTime(9_999);
    expect(FakeSocket.instances).toHaveLength(before);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(before + 1);
  });

  it("resumes an existing session and re-announces an empty guest list", async () => {
    const onGuestsChanged = vi.fn();
    const onCode = vi.fn();
    const { session, ws } = await liveSession(makeBackend(), { onGuestsChanged, onCode });

    ws.receive({ t: "guest.online", guestId: "g1", name: "Ada", role: "mixer" });
    expect(session.listGuests()).toHaveLength(1);

    ws.receive({ t: "host.resumed", sessionId: "s1", code: "WXYZ2345", codeExpiresAt: 99 });
    expect(session.code).toBe("WXYZ2345");
    expect(session.listGuests()).toEqual([]);
    expect(onGuestsChanged).toHaveBeenLastCalledWith([]);
    expect(onCode).toHaveBeenLastCalledWith("WXYZ2345", 99);
  });

  it("tracks code updates and ends cleanly", async () => {
    const onStatus = vi.fn();
    const onCode = vi.fn();
    const { session, ws } = await liveSession(makeBackend(), { onStatus, onCode });

    ws.receive({ t: "code.updated", code: "EFGH2345", codeExpiresAt: 500 });
    expect(session.code).toBe("EFGH2345");
    expect(onCode).toHaveBeenLastCalledWith("EFGH2345", 500);

    session.end();
    expect(frames(ws).at(-1)).toEqual({ t: "host.end" });
    expect(onStatus).toHaveBeenLastCalledWith("closed");
    expect(ws.readyState).toBe(3);
  });

  it("closes on session_gone and session.ended but ignores other errors", async () => {
    const onStatus = vi.fn();
    const { ws } = await liveSession(makeBackend(), { onStatus });

    ws.receive({ t: "error", code: "rate_limited" });
    expect(onStatus).toHaveBeenLastCalledWith("live");

    ws.receive({ t: "error", code: "session_gone" });
    expect(onStatus).toHaveBeenLastCalledWith("closed");

    const second = await liveSession(makeBackend(), { onStatus });
    second.ws.receive({ t: "session.ended" });
    expect(onStatus).toHaveBeenLastCalledWith("closed");
    expect(second.session.code).toBe("ABCD2345");
  });
});

describe("HostSession approvals", () => {
  it("asks the host and approves with the returned role", async () => {
    const onJoinRequest = vi.fn(async () => "mixer" as Role);
    const { ws } = await liveSession(makeBackend(), { onJoinRequest });

    ws.receive({ t: "join.request", guestId: "g1", name: "Phone" });
    await flush();

    expect(onJoinRequest).toHaveBeenCalledWith({ guestId: "g1", name: "Phone" });
    expect(lastFrame(ws)).toEqual({ t: "host.approve", guestId: "g1", role: "mixer" });
  });

  it("denies when the host returns null or has no prompt", async () => {
    const { ws } = await liveSession(makeBackend(), { onJoinRequest: () => null });
    ws.receive({ t: "join.request", guestId: "g1", name: "Phone" });
    await flush();
    expect(lastFrame(ws)).toEqual({ t: "host.deny", guestId: "g1" });

    const second = await liveSession();
    second.ws.receive({ t: "join.request", guestId: "g2", name: "Tablet" });
    await flush();
    expect(lastFrame(second.ws)).toEqual({ t: "host.deny", guestId: "g2" });
  });

  it("denies when the host prompt throws", async () => {
    const onJoinRequest = vi.fn(() => Promise.reject(new Error("prompt closed")));
    const { ws } = await liveSession(makeBackend(), { onJoinRequest });

    ws.receive({ t: "join.request", guestId: "g9", name: "Phone" });
    await flush();
    expect(lastFrame(ws)).toEqual({ t: "host.deny", guestId: "g9" });
  });
});

describe("HostSession guest lifecycle", () => {
  it("adds a guest, sends it the state and removes it on leave", async () => {
    const onGuestsChanged = vi.fn();
    const { session, ws } = await liveSession(makeBackend(), { onGuestsChanged });

    ws.receive({ t: "guest.online", guestId: "g1", name: "Ada", role: "engineer" });
    expect(session.listGuests()).toEqual([{ id: "g1", name: "Ada", role: "engineer" }]);
    expect(onGuestsChanged).toHaveBeenLastCalledWith([{ id: "g1", name: "Ada", role: "engineer" }]);
    expect(lastFrame(ws)).toEqual({
      t: "to",
      guestId: "g1",
      msg: { t: "state", state: { ...STATE, rev: 0 } },
    });

    ws.receive({ t: "guest.left", guestId: "g1" });
    expect(session.listGuests()).toEqual([]);
    expect(onGuestsChanged).toHaveBeenLastCalledWith([]);
  });

  it("kicks, rotates the code and publishes the full state", async () => {
    const { session, ws } = await liveSession();

    session.kick("g1");
    session.newCode();
    session.publishState();
    expect(frames(ws).slice(-3)).toEqual([
      { t: "host.kick", guestId: "g1" },
      { t: "host.newCode" },
      { t: "to", guestId: undefined, msg: { t: "state", state: { ...STATE, rev: 0 } } },
    ]);
  });
});

describe("HostSession guest ops", () => {
  it("ignores ops without a numeric id and resyncs on request", async () => {
    const backend = makeBackend();
    const { ws } = await liveSession(backend);

    ws.receive({
      t: "from",
      guestId: "g1",
      role: "engineer",
      msg: { t: "op", id: "1", op: { k: "tempo", bpm: 90 } },
    });
    await flush();
    expect(backend.calls).toHaveLength(0);

    ws.receive({ t: "from", guestId: "g1", role: "engineer", msg: { t: "resync" } });
    await flush();
    expect(lastFrame(ws)).toEqual({
      t: "to",
      guestId: "g1",
      msg: { t: "state", state: { ...STATE, rev: 0 } },
    });
  });

  it("acks invalid, forbidden, unknown-track and rejected ops", async () => {
    const backend = makeBackend();
    const { ws } = await liveSession(backend);

    ws.receive({
      t: "from",
      guestId: "g1",
      role: "engineer",
      msg: { t: "op", id: 1, op: { k: "tempo", bpm: 900 } },
    });
    await flush();
    expect(lastFrame(ws)).toEqual({
      t: "to",
      guestId: "g1",
      msg: { t: "ack", id: 1, ok: false, reason: "invalid" },
    });

    ws.receive({
      t: "from",
      guestId: "g2",
      role: "viewer",
      msg: { t: "op", id: 2, op: { k: "param", track: "t0", param: "volume", value: 0.3 } },
    });
    await flush();
    expect(lastFrame(ws)).toMatchObject({ msg: { id: 2, ok: false, reason: "forbidden" } });

    ws.receive({
      t: "from",
      guestId: "g1",
      role: "engineer",
      msg: { t: "op", id: 3, op: { k: "param", track: "t99", param: "volume", value: 0.3 } },
    });
    await flush();
    expect(lastFrame(ws)).toMatchObject({ msg: { id: 3, ok: false, reason: "unknown_track" } });
  });

  it("rejects when the backend says no or throws", async () => {
    const backend = makeBackend({ apply: () => false });
    const { ws } = await liveSession(backend);

    ws.receive({
      t: "from",
      guestId: "g1",
      role: "engineer",
      msg: { t: "op", id: 1, op: { k: "param", track: "t0", param: "pan", value: 0.2 } },
    });
    await flush();
    expect(lastFrame(ws)).toMatchObject({ msg: { id: 1, ok: false, reason: "rejected" } });

    const throwing = makeBackend({
      apply: () => {
        throw new Error("backend down");
      },
    });
    const second = await liveSession(throwing);
    second.ws.receive({
      t: "from",
      guestId: "g1",
      role: "engineer",
      msg: { t: "op", id: 2, op: { k: "tempo", bpm: 100 } },
    });
    await flush();
    expect(lastFrame(second.ws)).toMatchObject({ msg: { id: 2, ok: false, reason: "rejected" } });
  });

  it("applies a valid op, publishes a versioned delta and acks", async () => {
    const backend = makeBackend();
    const { session, ws } = await liveSession(backend);

    ws.receive({
      t: "from",
      guestId: "g1",
      role: "mixer",
      msg: { t: "op", id: 7, op: { k: "param", track: "t0", param: "volume", value: 0.5 } },
    });
    await flush();

    expect(backend.calls).toEqual([{ k: "param", track: "t0", param: "volume", value: 0.5 }]);
    expect(session.rev).toBe(1);
    expect(frames(ws).slice(-2)).toEqual([
      {
        t: "to",
        guestId: undefined,
        msg: { t: "delta", rev: 1, tracks: [{ id: "t0", volume: 0.5 }] },
      },
      { t: "to", guestId: "g1", msg: { t: "ack", id: 7, ok: true } },
    ]);
  });

  it("maps every op kind to its delta", async () => {
    const backend = makeBackend();
    const { ws } = await liveSession(backend);
    const send = async (op: Op) => {
      ws.receive({ t: "from", guestId: "g1", role: "engineer", msg: { t: "op", id: 1, op } });
      await flush();
      return frames(ws)
        .filter((f) => f.t === "to" && (f.msg as { t: string }).t === "delta")
        .at(-1);
    };

    expect(
      (await send({ k: "toggle", track: "t0", param: "mute", value: true }))?.msg,
    ).toMatchObject({
      tracks: [{ id: "t0", mute: true }],
    });
    expect((await send({ k: "rename", track: "t0", name: "Kick" }))?.msg).toMatchObject({
      tracks: [{ id: "t0", name: "Kick" }],
    });
    expect((await send({ k: "tempo", bpm: 140 }))?.msg).toMatchObject({
      transport: { bpm: 140 },
    });
    expect((await send({ k: "transport", cmd: "play" }))?.msg).toMatchObject({
      transport: { playing: true },
    });
    expect((await send({ k: "transport", cmd: "stop" }))?.msg).toMatchObject({
      transport: { playing: false, recording: false },
    });
    expect((await send({ k: "transport", cmd: "record" }))?.msg).toMatchObject({
      transport: { playing: true, recording: true },
    });
    expect((await send({ k: "transport", cmd: "locate", beats: 16 }))?.msg).toMatchObject({
      transport: { beats: 16 },
    });
  });

  it("locks a fader to its owner until release", async () => {
    const backend = makeBackend();
    const { ws } = await liveSession(backend);
    const op = { k: "param", track: "t0", param: "volume", value: 0.4 } as const;

    ws.receive({ t: "from", guestId: "g1", role: "mixer", msg: { t: "op", id: 1, op } });
    await flush();
    expect(backend.calls).toHaveLength(1);

    ws.receive({ t: "from", guestId: "g2", role: "mixer", msg: { t: "op", id: 2, op } });
    await flush();
    expect(backend.calls).toHaveLength(1);
    expect(lastFrame(ws)).toMatchObject({ msg: { id: 2, ok: false, reason: "locked" } });

    ws.receive({
      t: "from",
      guestId: "g1",
      role: "mixer",
      msg: { t: "release", track: "t0", param: "volume" },
    });
    await flush();
    ws.receive({ t: "from", guestId: "g2", role: "mixer", msg: { t: "op", id: 3, op } });
    await flush();
    expect(backend.calls).toHaveLength(2);
    expect(lastFrame(ws)).toMatchObject({ msg: { id: 3, ok: true } });
  });

  it("lets the lock expire after 1.2 seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const backend = makeBackend();
    const session = makeSession(backend);
    const started = session.start();
    const ws = socket();
    ws.open();
    ws.receive({
      t: "host.created",
      sessionId: "s",
      token: "t",
      code: "ABCD2345",
      codeExpiresAt: 1,
    });
    await flush();
    await started;

    const op = { k: "param", track: "t0", param: "pan", value: 0.1 } as const;
    ws.receive({ t: "from", guestId: "g1", role: "mixer", msg: { t: "op", id: 1, op } });
    await flush();

    vi.setSystemTime(new Date("2026-01-01T00:00:01Z"));
    ws.receive({ t: "from", guestId: "g2", role: "mixer", msg: { t: "op", id: 2, op } });
    await flush();
    expect(lastFrame(ws)).toMatchObject({ msg: { id: 2, ok: false, reason: "locked" } });

    vi.setSystemTime(new Date("2026-01-01T00:00:02Z"));
    ws.receive({ t: "from", guestId: "g2", role: "mixer", msg: { t: "op", id: 3, op } });
    await flush();
    expect(backend.calls).toHaveLength(2);
  });

  it("rate limits a guest above 200 ops per second", async () => {
    const backend = makeBackend();
    const { ws } = await liveSession(backend);
    const op = { k: "param", track: "t0", param: "volume", value: 0.5 } as const;

    for (let i = 0; i < 200; i++) {
      ws.receive({ t: "from", guestId: "g1", role: "mixer", msg: { t: "op", id: i, op } });
    }
    await flush(2000);
    expect(backend.calls).toHaveLength(200);

    ws.receive({ t: "from", guestId: "g1", role: "mixer", msg: { t: "op", id: 999, op } });
    await flush(2000);
    expect(backend.calls).toHaveLength(200);
    expect(lastFrame(ws)).toMatchObject({ msg: { id: 999, ok: false, reason: "rate_limited" } });
  });
});

describe("HostSession without a socket", () => {
  it("drops publishes and meters before the socket is open", () => {
    const session = makeSession();
    expect(() => {
      session.publish({ tracks: [{ id: "t0", volume: 0.1 }] });
      session.meters({ t0: [0.1, 0.2] });
      session.kick("g1");
      session.newCode();
      session.end();
    }).not.toThrow();
  });

  it("publishes meters and deltas once open", async () => {
    const { session, ws } = await liveSession();
    session.meters({ t0: [0.2, 0.3] });
    session.publish({ transport: { playing: true } });

    expect(frames(ws).slice(-2)).toEqual([
      { t: "to", guestId: undefined, msg: { t: "meters", levels: { t0: [0.2, 0.3] } } },
      { t: "to", guestId: undefined, msg: { t: "delta", rev: 1, transport: { playing: true } } },
    ]);
  });
});
