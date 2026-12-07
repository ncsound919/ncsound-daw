import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState, TimelineClip, TrackInfo, TransportState } from "../types";
import { Arrangement, type ArrangementProps } from "./Arrangement";
import { Workspace, type WorkspaceActions } from "./Workspace";
import { zoomWindow } from "./format";
import { mockLayout } from "../test/panel";

const STATE: AppState = {
  bpm: 128,
  selectedTrack: 1,
  globalPitch: { transpose: 0, pitchCents: 0, tuningHz: 440 },
  tracks: [
    {
      index: 0,
      name: "DRUMS",
      instrumentName: "kit",
      gainDb: -3,
      pan: 0,
      muted: false,
      soloed: false,
      inserts: [{ name: "Retro", missing: false }],
    },
    {
      index: 1,
      name: "BASS",
      instrumentName: "sub",
      gainDb: 0,
      pan: 0,
      muted: false,
      soloed: false,
    },
  ],
  clips: [
    { track: 0, startBar: 1, lengthBars: 4, assetId: 0, gainDb: 0, name: "INTRO" },
    { track: 1, startBar: 5, lengthBars: 4, assetId: 1, gainDb: 0, name: "SUB" },
  ],
};

const TRANSPORT: TransportState = {
  playing: false,
  positionSeconds: 0,
  positionBar: 1,
  bpm: 128,
  loopEnabled: true,
  metronome: false,
  masterPeakLeft: 0,
  masterPeakRight: 0,
  masterDim: false,
  masterMono: false,
  trackPeaks: [0.4, 0.1],
};

function actions() {
  return {
    play: vi.fn(),
    stop: vi.fn(),
    rewind: vi.fn(),
    bpm: vi.fn(),
    loop: vi.fn(),
    metronome: vi.fn(),
    seek: vi.fn(),
    gain: vi.fn(),
    pan: vi.fn(),
    mute: vi.fn(),
    solo: vi.fn(),
    selectTrack: vi.fn(),
    addTrack: vi.fn(),
    removeTrack: vi.fn(),
    masterGain: vi.fn(),
    sendA: vi.fn(),
    sendB: vi.fn(),
    arm: vi.fn(),
    masterDim: vi.fn(),
    masterMono: vi.fn(),
    globalPitch: vi.fn(),
    trackPitch: vi.fn(),
    instrumentPitch: vi.fn(),
    editClip: vi.fn(),
    splitClip: vi.fn(),
    duplicateClip: vi.fn(),
    deleteClip: vi.fn(),
    loopRange: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
  } satisfies WorkspaceActions;
}

function setup() {
  const list = actions();
  render(<Workspace state={STATE} transport={TRANSPORT} actions={list} />);
  return list;
}

// jsdom has no PointerEvent, and fireEvent.pointerMove drops coordinates, so
// gestures that depend on them are driven with a real MouseEvent-shaped one.
const pointer = (type: string, clientX = 0, clientY = 20, extra: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, ...extra });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout());
  (HTMLElement.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture =
    vi.fn();
  (
    HTMLElement.prototype as unknown as { releasePointerCapture: () => void }
  ).releasePointerCapture = vi.fn();
});

