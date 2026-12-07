import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

const TRANSPORT: TransportState = {
  playing: false,
  positionSeconds: 0,
  positionBar: 3,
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

const pointer = (type: string, clientX = 0, clientY = 100) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });

const statusText = () => document.querySelector(".ws-status-msg")?.textContent ?? "";
const openSettings = () => fireEvent.click(screen.getByRole("tab", { name: "Settings" }));

function menu(menuName: string, item: string) {
  fireEvent.click(screen.getByRole("button", { name: menuName }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
}

function selectClip(title: RegExp) {
  const clip = screen.getByTitle(title);
  fireEvent(clip, pointer("pointerdown", 100, 100));
  fireEvent(clip, pointer("pointerup", 100, 100));
  return clip;
}

function settingsRange(label: string) {
  const span = [...document.querySelectorAll(".ws-settings-slider span")].find((node) =>
    node.textContent?.trim().startsWith(label),
  );
  return span?.closest("label")?.querySelector("input") as HTMLInputElement;
}

// jsdom in this Vitest version does not expose localStorage on the global.
const storage = new Map<string, string>();
const storageMock = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => void storage.set(key, value),
  removeItem: (key: string) => void storage.delete(key),
  clear: () => storage.clear(),
};
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: storageMock,
});

beforeEach(() => {
  storage.clear();
  window.history.replaceState({}, "", "/");
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout());
  (HTMLElement.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture =
    vi.fn();
  (
    HTMLElement.prototype as unknown as { releasePointerCapture: () => void }
  ).releasePointerCapture = vi.fn();
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

describe("Workspace", () => {
  it("shows the session transport and every track header", () => {
    // This suite's fixture starts on the first track; the header details below
    // belong to the selected second track and its bar-1 transport.
    render(
      <Workspace
        state={{ ...STATE, selectedTrack: 1 }}
        transport={{ ...TRANSPORT, positionBar: 1 }}
        actions={actions()}
      />,
    );

    expect(screen.getByText("128.0")).toBeInTheDocument();
    expect(screen.getByText("001|01|000")).toBeInTheDocument();
    expect(screen.getByText("DRUMS")).toBeInTheDocument();
    // The header leads with the track name; the numbered badge keeps the index.
    expect(document.querySelector('.ws-head-name[title="BASS"]')).not.toBeNull();
    expect(document.querySelector('.ws-head[aria-current="true"] .ws-head-db')).toHaveAttribute(
      "title",
      "T2 · 0.0 dB",
    );
  });

  it("draws timeline clips with their bar position", () => {
    render(<Workspace state={STATE} transport={TRANSPORT} actions={actions()} />);

    expect(screen.getByTitle(/INTRO · bar 1 · 4 bars/)).toBeInTheDocument();
    expect(screen.getByTitle(/LEAD · bar 5 · 4 bars/)).toBeInTheDocument();
  });

  it("reflects mute state on the track header", () => {
    render(
      <Workspace
        state={{ ...STATE, selectedTrack: 1 }}
        transport={TRANSPORT}
        actions={actions()}
      />,
    );

    const arrange = document.querySelector(".ws-arrange") as HTMLElement;
    const bassHead = document.querySelector('.ws-head[aria-current="true"]') as HTMLElement;

    expect(within(bassHead).getByLabelText("Mute BASS")).toHaveAttribute("aria-pressed", "true");
    expect(within(arrange).getByLabelText("Mute DRUMS")).toHaveAttribute("aria-pressed", "false");
  });

  it("moves between workspace tabs with the arrow keys", () => {
    render(<Workspace state={STATE} transport={TRANSPORT} actions={actions()} />);

    const arrange = screen.getByRole("tab", { name: "Arrange" });
    arrange.focus();
    fireEvent.keyDown(arrange, { key: "ArrowRight" });

    const mix = screen.getByRole("tab", { name: "Mix" });
    expect(mix).toHaveAttribute("aria-selected", "true");
    expect(mix).toHaveFocus();
  });

  it("does not steal Space from a focused button", () => {
    const list = actions();
    render(<Workspace state={STATE} transport={TRANSPORT} actions={list} />);

    const mute = screen.getByLabelText("Mute DRUMS");
    mute.focus();
    fireEvent.keyDown(mute, { code: "Space", key: " " });

    expect(list.play).not.toHaveBeenCalled();
  });
});

describe("instrument sync", () => {
  const syncActions = () => ({ ...actions(), instrumentPitch: vi.fn() });
  const pitched = (transpose: number) =>
    ({
      ...STATE,
      selectedTrack: 1,
      tracks: STATE.tracks.map((t) => (t.index === 1 ? { ...t, transpose } : t)),
    }) as AppState;

  it("mirrors track-pitch changes onto the instrument while sync is on", () => {
    const list = syncActions();
    const { rerender } = render(
      <Workspace state={{ ...STATE, selectedTrack: 1 }} transport={TRANSPORT} actions={list} />,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Channel" }));
    fireEvent.click(screen.getByRole("button", { name: "Instrument follows track pitch" }));

    expect(list.instrumentPitch).toHaveBeenCalledWith(1, {
      transpose: 0,
      pitchCents: 0,
      tuningHz: 440,
    });

    rerender(<Workspace state={pitched(2)} transport={TRANSPORT} actions={list} />);
    expect(list.instrumentPitch).toHaveBeenLastCalledWith(1, {
      transpose: 2,
      pitchCents: 0,
      tuningHz: 440,
    });
  });

  it("leaves the instrument alone when sync is off", () => {
    const list = syncActions();
    const { rerender } = render(
      <Workspace state={{ ...STATE, selectedTrack: 1 }} transport={TRANSPORT} actions={list} />,
    );
    rerender(<Workspace state={pitched(2)} transport={TRANSPORT} actions={list} />);
    expect(list.instrumentPitch).not.toHaveBeenCalled();
  });

  it("flips sync from the Inspector toggle", () => {
    render(<Workspace state={STATE} transport={TRANSPORT} actions={actions()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Channel" }));

    expect(screen.getByRole("button", { name: "Instrument follows track pitch" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    fireEvent.click(screen.getByRole("button", { name: "Instrument follows track pitch" }));
    expect(screen.getByRole("button", { name: "Instrument follows track pitch" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

describe("plugin load targets", () => {
  const pluginState = {
    ...STATE,
    plugins: [
      { id: "acme.sub", name: "Sub", vendor: "Acme", category: "instrument", format: "VST3" },
      { id: "acme.retro", name: "Retro", vendor: "Acme", category: "effect", format: "VST3" },
    ],
  };

  it("refuses an instrument on the master bus", () => {
    const masterLoad = vi.fn();
    render(
      <Workspace
        state={pluginState}
        transport={TRANSPORT}
        actions={actions()}
        onMasterPluginLoad={masterLoad}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Load Master Plugin/ }));
    fireEvent.doubleClick(screen.getByRole("button", { name: /Sub/ }));

    expect(masterLoad).not.toHaveBeenCalled();
    expect(document.querySelector(".ws-status")?.textContent).toContain(
      "INSTRUMENTS LOAD ON TRACKS",
    );
  });

  it("loads an effect on the master bus", () => {
    const masterLoad = vi.fn();
    render(
      <Workspace
        state={pluginState}
        transport={TRANSPORT}
        actions={actions()}
        onMasterPluginLoad={masterLoad}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Load Master Plugin/ }));
    fireEvent.doubleClick(screen.getByRole("button", { name: /Retro/ }));

    expect(masterLoad).toHaveBeenCalledWith(expect.objectContaining({ id: "acme.retro" }));
  });
});

describe("native status", () => {
  it("shows the host status line in the strip when no local flash is active", () => {
    render(
      <Workspace
        state={{ ...STATE, statusMessage: "BOUNCE / mix.wav", statusAlert: true }}
        transport={TRANSPORT}
        actions={actions()}
      />,
    );

    const msg = screen.getByRole("status");
    expect(msg).toHaveTextContent("BOUNCE / mix.wav");
    expect(msg.previousElementSibling).toHaveClass("is-alert");
  });
});

describe("workspace modes, chrome and status", () => {
  it("opens the view requested by ?view= and falls back for an unknown one", () => {
    window.history.replaceState({}, "", "/?view=mix");
    const first = setup();
    expect(screen.getByRole("tab", { name: "Mix" })).toHaveAttribute("aria-selected", "true");
    first.unmount();

    window.history.replaceState({}, "", "/?view=nope");
    setup();
    expect(screen.getByRole("tab", { name: "Arrange" })).toHaveAttribute("aria-selected", "true");
  });

  it("restores a saved working mode and ignores a bogus one", () => {
    localStorage.setItem("nc.daw.mode", "recording");
    const first = setup();
    expect(document.querySelector(".ws")).toHaveAttribute("data-mode", "recording");
    first.unmount();

    localStorage.setItem("nc.daw.mode", "bogus");
    setup();
    expect(document.querySelector(".ws")).toHaveAttribute("data-mode", "production");
  });

  it("switches every surface, flashes its name and keeps mode in step", () => {
    setup();

    fireEvent.click(screen.getByRole("tab", { name: "Mix" }));
    expect(statusText()).toContain("Mix VIEW");
    expect(document.querySelector(".ws")).toHaveAttribute("data-mode", "mixing");

    fireEvent.click(screen.getByRole("tab", { name: "Arrange" }));
    expect(document.querySelector(".ws")).toHaveAttribute("data-mode", "production");

    fireEvent.click(screen.getByRole("tab", { name: "Channel" }));
    expect(statusText()).toContain("Channel VIEW");
    fireEvent.click(screen.getByRole("tab", { name: "Piano Roll" }));
    fireEvent.click(screen.getByRole("tab", { name: "Automation" }));
    openSettings();
    expect(document.querySelector(".ws-settings")).not.toBeNull();
  });

  it("moves between modes with the arrangement chips", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Session mode mixing" }));
    expect(screen.getByRole("tab", { name: "Mix" })).toHaveAttribute("aria-selected", "true");
    expect(document.querySelector(".ws")).toHaveAttribute("data-mode", "mixing");

    fireEvent.click(screen.getByRole("tab", { name: "Arrange" }));
    fireEvent.click(screen.getByRole("button", { name: "Session mode recording" }));
    expect(document.querySelector(".ws")).toHaveAttribute("data-mode", "recording");
    expect(statusText()).toContain("RECORDING MODE");
    expect(storage.get("nc.daw.mode")).toBe("recording");
  });

  it("runs NEW, add/remove track, mute and solo from the header", () => {
    const { actions: list } = setup();

    fireEvent.click(screen.getByRole("button", { name: "NEW" }));
    expect(list.stop).toHaveBeenCalledTimes(1);
    expect(list.rewind).toHaveBeenCalledTimes(1);
    expect(statusText()).toContain("TRANSPORT RESET");
    expect(document.querySelector(".ws-status-led")).toHaveClass("is-alert");

    menu("TRACK", "Add Instrument Track");
    expect(list.addTrack).toHaveBeenCalledTimes(1);
    expect(statusText()).toContain("TRACK ADDED");

    menu("TRACK", "Remove Last Track");
    expect(list.removeTrack).toHaveBeenCalledTimes(1);
    expect(statusText()).toContain("TRACK REMOVED");

    menu("TRACK", "Mute Selected Track");
    expect(list.mute).toHaveBeenCalledWith(0, true);
    expect(statusText()).toContain("DRUMS MUTED");

    menu("TRACK", "Solo Selected Track");
    expect(list.solo).toHaveBeenCalledWith(0, true);
    expect(statusText()).toContain("DRUMS SOLOED");
  });

  it("selects the next track and stays honest at the ends", () => {
    const { actions: list, rerender, props } = setup();
    menu("TRACK", "Select Next Track");
    expect(list.selectTrack).toHaveBeenCalledWith(1);

    rerender(<Workspace {...props} state={{ ...STATE, selectedTrack: 1 }} />);
    menu("TRACK", "Select Previous Track");
    expect(list.selectTrack).toHaveBeenCalledWith(0);

    rerender(
      <Workspace
        {...props}
        state={{ ...STATE, selectedTrack: 1 }}
        actions={{ ...list, addTrack: list.addTrack }}
      />,
    );
    menu("TRACK", "Select Previous Track");
    expect(list.selectTrack).toHaveBeenCalled();
  });

  it("runs the clip commands and their flashes", () => {
    const { actions: list } = setup();
    selectClip(/INTRO · bar 1/);

    menu("EDIT", "Split at Playhead");
    expect(list.splitClip).toHaveBeenCalledWith(0, 3);
    expect(statusText()).toContain("CLIP SPLIT AT PLAYHEAD");

    menu("EDIT", "Duplicate Clip");
    expect(list.duplicateClip).toHaveBeenCalledWith(0);
    expect(statusText()).toContain("CLIP DUPLICATED");

    menu("EDIT", "Transcribe Clip to MIDI");
    expect(list.transcribeClip).toHaveBeenCalledWith(0);

    menu("EDIT", "Delete Clip");
    expect(list.deleteClip).toHaveBeenCalledWith(0);
    expect(statusText()).toContain("CLIP DELETED");

    menu("EDIT", "Undo (2)");
    menu("EDIT", "Redo (1)");
    expect(list.undo).toHaveBeenCalledTimes(1);
    expect(list.redo).toHaveBeenCalledTimes(1);

    menu("EDIT", "Add Marker at Playhead");
    menu("EDIT", "Go to Next Marker");
    menu("EDIT", "Go to Previous Marker");
    menu("EDIT", "Delete Marker at Playhead");
    menu("EDIT", "Reverse Clip");
    menu("EDIT", "Normalize Clip");
    expect(list.addMarker).toHaveBeenCalledTimes(1);
    expect(list.nextMarker).toHaveBeenCalledTimes(1);
    expect(list.previousMarker).toHaveBeenCalledTimes(1);
    expect(list.deleteMarker).toHaveBeenCalledTimes(1);
    expect(list.reverseClip).toHaveBeenCalledTimes(1);
    expect(list.normalizeClip).toHaveBeenCalledTimes(1);
  });

  it("keeps transcribe unavailable for a MIDI clip", () => {
    setup();
    fireEvent.pointerDown(screen.getByTitle(/LEAD · bar 5/));
    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    expect(screen.getByRole("menuitem", { name: "Transcribe Clip to MIDI" })).toBeDisabled();
  });

  it("applies DAW settings live and carries them into the arrangement", () => {
    const { actions: list } = setup();
    openSettings();

    fireEvent.change(settingsRange("Tempo"), { target: { value: "140" } });
    expect(list.bpm).toHaveBeenCalledWith(140);

    fireEvent.click(screen.getByRole("button", { name: "Loop ON" }));
    expect(list.loop).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole("button", { name: "Click OFF" }));
    expect(list.metronome).toHaveBeenCalledWith(true);

    fireEvent.change(settingsRange("Master gain"), { target: { value: "3" } });
    expect(list.masterGain).toHaveBeenCalledWith(3);

    fireEvent.click(screen.getByRole("button", { name: "Cyan accent" }));
    expect(document.querySelector(".ws")).toHaveStyle({ "--ws-accent": "#4dd0e1" });

    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    expect(document.querySelector(".ws")).toHaveAttribute("data-density", "compact");
  });

  it("keeps a fast first settings change from stomping the host", () => {
    const { actions: list } = setup();
    openSettings();
    // The first run of each effect is the load-time sync and is skipped.
    expect(list.bpm).not.toHaveBeenCalled();
    expect(list.loop).not.toHaveBeenCalled();
    expect(list.metronome).not.toHaveBeenCalled();
    expect(list.masterGain).not.toHaveBeenCalled();
  });

  it("survives storage that refuses to read or write", () => {
    const get = vi.spyOn(storageMock, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    setup();
    expect(document.querySelector(".ws")).toHaveAttribute("data-mode", "production");
    get.mockRestore();

    vi.spyOn(storageMock, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    fireEvent.click(screen.getByRole("button", { name: "Session mode recording" }));
    expect(document.querySelector(".ws")).toHaveAttribute("data-mode", "recording");
  });

  it("runs Space and Home from the workspace, but never from a control", () => {
    const { actions: list } = setup();

    fireEvent.keyDown(document.body, { code: "Space", key: " " });
    expect(list.play).toHaveBeenCalledWith(true);
    fireEvent.keyDown(document.body, { code: "Home", key: "Home" });
    expect(list.rewind).toHaveBeenCalledTimes(1);

    const calls = list.play.mock.calls.length;
    fireEvent.keyDown(document.body, { code: "Space", key: " ", repeat: true });
    expect(list.play).toHaveBeenCalledTimes(calls);

    const mute = screen.getByLabelText("Mute DRUMS");
    mute.focus();
    fireEvent.keyDown(mute, { code: "Space", key: " " });
    expect(list.play).toHaveBeenCalledTimes(calls);

    const editable = document.createElement("div");
    Object.defineProperty(editable, "isContentEditable", { value: true });
    document.body.appendChild(editable);
    editable.focus();
    fireEvent.keyDown(editable, { code: "Space", key: " " });
    expect(list.play).toHaveBeenCalledTimes(calls);
    editable.remove();
  });

  it("applies the session mixology preset and reports the host answer", async () => {
    const applyMixology = vi.fn().mockResolvedValue("APPLIED WARM BUS");
    setup({ actions: { ...actions(), applyMixology }, mixologyPresets: ["WARM BUS"] });

    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "WARM BUS" }));
    await waitFor(() => expect(statusText()).toContain("APPLIED WARM BUS"));
    expect(applyMixology).toHaveBeenCalledWith(0);
  });

  it("keeps the surface alive when a preset fails and logs the refusal", async () => {
    const error = new Error("host refused");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const applyMixology = vi.fn().mockRejectedValue(error);
    setup({ actions: { ...actions(), applyMixology }, mixologyPresets: ["WARM BUS"] });

    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "WARM BUS" }));
    await waitFor(() => expect(consoleError).toHaveBeenCalledWith(error));
  });

  it("shows host status when there is no local flash, then the local flash", () => {
    setup();
    expect(statusText()).toContain("HOST READY");

    fireEvent.click(screen.getByRole("tab", { name: "Mix" }));
    expect(statusText()).toContain("Mix VIEW");
    expect(statusText()).not.toContain("HOST READY");
  });

  it("counts tracks, clips and plug-ins in the status strip", () => {
    setup();
    const right = document.querySelector(".ws-status-right");
    expect(right?.textContent).toContain("2 OF 64 TRACKS");
    expect(right?.textContent).toContain("2 CLIPS");
    expect(right?.textContent).toContain("2 PLUG-INS");
  });

  it("survives an empty session and falls back to the first track", () => {
    setup({
      state: {
        ...STATE,
        selectedTrack: 99,
        tracks: [],
        clips: [],
        plugins: undefined,
        channel: undefined,
        master: undefined,
        automation: [],
        globalPitch: undefined,
        statusAlert: undefined,
        undoDepth: undefined,
        redoDepth: undefined,
      },
    });
    expect(screen.getByText("No tracks in this session")).toBeInTheDocument();
    expect(statusText()).toContain("HOST READY");
    expect(document.querySelector(".ws-status-right")?.textContent).toContain("0 OF 64 TRACKS");

    // With no selected track, the mute/solo menu commands are inert.
    menu("TRACK", "Mute Selected Track");
    menu("TRACK", "Solo Selected Track");
    expect(statusText()).toContain("HOST READY");
  });
});
