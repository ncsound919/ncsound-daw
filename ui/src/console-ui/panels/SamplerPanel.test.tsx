import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { panelHarness, mockLayout } from "../../test/panel";
import {
  SamplerPanel,
  samplerProgramSchema,
  type ChopSettings,
  type FileActionGroup,
  type PerformHost,
  type PerformSettings,
  type SampleLibrary,
  type SamplerHost,
  type SamplerState,
  type TrimSettings,
} from "./SamplerPanel";
import type { PadInfo } from "./Pads";

const SLICES = [
  { start: 0, end: 0.25 },
  { start: 0.25, end: 0.5 },
  { start: 0.5, end: 0.75 },
];

function makePads(): PadInfo[] {
  return Array.from({ length: 128 }, (_, i) => ({
    index: i,
    name: i < 8 ? `PAD ${i + 1}` : "",
    hasSample: i < 8,
    slice: i === 2 ? 1 : undefined,
  }));
}

function makeState(over: Partial<SamplerState> = {}): SamplerState {
  const pattern = Array.from({ length: 128 }, (_, pad) =>
    Array.from({ length: 16 }, (_, step) =>
      (pad === 0 && step === 0) || (pad === 0 && step === 4)
        ? 0.8
        : pad === 1 && step === 2
          ? 0.4
          : 0,
    ),
  );
  return {
    kitName: "TEST KIT",
    bpm: 120,
    pads: makePads(),
    bank: 0,
    selected: 0,
    sample: { name: "kick.wav", seconds: 1.5, sampleRate: 48000, peaks: [0.1, 0.5, 0.9, 0.2] },
    slicesOnPads: true,
    slices: SLICES,
    chop: {
      mode: "threshold",
      threshold: 0.4,
      regions: 4,
      bpm: 120,
      sliceBeats: 1,
      minLengthMs: 50,
      snapToZero: true,
    },
    trim: { start: 0, end: 1, fadeInMs: 10, fadeOutMs: 20, gainDb: 0, stretchRatio: 1 },
    layer: 0,
    layers: [
      { hasSample: true, name: "kick", velStart: 1, velEnd: 60 },
      { hasSample: true, name: "kick hard", velStart: 40, velEnd: 127 },
      { hasSample: false, name: "", velStart: 1, velEnd: 127 },
    ],
    pattern,
    patternLength: 16,
    patternIndex: 0,
    patternCount: 2,
    step: 0,
    playing: false,
    recording: false,
    swing: 0.5,
    grid: 4,
    chainMode: true,
    chain: [0],
    chainRepeats: [1],
    rowMutes: [1],
    stepVelocity: 0.85,
    recordQuantize: 1,
    swingDivision: 16,
    beatsPerBar: 4,
    stepNudges: { "0:0": 40 },
    gateLengths: { "0:0": 480 },
    stepChances: { "0:0": 80 },
    stepRatchets: { "0:0": 2 },
    canUndo: true,
    ...over,
  };
}

function makeInput() {
  return {
    armed: false,
    recording: false,
    source: 0,
    sources: ["Input 1", "Resample"],
    threshold: 0.5,
    monitor: false,
    level: () => [0.2, 0.3] as [number, number],
    setSource: vi.fn(),
    setThreshold: vi.fn(),
    setMonitor: vi.fn(),
    arm: vi.fn(),
    stop: vi.fn(),
    enabled: false,
    enable: vi.fn(),
    seconds: 1.25,
    maxSeconds: 30,
    target: "A01 · L1",
  };
}

function makeLibrary(over: Partial<SampleLibrary> = {}): SampleLibrary {
  return {
    folders: ["C:/Samples/Kicks", "C:/Samples/Snares"],
    files: [
      { name: "deep.wav", path: "C:/Samples/Kicks/deep.wav", folder: 0 },
      { name: "tight.wav", path: "C:/Samples/Kicks/tight.wav", folder: 0 },
      { name: "crack.wav", path: "C:/Samples/Snares/crack.wav", folder: 1 },
    ],
    load: vi.fn(),
    addFolder: vi.fn(),
    removeFolder: vi.fn(),
    refresh: vi.fn(),
    ...over,
  };
}

function makePerform(over: Partial<PerformSettings> = {}): PerformSettings {
  return {
    on: true,
    mode: 4,
    chordType: 0,
    octave: 1,
    scale: "minor",
    basePc: 3,
    chromaticChord: "Maj7",
    constrain: true,
    bankBehaviour: 1,
    velocity: 100,
    ...over,
  };
}

function makePerformHost(over: Partial<PerformSettings> = {}): PerformHost {
  return {
    settings: makePerform(over),
    scales: [
      { id: "minor", name: "Minor" },
      { id: "dorian", name: "Dorian" },
    ],
    chromaticChords: ["Maj7", "Min7", "Dom7"],
    progressions: [
      { name: "Dusty", chords: ["Am7", "Dm7", "G7"] },
      { name: "Lift", chords: ["Cmaj7", "Am7"] },
    ],
    progressionIndex: 0,
    set: vi.fn(),
    save: vi.fn(),
    selectProgression: vi.fn(),
    importProgression: vi.fn(),
    progressionFromMidi: vi.fn(),
    exportProgression: vi.fn(),
  };
}

function makeFileActions(): FileActionGroup[] {
  return [
    {
      title: "Kit",
      actions: [
        { label: "Save kit", run: vi.fn() },
        { label: "Load kit", run: vi.fn() },
      ],
    },
  ];
}

