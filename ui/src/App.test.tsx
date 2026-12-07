import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState, MidiNote, PluginInfo, TransportState } from "./types";
import type { WorkspaceActions, WorkspaceProps } from "./workspace/Workspace";

type MockFn = ReturnType<typeof vi.fn>;
type BackendMock = Record<string, MockFn> & { embedded: boolean };

const H = vi.hoisted(() => ({
  backend: {} as Record<string, unknown>,
  captured: { props: null as unknown },
  listeners: {
    state: null as ((state: unknown) => void) | null,
    transport: null as ((transport: unknown) => void) | null,
  },
}));

vi.mock("./workspace/Workspace", () => ({
  Workspace: (props: unknown) => {
    H.captured.props = props;
    return null;
  },
}));

vi.mock("./lib/bridge", () => ({ backend: H.backend }));

import App from "./App";

const PITCH = { transpose: 0, pitchCents: 0, tuningHz: 440 };

function track(index: number, name: string) {
  return {
    index,
    name,
    instrumentName: "",
    gainDb: 0,
    pan: 0,
    muted: false,
    soloed: false,
    transpose: 0,
    pitchCents: 0,
    tuningHz: 440,
    instrumentPitch: { ...PITCH },
    sendA: 0,
    sendB: 0,
    armed: false,
    inserts: [],
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  return {
    bpm: 120,
    selectedTrack: 0,
    globalPitch: { ...PITCH },
    tracks: [track(0, "DRUMS"), track(1, "BASS")],
    clips: [],
    ...overrides,
  };
}

function makeTransport(overrides: Partial<TransportState> = {}): TransportState {
  return {
    playing: false,
    positionSeconds: 0,
    positionBar: 1,
    bpm: 120,
    loopEnabled: false,
    metronome: false,
    masterPeakLeft: 0,
    masterPeakRight: 0,
    masterDim: false,
    masterMono: false,
    trackPeaks: [0, 0],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const backendMock = () => H.backend as unknown as BackendMock;
const props = () => H.captured.props as WorkspaceProps;
const actions = () => props().actions as WorkspaceActions;

const PLUGIN: PluginInfo = {
  id: "acme.retro",
  name: "Retro",
  vendor: "Acme",
  category: "effect",
  scanned: true,
};

const NOTE: MidiNote = { startBeat: 0, lengthBeats: 1, pitch: 60, velocity: 100 };
const LANE = { param: "volume", curve: "linear" as const, points: [{ beat: 0, value: 0.5 }] };

function installBackend() {
  const state = makeState();
  const backend = backendMock();
  for (const key of Object.keys(H.backend)) delete H.backend[key];

  const ok = () => Promise.resolve(state);
  Object.assign(backend, {
    embedded: false,
    getState: vi.fn(ok),
    mixologyPresets: vi.fn(() => Promise.resolve([])),
    onStateChanged: vi.fn((cb: (next: unknown) => void) => {
      H.listeners.state = cb;
      return vi.fn(() => {
        H.listeners.state = null;
      });
    }),
    onTransportChanged: vi.fn((cb: (next: unknown) => void) => {
      H.listeners.transport = cb;
      return vi.fn(() => {
        H.listeners.transport = null;
      });
    }),
    setClipNotes: vi.fn(ok),
    setAutomationLane: vi.fn(ok),
    loadPlugin: vi.fn(ok),
    moveInsert: vi.fn(ok),
    openPluginEditor: vi.fn(() => Promise.resolve({ ok: true })),
    setAutomationRead: vi.fn(ok),
    captureMasterAb: vi.fn(ok),
    recallMasterAb: vi.fn(ok),
    setInsertBypassed: vi.fn(ok),
    loadMasterPlugin: vi.fn(ok),
    applyMixologyPreset: vi.fn(() => Promise.resolve({ state, report: "PRESET APPLIED" })),
    importAudio: vi.fn(ok),
    openSession: vi.fn(ok),
    saveSession: vi.fn(ok),
    saveSessionAs: vi.fn(ok),
    mixdownWav: vi.fn(ok),
    exportStems: vi.fn(ok),
    collectMedia: vi.fn(ok),
    removeMasterPlugin: vi.fn(ok),
    scanPlugins: vi.fn(ok),
    setPlaying: vi.fn(ok),
    setPositionBar: vi.fn(ok),
    setBpm: vi.fn(ok),
    setLoopEnabled: vi.fn(ok),
    setMetronome: vi.fn(ok),
    setTrackGain: vi.fn(ok),
    setTrackPan: vi.fn(ok),
    setTrackMuted: vi.fn(ok),
    setTrackSolo: vi.fn(ok),
    setSelectedTrack: vi.fn(ok),
    setActiveTrackCount: vi.fn(ok),
    setMasterGain: vi.fn(ok),
    setTrackSendA: vi.fn(ok),
    setTrackSendB: vi.fn(ok),
    setRecordArmed: vi.fn(ok),
    setMasterDim: vi.fn(ok),
    setMasterMono: vi.fn(ok),
    setGlobalPitch: vi.fn(ok),
    setTrackPitch: vi.fn(ok),
    setInstrumentPitch: vi.fn(ok),
    editTimelineClip: vi.fn(ok),
    splitTimelineClip: vi.fn(ok),
    duplicateTimelineClip: vi.fn(ok),
    deleteTimelineClip: vi.fn(ok),
    transcribeTimelineClip: vi.fn(ok),
    undo: vi.fn(ok),
    redo: vi.fn(ok),
    addMarker: vi.fn(ok),
    nextMarker: vi.fn(ok),
    previousMarker: vi.fn(ok),
    deleteMarker: vi.fn(ok),
    reverseClip: vi.fn(ok),
    normalizeClip: vi.fn(ok),
    setLoopBars: vi.fn(ok),
    setChannelParam: vi.fn(ok),
    setMasterParam: vi.fn(ok),
    midiLearn: vi.fn(ok),
    startRecording: vi.fn(ok),
    stopRecording: vi.fn(ok),
  });
  return state;
}

/** Mount and flush the host snapshot request. */
async function mount() {
  const view = render(<App />);
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

beforeEach(() => {
  H.captured.props = null;
  H.listeners.state = null;
  H.listeners.transport = null;
  installBackend();
});

describe("App standalone preview", () => {
  it("renders the mock session without contacting a host", async () => {
    const backend = backendMock();
    await mount();

    expect(backend.getState).not.toHaveBeenCalled();
    expect(backend.onStateChanged).not.toHaveBeenCalled();
    expect(props().state.tracks).toHaveLength(8);
    expect(props().state.tracks[3].instrumentName).toBe("vox");
    expect(props().mixologyPresets).toEqual([]);
  });

  it("advances the playhead while playing and stops on unmount", async () => {
    vi.useFakeTimers();
    const view = await mount();
    const a = actions();

    act(() => a.play(true));
    expect(props().transport.playing).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(props().transport.positionBar).toBeGreaterThan(1);

    act(() => a.stop());
    expect(props().transport.playing).toBe(false);
    expect(props().transport.positionBar).toBe(1);
    expect(props().transport.positionSeconds).toBe(0);

    act(() => a.rewind());
    expect(props().transport.positionBar).toBe(1);

    // With the transport stopped the preview tick is a no-op, not a reset.
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(props().transport.positionBar).toBe(1);

    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it("keeps every host-only route inert in the standalone preview", async () => {
    await mount();
    const backend = backendMock();
    const p = props();
    const a = actions();

    await act(async () => {
      a.play(true);
      a.stop();
      a.rewind();
      a.bpm(130);
      a.loop(true);
      a.metronome(true);
      a.seek(4);
      a.gain(0, -6);
      a.pan(0, 0.3);
      a.mute(0, true);
      a.solo(0, true);
      a.selectTrack(1);
      a.addTrack();
      a.removeTrack();
      a.masterGain(-2);
      a.sendA(0, 0.2);
      a.sendB(0, 0.1);
      a.arm(0, true);
      a.masterDim(true);
      a.masterMono(true);
      a.globalPitch({ transpose: 1 });
      a.trackPitch(0, { pitchCents: 5 });
      a.instrumentPitch(0, { tuningHz: 432 });
      a.editClip?.(0, { name: "X" });
      a.splitClip?.(0, 2);
      a.duplicateClip?.(0);
      a.deleteClip?.(0);
      a.transcribeClip?.(0);
      a.undo?.();
      a.redo?.();
      a.addMarker?.();
      a.nextMarker?.();
      a.previousMarker?.();
      a.deleteMarker?.();
      a.reverseClip?.();
      a.normalizeClip?.();
      a.loopRange?.(2, 4);
      expect(await a.applyMixology?.(0)).toBe("");

      p.onNotesChanged?.(0, [NOTE]);
      p.onAutomationChanged?.(0, LANE);
      p.onChannelChange?.(0, "gain", 0.1);
      p.onMasterChange?.("maxGain", 0.2);
      p.onMidiLearn?.("track.0.gain");
      p.onPluginLoad?.(PLUGIN, 0, 0);
      p.onInsertBypassed?.(0, 0, true);
      p.onInsertMove?.(0, 1, 2);
      p.onAutomationRead?.(0, true);
      p.onCaptureMasterAb?.();
      p.onRecallMasterAb?.();
      p.onMasterPluginLoad?.(PLUGIN);
      p.onScan?.();
      p.onRecord?.(true);
      p.onRecord?.(false);
      p.onOpenSession?.();
      p.onSaveSession?.();
      p.onSaveSessionAs?.();
      p.onMixdownWav?.();
      p.onExportStems?.();
      p.onCollectMedia?.();
      p.onRemoveMasterPlugin?.();
      await p.onOpenPluginEditor?.(0, 0);
    });

    // No route may be called without a host, and the preview still applies
    // its own optimistic edits.
    for (const [name, fn] of Object.entries(backend)) {
      if (name === "embedded" || name === "onStateChanged" || name === "onTransportChanged") {
        continue;
      }
      expect(fn, name).not.toHaveBeenCalled();
    }
    expect(props().state.tracks[0].gainDb).toBe(-6);
    expect(props().transport.playing).toBe(false);
  });

  it("survives a host that refuses the initial snapshot and preset list", async () => {
    const backend = backendMock();
    backend.embedded = true;
    backend.getState.mockRejectedValue(new Error("no session"));
    backend.mixologyPresets.mockRejectedValue(new Error("no presets"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await mount();
    await waitFor(() => expect(error).toHaveBeenCalledTimes(2));
    // The mock preview session stays on screen rather than blanking.
    expect(props().state.tracks[0].name).toBe("DRUMS");
    error.mockRestore();
  });

  it("does not adopt a snapshot that resolves after unmount", async () => {
    const backend = backendMock();
    const late = deferred<AppState>();
    backend.embedded = true;
    backend.getState.mockReturnValue(late.promise);

    const view = render(<App />);
    view.unmount();
    await act(async () => {
      late.resolve(makeState({ bpm: 99 }));
      await Promise.resolve();
    });

    // The component is gone; the stale reply must not throw or be applied.
    expect(backend.getState).toHaveBeenCalledTimes(1);
  });
});

describe("App host snapshot", () => {
  it("adopts the host state, transport and preset list", async () => {
    const backend = backendMock();
    const host = makeState({
      bpm: 97,
      selectedTrack: 1,
      transport: makeTransport({ playing: true }),
    });
    backend.embedded = true;
    backend.getState.mockResolvedValue(host);
    backend.mixologyPresets.mockResolvedValue(["LOUD MODERN", "WARM"]);
    backend.onStateChanged.mockImplementation((cb: (next: unknown) => void) => {
      H.listeners.state = cb;
      return vi.fn();
    });

    await mount();
    await waitFor(() => expect(props().state).toBe(host));

    expect(props().transport.playing).toBe(true);
    expect(props().mixologyPresets).toEqual(["LOUD MODERN", "WARM"]);
    expect(backend.getState).toHaveBeenCalledTimes(1);
    expect(backend.onStateChanged).toHaveBeenCalled();
    expect(backend.onTransportChanged).toHaveBeenCalled();
  });

  it("ignores the initial snapshot once a newer host push landed", async () => {
    const backend = backendMock();
    const initial = deferred<AppState>();
    const pushed = makeState({ bpm: 140 });
    backend.embedded = true;
    backend.getState.mockReturnValue(initial.promise);

    await mount();
    act(() => H.listeners.state?.(pushed));
    await act(async () => {
      initial.resolve(makeState({ bpm: 80 }));
      await Promise.resolve();
    });

    expect(props().state.bpm).toBe(140);
  });

  it("routes transport pushes straight to the transport", async () => {
    const backend = backendMock();
    backend.embedded = true;
    await mount();

    const next = makeTransport({ playing: true, positionBar: 9, recording: true });
    act(() => H.listeners.transport?.(next));
    expect(props().transport).toMatchObject({
      playing: true,
      positionBar: 9,
      recording: true,
    });
  });

  it("resyncs from the host when a write is refused", async () => {
    const backend = backendMock();
    const resynced = makeState({ bpm: 111 });
    backend.embedded = true;
    backend.getState.mockResolvedValueOnce(makeState()).mockResolvedValueOnce(resynced);
    backend.setClipNotes.mockRejectedValueOnce(new Error("refused"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await mount();
    await act(async () => {
      props().onNotesChanged?.(0, [NOTE]);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(props().state.bpm).toBe(111));

    expect(backend.getState).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("does not apply a stale resync reply after a host push", async () => {
    const backend = backendMock();
    const resync = deferred<AppState>();
    backend.embedded = true;
    backend.getState.mockResolvedValueOnce(makeState()).mockReturnValueOnce(resync.promise);
    backend.setClipNotes.mockRejectedValueOnce(new Error("refused"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await mount();
    await act(async () => {
      props().onNotesChanged?.(0, [NOTE]);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(backend.getState).toHaveBeenCalledTimes(2);

    act(() => H.listeners.state?.(makeState({ bpm: 160 })));
    await act(async () => {
      resync.resolve(makeState({ bpm: 40 }));
      await Promise.resolve();
    });

    expect(props().state.bpm).toBe(160);
    error.mockRestore();
  });

  it("does not apply a write reply that is older than a host push", async () => {
    const backend = backendMock();
    const write = deferred<AppState>();
    backend.embedded = true;
    backend.setClipNotes.mockReturnValue(write.promise);

    await mount();
    const pushed = makeState({ bpm: 150 });
    await act(async () => {
      props().onNotesChanged?.(0, [NOTE]);
      await Promise.resolve();
    });
    act(() => H.listeners.state?.(pushed));
    await act(async () => {
      write.resolve(makeState({ bpm: 70 }));
      await Promise.resolve();
    });

    expect(props().state.bpm).toBe(150);
  });
});

describe("App write handlers", () => {
  beforeEach(async () => {
    backendMock().embedded = true;
    await mount();
  });

  it("forwards every host write to its bridge route", async () => {
    const backend = backendMock();
    const p = props();

    const calls: [string, () => unknown, MockFn, unknown[]][] = [
      ["notes", () => p.onNotesChanged?.(2, [NOTE]), backend.setClipNotes, [2, [NOTE]]],
      ["automation", () => p.onAutomationChanged?.(1, LANE), backend.setAutomationLane, [1, LANE]],
      ["plugin", () => p.onPluginLoad?.(PLUGIN, 1, 3), backend.loadPlugin, [1, 3, "acme.retro"]],
      ["move insert", () => p.onInsertMove?.(1, 2, 3), backend.moveInsert, [1, 2, 3]],
      ["bypass", () => p.onInsertBypassed?.(1, 2, true), backend.setInsertBypassed, [1, 2, true]],
      ["auto read", () => p.onAutomationRead?.(1, false), backend.setAutomationRead, [1, false]],
      ["capture A/B", () => p.onCaptureMasterAb?.(), backend.captureMasterAb, []],
      ["recall A/B", () => p.onRecallMasterAb?.(), backend.recallMasterAb, []],
      [
        "master plugin",
        () => p.onMasterPluginLoad?.(PLUGIN),
        backend.loadMasterPlugin,
        ["acme.retro"],
      ],
      ["scan", () => p.onScan?.(), backend.scanPlugins, []],
      ["import", () => p.onImportAudio?.(), backend.importAudio, []],
      ["open session", () => p.onOpenSession?.(), backend.openSession, []],
      ["save session", () => p.onSaveSession?.(), backend.saveSession, []],
      ["save as", () => p.onSaveSessionAs?.(), backend.saveSessionAs, []],
      ["mixdown", () => p.onMixdownWav?.(), backend.mixdownWav, []],
      ["stems", () => p.onExportStems?.(), backend.exportStems, []],
      ["collect", () => p.onCollectMedia?.(), backend.collectMedia, []],
      ["remove master", () => p.onRemoveMasterPlugin?.(), backend.removeMasterPlugin, []],
      ["midi learn", () => p.onMidiLearn?.("track.1.gain"), backend.midiLearn, ["track.1.gain"]],
    ];

    for (const [label, run, spy, args] of calls) {
      await act(async () => {
        await run();
      });
      expect(spy, label).toHaveBeenCalledWith(...args);
    }
  });

  it("opens the plugin editor and returns the host result", async () => {
    const backend = backendMock();
    backend.openPluginEditor.mockResolvedValue({ ok: false, error: "no editor" });

    let result: { ok: boolean; error?: string } | undefined;
    await act(async () => {
      result = await props().onOpenPluginEditor?.(4, 5);
    });
    expect(backend.openPluginEditor).toHaveBeenCalledWith(4, 5);
    expect(result).toEqual({ ok: false, error: "no editor" });
  });

  it("starts and stops recording through the transport hook", async () => {
    const backend = backendMock();
    await act(async () => {
      props().onRecord?.(true);
      await Promise.resolve();
    });
    expect(backend.startRecording).toHaveBeenCalled();

    await act(async () => {
      props().onRecord?.(false);
      await Promise.resolve();
    });
    expect(backend.stopRecording).toHaveBeenCalled();
  });

  it("coalesces channel and master knob streams per parameter", async () => {
    vi.useFakeTimers();
    const backend = backendMock();

    act(() => props().onChannelChange?.(1, "gain", 0.2));
    act(() => props().onChannelChange?.(1, "gain", 0.6));
    act(() => props().onChannelChange?.(1, "pan", 0.1));
    act(() => props().onMasterChange?.("maxGain", 0.3));

    expect(backend.setChannelParam).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(299);
    });
    expect(backend.setChannelParam).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(backend.setChannelParam).toHaveBeenCalledTimes(2);
    expect(backend.setChannelParam).toHaveBeenCalledWith(1, "gain", 0.6);
    expect(backend.setChannelParam).toHaveBeenCalledWith(1, "pan", 0.1);
    expect(backend.setMasterParam).toHaveBeenCalledWith("maxGain", 0.3);
    vi.useRealTimers();
  });

  it("cancels pending knob writes when unmounted", async () => {
    vi.useFakeTimers();
    const backend = backendMock();
    const view = render(<App />);
    await act(async () => {
      await Promise.resolve();
    });

    act(() => props().onChannelChange?.(0, "gain", 0.4));
    view.unmount();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(backend.setChannelParam).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("applies a Mixology preset and returns its report", async () => {
    const backend = backendMock();
    const applied = makeState({ bpm: 133 });
    backend.applyMixologyPreset.mockResolvedValue({ state: applied, report: "DONE" });

    let report = "";
    await act(async () => {
      report = (await actions().applyMixology?.(2)) ?? "";
    });
    expect(report).toBe("DONE");
    expect(backend.applyMixologyPreset).toHaveBeenCalledWith(2);
    expect(props().state).toBe(applied);
  });

  it("ignores a stale Mixology reply but still reports it", async () => {
    const backend = backendMock();
    const reply = deferred<{ state: AppState; report: string }>();
    backend.applyMixologyPreset.mockReturnValue(reply.promise);

    let result: Promise<string> | undefined;
    await act(async () => {
      result = actions().applyMixology?.(1);
      await Promise.resolve();
    });
    act(() => H.listeners.state?.(makeState({ bpm: 155 })));
    await act(async () => {
      reply.resolve({ state: makeState({ bpm: 60 }), report: "STALE" });
      await Promise.resolve();
    });

    await expect(result).resolves.toBe("STALE");
    expect(props().state.bpm).toBe(155);
  });
});

describe("App actions", () => {
  beforeEach(async () => {
    backendMock().embedded = true;
    await mount();
  });

  it("drives transport and tempo through the host", async () => {
    const backend = backendMock();
    const a = actions();

    act(() => a.play(true));
    expect(props().transport.playing).toBe(true);
    expect(backend.setPlaying).toHaveBeenCalledWith(true);

    act(() => a.bpm(140));
    expect(props().transport.bpm).toBe(140);
    expect(props().state.bpm).toBe(140);
    expect(backend.setBpm).toHaveBeenCalledWith(140);

    act(() => a.loop(true));
    expect(props().transport.loopEnabled).toBe(true);
    expect(backend.setLoopEnabled).toHaveBeenCalledWith(true);

    act(() => a.metronome(true));
    expect(props().transport.metronome).toBe(true);

    act(() => a.seek(9));
    expect(props().transport.positionBar).toBe(9);
    expect(props().transport.positionSeconds).toBeCloseTo((8 * 240) / 140);
    expect(backend.setPositionBar).toHaveBeenCalledWith(9);

    act(() => a.masterDim(true));
    act(() => a.masterMono(true));
    expect(backend.setMasterDim).toHaveBeenCalledWith(true);
    expect(backend.setMasterMono).toHaveBeenCalledWith(true);

    act(() => a.stop());
    expect(backend.setPlaying).toHaveBeenCalledWith(false);
    expect(backend.setPositionBar).toHaveBeenCalledWith(1);

    act(() => a.rewind());
    expect(props().transport.positionBar).toBe(1);
  });

  it("patches track mixer state optimistically and on the host", async () => {
    const backend = backendMock();
    const a = actions();

    act(() => a.gain(0, -9));
    act(() => a.pan(0, -0.5));
    act(() => a.mute(0, true));
    act(() => a.solo(0, true));
    act(() => a.sendA(0, 0.4));
    act(() => a.sendB(0, 0.2));
    act(() => a.arm(0, true));
    act(() => a.masterGain(-3));

    expect(props().state.tracks[0]).toMatchObject({
      gainDb: -9,
      pan: -0.5,
      muted: true,
      soloed: true,
      sendA: 0.4,
      sendB: 0.2,
      armed: true,
    });
    expect(backend.setTrackGain).toHaveBeenCalledWith(0, -9);
    expect(backend.setTrackPan).toHaveBeenCalledWith(0, -0.5);
    expect(backend.setTrackMuted).toHaveBeenCalledWith(0, true);
    expect(backend.setTrackSolo).toHaveBeenCalledWith(0, true);
    expect(backend.setTrackSendA).toHaveBeenCalledWith(0, 0.4);
    expect(backend.setTrackSendB).toHaveBeenCalledWith(0, 0.2);
    expect(backend.setRecordArmed).toHaveBeenCalledWith(0, true);
    expect(backend.setMasterGain).toHaveBeenCalledWith(-3);
  });

  it("patches pitch globally, per track and on the instrument", async () => {
    const backend = backendMock();
    const a = actions();

    act(() => a.globalPitch({ transpose: 2 }));
    expect(props().state.globalPitch.transpose).toBe(2);
    expect(backend.setGlobalPitch).toHaveBeenCalledWith({ transpose: 2 });

    act(() => a.trackPitch(1, { pitchCents: 25 }));
    expect(props().state.tracks[1].pitchCents).toBe(25);
    expect(backend.setTrackPitch).toHaveBeenCalledWith(1, { pitchCents: 25 });

    act(() => a.instrumentPitch(0, { tuningHz: 432 }));
    expect(props().state.tracks[0].instrumentPitch).toMatchObject({ tuningHz: 432 });
    expect(backend.setInstrumentPitch).toHaveBeenCalledWith(0, { tuningHz: 432 });

    // A later partial patch keeps the values already stored.
    act(() => a.instrumentPitch(0, { transpose: 3 }));
    expect(props().state.tracks[0].instrumentPitch).toMatchObject({
      tuningHz: 432,
      transpose: 3,
    });
  });

  it("adds and removes tracks within the engine limits", async () => {
    const backend = backendMock();
    const a = actions();

    act(() => a.addTrack());
    expect(props().state.tracks).toHaveLength(3);
    expect(props().state.selectedTrack).toBe(2);
    expect(props().state.tracks[2].name).toBe("TRACK 3");
    expect(backend.setActiveTrackCount).toHaveBeenCalledWith(3);

    act(() => a.selectTrack(1));
    expect(props().state.selectedTrack).toBe(1);
    expect(backend.setSelectedTrack).toHaveBeenCalledWith(1);

    // Use the actions from the latest render: the pre-add closure still sees
    // two tracks, which is why the workspace receives fresh props each render.
    act(() => actions().removeTrack());
    expect(props().state.tracks).toHaveLength(2);
    expect(backend.setActiveTrackCount).toHaveBeenLastCalledWith(2);
  });

  it("refuses to add past 64 tracks or remove the last one", async () => {
    const backend = backendMock();
    const many = Array.from({ length: 64 }, (_, i) => track(i, `T${i}`));
    backend.embedded = true;
    backend.getState.mockResolvedValue(makeState({ tracks: many, selectedTrack: 63 }));
    const view = render(<App />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(props().state.tracks).toHaveLength(64));

    act(() => actions().addTrack());
    expect(props().state.tracks).toHaveLength(64);
    expect(backend.setActiveTrackCount).not.toHaveBeenCalled();

    backend.getState.mockResolvedValue(makeState({ tracks: [track(0, "ONLY")] }));
    act(() => H.listeners.state?.(makeState({ tracks: [track(0, "ONLY")] })));
    act(() => actions().removeTrack());
    expect(props().state.tracks).toHaveLength(1);
    expect(backend.setActiveTrackCount).not.toHaveBeenCalled();
    view.unmount();
  });

  it("falls back to the last track when the selected one is removed", async () => {
    const backend = backendMock();
    const three = [track(0, "A"), track(1, "B"), track(2, "C")];
    act(() => H.listeners.state?.(makeState({ tracks: three, selectedTrack: 2 })));
    backend.embedded = true;

    act(() => actions().removeTrack());
    expect(props().state.tracks.map((entry) => entry.name)).toEqual(["A", "B"]);
    expect(props().state.selectedTrack).toBe(1);
  });

  it("routes every clip and edit action to its bridge route", async () => {
    const backend = backendMock();
    const a = actions();

    act(() => a.editClip?.(1, { name: "TAKE" }));
    act(() => a.splitClip?.(1, 5));
    act(() => a.duplicateClip?.(1));
    act(() => a.deleteClip?.(1));
    act(() => a.transcribeClip?.(1));
    act(() => a.undo?.());
    act(() => a.redo?.());
    act(() => a.addMarker?.());
    act(() => a.nextMarker?.());
    act(() => a.previousMarker?.());
    act(() => a.deleteMarker?.());
    act(() => a.reverseClip?.());
    act(() => a.normalizeClip?.());
    act(() => a.loopRange?.(3, 7));

    expect(backend.editTimelineClip).toHaveBeenCalledWith(1, { name: "TAKE" });
    expect(backend.splitTimelineClip).toHaveBeenCalledWith(1, 5);
    expect(backend.duplicateTimelineClip).toHaveBeenCalledWith(1);
    expect(backend.deleteTimelineClip).toHaveBeenCalledWith(1);
    expect(backend.transcribeTimelineClip).toHaveBeenCalledWith(1);
    expect(backend.undo).toHaveBeenCalled();
    expect(backend.redo).toHaveBeenCalled();
    expect(backend.addMarker).toHaveBeenCalled();
    expect(backend.nextMarker).toHaveBeenCalled();
    expect(backend.previousMarker).toHaveBeenCalled();
    expect(backend.deleteMarker).toHaveBeenCalled();
    expect(backend.reverseClip).toHaveBeenCalled();
    expect(backend.normalizeClip).toHaveBeenCalled();
    expect(backend.setLoopBars).toHaveBeenCalledWith(3, 7);
    expect(props().transport.loopStartBar).toBe(3);
    expect(props().transport.loopEndBar).toBe(7);
  });

  it("keeps a loop range locally when the host is absent", async () => {
    backendMock().embedded = false;
    await mount();
    act(() => actions().loopRange?.(2, 4));
    expect(props().transport.loopStartBar).toBe(2);
    expect(props().transport.loopEndBar).toBe(4);
    expect(backendMock().setLoopBars).not.toHaveBeenCalled();
  });
});