describe("arrange parity", () => {
  it("keeps the last bar number inside the ruler instead of clipping it", () => {
    setup();

    const labels = [...document.querySelectorAll(".ws-tick-label")];
    expect(labels.length).toBeGreaterThan(1);

    // The rightmost label sits on the final tick, where a left-aligned number
    // runs past the ruler's clip; it flips to the inside edge instead.
    expect(labels[labels.length - 1].className).toContain("is-end");
    expect(labels[0].className).not.toContain("is-end");
  });

  it("shows the native tool cluster, functions and loop region", () => {
    setup();

    for (const label of [
      "Select tool (1)",
      "Trim tool (2)",
      "Fade tool (3)",
      "Gain tool (4)",
      "Split tool (5)",
      "Erase tool (6)",
    ]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }

    expect(screen.getByRole("slider", { name: "Loop region" })).toHaveAttribute(
      "aria-valuetext",
      "Bars 1 to 17",
    );
    expect(document.querySelectorAll(".ws-lane .ws-clip")).toHaveLength(2);
    // Single channel is not in arranger view; header FIT never scrolls.
    expect(document.querySelector(".ws-arrange-side")).toBeNull();
    expect(document.querySelectorAll(".ws-head-insert")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "FIT" })).toBeInTheDocument();
  });

  it("erases a clip with the erase tool and splits one with the split tool", () => {
    const list = setup();

    fireEvent.click(screen.getByRole("button", { name: "Erase tool (6)" }));
    fireEvent.pointerDown(document.querySelectorAll(".ws-lane .ws-clip")[0]);
    expect(document.querySelectorAll(".ws-lane .ws-clip")).toHaveLength(1);
    expect(list.deleteClip).toHaveBeenCalledWith(0);

    fireEvent.click(screen.getByRole("button", { name: "Split tool (5)" }));
    const clip = document.querySelectorAll(".ws-lane .ws-clip")[0];
    fireEvent.pointerDown(clip, { clientX: 150, clientY: 20 });
    expect(document.querySelectorAll(".ws-lane .ws-clip").length).toBeGreaterThanOrEqual(2);
    expect(document.body.textContent).not.toContain("NaN");
    expect(list.splitClip).toHaveBeenCalledTimes(1);
    expect(list.splitClip).toHaveBeenCalledWith(0, expect.any(Number));
  });

  it("arms a track from its header", () => {
    const list = setup();

    fireEvent.click(screen.getByLabelText("Arm DRUMS"));
    expect(list.arm).toHaveBeenCalledWith(0, true);
  });

  it("runs the DEL function on the selected clip", () => {
    const list = setup();

    fireEvent.pointerDown(document.querySelectorAll(".ws-lane .ws-clip")[0]);
    fireEvent.click(screen.getByRole("button", { name: "DEL" }));
    expect(document.querySelectorAll(".ws-lane .ws-clip")).toHaveLength(1);
    expect(list.deleteClip).toHaveBeenCalledWith(0);
  });

  it("hands a finished move, the loop range and duplicate edits to the host", () => {
    const list = setup();

    const clip = document.querySelectorAll(".ws-lane .ws-clip")[0];
    fireEvent(clip, pointer("pointerdown", 100));
    fireEvent(clip, pointer("pointermove", 150));
    fireEvent(clip, pointer("pointerup", 150));
    expect(list.editClip).toHaveBeenCalledTimes(1);
    expect(list.editClip).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ startBar: 3, trimmed: false }),
    );

    const loop = screen.getByRole("slider", { name: "Loop region" });
    fireEvent(loop, pointer("pointerdown", 0, 5));
    fireEvent(loop, pointer("pointermove", 50, 5));
    fireEvent(loop, pointer("pointerup", 50, 5));
    expect(list.loopRange).toHaveBeenCalledWith(3, 17);

    fireEvent.click(screen.getByRole("button", { name: "Select tool (1)" }));
    fireEvent.pointerDown(document.querySelectorAll(".ws-lane .ws-clip")[0]);
    fireEvent.click(screen.getByRole("button", { name: "DUP" }));
    expect(list.duplicateClip).toHaveBeenCalledWith(0);
  });

  it("seeds the loop from the transport the native engine reports", () => {
    const list = actions();
    render(
      <Workspace
        state={STATE}
        transport={{ ...TRANSPORT, loopStartBar: 3, loopEndBar: 9 }}
        actions={list}
      />,
    );

    expect(screen.getByRole("slider", { name: "Loop region" })).toHaveAttribute(
      "aria-valuetext",
      "Bars 3 to 9",
    );
  });

  it("zooms on a plain wheel and returns to the same window", () => {
    setup();

    const arrange = document.querySelector(".ws-arrange") as HTMLElement;
    const read = () => document.querySelector(".ws-zoom-read b")?.textContent;
    const before = read();

    fireEvent.wheel(arrange, { deltaY: -120, clientX: 400, clientY: 40 });
    expect(read()).not.toBe(before);

    fireEvent.wheel(arrange, { deltaY: 120, clientX: 400, clientY: 40 });
    expect(read()).toBe(before);
  });

  it("renders MIDI clips from the arrangement list with their notes", () => {
    render(
      <Workspace
        state={{
          ...STATE,
          clips: [
            ...(STATE.clips ?? []),
            {
              track: 1,
              startBar: 9,
              lengthBars: 4,
              gainDb: 0,
              name: "LEAD",
              kind: "midi",
              notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60, velocity: 100 }],
            },
          ],
        }}
        transport={TRANSPORT}
        actions={actions()}
      />,
    );

    expect(screen.getByTitle(/LEAD · bar 9 · 4 bars/)).toBeInTheDocument();
    expect(document.querySelectorAll(".ws-clip-notes i")).toHaveLength(1);
  });

  it("wires toolbar history to the host depths", () => {
    const list = actions();
    render(
      <Workspace
        state={{ ...STATE, undoDepth: 2, redoDepth: 1 }}
        transport={TRANSPORT}
        actions={list}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(list.undo).toHaveBeenCalledTimes(1);
    expect(list.redo).toHaveBeenCalledTimes(1);
  });

  it("disables history at the ends of the stack", () => {
    render(
      <Workspace
        state={{ ...STATE, undoDepth: 0, redoDepth: 0 }}
        transport={TRANSPORT}
        actions={actions()}
      />,
    );

    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
  });
});

describe("anchored zoom buttons", () => {
  const renderAtPlayhead = (positionBar: number) => {
    render(
      <Workspace state={STATE} transport={{ ...TRANSPORT, positionBar }} actions={actions()} />,
    );
  };
  const readout = () => document.querySelector(".ws-zoom-read b")?.textContent;

  it("zooms the + button around the playhead instead of the window start", () => {
    renderAtPlayhead(9);
    expect(readout()).toBe("32 BARS");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const expected = zoomWindow(1, 32, (9 - 1) / 32, "in", 4, 256);
    expect(readout()).toBe(Math.round(expected.visibleBars) + " BARS");
    // The old unanchored math showed 24 BARS with the start pinned at bar 1.
    expect(readout()).not.toBe("24 BARS");
  });

  it("returns to the exact window when - follows +", () => {
    renderAtPlayhead(9);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(readout()).toBe("32 BARS");
  });

  it("clamps the anchor when the playhead is past the window", () => {
    renderAtPlayhead(200);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const expected = zoomWindow(1, 32, 1, "in", 4, 256);
    expect(readout()).toBe(Math.round(expected.visibleBars) + " BARS");
  });
});

describe("track headers", () => {
  it("gives the name row to the name and the second row to the controls", () => {
    setup();

    const head = document.querySelector('.ws-head[aria-current="true"]') as HTMLElement;
    const rows = head.querySelectorAll(":scope .ws-head-main > .ws-head-row");
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain("BASS");
    expect(rows[0].querySelectorAll("button").length).toBe(1);
    expect(rows[1].querySelectorAll("button").length).toBe(3);
  });

  it("shows the gain value with the full track label as its title", () => {
    setup();

    const db = document.querySelector('.ws-head[aria-current="true"] .ws-head-db') as HTMLElement;
    expect(db.textContent).toBe("0.0 dB");
    expect(db.title).toBe("T2 · 0.0 dB");
  });
});

const peaks = (count: number) => Array.from({ length: count }, (_, i) => 0.2 + (i % 10) / 20);

const ARR_TRACKS: TrackInfo[] = [
  {
    index: 0,
    name: "DRUMS",
    instrumentName: "kit",
    gainDb: -3,
    pan: 0,
    muted: false,
    soloed: false,
    armed: false,
    inserts: [],
  },
  {
    index: 1,
    name: "BASS",
    instrumentName: "sub",
    gainDb: 0,
    pan: 0,
    muted: true,
    soloed: true,
    armed: true,
    inserts: [],
  },
];