function makeHost(over: Partial<SamplerHost> = {}): SamplerHost {
  return {
    trigger: vi.fn(),
    release: vi.fn(),
    setSwingDivision: vi.fn(),
    setStepNudge: vi.fn(),
    setStepLength: vi.fn(),
    setStepProbability: vi.fn(),
    setStepRatchet: vi.fn(),
    selectPad: vi.fn(),
    selectBank: vi.fn(),
    setChop: vi.fn(),
    assignSlices: vi.fn(),
    setTrim: vi.fn(),
    applyTrim: vi.fn(),
    trimOp: vi.fn(),
    undo: vi.fn(),
    selectLayer: vi.fn(),
    toggleStep: vi.fn(),
    transport: vi.fn(),
    setSwing: vi.fn(),
    setGrid: vi.fn(),
    setPatternLength: vi.fn(),
    selectPattern: vi.fn(),
    loadSample: vi.fn(),
    clearPattern: vi.fn(),
    setChainMode: vi.fn(),
    setBeatsPerBar: vi.fn(),
    setRowMute: vi.fn(),
    setChainRepeats: vi.fn(),
    auditionSlice: vi.fn(),
    placeMarker: vi.fn(),
    clearMarkers: vi.fn(),
    dropFiles: vi.fn(),
    clearPad: vi.fn(),
    setStepVelocity: vi.fn(),
    setRecordQuantize: vi.fn(),
    setChain: vi.fn(),
    library: makeLibrary(),
    fileActions: makeFileActions(),
    perform: makePerformHost(),
    noteRepeat: vi.fn(),
    input: makeInput(),
    ...over,
  };
}

function renderSampler(
  options: {
    state?: Partial<SamplerState>;
    host?: Partial<SamplerHost>;
    initialMode?: Parameters<typeof SamplerPanel>[0]["initialMode"];
    initialProgramPage?: "sound" | "map";
    programMap?: Record<string, string | undefined>;
  } = {},
) {
  const { store, map } = panelHarness(samplerProgramSchema);
  const host = makeHost(options.host);
  const view = render(
    <SamplerPanel
      state={makeState(options.state)}
      host={host}
      program={{ store, map: options.programMap ?? map }}
      initialMode={options.initialMode}
      initialProgramPage={options.initialProgramPage}
      playhead={() => 0.4}
    />,
  );
  return { ...view, host, store };
}

function tab(name: string) {
  // Each tab's accessible name is its number plus its label ("3 Chop").
  return screen.getByRole("tab", { name: new RegExp(`${name}$`) });
}

// jsdom has no PointerEvent, so testing-library's pointerDown drops button and
// clientX. A MouseEvent with the pointerdown type carries them and React's
// listener cannot tell the difference.
const pointer = (type: string, init: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, ...init });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(1288, 320));
});

describe("SamplerPanel workflow", () => {
  it("opens on trim, reaches every workflow tab, and switches modes by digit", () => {
    const { host } = renderSampler({ initialMode: "trim" });

    for (const name of ["Record", "Trim", "Chop", "Program", "Sequence", "Browse", "Perform"]) {
      expect(tab(name)).toBeInTheDocument();
    }
    expect(tab("Trim")).toHaveAttribute("aria-selected", "true");

    fireEvent.click(tab("Sequence"));
    expect(tab("Sequence")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: /Sequence · pattern 1/ })).toBeInTheDocument();

    // Digits pick a workflow while focus is inside the sampler.
    fireEvent.keyDown(tab("Sequence"), { key: "4" });
    expect(tab("Program")).toHaveAttribute("aria-selected", "true");

    // Modifier chords are left for the app.
    fireEvent.keyDown(tab("Program"), { key: "2", ctrlKey: true });
    expect(tab("Program")).toHaveAttribute("aria-selected", "true");

    // A digit that names no mode is ignored.
    fireEvent.keyDown(tab("Program"), { key: "9" });
    expect(tab("Program")).toHaveAttribute("aria-selected", "true");

    fireEvent.click(tab("Chop"));
    expect(screen.getByRole("region", { name: /Chop/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(host.transport).toHaveBeenCalledWith("play");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(host.transport).toHaveBeenCalledWith("stop");
    fireEvent.click(screen.getByRole("button", { name: "Record pattern" }));
    expect(host.transport).toHaveBeenCalledWith("record");
  });

  it("hides modes whose host support is missing and ignores digits in text fields", () => {
    const { host } = renderSampler({
      host: {
        input: undefined,
        perform: undefined,
        library: undefined,
        fileActions: [],
        clearPad: undefined,
        dropFiles: undefined,
      },
      initialMode: "browse",
    });

    expect(screen.queryByRole("tab", { name: "Record" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Perform" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Browse" })).not.toBeInTheDocument();

    // Browse falls back to the sample screen and the file deck.
    expect(screen.getByText("kick.wav")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Pad A01 · L1" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load file…" }));
    expect(host.loadSample).toHaveBeenCalledTimes(1);

    const root = screen.getByRole("heading", { name: "SAMPLER" }).closest(".cs-root")!;
    fireEvent.keyDown(root, { key: "2" });
    expect(tab("Trim")).toHaveAttribute("aria-selected", "true");
  });

  it("ignores workflow digits while a text field has focus", () => {
    renderSampler({ initialMode: "browse" });

    const filter = screen.getByLabelText("Filter samples");
    fireEvent.keyDown(filter, { key: "3" });
    expect(tab("Browse")).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(filter, { key: "3", ctrlKey: true });
    expect(tab("Browse")).toHaveAttribute("aria-selected", "true");
  });

  it("shows the sample header, and EMPTY PAD when there is no sample", () => {
    renderSampler({ initialMode: "trim" });
    expect(screen.getByText("kick.wav")).toBeInTheDocument();
    expect(screen.getByText(/1\.50 s · 48\.0k/)).toBeInTheDocument();
    expect(screen.getByText(/1\.50 s KEPT/)).toBeInTheDocument();

    renderSampler({ initialMode: "trim", state: { sample: undefined } });
    expect(screen.getByText("EMPTY PAD")).toBeInTheDocument();
  });
});

