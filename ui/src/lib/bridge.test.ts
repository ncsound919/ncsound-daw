import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NATIVE_ROUTES, type NativeRoute } from "./nativeRoutes.generated";

const host = vi.hoisted(() => {
  const invoke = { calls: [] as { name: string; args: unknown[] }[] };
  const listeners = new Map<string, (data: unknown) => void>();
  const unsubscribes: (() => void)[] = [];
  const state = { value: "state" };
  return {
    invoke,
    listeners,
    unsubscribes,
    state,
    isEmbedded: vi.fn(() => true),
    getNativeFunction: vi.fn(),
    addBackendEventListener: vi.fn(
      (event: string, callback: (data: unknown) => void): (() => void) => {
        listeners.set(event, callback);
        const off = vi.fn();
        unsubscribes.push(off);
        return off;
      },
    ),
  };
});

vi.mock("./juce", () => ({
  isEmbedded: host.isEmbedded,
  getNativeFunction: host.getNativeFunction,
  addBackendEventListener: host.addBackendEventListener,
}));

import { backend } from "./bridge";

beforeEach(() => {
  host.invoke.calls.length = 0;
  host.listeners.clear();
  host.unsubscribes.length = 0;
  host.getNativeFunction.mockReset();
  host.getNativeFunction.mockImplementation((name: string) => (...args: unknown[]) => {
    host.invoke.calls.push({ name, args });
    return Promise.resolve(host.state.value);
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("backend", () => {
  it("reports the embedded state captured at module load", () => {
    expect(backend.embedded).toBe(true);
  });

  it("routes every method to its named native function with its arguments", async () => {
    const pitch = { transpose: 1, pitchCents: 0, tuningHz: 440 };
    const patch = { transpose: 2 };
    const lane = { param: "volume", curve: "linear", points: [] };
    const notes = [{ startBeat: 0, lengthBeats: 1, pitch: 60, velocity: 100 }];

    const cases: {
      method: string;
      route: NativeRoute;
      args: unknown[];
      run: () => Promise<unknown>;
    }[] = [
      { method: "getState", route: "getState", args: [], run: () => backend.getState() },
      {
        method: "getTransport",
        route: "getTransport",
        args: [],
        run: () => backend.getTransport(),
      },
      { method: "getPitch", route: "getPitch", args: [], run: () => backend.getPitch() },
      {
        method: "setGlobalPitch",
        route: "setGlobalPitch",
        args: [pitch],
        run: () => backend.setGlobalPitch(pitch),
      },
      {
        method: "setTrackPitch",
        route: "setTrackPitch",
        args: [3, patch],
        run: () => backend.setTrackPitch(3, patch),
      },
      {
        method: "setInstrumentPitch",
        route: "setInstrumentPitch",
        args: [4, patch],
        run: () => backend.setInstrumentPitch(4, patch),
      },
      {
        method: "setPlaying",
        route: "setPlaying",
        args: [true],
        run: () => backend.setPlaying(true),
      },
      {
        method: "setPositionBar",
        route: "setPositionBar",
        args: [17],
        run: () => backend.setPositionBar(17),
      },
      { method: "setBpm", route: "setBpm", args: [128], run: () => backend.setBpm(128) },
      {
        method: "setLoopEnabled",
        route: "setLoopEnabled",
        args: [false],
        run: () => backend.setLoopEnabled(false),
      },
      {
        method: "setMetronome",
        route: "setMetronome",
        args: [true],
        run: () => backend.setMetronome(true),
      },
      {
        method: "setTrackGain",
        route: "setTrackGain",
        args: [1, -3.5],
        run: () => backend.setTrackGain(1, -3.5),
      },
      {
        method: "setTrackPan",
        route: "setTrackPan",
        args: [2, -0.4],
        run: () => backend.setTrackPan(2, -0.4),
      },
      {
        method: "setTrackMuted",
        route: "setTrackMuted",
        args: [0, true],
        run: () => backend.setTrackMuted(0, true),
      },
      {
        method: "setTrackSolo",
        route: "setTrackSolo",
        args: [0, false],
        run: () => backend.setTrackSolo(0, false),
      },
      {
        method: "setMasterGain",
        route: "setMasterGain",
        args: [-6],
        run: () => backend.setMasterGain(-6),
      },
      {
        method: "setTrackSendA",
        route: "setTrackSendA",
        args: [5, 0.3],
        run: () => backend.setTrackSendA(5, 0.3),
      },
      {
        method: "setTrackSendB",
        route: "setTrackSendB",
        args: [5, 0.1],
        run: () => backend.setTrackSendB(5, 0.1),
      },
      {
        method: "setRecordArmed",
        route: "setRecordArmed",
        args: [6, true],
        run: () => backend.setRecordArmed(6, true),
      },
      {
        method: "startRecording",
        route: "startRecording",
        args: [],
        run: () => backend.startRecording(),
      },
      {
        method: "stopRecording",
        route: "stopRecording",
        args: [],
        run: () => backend.stopRecording(),
      },
      {
        method: "midiLearn",
        route: "midiLearn",
        args: ["track.1.gain"],
        run: () => backend.midiLearn("track.1.gain"),
      },
      {
        method: "setMasterDim",
        route: "setMasterDim",
        args: [true],
        run: () => backend.setMasterDim(true),
      },
      {
        method: "setMasterMono",
        route: "setMasterMono",
        args: [true],
        run: () => backend.setMasterMono(true),
      },
      {
        method: "setSelectedTrack",
        route: "setSelectedTrack",
        args: [7],
        run: () => backend.setSelectedTrack(7),
      },
      {
        method: "editTimelineClip",
        route: "setClipEdit",
        args: [2, { name: "TAKE" }],
        run: () => backend.editTimelineClip(2, { name: "TAKE" }),
      },
      {
        method: "splitTimelineClip",
        route: "setClipSplit",
        args: [2, 9],
        run: () => backend.splitTimelineClip(2, 9),
      },
      {
        method: "duplicateTimelineClip",
        route: "setClipDuplicate",
        args: [2],
        run: () => backend.duplicateTimelineClip(2),
      },
      {
        method: "deleteTimelineClip",
        route: "setClipDelete",
        args: [2],
        run: () => backend.deleteTimelineClip(2),
      },
      {
        method: "transcribeTimelineClip",
        route: "transcribeClip",
        args: [2],
        run: () => backend.transcribeTimelineClip(2),
      },
      {
        method: "setClipNotes",
        route: "setClipNotes",
        args: [2, notes],
        run: () => backend.setClipNotes(2, notes),
      },
      {
        method: "setAutomationLane",
        route: "setAutomationLane",
        args: [3, lane],
        run: () => backend.setAutomationLane(3, lane),
      },
      {
        method: "loadPlugin",
        route: "loadPlugin",
        args: [1, 5, "acme.retro"],
        run: () => backend.loadPlugin(1, 5, "acme.retro"),
      },
      {
        method: "loadMasterPlugin",
        route: "loadMasterPlugin",
        args: ["acme.master"],
        run: () => backend.loadMasterPlugin("acme.master"),
      },
      {
        method: "setInsertBypassed",
        route: "setInsertBypassed",
        args: [1, 5, true],
        run: () => backend.setInsertBypassed(1, 5, true),
      },
      {
        method: "moveInsert",
        route: "moveInsert",
        args: [1, 2, 3],
        run: () => backend.moveInsert(1, 2, 3),
      },
      {
        method: "openPluginEditor",
        route: "openPluginEditor",
        args: [1, -1],
        run: () => backend.openPluginEditor(1, -1),
      },
      {
        method: "setAutomationRead",
        route: "setAutomationRead",
        args: [1, false],
        run: () => backend.setAutomationRead(1, false),
      },
      {
        method: "captureMasterAb",
        route: "captureMasterAb",
        args: [],
        run: () => backend.captureMasterAb(),
      },
      {
        method: "recallMasterAb",
        route: "recallMasterAb",
        args: [],
        run: () => backend.recallMasterAb(),
      },
      {
        method: "setChannelParam",
        route: "setChannelParam",
        args: [2, "eq1gain", 0.4],
        run: () => backend.setChannelParam(2, "eq1gain", 0.4),
      },
      {
        method: "setMasterParam",
        route: "setMasterParam",
        args: ["maxGain", 0.7],
        run: () => backend.setMasterParam("maxGain", 0.7),
      },
      {
        method: "scanPlugins",
        route: "scanPlugins",
        args: [],
        run: () => backend.scanPlugins(),
      },
      {
        method: "mixologyPresets",
        route: "mixologyPresets",
        args: [],
        run: () => backend.mixologyPresets(),
      },
      {
        method: "applyMixologyPreset",
        route: "applyMixologyPreset",
        args: [2],
        run: () => backend.applyMixologyPreset(2),
      },
      {
        method: "mixologyAutopilot",
        route: "mixologyAutopilot",
        args: ["warm", "mix.wav", "ref.wav", 2, -14],
        run: () => backend.mixologyAutopilot("warm", "mix.wav", "ref.wav", 2, -14),
      },
      {
        method: "importAudio",
        route: "importAudio",
        args: [],
        run: () => backend.importAudio(),
      },
      {
        method: "openSession",
        route: "openSession",
        args: [],
        run: () => backend.openSession(),
      },
      {
        method: "saveSession",
        route: "saveSession",
        args: [],
        run: () => backend.saveSession(),
      },
      {
        method: "saveSessionAs",
        route: "saveSessionAs",
        args: [],
        run: () => backend.saveSessionAs(),
      },
      {
        method: "mixdownWav",
        route: "mixdownWav",
        args: [],
        run: () => backend.mixdownWav(),
      },
      {
        method: "exportStems",
        route: "exportStems",
        args: [],
        run: () => backend.exportStems(),
      },
      {
        method: "collectMedia",
        route: "collectMedia",
        args: [],
        run: () => backend.collectMedia(),
      },
      {
        method: "removeMasterPlugin",
        route: "removeMasterPlugin",
        args: [],
        run: () => backend.removeMasterPlugin(),
      },
      { method: "undo", route: "undo", args: [], run: () => backend.undo() },
      { method: "redo", route: "redo", args: [], run: () => backend.redo() },
      { method: "addMarker", route: "addMarker", args: [], run: () => backend.addMarker() },
      { method: "nextMarker", route: "nextMarker", args: [], run: () => backend.nextMarker() },
      {
        method: "previousMarker",
        route: "previousMarker",
        args: [],
        run: () => backend.previousMarker(),
      },
      {
        method: "deleteMarker",
        route: "deleteMarker",
        args: [],
        run: () => backend.deleteMarker(),
      },
      { method: "reverseClip", route: "reverseClip", args: [], run: () => backend.reverseClip() },
      {
        method: "normalizeClip",
        route: "normalizeClip",
        args: [],
        run: () => backend.normalizeClip(),
      },
      {
        method: "setLoopBars",
        route: "setLoopBars",
        args: [5, 9],
        run: () => backend.setLoopBars(5, 9),
      },
      {
        method: "setActiveTrackCount",
        route: "setActiveTrackCount",
        args: [12],
        run: () => backend.setActiveTrackCount(12),
      },
      {
        method: "getAudioState",
        route: "getAudioState",
        args: [],
        run: () => backend.getAudioState(),
      },
      {
        method: "applyAudioSettings",
        route: "applyAudioSettings",
        args: ["ASIO", "Speakers", 48_000, 256],
        run: () => backend.applyAudioSettings("ASIO", "Speakers", 48_000, 256),
      },
    ];

    for (const entry of cases) {
      host.getNativeFunction.mockClear();
      host.invoke.calls.length = 0;
      const result = await entry.run();
      expect(result, entry.method).toBe(host.state.value);
      expect(host.getNativeFunction, entry.method).toHaveBeenCalledWith(entry.route);
      expect(host.invoke.calls, entry.method).toEqual([{ name: entry.route, args: entry.args }]);
    }
  });

  it("covers every generated route with a bridge method", async () => {
    // Probe the table directly: the route vocabulary is generated from the
    // native bridge, so a route with no JS method is a dead host function.
    const probe = (route: NativeRoute) => {
      host.getNativeFunction.mockClear();
      host.getNativeFunction.mockImplementation(() => (...args: unknown[]) => {
        host.invoke.calls.push({ name: route, args });
        return Promise.resolve(undefined);
      });
      return route;
    };

    const probed = new Set<string>();
    const run = async (route: NativeRoute, method: keyof typeof backend) => {
      probe(route);
      const fn = backend[method] as unknown as (...args: unknown[]) => Promise<unknown>;
      await fn(0);
      expect(host.getNativeFunction).toHaveBeenCalledWith(route);
      probed.add(route);
    };

    await run("getState", "getState");
    await run("getPitch", "getPitch");
    await run("setGlobalPitch", "setGlobalPitch");
    await run("setTrackPitch", "setTrackPitch");
    await run("setInstrumentPitch", "setInstrumentPitch");
    await run("getTransport", "getTransport");
    await run("setPlaying", "setPlaying");
    await run("setPositionBar", "setPositionBar");
    await run("setBpm", "setBpm");
    await run("setLoopEnabled", "setLoopEnabled");
    await run("setMetronome", "setMetronome");
    await run("startRecording", "startRecording");
    await run("stopRecording", "stopRecording");
    await run("setTrackGain", "setTrackGain");
    await run("setTrackPan", "setTrackPan");
    await run("setTrackMuted", "setTrackMuted");
    await run("setTrackSolo", "setTrackSolo");
    await run("setMasterGain", "setMasterGain");
    await run("midiLearn", "midiLearn");
    await run("setSelectedTrack", "setSelectedTrack");
    await run("setActiveTrackCount", "setActiveTrackCount");
    await run("setTrackSendA", "setTrackSendA");
    await run("setTrackSendB", "setTrackSendB");
    await run("setRecordArmed", "setRecordArmed");
    await run("setMasterDim", "setMasterDim");
    await run("setMasterMono", "setMasterMono");
    await run("setClipEdit", "editTimelineClip");
    await run("setClipSplit", "splitTimelineClip");
    await run("setClipDuplicate", "duplicateTimelineClip");
    await run("setClipDelete", "deleteTimelineClip");
    await run("setLoopBars", "setLoopBars");
    await run("setClipNotes", "setClipNotes");
    await run("transcribeClip", "transcribeTimelineClip");
    await run("setAutomationLane", "setAutomationLane");
    await run("loadPlugin", "loadPlugin");
    await run("loadMasterPlugin", "loadMasterPlugin");
    await run("mixologyPresets", "mixologyPresets");
    await run("applyMixologyPreset", "applyMixologyPreset");
    await run("mixologyAutopilot", "mixologyAutopilot");
    await run("importAudio", "importAudio");
    await run("openSession", "openSession");
    await run("saveSession", "saveSession");
    await run("saveSessionAs", "saveSessionAs");
    await run("mixdownWav", "mixdownWav");
    await run("exportStems", "exportStems");
    await run("collectMedia", "collectMedia");
    await run("removeMasterPlugin", "removeMasterPlugin");
    await run("setChannelParam", "setChannelParam");
    await run("setMasterParam", "setMasterParam");
    await run("setInsertBypassed", "setInsertBypassed");
    await run("moveInsert", "moveInsert");
    await run("openPluginEditor", "openPluginEditor");
    await run("captureMasterAb", "captureMasterAb");
    await run("recallMasterAb", "recallMasterAb");
    await run("setAutomationRead", "setAutomationRead");
    await run("scanPlugins", "scanPlugins");
    await run("getAudioState", "getAudioState");
    await run("applyAudioSettings", "applyAudioSettings");
    await run("addMarker", "addMarker");
    await run("nextMarker", "nextMarker");
    await run("previousMarker", "previousMarker");
    await run("deleteMarker", "deleteMarker");
    await run("reverseClip", "reverseClip");
    await run("normalizeClip", "normalizeClip");
    await run("undo", "undo");
    await run("redo", "redo");

    expect([...probed].sort()).toEqual([...NATIVE_ROUTES].sort());
  });
});

describe("bridge event subscriptions", () => {
  it("forwards object state pushes and ignores other payloads", () => {
    const callback = vi.fn();
    const off = backend.onStateChanged(callback);
    const listener = host.listeners.get("stateChanged");

    listener?.({ bpm: 128 });
    listener?.(null);
    listener?.("garbage");
    listener?.(42);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith({ bpm: 128 });
    expect(host.addBackendEventListener).toHaveBeenCalledWith("stateChanged", expect.any(Function));
    off();
    expect(host.unsubscribes[0]).toHaveBeenCalled();
  });

  it("forwards object transport pushes and ignores other payloads", () => {
    const callback = vi.fn();
    backend.onTransportChanged(callback);
    const listener = host.listeners.get("transportChanged");

    listener?.({ playing: true });
    listener?.(undefined);
    listener?.("garbage");

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith({ playing: true });
    expect(host.addBackendEventListener).toHaveBeenCalledWith(
      "transportChanged",
      expect.any(Function),
    );
  });
});