const ARR_CLIPS: TimelineClip[] = [
  {
    track: 0,
    startBar: 1,
    lengthBars: 4,
    assetId: 0,
    gainDb: 0,
    name: "INTRO",
    peaks: peaks(64),
    fadeInBars: 1,
    fadeOutBars: 1,
  },
  {
    track: 1,
    startBar: 5,
    lengthBars: 4,
    assetId: 1,
    gainDb: -2,
    name: "SUB",
    notes: [
      { startBeat: 0, lengthBeats: 2, pitch: 40, velocity: 100 },
      { startBeat: 8, lengthBeats: 4, pitch: 43, velocity: 90 },
    ],
  },
];

const ARR_TRANSPORT: TransportState = {
  playing: false,
  positionSeconds: 0,
  positionBar: 9,
  bpm: 120,
  loopEnabled: true,
  metronome: false,
  masterPeakLeft: 0,
  masterPeakRight: 0,
  masterDim: false,
  masterMono: false,
  trackPeaks: [0.4, 0.1],
};

function arrangementProps(overrides: Partial<ArrangementProps> = {}): ArrangementProps {
  return {
    tracks: ARR_TRACKS,
    clips: ARR_CLIPS,
    selectedTrack: 0,
    selectedClip: null,
    transport: ARR_TRANSPORT,
    onSelectTrack: vi.fn(),
    onSelectClip: vi.fn(),
    onSeek: vi.fn(),
    onMute: vi.fn(),
    onSolo: vi.fn(),
    onArm: vi.fn(),
    onGain: vi.fn(),
    onPan: vi.fn(),
    onSendA: vi.fn(),
    onSendB: vi.fn(),
    onInsert: vi.fn(),
    onRack: vi.fn(),
    ...overrides,
  };
}

/** Selection and clip drafts are host state in the app; mirror that here. */
function ArrangementHarness({ base }: { base: ArrangementProps }) {
  const [clips, setClips] = useState(base.clips);
  const [selected, setSelected] = useState(base.selectedClip);
  useEffect(() => setClips(base.clips), [base.clips]);

  return (
    <Arrangement
      {...base}
      clips={clips}
      selectedClip={selected}
      onClipsChanged={(next) => {
        setClips(next);
        base.onClipsChanged?.(next);
      }}
      onSelectClip={(index) => {
        setSelected(index);
        base.onSelectClip?.(index);
      }}
    />
  );
}

const clipEls = () => document.querySelectorAll<HTMLElement>(".ws-lane .ws-clip");
const lane = () => document.querySelectorAll<HTMLElement>(".ws-lane")[0];
const ruler = () => document.querySelector<HTMLElement>(".ws-ruler") as HTMLElement;
const loopbar = () => screen.getByRole("slider", { name: "Loop region" });
const arrangeReadout = () => document.querySelector(".ws-zoom-read b")?.textContent;

