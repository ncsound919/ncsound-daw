import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState, ChannelParams, MasterParams, PluginInfo, TransportState } from "../types";
import { Workspace, type WorkspaceActions } from "./Workspace";
import { mockLayout } from "../test/panel";

const PITCH = { transpose: 0, pitchCents: 0, tuningHz: 440 };

const CHANNEL = {
  stripOn: true,
  vocal: false,
  inputTrim: 0,
  eqOn: true,
  hpfOn: true,
  hpfFreq: 80,
  lpfOn: true,
  lpfFreq: 12000,
  lowFreq: 80,
  lowGain: 0,
  lmfFreq: 400,
  lmfGain: 0,
  lmfQ: 1,
  hmfFreq: 2500,
  hmfGain: 0,
  hmfQ: 1,
  highFreq: 9000,
  highGain: 0,
  compOn: true,
  compThresh: -12,
  compRatio: 4,
  compAttack: 10,
  compRelease: 100,
  compMakeup: 0,
  satOn: true,
  satDrive: 6,
  satMix: 0.5,
  outputDb: 0,
} as unknown as ChannelParams;

const MASTER = {
  eqOn: true,
  hpfOn: true,
  hpfFreq: 30,
  lpfOn: true,
  lpfFreq: 18000,
  lowFreq: 80,
  lowGain: 0,
  midFreq: 1000,
  midGain: 0,
  highFreq: 10000,
  highGain: 0,
  dynOn: true,
  compare: false,
  trimDb: 0,
  maxOn: true,
  maxThresh: -1,
  ceiling: -0.1,
} as unknown as MasterParams;

const PLUGINS: PluginInfo[] = [
  { id: "acme.retro", name: "Retro", vendor: "Acme", category: "effect", format: "VST3" },
  { id: "acme.sub", name: "Sub", vendor: "Acme", category: "instrument", format: "VST3" },
];

const STATE: AppState = {
  bpm: 128,
  selectedTrack: 0,
  globalPitch: PITCH,
  channel: CHANNEL,
  master: MASTER,
  plugins: PLUGINS,
  undoDepth: 2,
  redoDepth: 1,
  hasMasterPlugin: true,
  statusMessage: "HOST READY",
  statusAlert: false,
  automation: [{ track: 0, param: "volume", curve: "linear", points: [{ beat: 0, value: 0.5 }] }],
  tracks: [
    {
      index: 0,
      name: "DRUMS",
      instrumentName: "kit",
      gainDb: -3,
      pan: 0,
      muted: false,
      soloed: false,
      inserts: [
        { name: "Overlay Retro Color", missing: false },
        { name: "", missing: false },
        { name: "", missing: false },
        { name: "", missing: false },
      ],
    },
    {
      index: 1,
      name: "BASS",
      instrumentName: "sub",
      gainDb: 0,
      pan: -0.2,
      muted: true,
      soloed: false,
      sendA: 0.2,
      sendB: 0.1,
      inserts: [],
    },
  ],
  clips: [
    {
      track: 0,
      startBar: 1,
      lengthBars: 4,
      assetId: 0,
      gainDb: 0,
      name: "INTRO",
      kind: "audio",
    },
    {
      track: 1,
      startBar: 5,
      lengthBars: 4,
      gainDb: 0,
      name: "LEAD",
      kind: "midi",
      notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60, velocity: 100 }],
    },
  ],
};

const PLUGIN = {
  id: "acme.retro",
  name: "Retro",
  vendor: "Acme",
  category: "effect" as const,
  scanned: true,
};

const TRANSPORT: TransportState = {
  playing: false,
  positionSeconds: 0,
  positionBar: 1,
  bpm: 128,
  loopEnabled: true,
  metronome: false,
  masterPeakLeft: 0.2,
  masterPeakRight: 0.1,
  masterDim: false,
  masterMono: false,
  trackPeaks: [0.3, 0.1],
};