describe("SamplerPanel pads", () => {
  it("triggers, releases, banks, and forces velocity", () => {
    const { host } = renderSampler({ initialMode: "program" });

    const pad = screen.getByRole("button", { name: /^Pad A01/ });
    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 40, clientY: 40 }));
    expect(host.selectPad).toHaveBeenCalledWith(0);
    expect(host.trigger).toHaveBeenCalledWith(0, expect.any(Number));
    fireEvent(pad, pointer("pointerup"));
    expect(host.release).toHaveBeenCalledWith(0);

    // A non-primary button does nothing.
    fireEvent(pad, pointer("pointerdown", { button: 2 }));
    expect(host.trigger).toHaveBeenCalledTimes(1);

    // Full level forces 127.
    fireEvent.click(screen.getByRole("button", { name: "Full level" }));
    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 0, clientY: 0 }));
    expect(host.trigger).toHaveBeenLastCalledWith(0, 1);

    // 16 levels turns the grid into velocities of the selected pad.
    fireEvent.click(screen.getByRole("button", { name: "16 levels" }));
    expect(screen.getByRole("group", { name: "Pads, bank A" })).toBeInTheDocument();
    fireEvent(
      screen.getByRole("button", { name: /Pad A05, velocity/ }),
      pointer("pointerdown", { button: 0, clientX: 10, clientY: 10 }),
    );
    expect(host.trigger).toHaveBeenLastCalledWith(0, 5 / 16);

    fireEvent.click(screen.getByRole("button", { name: "Note repeat" }));
    expect(host.noteRepeat).toHaveBeenCalledWith(true, 4);
    fireEvent.click(screen.getByRole("button", { name: "Rec pads" }));
    expect(host.transport).toHaveBeenCalledWith("record");

    fireEvent.click(screen.getByRole("group", { name: "Pad bank" }).querySelectorAll("button")[1]);
    expect(host.selectBank).toHaveBeenCalledWith(1);
  });

  it("drops audio files on a pad", () => {
    const { host } = renderSampler({ initialMode: "program" });
    const pad = screen.getByRole("button", { name: /^Pad A01/ });
    const file = new File(["x"], "hit.wav", { type: "audio/wav" });

    fireEvent.dragOver(pad, { dataTransfer: { types: ["Files"], dropEffect: "" } });
    fireEvent.dragLeave(pad);
    fireEvent.drop(pad, { dataTransfer: { types: ["Files"], files: [file] } });

    expect(host.selectPad).toHaveBeenCalledWith(0);
    expect(host.dropFiles).toHaveBeenCalledWith(0, [file]);

    // A drag with no files is not a drop target.
    fireEvent.dragOver(pad, { dataTransfer: { types: ["text/plain"], dropEffect: "" } });
    fireEvent.drop(pad, { dataTransfer: { types: ["text/plain"], files: [] } });
    expect(host.dropFiles).toHaveBeenCalledTimes(1);
  });

  it("plays pads from the keyboard, with shift for full velocity", () => {
    const { host } = renderSampler({ initialMode: "program" });
    const pad = screen.getByRole("button", { name: /^Pad A01/ });

    fireEvent.keyDown(pad, { key: " " });
    expect(host.trigger).toHaveBeenCalledWith(0, 0.8);
    fireEvent.keyUp(pad, { key: " " });
    expect(host.release).toHaveBeenCalledWith(0);

    fireEvent.keyDown(pad, { key: "Enter", shiftKey: true });
    expect(host.trigger).toHaveBeenLastCalledWith(0, 1);

    // Auto-repeat and unrelated keys are ignored.
    fireEvent.keyDown(pad, { key: " ", repeat: true });
    fireEvent.keyDown(pad, { key: "a" });
    fireEvent.keyUp(pad, { key: "a" });
  });

  it("works without release or drop support", () => {
    const { host } = renderSampler({
      initialMode: "program",
      host: { release: undefined, dropFiles: undefined, noteRepeat: undefined },
    });

    const pad = screen.getByRole("button", { name: /^Pad A01/ });
    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 5, clientY: 5 }));
    fireEvent(pad, pointer("pointerup"));
    expect(host.trigger).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Note repeat" })).not.toBeInTheDocument();
  });
});

