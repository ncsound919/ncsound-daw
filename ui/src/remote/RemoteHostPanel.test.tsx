import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { RemoteHostPanel, useRemoteHost } from "./RemoteHostPanel";
import { backend } from "../lib/bridge";

vi.mock("../lib/bridge", () => ({
  backend: {
    getState: vi.fn(),
    getTransport: vi.fn(),
    setTrackGain: vi.fn(),
    setTrackPan: vi.fn(),
    setTrackMuted: vi.fn(),
    setTrackSolo: vi.fn(),
    setRecordArmed: vi.fn(),
    setPlaying: vi.fn(),
    stopRecording: vi.fn(),
    startRecording: vi.fn(),
    setPositionBar: vi.fn(),
    setBpm: vi.fn(),
  },
}));

type Frame = {
  t: string;
  guestId?: string;
  msg?: {
    t: string;
    id?: number;
    ok?: boolean;
    reason?: string;
    levels?: Record<string, [number, number]>;
    tracks?: Record<string, unknown>[];
    transport?: Record<string, unknown>;
  };
};

class FakeSocket {
  static instances: FakeSocket[] = [];

  url: string;
  readyState = 0;
  sent: Frame[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }

  static last() {
    return FakeSocket.instances.at(-1)!;
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  close() {
    this.readyState = 3;
    this.onclose?.();
  }

  send(data: string) {
    this.sent.push(JSON.parse(data) as Frame);
  }

  frames(t: string) {
    return this.sent.filter((frame) => frame.msg?.t === t);
  }
}

interface FakeTrack {
  index: number;
  name: string;
  gainDb: number;
  pan: number;
  muted: boolean;
  soloed: boolean;
  armed: boolean;
}

const bridge = backend as unknown as Record<string, Mock>;

let tracks: FakeTrack[] = [];
let positionBar = 1;
let bpm = 120;
let peaks: number[] = [];

function seedTracks() {
  tracks = [
    { index: 0, name: "DRUMS", gainDb: -60, pan: 0, muted: false, soloed: false, armed: false },
    { index: 1, name: "BASS", gainDb: 12, pan: 0.4, muted: false, soloed: false, armed: false },
  ];
  positionBar = 1;
  bpm = 120;
  peaks = [0.5, 0.25];
}

function Harness({ relayUrl = "ws://relay.test" }: { relayUrl?: string }) {
  const remote = useRemoteHost();
  return <RemoteHostPanel remote={remote} relayUrl={relayUrl} />;
}

async function startLive(url?: string) {
  render(<Harness relayUrl={url} />);
  fireEvent.click(screen.getByRole("button", { name: "START SHARING" }));

  await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
  const ws = FakeSocket.last();
  act(() => {
    ws.open();
    ws.receive({
      t: "host.created",
      sessionId: "s1",
      token: "tok",
      code: "ABCD2345",
      codeExpiresAt: 1234,
    });
  });
  await screen.findByTestId("remote-code");
  return ws;
}

function sendOp(ws: FakeSocket, op: unknown, id = 1, role = "engineer") {
  act(() => {
    ws.receive({ t: "from", guestId: "g1", role, msg: { t: "op", id, op } });
  });
}

beforeEach(() => {
  FakeSocket.instances = [];
  vi.clearAllMocks();
  vi.stubGlobal("WebSocket", FakeSocket);
  seedTracks();
  bridge.getState.mockImplementation(async () => ({
    bpm,
    selectedTrack: 0,
    tracks: tracks.map((track) => ({
      ...track,
      instrumentName: "",
      transpose: 0,
      pitchCents: 0,
      tuningHz: 440,
      instrumentPitch: { transpose: 0, pitchCents: 0, tuningHz: 440 },
      sendA: 0,
      sendB: 0,
      inserts: [],
    })),
  }));
  bridge.getTransport.mockImplementation(async () => ({
    playing: false,
    recording: false,
    positionBar,
    bpm,
    loopEnabled: false,
    metronome: false,
    masterPeakLeft: 0,
    masterPeakRight: 0,
    masterDim: false,
    masterMono: false,
    trackPeaks: peaks,
  }));
  for (const name of [
    "setTrackGain",
    "setTrackPan",
    "setTrackMuted",
    "setTrackSolo",
    "setRecordArmed",
    "setPlaying",
    "stopRecording",
    "startRecording",
    "setPositionBar",
    "setBpm",
  ]) {
    bridge[name].mockResolvedValue({});
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RemoteHostPanel", () => {
  it("starts from the relay form, edits the URL and shows the live code", async () => {
    render(<Harness />);
    const input = screen.getByLabelText("Relay URL") as HTMLInputElement;
    expect(input.value).toBe("ws://relay.test");
    fireEvent.change(input, { target: { value: "ws://10.0.0.5:8787" } });
    expect(input.value).toBe("ws://10.0.0.5:8787");

    fireEvent.click(screen.getByRole("button", { name: "START SHARING" }));
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    expect(FakeSocket.last().url).toBe("ws://10.0.0.5:8787");

    act(() => {
      FakeSocket.last().open();
      FakeSocket.last().receive({
        t: "host.created",
        sessionId: "s1",
        token: "tok",
        code: "ABCD2345",
        codeExpiresAt: 1234,
      });
    });

    expect(await screen.findByTestId("remote-code")).toHaveTextContent("ABCD-2345");
    expect(screen.getByText(/Phones join with this code/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "START SHARING" })).not.toBeInTheDocument();
  });

  it("returns to the start form when STOP ends the session", async () => {
    const ws = await startLive();

    fireEvent.click(screen.getByRole("button", { name: "STOP" }));

    expect(await screen.findByRole("button", { name: "START SHARING" })).toBeInTheDocument();
    expect(ws.sent.at(-1)).toEqual({ t: "host.end" });
  });

  it("reports an unreachable relay and keeps the form", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "START SHARING" }));
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));

    act(() => {
      FakeSocket.last().close();
    });

    expect(await screen.findByText(/relay unreachable/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "START SHARING" })).toBeInTheDocument();
  });

  it("approves and denies join requests with the chosen roles", async () => {
    const ws = await startLive();

    act(() => {
      ws.receive({ t: "join.request", guestId: "g1", name: "Ada" });
    });
    expect(await screen.findByText("Ada")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ENGINEER" }));

    await waitFor(() =>
      expect(ws.sent).toContainEqual({ t: "host.approve", guestId: "g1", role: "engineer" }),
    );
    expect(screen.queryByText("Ada")).not.toBeInTheDocument();

    act(() => {
      ws.receive({ t: "join.request", guestId: "g2", name: "Bob" });
    });
    expect(await screen.findByText("Bob")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "DENY" }));
    await waitFor(() => expect(ws.sent).toContainEqual({ t: "host.deny", guestId: "g2" }));
    expect(screen.queryByText("Bob")).not.toBeInTheDocument();
  });

  it("grants mixer from the MIXER key", async () => {
    const ws = await startLive();
    act(() => {
      ws.receive({ t: "join.request", guestId: "g3", name: "Cleo" });
    });
    expect(await screen.findByText("Cleo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "MIXER" }));
    await waitFor(() =>
      expect(ws.sent).toContainEqual({ t: "host.approve", guestId: "g3", role: "mixer" }),
    );
  });

  it("lists connected guests and kicks them", async () => {
    const ws = await startLive();

    act(() => {
      ws.receive({ t: "guest.online", guestId: "g1", name: "Ada", role: "mixer" });
    });
    expect(await screen.findByText("Ada · mixer")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "KICK" }));
    expect(ws.sent).toContainEqual({ t: "host.kick", guestId: "g1" });

    act(() => {
      ws.receive({ t: "guest.left", guestId: "g1" });
    });
    await waitFor(() => expect(screen.queryByText("Ada · mixer")).not.toBeInTheDocument());
  });

  it("applies guest fader, toggle and transport ops through the bridge", async () => {
    const ws = await startLive();

    sendOp(ws, { k: "param", track: "t0", param: "volume", value: 0.5 });
    await waitFor(() => expect(bridge.setTrackGain).toHaveBeenCalled());
    expect(bridge.setTrackGain.mock.calls[0][0]).toBe(0);
    expect(bridge.setTrackGain.mock.calls[0][1]).toBeCloseTo(-6.02, 1);

    sendOp(ws, { k: "param", track: "t0", param: "volume", value: 0 }, 2);
    await waitFor(() => expect(bridge.setTrackGain).toHaveBeenCalledTimes(2));
    expect(bridge.setTrackGain.mock.calls[1]).toEqual([0, -60]);

    sendOp(ws, { k: "param", track: "t1", param: "pan", value: -0.5 }, 3);
    await waitFor(() => expect(bridge.setTrackPan).toHaveBeenCalledWith(1, -0.5));

    sendOp(ws, { k: "toggle", track: "t0", param: "mute", value: true }, 4);
    await waitFor(() => expect(bridge.setTrackMuted).toHaveBeenCalledWith(0, true));

    sendOp(ws, { k: "toggle", track: "t0", param: "solo", value: true }, 5);
    await waitFor(() => expect(bridge.setTrackSolo).toHaveBeenCalledWith(0, true));

    sendOp(ws, { k: "toggle", track: "t0", param: "armed", value: true }, 6);
    await waitFor(() => expect(bridge.setRecordArmed).toHaveBeenCalledWith(0, true));

    sendOp(ws, { k: "transport", cmd: "play" }, 7);
    await waitFor(() => expect(bridge.setPlaying).toHaveBeenCalledWith(true));

    sendOp(ws, { k: "transport", cmd: "stop" }, 8);
    await waitFor(() => expect(bridge.stopRecording).toHaveBeenCalledTimes(1));
    expect(bridge.setPlaying).toHaveBeenLastCalledWith(false);

    sendOp(ws, { k: "transport", cmd: "record" }, 9);
    await waitFor(() => expect(bridge.startRecording).toHaveBeenCalledTimes(1));

    sendOp(ws, { k: "transport", cmd: "locate", beats: 8 }, 10);
    await waitFor(() => expect(bridge.setPositionBar).toHaveBeenCalledWith(2));

    sendOp(ws, { k: "tempo", bpm: 128 }, 11);
    await waitFor(() => expect(bridge.setBpm).toHaveBeenCalledWith(128));
  });

  it("rejects rename because no native route exists", async () => {
    const ws = await startLive();

    sendOp(ws, { k: "rename", track: "t0", name: "Kick" });

    await waitFor(() =>
      expect(ws.frames("ack").at(-1)).toMatchObject({ msg: { ok: false, reason: "rejected" } }),
    );
  });

  it("streams panned meter levels from the transport peaks", async () => {
    // One centred and one left-panned track: both pan branches are exercised
    // by the same frame rather than by whichever tick happens to land first.
    tracks[1] = { ...tracks[1], pan: -0.4 };
    const ws = await startLive();

    await waitFor(
      () => {
        const meters = ws.frames("meters").at(-1);
        expect(meters?.msg?.levels).toEqual({
          t0: [0.5, 0.5],
          t1: [0.25, 0.15],
        });
      },
      { timeout: 2000 },
    );
  });

  it("publishes local fader, pan, mute, solo and arm changes as deltas", async () => {
    const ws = await startLive();

    tracks[0] = { ...tracks[0], gainDb: 0, pan: -0.5, muted: true, soloed: true, armed: true };

    await waitFor(
      () => {
        const delta = ws.frames("delta").at(-1);
        expect(delta?.msg?.tracks?.[0]).toMatchObject({
          id: "t0",
          pan: -0.5,
          mute: true,
          solo: true,
          armed: true,
        });
      },
      { timeout: 2000 },
    );
  });

  it("publishes a full snapshot when the track list changes", async () => {
    const ws = await startLive();

    tracks = [
      ...tracks,
      { index: 2, name: "KEYS", gainDb: 0, pan: 0, muted: false, soloed: false, armed: false },
    ];

    await waitFor(
      () => {
        const state = ws.frames("state").at(-1);
        expect(state?.msg?.t).toBe("state");
      },
      { timeout: 2000 },
    );
  });

  it("publishes state while the host has no tracks yet", async () => {
    tracks = [];
    peaks = [];
    const ws = await startLive();

    await waitFor(
      () => {
        expect(ws.frames("state").length).toBeGreaterThan(0);
      },
      { timeout: 2000 },
    );
    expect(ws.frames("meters")).toHaveLength(0);
  });

  it("keeps the last snapshot when the bridge is unavailable", async () => {
    bridge.getState.mockRejectedValue(new Error("no bridge"));
    bridge.getTransport.mockRejectedValue(new Error("no bridge"));

    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "START SHARING" }));
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));

    act(() => {
      FakeSocket.last().open();
      FakeSocket.last().receive({
        t: "host.created",
        sessionId: "s1",
        token: "tok",
        code: "ABCD2345",
        codeExpiresAt: 1,
      });
    });

    expect(await screen.findByTestId("remote-code")).toHaveTextContent("ABCD-2345");
  });

  it("skips a meter frame when the transport read fails", async () => {
    bridge.getTransport.mockRejectedValue(new Error("transport gone"));
    const ws = await startLive();

    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(ws.frames("meters")).toHaveLength(0);
  });

  it("falls back to default transport values when the bridge reports none", async () => {
    bridge.getState.mockResolvedValue({});
    bridge.getTransport.mockResolvedValue({});
    const ws = await startLive();

    act(() => {
      ws.receive({ t: "guest.online", guestId: "g9", name: "Ada", role: "viewer" });
    });

    await waitFor(() => {
      const msg = ws.frames("state").at(-1)?.msg as
        | { state?: { transport?: unknown; tracks?: unknown } }
        | undefined;
      expect(msg?.state?.transport).toEqual({
        playing: false,
        recording: false,
        beats: 0,
        bpm: 120,
      });
      expect(msg?.state?.tracks).toEqual([]);
    });

    // That transport carries no track peaks, so the meter loop stays silent.
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(ws.frames("meters")).toHaveLength(0);
  });

  it("starts one session when START is pressed again before the relay answers", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "START SHARING" }));
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));

    // Status is still "connecting", so the start form (and its button) is up.
    fireEvent.click(screen.getByRole("button", { name: "START SHARING" }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("starts one session when START is clicked twice in the same tick", async () => {
    render(<Harness />);
    const start = screen.getByRole("button", { name: "START SHARING" });
    fireEvent.click(start);
    fireEvent.click(start);

    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("rejects ops aimed at a track whose id is not numeric", async () => {
    // A malformed host snapshot can carry a non-numeric track index; the panel
    // must reject the op rather than address a NaN track.
    tracks = [{ ...tracks[0], index: Number.NaN, name: "GHOST" }];
    peaks = [0.4];
    const ws = await startLive();

    sendOp(ws, { k: "param", track: "tNaN", param: "volume", value: 0.5 }, 21);
    await waitFor(() =>
      expect(ws.frames("ack").at(-1)).toMatchObject({
        msg: { id: 21, ok: false, reason: "rejected" },
      }),
    );

    sendOp(ws, { k: "toggle", track: "tNaN", param: "mute", value: true }, 22);
    await waitFor(() =>
      expect(ws.frames("ack").at(-1)).toMatchObject({
        msg: { id: 22, ok: false, reason: "rejected" },
      }),
    );
    expect(bridge.setTrackGain).not.toHaveBeenCalled();
    expect(bridge.setTrackMuted).not.toHaveBeenCalled();
  });

  it("streams silence for tracks the transport has no peak for", async () => {
    peaks = [0.5];
    const ws = await startLive();

    await waitFor(
      () => {
        expect(ws.frames("meters").at(-1)?.msg?.levels).toEqual({
          t0: [0.5, 0.5],
          t1: [0, 0],
        });
      },
      { timeout: 2000 },
    );
  });

  it("leaves the poll timers idle until sharing starts", async () => {
    render(<Harness />);

    // Both effects run their 50 ms / 250 ms timers with no session to publish.
    await new Promise((resolve) => setTimeout(resolve, 320));
    expect(FakeSocket.instances).toHaveLength(0);
    expect(screen.getByRole("button", { name: "START SHARING" })).toBeInTheDocument();
  });
});