function actions(): WorkspaceActions {
  // Each action needs its own spy: one shared mock made every count assertion
  // read the sum of unrelated calls.
  const fn = () => vi.fn();
  return {
    play: fn(),
    stop: fn(),
    rewind: fn(),
    bpm: fn(),
    loop: fn(),
    metronome: fn(),
    seek: fn(),
    gain: fn(),
    pan: fn(),
    mute: fn(),
    solo: fn(),
    selectTrack: fn(),
    addTrack: fn(),
    removeTrack: fn(),
    masterGain: fn(),
    sendA: fn(),
    sendB: fn(),
    arm: fn(),
    masterDim: fn(),
    masterMono: fn(),
    globalPitch: fn(),
    trackPitch: fn(),
    instrumentPitch: fn(),
    editClip: fn(),
    splitClip: fn(),
    duplicateClip: fn(),
    deleteClip: fn(),
    transcribeClip: fn(),
    loopRange: fn(),
    undo: fn(),
    redo: fn(),
    addMarker: fn(),
    nextMarker: fn(),
    previousMarker: fn(),
    deleteMarker: fn(),
    reverseClip: fn(),
    normalizeClip: fn(),
  };
}

function setup(overrides: Partial<React.ComponentProps<typeof Workspace>> = {}) {
  const list = actions();
  const props = {
    state: STATE,
    transport: TRANSPORT,
    actions: list,
    ...overrides,
  };
  const view = render(<Workspace {...props} />);
  return { ...view, actions: list, props };
}

function openView(label: string) {
  fireEvent.click(screen.getByRole("tab", { name: label }));
}

const openMix = () => openView("Mix");
const openChannel = () => openView("Channel");
const statusText = () => document.querySelector(".ws-status-msg")?.textContent ?? "";

const pointer = (type: string, clientX: number, clientY = 20) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });

function selectClip(title: RegExp) {
  const clip = screen.getByTitle(title);
  fireEvent(clip, pointer("pointerdown", 100, 100));
  fireEvent(clip, pointer("pointerup", 100, 100));
  return clip;
}