describe("SamplerPanel trim", () => {
  it("edits the window, fades, gain, stretch, and destructive ops", () => {
    const { host } = renderSampler({ initialMode: "trim" });

    const start = screen.getByRole("slider", { name: "Start" });
    fireEvent.keyDown(start, { key: "ArrowRight" });
    expect(host.setTrim).toHaveBeenCalledWith(
      expect.objectContaining({ start: expect.any(Number) }),
    );

    const end = screen.getByRole("slider", { name: "End" });
    fireEvent.keyDown(end, { key: "ArrowLeft", shiftKey: true });
    expect(host.setTrim).toHaveBeenCalledWith(expect.objectContaining({ end: expect.any(Number) }));

    // Double-click resets a control to its default.
    fireEvent.doubleClick(screen.getByRole("slider", { name: "Fade in" }));
    expect(host.setTrim).toHaveBeenCalledWith({ fadeInMs: 0 });

    fireEvent.keyDown(screen.getByRole("slider", { name: "Fade out" }), { key: "ArrowUp" });
    fireEvent.keyDown(screen.getByRole("slider", { name: "Gain" }), { key: "ArrowDown" });
    fireEvent.wheel(screen.getByRole("slider", { name: "Stretch" }), { deltaY: -100 });
    expect(host.setTrim).toHaveBeenCalledWith(
      expect.objectContaining({ stretchRatio: expect.any(Number) }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Normalize" }));
    fireEvent.click(screen.getByRole("button", { name: "Reverse" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove DC" }));
    expect(host.trimOp.mock.calls).toEqual([["normalize"], ["reverse"], ["removeDc"]]);

    fireEvent.click(screen.getByRole("button", { name: "Apply trim" }));
    expect(host.applyTrim).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(host.undo).toHaveBeenCalledTimes(1);
  });

  it("disables undo when the engine has nothing to undo", () => {
    renderSampler({ initialMode: "trim", state: { canUndo: false } });
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  it("keeps start below end and end above start", () => {
    const { host } = renderSampler({
      initialMode: "trim",
      state: {
        trim: { start: 0.4, end: 0.5, fadeInMs: 0, fadeOutMs: 0, gainDb: 0, stretchRatio: 1 },
      },
    });

    fireEvent.keyDown(screen.getByRole("slider", { name: "Start" }), { key: "ArrowRight" });
    const startCall = host.setTrim.mock.calls.at(-1)![0] as Partial<TrimSettings>;
    expect(startCall.start).toBeLessThan(0.5);

    fireEvent.keyDown(screen.getByRole("slider", { name: "End" }), { key: "ArrowLeft" });
    const endCall = host.setTrim.mock.calls.at(-1)![0] as Partial<TrimSettings>;
    expect(endCall.end).toBeGreaterThan(0.4);
  });
});

describe("SamplerPanel chop", () => {
  it("chops by threshold, regions, bpm and manual markers", () => {
    const { host } = renderSampler({ initialMode: "chop" });

    expect(screen.getByText("3 SLICES")).toBeInTheDocument();

    // Threshold.
    fireEvent.keyDown(screen.getByRole("slider", { name: "Threshold" }), { key: "ArrowUp" });
    expect(host.setChop).toHaveBeenCalledWith(
      expect.objectContaining({ threshold: expect.any(Number) }),
    );

    // Regions.
    fireEvent.click(screen.getByRole("button", { name: "Regions" }));
    expect(host.setChop).toHaveBeenCalledWith({ mode: "regions" });

    // BPM: loop tempo plus slice length.
    fireEvent.click(screen.getByRole("button", { name: "BPM" }));
    expect(host.setChop).toHaveBeenCalledWith({ mode: "bpm" });

    // Manual: marker placement, clear, and clicking the waveform.
    fireEvent.click(screen.getByRole("button", { name: "Manual" }));
    expect(host.setChop).toHaveBeenCalledWith({ mode: "manual" });
  });

  it("clears manual markers from the manual deck", () => {
    const { host } = renderSampler({
      initialMode: "chop",
      state: {
        chop: {
          mode: "manual",
          threshold: 0.4,
          regions: 4,
          bpm: 120,
          sliceBeats: 1,
          minLengthMs: 50,
          snapToZero: true,
        },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Clear markers" }));
    expect(host.clearMarkers).toHaveBeenCalledTimes(1);
  });

  it("places a manual marker where the waveform was clicked", () => {
    const { host, container } = renderSampler({
      initialMode: "chop",
      state: {
        chop: {
          mode: "manual",
          threshold: 0.4,
          regions: 4,
          bpm: 120,
          sliceBeats: 1,
          minLengthMs: 50,
          snapToZero: true,
        },
      },
    });

    const crosshair = container.querySelector('[style*="crosshair"]') as HTMLElement;
    fireEvent.click(crosshair, { clientX: 644, clientY: 100 });
    expect(host.placeMarker).toHaveBeenCalledWith(0.5);

    // Out-of-range clicks clamp into the sample.
    fireEvent.click(crosshair, { clientX: -100, clientY: 100 });
    expect(host.placeMarker).toHaveBeenLastCalledWith(0);
    fireEvent.click(crosshair, { clientX: 5000, clientY: 100 });
    expect(host.placeMarker).toHaveBeenLastCalledWith(1);
  });

  it("auditions slices, sends them to pads, and toggles snap", () => {
    const { host } = renderSampler({ initialMode: "chop" });

    fireEvent.click(screen.getByRole("button", { name: "Play slice 2" }));
    expect(host.auditionSlice).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Snap to zero" }));
    expect(host.setChop).toHaveBeenCalledWith({ snapToZero: false });

    fireEvent.click(screen.getByRole("button", { name: "Chop → pads" }));
    expect(host.assignSlices).toHaveBeenCalledWith(0);
  });

  it("disables audition until the slices are on pads", () => {
    renderSampler({ initialMode: "chop", state: { slicesOnPads: false } });

    const slice = screen.getByRole("button", { name: /Slice 1 \(put the slices on pads/ });
    expect(slice).toBeDisabled();
  });

  it("handles an empty slice list and the bpm slice knob", () => {
    const { host } = renderSampler({
      initialMode: "chop",
      state: {
        slices: [],
        slicesOnPads: false,
        chop: {
          mode: "bpm",
          threshold: 0.4,
          regions: 4,
          bpm: 120,
          sliceBeats: 2,
          minLengthMs: 50,
          snapToZero: true,
        },
      },
    });

    expect(screen.getByText("No slices yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chop → pads" })).toBeDisabled();

    fireEvent.keyDown(screen.getByRole("slider", { name: "Slice" }), { key: "ArrowRight" });
    expect(host.setChop).toHaveBeenCalledWith({ sliceBeats: expect.any(Number) });

    // Min length is a normal knob.
    fireEvent.keyDown(screen.getByRole("slider", { name: "Min length" }), { key: "ArrowUp" });
    expect(host.setChop).toHaveBeenCalledWith({ minLengthMs: expect.any(Number) });
  });

  it("has no manual mode when the host cannot place markers", () => {
    renderSampler({ initialMode: "chop", host: { placeMarker: undefined } });
    expect(screen.queryByRole("button", { name: "Manual" })).not.toBeInTheDocument();
  });
});

describe("SamplerPanel program", () => {
  it("renders the sound page and switches to mapping", () => {
    const { host } = renderSampler({ initialMode: "program" });

    expect(screen.getByText("Trigger")).toBeInTheDocument();
    expect(screen.getByText("LFO shape")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mapping" }));
    expect(screen.getByText("Layer L1")).toBeInTheDocument();
    expect(screen.getByText("Loop L1")).toBeInTheDocument();
    expect(screen.getByText("Pad A01")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sound" }));
    expect(screen.getByText("Trigger")).toBeInTheDocument();

    // Layer tabs select the layer.
    fireEvent.click(screen.getByRole("button", { name: /Layer 2, velocity/ }));
    expect(host.selectLayer).toHaveBeenCalledWith(1);

    // The map page can clear the pad.
    fireEvent.click(screen.getByRole("button", { name: "Mapping" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear pad" }));
    expect(host.clearPad).toHaveBeenCalledWith(0);
  });

  it("warns about a velocity overlap with a lower layer", () => {
    renderSampler({
      initialMode: "program",
      initialProgramPage: "map",
      state: { layer: 1 },
    });

    expect(screen.getByText(/Overlaps L1 \(1–60\): L1 wins there/)).toBeInTheDocument();
  });

  it("reports no overlap and skips empty layers", () => {
    renderSampler({
      initialMode: "program",
      initialProgramPage: "map",
      state: {
        layer: 2,
        layers: [
          { hasSample: true, name: "a", velStart: 1, velEnd: 60 },
          { hasSample: true, name: "b", velStart: 61, velEnd: 100 },
          { hasSample: true, name: "c", velStart: 101, velEnd: 127 },
        ],
      },
    });

    expect(screen.getByText("No overlap with lower layers")).toBeInTheDocument();
  });

  it("hides the mapping page when the host maps no mapping keys", () => {
    const soundOnly = {
      volume: "volume",
      pan: "pan",
      tuneCoarse: "tuneCoarse",
      tuneFine: "tuneFine",
      triggerMode: "triggerMode",
      filterShape: "filterShape",
      filterCutoff: "filterCutoff",
      filterResonance: "filterResonance",
      filterEnvAmount: "filterEnvAmount",
    };
    renderSampler({ initialMode: "program", programMap: soundOnly, host: { clearPad: undefined } });

    expect(screen.queryByRole("button", { name: "Mapping" })).not.toBeInTheDocument();
    expect(screen.queryByText("Layer L1")).not.toBeInTheDocument();
  });

  it("shows the pad row from clearPad alone, and loop controls only when mapped", () => {
    const withClearPad = renderSampler({
      initialMode: "program",
      initialProgramPage: "map",
      state: { layer: 0 },
    });
    expect(withClearPad.getByRole("button", { name: "Clear pad" })).toBeInTheDocument();
    withClearPad.unmount();

    const loopOnly = {
      layerVolume: "layerVolume",
      loop: "loop",
      loopStart: "loopStart",
      loopEnd: "loopEnd",
    };
    renderSampler({
      initialMode: "program",
      initialProgramPage: "map",
      programMap: loopOnly,
      host: { clearPad: undefined },
    });
    expect(screen.getByText("Loop L1")).toBeInTheDocument();
    expect(screen.queryByText("Pad A01")).not.toBeInTheDocument();
  });
});

describe("SamplerPanel sequence", () => {
  it("selects patterns, sets swing, velocity, grid, length, time signature and quantize", () => {
    const { host } = renderSampler({ initialMode: "sequence" });

    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(host.selectPattern).toHaveBeenCalledWith(1);

    fireEvent.keyDown(screen.getByRole("slider", { name: "Swing" }), { key: "ArrowUp" });
    expect(host.setSwing).toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole("slider", { name: "Step vel" }), { key: "ArrowUp" });
    expect(host.setStepVelocity).toHaveBeenCalledWith(expect.any(Number));

    const timeCorrect = screen.getByRole("group", { name: "Time correct" });
    fireEvent.click(timeCorrect.querySelectorAll("button")[1]);
    expect(host.setGrid).toHaveBeenCalledWith(3);

    const length = screen.getByRole("group", { name: "Pattern length" });
    fireEvent.click(length.querySelectorAll("button")[1]);
    expect(host.setPatternLength).toHaveBeenCalled();

    const swingGrid = screen.getByRole("group", { name: "Swing grid" });
    fireEvent.click(swingGrid.querySelectorAll("button")[0]);
    expect(host.setSwingDivision).toHaveBeenCalledWith(8);

    const sig = screen.getByRole("group", { name: "Time signature" });
    fireEvent.click(sig.querySelectorAll("button")[2]);
    expect(host.setBeatsPerBar).toHaveBeenCalledWith(5);

    const quantize = screen.getByRole("group", { name: "Record quantize" });
    fireEvent.click(quantize.querySelectorAll("button")[2]);
    expect(host.setRecordQuantize).toHaveBeenCalledWith(2);
  });

  it("toggles steps and picks one for editing from the grid", () => {
    const { host } = renderSampler({ initialMode: "sequence" });

    const grid = screen.getByRole("grid", { name: /Pattern 1/ });
    expect(grid).toBeInTheDocument();

    // A plain click toggles the step.
    fireEvent.click(screen.getByRole("gridcell", { name: "A01 step 2" }));
    expect(host.toggleStep).toHaveBeenCalledWith(0, 1);

    // A shift-click on a live step selects it instead.
    fireEvent.click(screen.getByRole("gridcell", { name: /A01 step 1, velocity/ }), {
      shiftKey: true,
    });
    expect(screen.getByText("STEP A01 · 1")).toBeInTheDocument();

    // Right-click selects too, and empty steps cannot be picked.
    fireEvent.contextMenu(screen.getByRole("gridcell", { name: "A01 step 3" }));
    fireEvent.contextMenu(screen.getByRole("gridcell", { name: /A01 step 1, velocity/ }));
    expect(screen.getByText("STEP A01 · 1")).toBeInTheDocument();
  });

  it("edits the picked step's timing, gate, chance and ratchet", () => {
    const { host } = renderSampler({ initialMode: "sequence" });

    fireEvent.contextMenu(screen.getByRole("gridcell", { name: /A01 step 1, velocity/ }));

    fireEvent.keyDown(screen.getByRole("slider", { name: "Shift timing" }), { key: "ArrowRight" });
    expect(host.setStepNudge).toHaveBeenCalledWith(0, 0, expect.any(Number));

    fireEvent.keyDown(screen.getByRole("slider", { name: "Gate length" }), { key: "ArrowUp" });
    expect(host.setStepLength).toHaveBeenCalledWith(0, 0, expect.any(Number));

    fireEvent.keyDown(screen.getByRole("slider", { name: "Chance" }), { key: "ArrowDown" });
    expect(host.setStepProbability).toHaveBeenCalledWith(0, 0, expect.any(Number));

    const ratchet = screen.getByRole("group", { name: "Ratchet" });
    fireEvent.click(ratchet.querySelectorAll("button")[3]);
    expect(host.setStepRatchet).toHaveBeenCalledWith(0, 0, 4);
  });

  it("changes the pad-row page and selects pads from the grid", () => {
    const { host } = renderSampler({ initialMode: "sequence" });

    fireEvent.click(screen.getByRole("button", { name: /A09–16/ }));
    expect(screen.getByRole("grid", { name: /pads A09–16/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /A01–08/ }));
    fireEvent.click(screen.getByRole("button", { name: "A01 PAD 1" }));
    expect(host.selectPad).toHaveBeenCalledWith(0);
  });

  it("builds and clears a chain, steps its repeats, mutes rows and clears the pattern", () => {
    const { host } = renderSampler({ initialMode: "sequence" });

    fireEvent.click(screen.getByRole("button", { name: "+ Pattern 1" }));
    expect(host.setChain).toHaveBeenCalledWith([0, 0]);

    fireEvent.click(screen.getByRole("button", { name: "Last ×1" }));
    expect(host.setChainRepeats).toHaveBeenCalledWith([2]);

    fireEvent.click(screen.getByRole("button", { name: "Clear chain" }));
    expect(host.setChain).toHaveBeenCalledWith([]);

    fireEvent.click(screen.getByRole("button", { name: "Chain mode" }));
    expect(host.setChainMode).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole("button", { name: "Mute A01" }));
    expect(host.setRowMute).toHaveBeenCalledWith(0, true);

    fireEvent.click(screen.getByRole("button", { name: "Clear pattern" }));
    expect(host.clearPattern).toHaveBeenCalledTimes(1);
  });

  it("renders a long chain and cycles the last repeat 1 → 2 → 4 → 8 → 1", () => {
    const chain = Array.from({ length: 64 }, (_, i) => i % 2);
    const { host, rerender } = renderSampler({
      initialMode: "sequence",
      state: { chain, chainRepeats: chain.map(() => 1) },
    });

    expect(screen.getByRole("button", { name: "+ Pattern 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Last ×1" })).toBeInTheDocument();

    // The host owns the repeats, so each starting count is its own render.
    for (const [start, next] of [
      [1, 2],
      [2, 4],
      [4, 8],
      [8, 1],
    ] as const) {
      rerender(
        <SamplerPanel
          state={makeState({ chain, chainRepeats: chain.map(() => start) })}
          host={host}
          program={panelHarness(samplerProgramSchema)}
          initialMode="sequence"
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: `Last ×${start}` }));
      expect(host.setChainRepeats).toHaveBeenLastCalledWith([
        ...chain.slice(0, -1).map(() => start),
        next,
      ]);
    }

    // A muted selected row reads M in the grid.
    rerender(
      <SamplerPanel
        state={makeState({ rowMutes: [0] })}
        host={host}
        program={panelHarness(samplerProgramSchema)}
        initialMode="sequence"
      />,
    );
    expect(
      screen.getByRole("gridcell", { name: /A01 step 1, velocity.*row muted/ }),
    ).toBeInTheDocument();
  });

  it("hides the optional sequence controls when the host lacks them", () => {
    renderSampler({
      initialMode: "sequence",
      host: {
        setSwingDivision: undefined,
        setBeatsPerBar: undefined,
        setRecordQuantize: undefined,
        setStepNudge: undefined,
        setStepLength: undefined,
        setStepProbability: undefined,
        setStepRatchet: undefined,
        setChain: undefined,
        setRowMute: undefined,
        setStepVelocity: undefined,
      },
    });

    expect(screen.queryByRole("group", { name: "Swing grid" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Time signature" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Record quantize" })).not.toBeInTheDocument();
    expect(screen.queryByText("RIGHT-CLICK A STEP TO EDIT")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pattern 1$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mute A01" })).not.toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Step vel" })).not.toBeInTheDocument();
  });

  it("shows an empty chain and the empty pick hint", () => {
    renderSampler({ initialMode: "sequence", state: { chain: [], chainRepeats: [] } });

    expect(screen.getByText("Chain empty")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear chain" })).toBeDisabled();
    expect(screen.getByText("RIGHT-CLICK A STEP TO EDIT")).toBeInTheDocument();
  });
});

describe("SamplerPanel record", () => {
  it("records from the input: source, threshold, monitor, arm and stop", () => {
    const { host } = renderSampler({ initialMode: "record" });
    const inp = host.input!;

    expect(screen.getByText("READY")).toBeInTheDocument();
    expect(screen.getByText(/STARTS ABOVE -30 dB/)).toBeInTheDocument();
    expect(screen.getByText(/INTO A01 · L1/)).toBeInTheDocument();
    expect(screen.getByText(/MAX 30 s/)).toBeInTheDocument();
    expect(screen.getByText(/AUDIO INPUT OFF · RESAMPLE ONLY/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resample" }));
    expect(inp.setSource).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Enable audio input" }));
    expect(inp.enable).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(screen.getByRole("slider", { name: "Threshold" }), { key: "ArrowDown" });
    expect(inp.setThreshold).toHaveBeenCalledWith(expect.any(Number));

    fireEvent.click(screen.getAllByRole("button", { name: "Monitor" })[0]);
    expect(inp.setMonitor).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: /Arm/ }));
    expect(inp.arm).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "■ Stop" }));
    expect(inp.stop).toHaveBeenCalledTimes(1);
  });

  it("shows armed and recording states, and disables monitor on resample", () => {
    const first = renderSampler({
      initialMode: "record",
      host: {
        input: { ...makeInput(), armed: true, enabled: true, threshold: 0 },
      },
    });
    expect(screen.getByText("ARMED · WAITING")).toBeInTheDocument();
    expect(screen.getByText(/STARTS ON ARM/)).toBeInTheDocument();
    expect(screen.queryByText(/AUDIO INPUT OFF/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Armed/ })).toBeInTheDocument();
    first.unmount();

    renderSampler({
      initialMode: "record",
      host: {
        input: { ...makeInput(), recording: true, source: 1, seconds: 12.5 },
      },
    });
    expect(screen.getByText(/● REC 12\.5 s/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Monitor" })[0]).toBeDisabled();
  });

  it("falls back to the selected pad when the take has no target", () => {
    renderSampler({
      initialMode: "record",
      host: { input: { ...makeInput(), target: undefined, maxSeconds: undefined } },
    });
    expect(screen.getByText(/Records into the selected pad/)).toBeInTheDocument();
  });
});

describe("SamplerPanel browse", () => {
  it("lists samples, filters them, loads one, and manages folders", () => {
    const { host } = renderSampler({ initialMode: "browse" });
    const lib = host.library!;

    expect(screen.getByRole("list", { name: "Samples" })).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("C:/Samples/Kicks/deep.wav"));
    expect(lib.load).toHaveBeenCalledWith("C:/Samples/Kicks/deep.wav");

    fireEvent.change(screen.getByLabelText("Filter samples"), { target: { value: "CRACK" } });
    expect(screen.getByTitle("C:/Samples/Snares/crack.wav")).toBeInTheDocument();
    expect(screen.queryByTitle("C:/Samples/Kicks/deep.wav")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter samples"), { target: { value: "zzz" } });
    expect(screen.getByText("NO MATCHES")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter samples"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /Remove folder Kicks/ }));
    expect(lib.removeFolder).toHaveBeenCalledWith(0);

    fireEvent.click(screen.getByRole("button", { name: "+ Folder" }));
    expect(lib.addFolder).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Rescan" }));
    expect(lib.refresh).toHaveBeenCalledTimes(1);
  });

  it("says when there are no folders or no files", () => {
    renderSampler({
      initialMode: "browse",
      host: { library: makeLibrary({ folders: [], files: [] }) },
    });
    expect(screen.getByText(/NO FOLDERS · ADD ONE/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove folder/ })).not.toBeInTheDocument();

    renderSampler({
      initialMode: "browse",
      host: { library: makeLibrary({ files: [] }) },
    });
    expect(screen.getByText("NO AUDIO FILES IN THESE FOLDERS")).toBeInTheDocument();
  });

  it("shows file action groups and the drop hint", () => {
    renderSampler({ initialMode: "browse" });

    expect(screen.getByRole("group", { name: "Kit" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save kit" }));
    expect(screen.getByText("DROP AUDIO ON A PAD")).toBeInTheDocument();
  });
});

describe("SamplerPanel perform", () => {
  it("toggles perform and picks every mode", () => {
    const { host } = renderSampler({ initialMode: "perform" });
    const perform = host.perform!;

    expect(screen.getByText("PAD PERFORM ON")).toBeInTheDocument();
    expect(screen.getByText(/DUSTY/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Perform on" }));
    expect(perform.set).toHaveBeenCalledWith({ on: false });

    for (const label of ["Chromatic", "Scale notes", "Chords", "Chr. chords"]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(perform.set).toHaveBeenCalledWith({ mode: expect.any(Number) });
    }
  });

  it("steps progressions and imports, exports or reads one from MIDI", () => {
    const { host } = renderSampler({ initialMode: "perform" });
    const perform = host.perform!;

    fireEvent.click(screen.getByRole("button", { name: "Next progression" }));
    expect(perform.selectProgression).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Previous progression" }));
    expect(perform.selectProgression).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    fireEvent.click(screen.getByRole("button", { name: "From MIDI" }));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(perform.importProgression).toHaveBeenCalledTimes(1);
    expect(perform.progressionFromMidi).toHaveBeenCalledTimes(1);
    expect(perform.exportProgression).toHaveBeenCalledTimes(1);
  });

  it("covers the no-progression and single-progression states", () => {
    renderSampler({
      initialMode: "perform",
      host: {
        perform: {
          ...makePerformHost(),
          progressions: [],
          progressionIndex: 0,
          importProgression: undefined,
          progressionFromMidi: undefined,
          exportProgression: undefined,
        },
      },
    });

    expect(screen.getByText("No progressions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next progression" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous progression" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
  });

  it("edits octave, scale, base, constrain and bank behaviour", () => {
    const { host } = renderSampler({
      initialMode: "perform",
      host: { perform: makePerformHost({ mode: 1 }) },
    });
    const perform = host.perform!;

    fireEvent.click(screen.getByRole("button", { name: "+2" }));
    expect(perform.set).toHaveBeenCalledWith({ octave: 2 });

    fireEvent.keyDown(screen.getByRole("slider", { name: "Scale" }), { key: "ArrowRight" });
    expect(perform.set).toHaveBeenCalledWith({ scale: expect.any(String) });

    fireEvent.keyDown(screen.getByRole("slider", { name: "Base" }), { key: "ArrowLeft" });
    expect(perform.set).toHaveBeenCalledWith({ basePc: expect.any(Number) });

    fireEvent.click(screen.getByRole("button", { name: "In scale" }));
    expect(perform.set).toHaveBeenCalledWith({ constrain: false });

    const banks = screen.getByRole("group", { name: "Bank behaviour" });
    fireEvent.click(banks.querySelectorAll("button")[0]);
    expect(perform.set).toHaveBeenCalledWith({ bankBehaviour: 0 });

    fireEvent.keyDown(screen.getByRole("slider", { name: "Velocity" }), { key: "ArrowUp" });
    expect(perform.set).toHaveBeenCalledWith({ velocity: expect.any(Number) });

    fireEvent.click(screen.getByRole("button", { name: "Save as default" }));
    expect(perform.save).toHaveBeenCalledTimes(1);
  });

  it("shows chord size in chords mode and quality in chromatic-chords mode", () => {
    const { host } = renderSampler({
      initialMode: "perform",
      host: { perform: makePerformHost({ mode: 2, chordType: 1 }) },
    });
    const perform = host.perform!;

    const chordSize = screen.getByRole("group", { name: "Chord size" });
    fireEvent.click(chordSize.querySelectorAll("button")[2]);
    expect(perform.set).toHaveBeenCalledWith({ chordType: 2 });

    // Re-render in chromatic-chords mode: the quality knob appears.
    const view = render(
      <SamplerPanel
        state={makeState()}
        host={{ ...host, perform: makePerformHost({ mode: 3 }) }}
        program={panelHarness(samplerProgramSchema)}
        initialMode="perform"
      />,
    );
    fireEvent.keyDown(view.getByRole("slider", { name: "Quality" }), { key: "ArrowRight" });
    expect(view.getByText("PADS PLAY CHR. CHORDS")).toBeInTheDocument();
  });

  it("follows the song key and scale when none is chosen", () => {
    renderSampler({
      initialMode: "perform",
      host: { perform: makePerformHost({ mode: 0, scale: "", basePc: -1, on: false }) },
    });

    expect(screen.getByText("PAD PERFORM OFF")).toBeInTheDocument();
    expect(screen.getByText(/Song key · Song scale · Oct \+1 · In scale/)).toBeInTheDocument();
  });

  it("describes a progression with no chords and a chromatic chord", () => {
    renderSampler({
      initialMode: "perform",
      host: {
        perform: {
          ...makePerformHost({ mode: 4 }),
          progressions: [{ name: "Empty", chords: [] }],
        },
      },
    });
    expect(screen.getByText("No chords")).toBeInTheDocument();

    renderSampler({
      initialMode: "perform",
      host: {
        perform: {
          ...makePerformHost({ mode: 3 }),
          chromaticChords: ["Maj7"],
        },
      },
    });
    expect(screen.getByText(/Maj7/)).toBeInTheDocument();
  });
});

describe("SamplerPanel minimal state", () => {
  it("renders without a kit name, file seconds or live grid", () => {
    renderSampler({
      initialMode: "sequence",
      state: {
        kitName: undefined,
        sample: { name: "hit.wav" },
        grid: 0,
        playing: true,
        step: 0,
        patternLength: 7,
        patternCount: 1,
        chain: [],
        chainRepeats: [],
        rowMutes: [],
        selected: 9,
      },
    });

    // One-bar grid, a single pattern and the playing step are all honest.
    expect(screen.getByRole("grid", { name: /pads A09–16/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1" })).toBeInTheDocument();
    expect(screen.queryByText("TEST KIT")).not.toBeInTheDocument();
    expect(screen.getByText("7 STEPS · 120.0 BPM")).toBeInTheDocument();
  });

  it("shows a sample with no length inside the header", () => {
    renderSampler({
      initialMode: "trim",
      state: { sample: { name: "hit.wav" } },
    });
    expect(screen.getByText("hit.wav")).toBeInTheDocument();
    expect(screen.getByText(/1\.00 s KEPT/)).toBeInTheDocument();
  });
});

describe("SamplerPanel chop variants", () => {
  it("renders bpm slicing with a known tempo and no sample", () => {
    const chop = (over: Partial<ChopSettings>): ChopSettings => ({
      mode: "bpm",
      threshold: 0.4,
      regions: 4,
      bpm: 120,
      sliceBeats: 1,
      minLengthMs: 50,
      snapToZero: false,
      ...over,
    });

    const first = renderSampler({
      initialMode: "chop",
      state: { chop: chop({ mode: "bpm" }), selected: 120 },
    });
    expect(first.getByText(/H09…H11/)).toBeInTheDocument();
    first.unmount();

    renderSampler({
      initialMode: "chop",
      state: { chop: chop({ mode: "bpm" }), sample: undefined, slices: [], selected: 120 },
    });
    expect(screen.getByText("No slices yet")).toBeInTheDocument();
  });
});