function selectTool(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

function selectClip(index = 0) {
  fireEvent(clipEls()[index], pointer("pointerdown", 100, 100));
  fireEvent(clipEls()[index], pointer("pointerup", 100, 100));
}

describe("Arrangement surface", () => {
  it("says so when the session has no tracks", () => {
    render(<ArrangementHarness base={arrangementProps({ tracks: [], clips: [] })} />);
    expect(screen.getByText("No tracks in this session")).toBeInTheDocument();
  });

  it("renders the toolbar, modes and zoom", () => {
    const base = arrangementProps({ undoDepth: 2, redoDepth: 1, onUndo: vi.fn(), onRedo: vi.fn() });
    render(<ArrangementHarness base={base} />);

    for (const name of [
      "Select tool (1)",
      "Trim tool (2)",
      "Fade tool (3)",
      "Gain tool (4)",
      "Split tool (5)",
      "Erase tool (6)",
    ]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "SNAP" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("2 TRACKS")).toBeInTheDocument();
    expect(arrangeReadout()).toBe("32 BARS");

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(arrangeReadout()).toBe("29 BARS");
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(arrangeReadout()).toBe("32 BARS");

    fireEvent.click(screen.getByRole("button", { name: "SNAP" }));
    expect(screen.getByRole("button", { name: "SNAP" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(base.onUndo).toHaveBeenCalledTimes(1);
    expect(base.onRedo).toHaveBeenCalledTimes(1);
  });

  it("wires the session-mode chips when the workspace owns the mode", () => {
    const onMode = vi.fn();
    render(<ArrangementHarness base={arrangementProps({ onMode })} />);

    fireEvent.click(screen.getByRole("button", { name: "Session mode recording" }));
    expect(onMode).toHaveBeenCalledWith("recording");
  });

  it("drives every track header control", () => {
    const base = arrangementProps({ selectedTrack: 1 });
    render(<ArrangementHarness base={base} />);

    const head = document.querySelector('.ws-head[aria-current="true"]') as HTMLElement;
    expect(head.querySelector(".ws-head-name")?.textContent).toBe("BASS");
    expect(head.querySelector(".ws-head-db")?.textContent).toBe("0.0 dB");
    expect(head.querySelector(".ws-head-meter i")).toHaveStyle({ width: "10%" });

    fireEvent.click(screen.getByLabelText("Mute DRUMS"));
    fireEvent.click(screen.getByLabelText("Solo DRUMS"));
    fireEvent.click(screen.getByLabelText("Arm DRUMS"));
    fireEvent.click(screen.getByLabelText("Rack BASS"));
    fireEvent.click(document.querySelectorAll(".ws-head")[0] as HTMLElement);

    expect(base.onMute).toHaveBeenCalledWith(0, true);
    expect(base.onSolo).toHaveBeenCalledWith(0, true);
    expect(base.onArm).toHaveBeenCalledWith(0, true);
    expect(base.onRack).toHaveBeenCalledWith(1);
    expect(base.onSelectTrack).toHaveBeenCalledWith(0);
  });

  it("folds, resizes and restores a track header", () => {
    render(<ArrangementHarness base={arrangementProps()} />);
    const firstHead = () => document.querySelectorAll<HTMLElement>(".ws-head")[0];

    fireEvent.click(screen.getByLabelText("Collapse DRUMS"));
    expect(screen.getByLabelText("Expand DRUMS")).toHaveAttribute("aria-pressed", "true");
    expect(firstHead()).toHaveClass("is-folded");
    expect(firstHead()).toHaveStyle({ height: "30px" });

    fireEvent.click(screen.getByLabelText("Expand DRUMS"));
    expect(firstHead()).not.toHaveClass("is-folded");

    const handle = screen.getByLabelText("Resize DRUMS");
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(firstHead()).toHaveStyle({ height: "52px" });
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(firstHead()).toHaveStyle({ height: "48px" });
    fireEvent.keyDown(handle, { key: "x" });
    expect(firstHead()).toHaveStyle({ height: "48px" });

    fireEvent(handle, pointer("pointerdown", 0, 100));
    fireEvent(window, pointer("pointermove", 0, 150));
    expect(firstHead()).toHaveStyle({ height: "98px" });
    fireEvent(window, pointer("pointerup", 0, 150));

    fireEvent.doubleClick(handle);
    expect(firstHead()).toHaveStyle({ height: "48px" });
  });

  it("seeks from the ruler and the lane, honouring snap", () => {
    const base = arrangementProps();
    render(<ArrangementHarness base={base} />);

    fireEvent(lane(), pointer("pointerdown", 400, 100));
    expect(base.onSeek).toHaveBeenLastCalledWith(17);
    expect(base.onSelectTrack).toHaveBeenLastCalledWith(0);
    expect(base.onSelectClip).toHaveBeenLastCalledWith(null);

    fireEvent(ruler(), pointer("pointerdown", 380, 20));
    expect(base.onSeek).toHaveBeenLastCalledWith(16);

    fireEvent.click(screen.getByRole("button", { name: "SNAP" }));
    fireEvent(ruler(), pointer("pointerdown", 380, 20));
    expect(base.onSeek).toHaveBeenLastCalledWith(16.2);
  });

  it("drags the loop start, end and body and commits once", () => {
    const base = arrangementProps({ onLoopRange: vi.fn() });
    render(<ArrangementHarness base={base} />);
    const bar = loopbar();

    fireEvent(bar, pointer("pointerdown", 0, 20));
    fireEvent(bar, pointer("pointermove", 50, 20));
    fireEvent(bar, pointer("pointerup", 50, 20));
    expect(base.onLoopRange).toHaveBeenLastCalledWith(3, 17);

    // The first drag left the loop at 3..17, so the next edits build on it.
    fireEvent(bar, pointer("pointerdown", 400, 20));
    fireEvent(bar, pointer("pointermove", 450, 20));
    fireEvent(bar, pointer("pointerup", 450, 20));
    expect(base.onLoopRange).toHaveBeenLastCalledWith(3, 19);

    fireEvent(bar, pointer("pointerdown", 200, 20));
    fireEvent(bar, pointer("pointermove", 250, 20));
    fireEvent(bar, pointer("pointerup", 250, 20));
    expect(base.onLoopRange).toHaveBeenLastCalledWith(5, 21);

    fireEvent(bar, pointer("pointerdown", 600, 20));
    expect(base.onSeek).toHaveBeenLastCalledWith(25);
  });

  it("nudges the loop from the keyboard in every mode", () => {
    const base = arrangementProps({ onLoopRange: vi.fn() });
    render(<ArrangementHarness base={base} />);
    const bar = loopbar();

    fireEvent.keyDown(bar, { key: "ArrowRight" });
    expect(bar).toHaveAttribute("aria-valuetext", "Bars 2 to 18");
    fireEvent.keyDown(bar, { key: "ArrowLeft", shiftKey: true });
    expect(bar).toHaveAttribute("aria-valuetext", "Bars 1 to 17");
    fireEvent.keyDown(bar, { key: "ArrowRight", altKey: true });
    expect(bar).toHaveAttribute("aria-valuetext", "Bars 2 to 17");
    fireEvent.keyDown(bar, { key: "ArrowRight", ctrlKey: true });
    expect(bar).toHaveAttribute("aria-valuetext", "Bars 2 to 18");
    fireEvent.keyDown(bar, { key: "ArrowLeft", metaKey: true });
    expect(bar).toHaveAttribute("aria-valuetext", "Bars 2 to 17");
    fireEvent.keyDown(bar, { key: "ArrowLeft", altKey: true });
    expect(bar).toHaveAttribute("aria-valuetext", "Bars 1 to 17");

    const calls = (base.onLoopRange as ReturnType<typeof vi.fn>).mock.calls.length;
    fireEvent.keyDown(bar, { key: "x" });
    expect(base.onLoopRange).toHaveBeenCalledTimes(calls);
    expect(base.onLoopRange).toHaveBeenLastCalledWith(1, 17);
  });

  it("marks the loop off when the transport is looping disabled", () => {
    render(
      <ArrangementHarness
        base={arrangementProps({
          transport: { ...ARR_TRANSPORT, loopEnabled: false, loopStartBar: 3, loopEndBar: 9 },
        })}
      />,
    );
    expect(document.querySelector(".ws-loopbar")).toHaveClass("is-off");
    expect(loopbar()).toHaveAttribute("aria-valuetext", "Bars 3 to 9");
    expect(loopbar()).toHaveAttribute(
      "title",
      "Loop is off — enable it in the transport to hear it",
    );
  });

  it("selects, opens and shows the volume fader for a clip", () => {
    const base = arrangementProps({ onEditClip: vi.fn(), onOpenClip: vi.fn() });
    render(<ArrangementHarness base={base} />);
    const clip = clipEls()[0];

    fireEvent(clip, pointer("pointerdown", 100, 100));
    fireEvent(clip, pointer("pointerup", 100, 100));
    expect(base.onSelectClip).toHaveBeenCalledWith(0);

    fireEvent.doubleClick(clip);
    expect(base.onOpenClip).toHaveBeenCalledWith(0);

    fireEvent.keyDown(clip, { key: "Enter" });
    expect(base.onOpenClip).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(clip, { key: " " });
    expect(base.onOpenClip).toHaveBeenCalledTimes(3);

    const volume = screen.getByRole("button", { name: "INTRO volume 0.0 dB" });
    fireEvent.click(volume);
    expect(volume).toHaveAttribute("aria-expanded", "true");
    expect(document.querySelector(".ws-clip-gain")).not.toBeNull();

    const fader = screen.getByLabelText("INTRO volume") as HTMLInputElement;
    fireEvent.change(fader, { target: { value: "-6" } });
    expect(base.onEditClip).toHaveBeenLastCalledWith(0, { gainDb: -6 });
    expect(fader.value).toBe("-6");
  });

  it("moves a clip with the select tool", () => {
    const base = arrangementProps({ onEditClip: vi.fn() });
    render(<ArrangementHarness base={base} />);

    selectClip(0);
    fireEvent(clipEls()[0], pointer("pointerdown", 100, 100));
    fireEvent(clipEls()[0], pointer("pointermove", 150, 100));
    fireEvent(clipEls()[0], pointer("pointerup", 150, 100));

    expect(base.onEditClip).toHaveBeenCalledTimes(1);
    expect(base.onEditClip).toHaveBeenLastCalledWith(
      0,
      expect.objectContaining({ startBar: 3, trimmed: false }),
    );
  });

  it("trims a clip from the left edge and slices its peaks", () => {
    const base = arrangementProps({ onEditClip: vi.fn() });
    render(<ArrangementHarness base={base} />);
    selectTool("Trim tool (2)");

    fireEvent(clipEls()[0], pointer("pointerdown", 100, 100));
    fireEvent(clipEls()[0], pointer("pointermove", 200, 100));
    fireEvent(clipEls()[0], pointer("pointerup", 200, 100));

    expect(base.onEditClip).toHaveBeenLastCalledWith(
      0,
      expect.objectContaining({ startBar: 4, lengthBars: 1, trimmed: true }),
    );
  });

  it("trims a clip from the right edge", () => {
    const base = arrangementProps({ onEditClip: vi.fn() });
    render(<ArrangementHarness base={base} />);
    selectTool("Trim tool (2)");

    fireEvent(clipEls()[0], pointer("pointerdown", 600, 100));
    fireEvent(clipEls()[0], pointer("pointermove", 700, 100));
    fireEvent(clipEls()[0], pointer("pointerup", 700, 100));

    expect(base.onEditClip).toHaveBeenLastCalledWith(
      0,
      expect.objectContaining({ lengthBars: 8, trimmed: true }),
    );
  });

  it("drags fades in and out with the fade tool", () => {
    const base = arrangementProps({ onEditClip: vi.fn() });
    render(<ArrangementHarness base={base} />);
    selectTool("Fade tool (3)");

    fireEvent(clipEls()[0], pointer("pointerdown", 100, 100));
    fireEvent(clipEls()[0], pointer("pointermove", 200, 100));
    fireEvent(clipEls()[0], pointer("pointerup", 200, 100));
    expect(base.onEditClip).toHaveBeenLastCalledWith(0, expect.objectContaining({ fadeInBars: 4 }));

    fireEvent(clipEls()[0], pointer("pointerdown", 600, 100));
    fireEvent(clipEls()[0], pointer("pointermove", 500, 100));
    fireEvent(clipEls()[0], pointer("pointerup", 500, 100));
    expect(base.onEditClip).toHaveBeenLastCalledWith(
      0,
      expect.objectContaining({ fadeOutBars: 4 }),
    );
  });

  it("changes clip gain with the gain tool and clamps at both ends", () => {
    const base = arrangementProps({ onEditClip: vi.fn() });
    render(<ArrangementHarness base={base} />);
    selectTool("Gain tool (4)");

    fireEvent(clipEls()[0], pointer("pointerdown", 100, 200));
    fireEvent(clipEls()[0], pointer("pointermove", 100, 160));
    fireEvent(clipEls()[0], pointer("pointerup", 100, 160));
    expect(base.onEditClip).toHaveBeenLastCalledWith(0, expect.objectContaining({ gainDb: 10 }));

    fireEvent(clipEls()[0], pointer("pointerdown", 100, 200));
    fireEvent(clipEls()[0], pointer("pointermove", 100, 4000));
    fireEvent(clipEls()[0], pointer("pointerup", 100, 4000));
    expect((base.onEditClip as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[1].gainDb).toBe(-24);

    fireEvent(clipEls()[0], pointer("pointerdown", 100, 200));
    fireEvent(clipEls()[0], pointer("pointermove", 100, -4000));
    fireEvent(clipEls()[0], pointer("pointerup", 100, -4000));
    expect((base.onEditClip as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[1].gainDb).toBe(12);
  });

  it("clamps a move at bar 1", () => {
    const base = arrangementProps({ onEditClip: vi.fn() });
    render(<ArrangementHarness base={base} />);

    fireEvent(clipEls()[0], pointer("pointerdown", 400, 100));
    fireEvent(clipEls()[0], pointer("pointermove", -4000, 100));
    fireEvent(clipEls()[0], pointer("pointerup", -4000, 100));
    expect((base.onEditClip as ReturnType<typeof vi.fn>).mock.calls[0][1].startBar).toBe(1);
  });

  it("splits and erases clips with their tools", () => {
    const base = arrangementProps({
      onSplitClip: vi.fn(),
      onDeleteClip: vi.fn(),
      onSelectClip: vi.fn(),
    });
    render(<ArrangementHarness base={base} />);

    selectTool("Split tool (5)");
    fireEvent(clipEls()[0], pointer("pointerdown", 100, 100));
    expect(base.onSplitClip).toHaveBeenCalledWith(0, 4);
    expect(clipEls()).toHaveLength(3);
    expect(base.onSelectClip).toHaveBeenLastCalledWith(1);

    selectTool("Erase tool (6)");
    fireEvent(clipEls()[0], pointer("pointerdown", 100, 100));
    expect(base.onDeleteClip).toHaveBeenCalledWith(0);
    expect(clipEls()).toHaveLength(2);
  });

  it("ignores drags that never started or have no coordinates", () => {
    const base = arrangementProps({ onEditClip: vi.fn() });
    render(<ArrangementHarness base={base} />);
    const clip = clipEls()[0];

    fireEvent(clip, pointer("pointermove", 200, 100));
    fireEvent(clip, pointer("pointerup", 200, 100));
    expect(base.onEditClip).not.toHaveBeenCalled();

    fireEvent(clip, new Event("pointerdown", { bubbles: true, cancelable: true }));
    fireEvent(clip, pointer("pointermove", 200, 100));
    expect(base.onEditClip).not.toHaveBeenCalled();
  });

  it("splits the selected clip at the playhead", () => {
    const base = arrangementProps({
      onSplitClip: vi.fn(),
      transport: { ...ARR_TRANSPORT, positionBar: 3 },
    });
    render(<ArrangementHarness base={base} />);

    expect(screen.getByRole("button", { name: "SPLIT" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "DUP" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "DEL" })).toBeDisabled();

    selectClip(0);
    fireEvent.click(screen.getByRole("button", { name: "SPLIT" }));
    expect(base.onSplitClip).toHaveBeenCalledWith(0, 3);
    expect(clipEls()).toHaveLength(3);
  });

  it("duplicates and deletes with the clip functions and their defaults", () => {
    const base = arrangementProps({
      onDuplicateClip: vi.fn(),
      onDeleteClip: vi.fn(),
      defaultFadeBars: 0.5,
      defaultClipGain: -3,
    });
    render(<ArrangementHarness base={base} />);

    selectClip(0);
    fireEvent.click(screen.getByRole("button", { name: "DUP" }));
    expect(base.onDuplicateClip).toHaveBeenCalledWith(0);
    expect(screen.getByRole("button", { name: "INTRO COPY volume -3.0 dB" })).toBeInTheDocument();
    expect(clipEls()).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "DEL" }));
    expect(base.onDeleteClip).toHaveBeenCalledWith(1);
    expect(clipEls()).toHaveLength(2);
  });

  it("slices MIDI notes when a clip is split", () => {
    const base = arrangementProps({
      onSplitClip: vi.fn(),
      transport: { ...ARR_TRANSPORT, positionBar: 7 },
    });
    render(<ArrangementHarness base={base} />);

    selectClip(1);
    fireEvent.click(screen.getByRole("button", { name: "SPLIT" }));
    expect(base.onSplitClip).toHaveBeenCalledWith(1, 7);
    expect(clipEls()).toHaveLength(3);
    const left = clipEls()[1];
    expect(left.querySelectorAll(".ws-clip-notes i").length).toBeGreaterThan(0);
  });

  it("uses the keyboard for tools, history, zoom and deletes", () => {
    const base = arrangementProps({ onUndo: vi.fn(), onRedo: vi.fn(), onDeleteClip: vi.fn() });
    render(<ArrangementHarness base={base} />);

    const tools: [string, string][] = [
      ["t", "Trim tool (2)"],
      ["f", "Fade tool (3)"],
      ["g", "Gain tool (4)"],
      ["x", "Split tool (5)"],
      ["e", "Erase tool (6)"],
      ["2", "Trim tool (2)"],
      ["3", "Fade tool (3)"],
      ["4", "Gain tool (4)"],
      ["5", "Split tool (5)"],
      ["6", "Erase tool (6)"],
      ["v", "Select tool (1)"],
      ["1", "Select tool (1)"],
    ];
    for (const [key, label] of tools) {
      fireEvent.keyDown(document.body, { key });
      expect(screen.getByRole("button", { name: label })).toHaveAttribute("aria-pressed", "true");
    }

    fireEvent.keyDown(document.body, { key: "t" });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Select tool (1)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect(base.onUndo).toHaveBeenCalledTimes(1);
    expect(base.onRedo).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(document.body, { key: "+" });
    expect(arrangeReadout()).toBe("29 BARS");
    fireEvent.keyDown(document.body, { key: "-" });
    expect(arrangeReadout()).toBe("32 BARS");
    fireEvent.keyDown(document.body, { key: "=" });
    expect(arrangeReadout()).toBe("29 BARS");
    fireEvent.keyDown(document.body, { key: "-" });

    selectClip(0);
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(base.onDeleteClip).toHaveBeenCalledWith(0);
    expect(clipEls()).toHaveLength(1);
    expect(base.onSelectClip).toHaveBeenLastCalledWith(null);

    // Alt does not change the undo chord; only Shift selects redo.
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true, altKey: true });
    expect(base.onUndo).toHaveBeenCalledTimes(2);
  });

  it("never steals tool keys from form fields, editors or modals", () => {
    render(<ArrangementHarness base={arrangementProps()} />);

    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: "t" });
    expect(screen.getByRole("button", { name: "Select tool (1)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    Object.defineProperty(editable, "isContentEditable", { value: true });
    document.body.appendChild(editable);
    editable.focus();
    fireEvent.keyDown(editable, { key: "t" });
    expect(screen.getByRole("button", { name: "Select tool (1)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const modal = document.createElement("div");
    modal.className = "ws-browser-modal";
    const button = document.createElement("button");
    modal.appendChild(button);
    document.body.appendChild(modal);
    button.focus();
    fireEvent.keyDown(button, { key: "t" });
    expect(screen.getByRole("button", { name: "Select tool (1)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    input.remove();
    editable.remove();
    modal.remove();
  });

  it("zooms on the wheel at the pointer but not over a track head", () => {
    render(<ArrangementHarness base={arrangementProps()} />);
    const arrange = document.querySelector(".ws-arrange") as HTMLElement;

    fireEvent.wheel(arrange, { deltaY: -100, clientX: 400, clientY: 40 });
    expect(arrangeReadout()).toBe("29 BARS");
    fireEvent.wheel(arrange, { deltaY: 100, clientX: 400, clientY: 40 });
    expect(arrangeReadout()).toBe("32 BARS");

    fireEvent.wheel(document.querySelector(".ws-head") as HTMLElement, {
      deltaY: -100,
      clientX: 400,
      clientY: 40,
    });
    expect(arrangeReadout()).toBe("32 BARS");
  });

  it("ignores the wheel when the lane has no width", () => {
    render(<ArrangementHarness base={arrangementProps()} />);
    const arrange = document.querySelector(".ws-arrange") as HTMLElement;
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue({
      ...mockLayout(),
      width: 0,
    });
    fireEvent.wheel(arrange, { deltaY: -100, clientX: 400, clientY: 40 });
    expect(arrangeReadout()).toBe("32 BARS");
  });

  it("registers FIT and fits the whole session", () => {
    const onRegisterFit = vi.fn();
    render(
      <ArrangementHarness
        base={arrangementProps({
          onRegisterFit,
          clips: [
            ...ARR_CLIPS,
            { track: 0, startBar: 9, lengthBars: 100, gainDb: 0, name: "LONG" },
          ],
        })}
      />,
    );

    const fit = onRegisterFit.mock.calls[0][0] as () => void;
    act(() => fit());
    expect(arrangeReadout()).toBe("108 BARS");
  });

  it("fits an empty short session to the minimum window", () => {
    const onRegisterFit = vi.fn();
    render(<ArrangementHarness base={arrangementProps({ onRegisterFit, clips: [] })} />);
    act(() => (onRegisterFit.mock.calls[0][0] as () => void)());
    expect(arrangeReadout()).toBe("16 BARS");
  });

  it("renders compact, culled and note-heavy clips without inventing content", () => {
    const notes = Array.from({ length: 100 }, (_, i) => ({
      startBeat: i / 10,
      lengthBeats: 0.1,
      pitch: 60,
      velocity: 100,
    }));
    render(
      <ArrangementHarness
        base={arrangementProps({
          clips: [
            { track: 0, startBar: 1, lengthBars: 0.5, gainDb: 0, name: "TINY" },
            { track: 0, startBar: 300, lengthBars: 4, gainDb: 0, name: "FAR" },
            { track: 1, startBar: 5, lengthBars: 4, gainDb: 0, name: "LEAD", notes },
          ],
        })}
      />,
    );

    expect(screen.queryByText("FAR")).toBeNull();
    const tiny = screen.getByTitle(/TINY · bar 1/);
    expect(tiny.querySelector(".ws-clip-name")?.textContent).toBe("");
    expect(tiny.querySelector(".ws-clip-meta")).toBeNull();
    expect(document.querySelectorAll(".ws-clip-notes i")).toHaveLength(96);
    expect(document.querySelectorAll(".ws-clip-wave")).toHaveLength(0);
  });

  it("draws the playhead only while it is inside the window", () => {
    const { rerender } = render(<ArrangementHarness base={arrangementProps()} />);
    expect(document.querySelectorAll(".ws-playhead").length).toBeGreaterThan(0);

    rerender(
      <ArrangementHarness
        base={arrangementProps({ transport: { ...ARR_TRANSPORT, positionBar: 200 } })}
      />,
    );
    expect(document.querySelectorAll(".ws-playhead")).toHaveLength(0);
  });

  it("handles the fader popover without letting the clip gesture see it", () => {
    render(<ArrangementHarness base={arrangementProps()} />);
    const volume = screen.getByRole("button", { name: "INTRO volume 0.0 dB" });

    fireEvent.pointerDown(volume);
    fireEvent.click(volume);
    const pop = document.querySelector(".ws-clip-fader-pop") as HTMLElement;
    fireEvent.pointerDown(pop);
    fireEvent.click(pop);
    expect(screen.getByLabelText("INTRO volume")).toBeInTheDocument();

    fireEvent.click(volume);
    expect(volume).toHaveAttribute("aria-expanded", "false");
  });

  it("clamps a loop that would run past the session end", () => {
    render(
      <ArrangementHarness
        base={arrangementProps({
          transport: { ...ARR_TRANSPORT, loopStartBar: 250, loopEndBar: 256 },
        })}
      />,
    );
    const bar = loopbar();
    fireEvent.keyDown(bar, { key: "ArrowRight", shiftKey: true });
    expect(bar).toHaveAttribute("aria-valuetext", "Bars 250 to 256");
  });

  it("renders a zero-length clip without fades or a waveform", () => {
    render(
      <ArrangementHarness
        base={arrangementProps({
          clips: [
            {
              track: 0,
              startBar: 1,
              lengthBars: 0,
              gainDb: 0,
              name: "ZERO",
              fadeInBars: 1,
              fadeOutBars: 1,
              peaks: [],
            },
          ],
        })}
      />,
    );

    expect(screen.getByTitle(/ZERO · bar 1/)).toBeInTheDocument();
    expect(document.querySelectorAll(".ws-clip-wave")).toHaveLength(0);
    expect(document.querySelectorAll(".ws-clip-fade")).toHaveLength(0);
  });

  it("falls back for an unnamed clip, a positive fader and no transport", () => {
    render(
      <ArrangementHarness
        base={arrangementProps({
          transport: undefined,
          clips: [{ track: 0, startBar: 1, lengthBars: 4, gainDb: 5, name: "" }],
        })}
      />,
    );

    expect(screen.getByTitle(/^Clip · bar 1 · 4 bars/)).toBeInTheDocument();
    const volume = screen.getByRole("button", { name: "Clip volume 5.0 dB" });
    fireEvent.click(volume);
    expect(screen.getByLabelText("Clip volume")).toBeInTheDocument();
    expect(screen.getByText("+5.0 dB")).toBeInTheDocument();

    // With no transport, zoom anchors at the window centre.
    const before = arrangeReadout();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(arrangeReadout()).not.toBe(before);
  });

  it("cancels an in-flight height drag when the track is re-dragged or unmounts", () => {
    const { unmount } = render(<ArrangementHarness base={arrangementProps()} />);
    const handle = screen.getByLabelText("Resize DRUMS");

    // A second gesture ends the first one's window listeners.
    fireEvent(handle, pointer("pointerdown", 0, 100));
    fireEvent(handle, pointer("pointerdown", 0, 120));
    fireEvent(window, pointer("pointermove", 0, 140));
    expect(document.querySelectorAll<HTMLElement>(".ws-head")[0]).toHaveStyle({
      height: "68px",
    });

    // Unmounting mid-drag must not leave the listeners pointing at a dead tree.
    unmount();
    fireEvent(window, pointer("pointermove", 0, 200));
  });

  it("ignores ruler and loop gestures with no geometry", () => {
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue({
      ...mockLayout(),
      width: 0,
      height: 0,
    });
    const base = arrangementProps();
    render(<ArrangementHarness base={base} />);

    fireEvent(ruler(), pointer("pointerdown", 100, 20));
    expect(base.onSeek).toHaveBeenLastCalledWith(1);

    fireEvent(loopbar(), pointer("pointerdown", 0, 20));
    fireEvent(loopbar(), pointer("pointermove", 20, 20));
    expect(base.onLoopRange).toBeUndefined();
  });

  it("refuses split requests with no transport, no bar or no room", () => {
    const noTransport = arrangementProps({
      selectedClip: 0,
      onSplitClip: vi.fn(),
      transport: undefined,
    });
    const first = render(<ArrangementHarness base={noTransport} />);
    fireEvent.click(screen.getByRole("button", { name: "SPLIT" }));
    expect(noTransport.onSplitClip).not.toHaveBeenCalled();
    first.unmount();

    const noBar = arrangementProps({
      selectedClip: 0,
      onSplitClip: vi.fn(),
      transport: { ...ARR_TRANSPORT, positionBar: Number.NaN },
    });
    const second = render(<ArrangementHarness base={noBar} />);
    fireEvent.click(screen.getByRole("button", { name: "SPLIT" }));
    expect(noBar.onSplitClip).not.toHaveBeenCalled();
    second.unmount();

    const noRoom = arrangementProps({
      selectedClip: 0,
      onSplitClip: vi.fn(),
      clips: [{ track: 0, startBar: 1, lengthBars: 1, gainDb: 0, name: "SHORT" }],
      transport: { ...ARR_TRANSPORT, positionBar: 2 },
    });
    render(<ArrangementHarness base={noRoom} />);
    fireEvent.click(screen.getByRole("button", { name: "SPLIT" }));
    expect(noRoom.onSplitClip).not.toHaveBeenCalled();
  });

  it("fades a clip that has no fade defaults", () => {
    const base = arrangementProps({ selectedClip: 1, onEditClip: vi.fn() });
    render(<ArrangementHarness base={base} />);
    selectTool("Fade tool (3)");

    fireEvent(clipEls()[1], pointer("pointerdown", 100, 100));
    fireEvent(clipEls()[1], pointer("pointermove", 200, 100));
    fireEvent(clipEls()[1], pointer("pointerup", 200, 100));
    expect(base.onEditClip).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ fadeInBars: 4, trimmed: false }),
    );

    fireEvent(clipEls()[1], pointer("pointerdown", 600, 100));
    fireEvent(clipEls()[1], pointer("pointermove", 500, 100));
    fireEvent(clipEls()[1], pointer("pointerup", 500, 100));
    expect(base.onEditClip).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ fadeOutBars: 4, trimmed: false }),
    );
  });

  it("defaults missing track peaks and arm state", () => {
    render(
      <ArrangementHarness
        base={arrangementProps({
          tracks: [{ ...ARR_TRACKS[0], armed: undefined }],
          transport: { ...ARR_TRANSPORT, trackPeaks: undefined as unknown as number[] },
        })}
      />,
    );
    expect(screen.getByLabelText("Arm DRUMS")).toHaveAttribute("aria-pressed", "false");
    expect(document.querySelector(".ws-head-meter i")).toHaveStyle({ width: "0%" });
  });

  it("shows fade handles on the selected clip and while the fade tool is active", () => {
    render(<ArrangementHarness base={arrangementProps({ selectedClip: 0 })} />);
    expect(document.querySelectorAll(".ws-fade-handle")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Select tool (1)" }));
  });

  it("shows fade handles while the fade tool is active without a selection", () => {
    render(<ArrangementHarness base={arrangementProps()} />);
    expect(document.querySelectorAll(".ws-fade-handle")).toHaveLength(0);
    selectTool("Fade tool (3)");
    // Every clip shows both edges while the fade tool is active.
    expect(document.querySelectorAll(".ws-fade-handle")).toHaveLength(4);
  });

  it("close-zooms to the widest window without overflowing the labels", () => {
    render(<ArrangementHarness base={arrangementProps()} />);
    for (let i = 0; i < 40; i += 1) {
      fireEvent.keyDown(document.body, { key: "-" });
    }
    expect(arrangeReadout()).toBe("256 BARS");
    expect(document.querySelectorAll(".ws-tick-label").length).toBeGreaterThan(0);
  });
});