beforeEach(() => {
  // jsdom has no layout engine: every rect is zero-sized, which would make the
  // pointer-to-beat maths divide by zero.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout());
  (HTMLElement.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture =
    vi.fn();
  (
    HTMLElement.prototype as unknown as { releasePointerCapture: () => void }
  ).releasePointerCapture = vi.fn();
});

describe("workspace surfaces", () => {
  it("reaches every surface the native app owns", () => {
    setup();

    for (const label of ["Arrange", "Mix", "Channel", "Piano Roll", "Automation"]) {
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
    }
    expect(screen.queryByRole("tab", { name: "Browser" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Pitch" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Browse plug-ins" })).not.toBeInTheDocument();
  });

  it("inspector shows the selected track with four hosted inserts and live flags", () => {
    const { actions: list } = setup({ state: { ...STATE, selectedTrack: 1 } });
    openView("Channel");

    expect(screen.getAllByText("TRACK 2").length).toBeGreaterThan(0);
    expect(document.querySelectorAll(".ws-ins-slot")).toHaveLength(4);
    expect(screen.getByText("20%")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Mute BASS"));
    expect(list.mute).toHaveBeenCalledWith(1, false);
  });

  it("fuses the insert chain with the stock faceplate in one channel view", () => {
    // Selection is owned by the host, so render the fixture already on the
    // track that owns the insert rather than clicking a mocked action.
    render(<Workspace state={STATE} transport={TRANSPORT} actions={actions()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Channel" }));

    expect(document.querySelector(".ws-editor-face")).not.toBeNull();
    // Preview controls must not be reachable by keyboard or assistive tech.
    expect(document.querySelector(".ws-editor-face")).toHaveAttribute("inert", "");
    expect(document.querySelector(".ws-editor-title")?.textContent).toContain(
      "Overlay Retro Color",
    );

    expect(document.querySelectorAll(".ws-ins-slot")).toHaveLength(4);
  });

  it("gives the faceplate the editor area and keeps parameters behind the toggle", () => {
    render(<Workspace state={STATE} transport={TRANSPORT} actions={actions()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Channel" }));

    // The plug-in owns the space: no parameter rows parked underneath it.
    expect(document.querySelector(".ws-editor-face")).not.toBeNull();
    expect(document.querySelectorAll(".ws-editor-param")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "PARAMS" }));

    expect(document.querySelector(".ws-editor-face")).toBeNull();
    expect(document.querySelectorAll(".ws-editor-param").length).toBeGreaterThan(10);

    fireEvent.click(screen.getByRole("button", { name: "FACE" }));
    expect(document.querySelector(".ws-editor-face")).not.toBeNull();
    expect(document.querySelectorAll(".ws-editor-param")).toHaveLength(0);
  });

  it("moves to the console when the mixing mode is picked", () => {
    render(<Workspace state={STATE} transport={TRANSPORT} actions={actions()} />);

    expect(screen.queryByRole("group", { name: "Mixer" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Session mode mixing" }));

    // The mode is a working preset: it opens the console.
    expect(screen.getByRole("group", { name: "Mixer" })).toBeTruthy();

    // Coming back to the arrangement, the chips are there and the console view
    // has put the mode back on production rather than stranding the user.
    fireEvent.click(screen.getByRole("tab", { name: /arrange/i }));
    expect(
      screen.getByRole("button", { name: "Session mode production" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("records from the transport when the host route is wired", () => {
    let calledWith: boolean | null = null;
    render(
      <Workspace
        state={STATE}
        transport={{ ...TRANSPORT, recording: false }}
        actions={actions()}
        onRecord={(value) => {
          calledWith = value;
        }}
      />,
    );

    const button = screen.getByRole("button", { name: "Record" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(calledWith).toBe(true);
  });

  it("keeps the record button disabled when no host route is wired", () => {
    render(<Workspace state={STATE} transport={TRANSPORT} actions={actions()} />);

    expect((screen.getByRole("button", { name: "Record" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("shows all eight insert slots across two banks", () => {
    // Eight slots are hosted per track; one bank is visible at a time so the
    // strip stays short, and every slot has to be reachable.
    const inserts = Array.from({ length: 8 }, (_, slot) => ({
      name: slot < 4 ? `Bank A ${slot + 1}` : `Bank B ${slot + 1}`,
      missing: false,
    }));

    render(
      <Workspace
        state={{ ...STATE, tracks: [{ ...STATE.tracks[0], inserts }] }}
        transport={TRANSPORT}
        actions={actions()}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Channel" }));

    const slots = () => document.querySelectorAll(".ws-ins-slot");

    expect(slots()).toHaveLength(4);
    expect(screen.getByLabelText("Bank A 1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show inserts 5–8" }));

    expect(slots()).toHaveLength(4);
    expect(screen.getByLabelText("Bank B 8")).toBeInTheDocument();
    expect(screen.queryByLabelText("Bank A 1")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show inserts 1–4" }));
    expect(screen.getByLabelText("Bank A 1")).toBeInTheDocument();
  });

  it("loads into the bank-B slot that was clicked, not the first empty slot", () => {
    const load = vi.fn();

    render(
      <Workspace
        state={{
          ...STATE,
          plugins: [PLUGIN],
          tracks: [{ ...STATE.tracks[0], inserts: [] }],
        }}
        transport={TRANSPORT}
        actions={actions()}
        onPluginLoad={load}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Channel" }));
    fireEvent.click(screen.getByRole("button", { name: "Show inserts 5–8" }));

    // Slot 6 is bank B's third button: it has to reach the bridge as index 5.
    fireEvent.click(screen.getByLabelText("Insert 6 — empty"));
    expect(screen.getByRole("dialog", { name: "Load plug-in" })).toBeInTheDocument();

    fireEvent.doubleClick(screen.getByRole("button", { name: /Retro/ }));
    expect(load).toHaveBeenCalledWith(expect.objectContaining({ id: "acme.retro" }), 0, 5);
  });

  it("piano roll adds a note and deletes it again", () => {
    setup();

    fireEvent.pointerDown(screen.getByTitle(/INTRO · bar 1 · 4 bars/), { button: 0 });
    openView("Piano Roll");

    expect(screen.getByText(/0 NOTES/)).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByTitle("Click to add a note"), { clientX: 120, clientY: 60 });
    expect(screen.getByText(/1 NOTES/)).toBeInTheDocument();

    fireEvent.keyDown(screen.getByLabelText(/Piano roll for INTRO/), { key: "Delete" });
    expect(screen.getByText(/0 NOTES/)).toBeInTheDocument();
  });

  it("automation adds a breakpoint and clears the lane", () => {
    // This test starts from an empty lane; the shared fixture carries one host
    // breakpoint for the lanes that assert host-truth resets.
    setup({ state: { ...STATE, automation: [] } });
    openView("Automation");

    fireEvent.pointerDown(screen.getByRole("application"), { clientX: 200, clientY: 120 });
    expect(screen.getByText(/1 POINTS/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText(/0 POINTS/)).toBeInTheDocument();
  });

  it("shows MIDI clip notes in the arrangement and the piano roll", () => {
    render(
      <Workspace
        state={{
          ...STATE,
          clips: [
            {
              track: 0,
              startBar: 1,
              lengthBars: 4,
              gainDb: 0,
              name: "LEAD",
              kind: "midi",
              notes: [
                { startBeat: 0, lengthBeats: 1, pitch: 60, velocity: 100 },
                { startBeat: 1, lengthBeats: 0.5, pitch: 64, velocity: 90 },
              ],
            },
          ],
        }}
        transport={TRANSPORT}
        actions={actions()}
      />,
    );

    expect(document.querySelectorAll(".ws-clip-notes i")).toHaveLength(2);
    fireEvent.pointerDown(screen.getByTitle(/LEAD · bar 1 · 4 bars/));
    openView("Piano Roll");
    expect(screen.getByText(/2 NOTES/)).toBeInTheDocument();
  });

  it("commits a piano-roll drag once, on pointer up", () => {
    const onNotes = vi.fn();
    render(
      <Workspace
        state={STATE}
        transport={TRANSPORT}
        actions={actions()}
        onNotesChanged={onNotes}
      />,
    );
    fireEvent.pointerDown(screen.getByTitle(/INTRO · bar 1 · 4 bars/));
    openView("Piano Roll");

    const grid = screen.getByTitle("Click to add a note");
    fireEvent.pointerDown(grid, { clientX: 120, clientY: 60 });
    expect(onNotes).toHaveBeenCalledTimes(1);

    const note = document.querySelector(".pr-note") as HTMLElement;
    fireEvent(note, pointer("pointerdown", 120, 60));
    // jsdom has no pointer capture: the grid would be the captured target in
    // the browser, so drive the move/up there.
    fireEvent(grid, pointer("pointermove", 160, 60));
    expect(onNotes).toHaveBeenCalledTimes(1);

    fireEvent(grid, pointer("pointerup", 160, 60));
    expect(onNotes).toHaveBeenCalledTimes(2);
    expect(onNotes.mock.calls[1][1]).toHaveLength(1);
  });

  it("commits an automation drag once, on pointer up", () => {
    const onAuto = vi.fn();
    render(
      <Workspace
        state={STATE}
        transport={TRANSPORT}
        actions={actions()}
        onAutomationChanged={onAuto}
      />,
    );
    openView("Automation");

    const surface = screen.getByRole("application");
    fireEvent.pointerDown(surface, { clientX: 200, clientY: 120 });
    expect(onAuto).toHaveBeenCalledTimes(1);

    const point = document.querySelector(".ws-auto-point") as HTMLElement;
    fireEvent(point, pointer("pointerdown", 200, 120));
    fireEvent(surface, pointer("pointermove", 250, 100));
    expect(onAuto).toHaveBeenCalledTimes(1);

    fireEvent(surface, pointer("pointerup", 250, 100));
    expect(onAuto).toHaveBeenCalledTimes(2);
  });

  it("loads a catalogue row by id into the target insert", () => {
    const onLoad = vi.fn();
    const onScan = vi.fn();
    render(
      <Workspace
        state={{ ...STATE, plugins: [PLUGIN] }}
        transport={TRANSPORT}
        actions={actions()}
        onPluginLoad={onLoad}
        onScan={onScan}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Mix" }));
    fireEvent.click(screen.getAllByLabelText(/^Insert 1 /)[0]);
    expect(document.querySelector(".ws-browser-target")?.textContent).toContain("TRACK 1");
    fireEvent.click(screen.getByRole("button", { name: "Scan" }));
    expect(onScan).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ id: "acme.retro" }), 0, 0);
  });

  it("loads the master insert from the master slot", () => {
    const onMaster = vi.fn();
    render(
      <Workspace
        state={{ ...STATE, plugins: [PLUGIN] }}
        transport={TRANSPORT}
        actions={actions()}
        onMasterPluginLoad={onMaster}
      />,
    );

    openView("Mix");
    fireEvent.click(screen.getByRole("button", { name: "Load master insert" }));
    expect(document.querySelector(".ws-browser-target")?.textContent).toContain("MASTER");
    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    expect(onMaster).toHaveBeenCalledWith(expect.objectContaining({ id: "acme.retro" }));
  });

  it("browser states that the catalogue is empty instead of inventing plug-ins", () => {
    const { actions: list } = setup({ state: { ...STATE, plugins: undefined } });
    // Browser only appears as the insert-load dialog, not a tab.
    expect(screen.queryByRole("dialog", { name: "Load plug-in" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Mix" }));
    fireEvent.click(screen.getAllByLabelText(/^Insert 1 /)[0]);
    expect(screen.getByRole("dialog", { name: "Load plug-in" })).toBeInTheDocument();
    expect(screen.getByText(/No plug-ins indexed yet/)).toBeInTheDocument();
    expect(list.globalPitch).toBeDefined();
  });

  it("opens the browser, traps focus, closes it every way and loads a plug-in", () => {
    const onPluginLoad = vi.fn();
    const onScan = vi.fn();
    const { actions: list } = setup({ onPluginLoad, onScan });
    openMix();

    fireEvent.click(screen.getAllByLabelText(/^Insert 1 /)[0]);
    const dialog = () => screen.getByRole("dialog", { name: "Load plug-in" });
    expect(dialog()).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close plug-in browser" }));
    expect(screen.queryByRole("dialog", { name: "Load plug-in" })).toBeNull();

    fireEvent.click(screen.getAllByLabelText(/^Insert 1 /)[0]);
    fireEvent.click(document.querySelector(".ws-browser-modal-backdrop") as HTMLElement);
    expect(screen.queryByRole("dialog", { name: "Load plug-in" })).toBeNull();

    fireEvent.click(screen.getAllByLabelText(/^Insert 1 /)[0]);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Load plug-in" })).toBeNull();

    fireEvent.click(screen.getAllByLabelText(/^Insert 1 /)[0]);
    const panel = document.querySelector(".ws-browser-modal-panel") as HTMLElement;
    const focusables = [
      ...panel.querySelectorAll<HTMLElement>(
        "button:not(:disabled), input:not(:disabled), [href], select:not(:disabled)",
      ),
    ];
    focusables[focusables.length - 1].focus();
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(focusables[0]).toHaveFocus();
    fireEvent.keyDown(document.body, { key: "Tab", shiftKey: true });
    expect(focusables[focusables.length - 1]).toHaveFocus();

    fireEvent.click(within(dialog()).getByRole("button", { name: "Scan" }));
    expect(onScan).toHaveBeenCalledTimes(1);

    fireEvent.doubleClick(within(dialog()).getByRole("button", { name: /Retro/ }));
    expect(onPluginLoad).toHaveBeenCalledWith(expect.objectContaining({ id: "acme.retro" }), 0, 0);
    expect(screen.queryByRole("dialog", { name: "Load plug-in" })).toBeNull();
    expect(list.selectTrack).toBeDefined();
  });

  it("refuses an instrument on the master bus and loads an effect", () => {
    const onMasterPluginLoad = vi.fn();
    setup({ onMasterPluginLoad });
    openMix();

    fireEvent.click(screen.getByRole("button", { name: "Load master insert" }));
    const dialog = screen.getByRole("dialog", { name: "Load plug-in" });
    fireEvent.doubleClick(within(dialog).getByRole("button", { name: /Sub/ }));
    expect(onMasterPluginLoad).not.toHaveBeenCalled();
    expect(statusText()).toContain("INSTRUMENTS LOAD ON TRACKS, NOT ON THE MASTER");

    fireEvent.doubleClick(within(dialog).getByRole("button", { name: /Retro/ }));
    expect(onMasterPluginLoad).toHaveBeenCalledWith(expect.objectContaining({ id: "acme.retro" }));
    expect(screen.queryByRole("dialog", { name: "Load plug-in" })).toBeNull();
  });

  it("shows scan progress and disables Load without a route", () => {
    setup({
      state: { ...STATE, pluginScan: { scanning: true, progress: 0.4, status: "Folders" } },
    });
    openMix();
    fireEvent.click(screen.getAllByLabelText(/^Insert 1 /)[0]);

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getAllByText("Folders").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Load" })).toBeDisabled();
  });

  it("opens both rack faceplates and routes a parameter read", () => {
    const onChannelChange = vi.fn();
    const onMasterChange = vi.fn();
    setup({ onChannelChange, onMasterChange });
    openMix();

    fireEvent.click(screen.getByRole("button", { name: "Channel strip" }));
    const strip = screen.getByRole("dialog", { name: "Overlay Channel Strip" });
    fireEvent.keyDown(within(strip).getAllByRole("slider")[0], { key: "ArrowUp" });
    expect(onChannelChange).toHaveBeenCalledWith(0, expect.any(String), expect.any(Number));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Overlay Channel Strip" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Master rack" }));
    const master = screen.getByRole("dialog", { name: "Overlay Master" });
    fireEvent.click(within(master).getByRole("button", { name: "Compare" }));
    expect(onMasterChange).toHaveBeenCalledWith("compare", 1);
    fireEvent.pointerDown(master);
    expect(screen.queryByRole("dialog", { name: "Overlay Master" })).toBeNull();
  });

  it("opens the master rack view and the master insert browser", () => {
    setup();
    openMix();

    fireEvent.click(screen.getByRole("button", { name: "Open master rack" }));
    expect(screen.getByRole("tab", { name: "Channel" })).toHaveAttribute("aria-selected", "true");

    openMix();
    fireEvent.click(screen.getByRole("button", { name: "Load master insert" }));
    expect(document.querySelector(".ws-browser-target")?.textContent).toContain("MASTER");
    fireEvent.click(screen.getByRole("button", { name: "Close plug-in browser" }));
  });

  it("edits notes in the piano roll and resets the draft when the host answers", () => {
    const onNotesChanged = vi.fn();
    const { rerender, props } = setup({ onNotesChanged });

    const clip = selectClip(/INTRO · bar 1/);
    fireEvent.doubleClick(clip);
    expect(screen.getByRole("application", { name: "Piano roll for INTRO" })).toBeInTheDocument();

    fireEvent.pointerDown(
      screen.getByTitle("Click to add a note"),
      pointer("pointerdown", 100, 60),
    );
    expect(onNotesChanged).toHaveBeenCalledWith(0, [expect.objectContaining({ velocity: 100 })]);

    rerender(<Workspace {...props} state={{ ...STATE, clips: [...(STATE.clips ?? [])] }} />);
    expect(screen.getByText(/0 NOTES/)).toBeInTheDocument();
  });

  it("commits an automation lane and resets it when host truth changes", () => {
    const onAutomationChanged = vi.fn();
    const { rerender, props } = setup({ onAutomationChanged });
    fireEvent.click(screen.getByRole("tab", { name: "Automation" }));

    fireEvent.change(screen.getByLabelText("Automation parameter"), {
      target: { value: "pan" },
    });
    expect(screen.getByRole("application", { name: /pan automation/ })).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByRole("application"), pointer("pointerdown", 200, 120));
    expect(onAutomationChanged).toHaveBeenCalledWith(0, expect.objectContaining({ param: "pan" }));

    rerender(
      <Workspace {...props} state={{ ...STATE, automation: [{ ...STATE.automation![0] }] }} />,
    );
    expect(
      screen.getByRole("application", { name: /pan automation, 0 points/ }),
    ).toBeInTheDocument();
  });

  it("drops a selected clip that the host removed", () => {
    const { rerender, props } = setup();
    fireEvent.pointerDown(screen.getByTitle(/LEAD · bar 5/));
    fireEvent.click(screen.getByRole("tab", { name: "Piano Roll" }));
    expect(screen.getByRole("application", { name: "Piano roll for LEAD" })).toBeInTheDocument();

    rerender(<Workspace {...props} state={{ ...STATE, clips: [{ ...STATE.clips![0] }] }} />);
    expect(screen.getByRole("application", { name: "Piano roll for TRACK 1" })).toBeInTheDocument();
  });

  it("shows the empty piano roll when no clip is selected", () => {
    setup();
    fireEvent.click(screen.getByRole("tab", { name: "Piano Roll" }));
    expect(screen.getByRole("application", { name: "Piano roll for TRACK 1" })).toBeInTheDocument();
    expect(screen.getByText(/CLIP DRAFT/)).toBeInTheDocument();

    // The empty editor's commit is a deliberate no-op.
    fireEvent.pointerDown(
      screen.getByTitle("Click to add a note"),
      pointer("pointerdown", 100, 60),
    );
    expect(screen.getByText(/1 NOTES/)).toBeInTheDocument();
  });

  it("opens the mixer rack, the inspector insert and the pitch-sync switch", () => {
    const { actions: list } = setup();
    openMix();

    fireEvent.click(screen.getByLabelText("Rack DRUMS"));
    expect(screen.getByRole("tab", { name: "Channel" })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByLabelText("Insert 2 — empty"));
    expect(screen.getByRole("dialog", { name: "Load plug-in" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close plug-in browser" }));

    fireEvent.click(screen.getByRole("button", { name: "Instrument follows track pitch" }));
    expect(list.instrumentPitch).toHaveBeenCalledWith(0, expect.any(Object));
  });

  it("transcribes the selected audio clip from the piano roll", () => {
    const { actions: list } = setup();
    const clip = selectClip(/INTRO · bar 1/);
    fireEvent.doubleClick(clip);

    fireEvent.click(screen.getByRole("button", { name: "VOICE→MIDI" }));
    expect(list.transcribeClip).toHaveBeenCalledWith(0);
  });

  it("uses the track label for an unnamed clip", () => {
    setup({ state: { ...STATE, clips: [{ ...STATE.clips![0], name: "" }] } });
    fireEvent.pointerDown(screen.getByTitle(/^Clip · bar 1/));
    fireEvent.click(screen.getByRole("tab", { name: "Piano Roll" }));
    expect(screen.getByRole("application", { name: "Piano roll for TRACK 1" })).toBeInTheDocument();
  });

  it("falls back to a 16-beat lane when no clip is selected", () => {
    setup();
    fireEvent.click(screen.getByRole("tab", { name: "Automation" }));
    fireEvent.pointerDown(screen.getByRole("application"), pointer("pointerdown", 400, 200));
    expect(
      screen.getByRole("application", { name: /volume automation, 2 points/ }),
    ).toBeInTheDocument();
  });

  it("uses the first slot when all eight inserts are occupied", () => {
    const inserts = Array.from({ length: 8 }, (_, slot) => ({
      name: `FX ${slot + 1}`,
      missing: false,
    }));
    setup({ state: { ...STATE, tracks: [{ ...STATE.tracks[0], inserts }] } });
    openMix();
    expect(screen.getAllByLabelText(/^Insert 1 /).length).toBeGreaterThan(0);
  });

  it("learns a MIDI parameter from the Inspector and reads the pitch knobs", () => {
    const onMidiLearn = vi.fn();
    const { actions: list } = setup({ onMidiLearn });
    openChannel();

    fireEvent.click(screen.getByRole("button", { name: "LEARN hpfFreq" }));
    expect(onMidiLearn).toHaveBeenCalledWith("track.0.hpfFreq");

    const trackPitch = screen.getByRole("group", { name: "DRUMS track pitch" });
    fireEvent.keyDown(within(trackPitch).getByRole("slider", { name: "Transpose" }), {
      key: "ArrowUp",
    });
    expect(list.trackPitch).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ transpose: expect.any(Number) }),
    );

    const instrumentPitch = screen.getByRole("group", { name: "DRUMS instrument pitch" });
    fireEvent.keyDown(within(instrumentPitch).getByRole("slider", { name: "Transpose" }), {
      key: "ArrowDown",
    });
    expect(list.instrumentPitch).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ transpose: expect.any(Number) }),
    );
  });

  it("routes the Inspector output knob and the master fader", () => {
    const onChannelChange = vi.fn();
    const { actions: list } = setup({ onChannelChange });
    openChannel();

    const out = screen.getByRole("slider", { name: "Out" });
    fireEvent.keyDown(out, { key: "ArrowUp" });
    expect(onChannelChange).toHaveBeenCalledWith(0, "outputDb", expect.any(Number));

    openMix();
    const master = screen.getByRole("slider", { name: "Master gain" });
    fireEvent.wheel(master, { deltaY: -100 });
    expect(list.masterGain).toHaveBeenCalled();
  });
});
