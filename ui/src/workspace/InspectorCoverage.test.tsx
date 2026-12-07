import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChannelParams, TrackInfo, TransportState } from "../types";
import { Inspector } from "./Inspector";

const PITCH = { transpose: 0, pitchCents: 5, tuningHz: 440 };

const TRACK: TrackInfo = {
  index: 0,
  name: "DRUMS",
  instrumentName: "kit",
  gainDb: -3,
  pan: -0.2,
  muted: false,
  soloed: false,
  armed: true,
  width: 80,
  sendA: 0.2,
  sendB: 0.1,
  inserts: [{ name: "Overlay Delay", missing: false }],
};

const TRANSPORT: TransportState = {
  playing: false,
  positionSeconds: 0,
  positionBar: 1,
  bpm: 120,
  loopEnabled: true,
  metronome: false,
  masterPeakLeft: 0,
  masterPeakRight: 0,
  masterDim: false,
  masterMono: false,
  trackPeaks: [0.4],
};

const CHANNEL = {
  hpfFreq: 80,
  compThresh: -20,
  outputDb: 0,
} as ChannelParams;

function props(overrides: Record<string, unknown> = {}) {
  return {
    track: TRACK,
    transport: TRANSPORT,
    onGain: vi.fn(),
    onPan: vi.fn(),
    onMute: vi.fn(),
    onSolo: vi.fn(),
    onArm: vi.fn(),
    onSendA: vi.fn(),
    onSendB: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Inspector", () => {
  it("shows the channel, sends, strip and output sections", () => {
    render(
      <Inspector
        {...props({
          channel: CHANNEL,
          onChannelParam: vi.fn(),
          pitch: PITCH,
          onPitch: vi.fn(),
          instrumentPitch: PITCH,
          onInstrumentPitch: vi.fn(),
          onPitchSync: vi.fn(),
        })}
      />,
    );

    expect(screen.getByText("DRUMS")).toBeInTheDocument();
    expect(screen.getByText(/TRACK 1 · kit/)).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getByText("L20")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Arm DRUMS" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Mute DRUMS" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Solo DRUMS" })).toBeInTheDocument();

    for (const label of ["Reverb", "Delay", "HPF", "Comp", "Out", "Gain", "Pan"]) {
      expect(screen.getAllByRole("slider", { name: label }).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("TRACK 1 PITCH")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Instrument follows track pitch" }),
    ).toBeInTheDocument();
  });

  it("routes mute, solo, arm, gain, pan, sends, channel and MIDI learn", () => {
    const list = props({ channel: CHANNEL, onChannelParam: vi.fn(), onMidiLearn: vi.fn() });
    render(<Inspector {...list} />);

    fireEvent.click(screen.getByRole("button", { name: "Arm DRUMS" }));
    expect(list.onArm).toHaveBeenCalledWith(0, false);
    fireEvent.click(screen.getByRole("button", { name: "Mute DRUMS" }));
    expect(list.onMute).toHaveBeenCalledWith(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Solo DRUMS" }));
    expect(list.onSolo).toHaveBeenCalledWith(0, true);

    for (const label of ["Gain", "Pan", "Reverb", "Delay", "HPF", "Comp", "Out"]) {
      fireEvent.keyDown(screen.getAllByRole("slider", { name: label })[0], { key: "ArrowUp" });
    }
    expect(list.onGain).toHaveBeenCalled();
    expect(list.onPan).toHaveBeenCalled();
    expect(list.onSendA).toHaveBeenCalledWith(0, expect.any(Number));
    expect(list.onSendB).toHaveBeenCalledWith(0, expect.any(Number));
    expect(list.onChannelParam).toHaveBeenCalledWith("hpfFreq", expect.any(Number));

    fireEvent.click(screen.getByRole("button", { name: "LEARN hpfFreq" }));
    expect(list.onMidiLearn).toHaveBeenCalledWith("hpfFreq");
    fireEvent.click(screen.getByRole("button", { name: "LEARN compThresh" }));
    fireEvent.click(screen.getByRole("button", { name: "LEARN outputDb" }));
    expect(list.onMidiLearn).toHaveBeenCalledTimes(3);
  });

  it("toggles pitch sync from the output section", () => {
    const onPitchSync = vi.fn();
    render(
      <Inspector
        {...props({
          pitch: PITCH,
          onPitch: vi.fn(),
          instrumentPitch: PITCH,
          onInstrumentPitch: vi.fn(),
          onPitchSync,
          pitchSync: false,
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Instrument follows track pitch" }));
    expect(onPitchSync).toHaveBeenCalledWith(true);
  });

  it("switches insert banks and loads empty slots", () => {
    const inserts = Array.from({ length: 8 }, (_, slot) => ({
      name: slot === 0 ? "Overlay Delay" : slot === 5 ? "Overlay Reverb" : "",
      missing: false,
    }));
    const onInsert = vi.fn();
    render(<Inspector {...props({ track: { ...TRACK, inserts }, onInsert })} />);

    expect(document.querySelectorAll(".ws-ins-slot")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Show inserts 5–8" }));
    expect(screen.getByLabelText("Overlay Reverb")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Insert 7 — empty"));
    expect(onInsert).toHaveBeenCalledWith(6);

    fireEvent.click(screen.getByLabelText("Overlay Reverb"));
    expect(document.querySelector(".ws-editor-title")).toHaveTextContent("Overlay Reverb");
    expect(screen.getByRole("button", { name: "PARAMS" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "LOAD / REPLACE" }));
    expect(onInsert).toHaveBeenCalledWith(5);
  });

  it("fits, zooms and flips between faceplate and parameter list", () => {
    class ResizeObserverStub {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe() {
        this.callback([], this as unknown as ResizeObserver);
      }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);

    render(<Inspector {...props()} />);
    expect(document.querySelector(".ws-editor-title")).toHaveTextContent("Overlay Delay");
    expect(screen.getByRole("button", { name: "PARAMS" })).toBeInTheDocument();
    expect(document.querySelector(".ws-editor-face")).not.toBeNull();
    expect(document.querySelector(".ws-editor-face")).toHaveAttribute("inert", "");

    fireEvent.click(screen.getByRole("button", { name: "Enlarge plug-in editor" }));
    expect(screen.getByText("70%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Shrink plug-in editor" }));
    expect(screen.getByText("65%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "PARAMS" }));
    expect(document.querySelectorAll(".ws-editor-param").length).toBeGreaterThan(10);
    expect(screen.getByRole("button", { name: "FACE" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "FACE" }));
    expect(document.querySelector(".ws-editor-face")).not.toBeNull();
  });

  it("explains a foreign plug-in and a missing insert honestly", () => {
    const { rerender } = render(
      <Inspector
        {...props({ track: { ...TRACK, inserts: [{ name: "Pro-Q 3", missing: false }] } })}
      />,
    );
    expect(screen.getByText(/opens in the browser/)).toBeInTheDocument();

    rerender(
      <Inspector {...props({ track: { ...TRACK, inserts: [{ name: "Lost", missing: true }] } })} />,
    );
    expect(screen.getByLabelText("Lost — missing")).toBeInTheDocument();
    expect(screen.getByText(/opens in the browser/)).toBeInTheDocument();
  });

  it("lists disabled slots when there is no load route", () => {
    const inserts = [{ name: "", missing: false }];
    render(<Inspector {...props({ track: { ...TRACK, inserts } })} />);
    const slot = screen.getByTitle("Insert 1 — empty");
    expect(slot).toHaveAttribute("aria-disabled", "true");
  });

  it("renders compact mode without the strip switches and handles an empty track", () => {
    const { unmount } = render(<Inspector {...props({ compact: true })} />);
    expect(screen.queryByRole("button", { name: "Arm DRUMS" })).not.toBeInTheDocument();
    expect(document.querySelector(".ws-inspector.is-compact")).not.toBeNull();
    unmount();

    render(
      <Inspector
        track={undefined}
        onGain={vi.fn()}
        onPan={vi.fn()}
        onMute={vi.fn()}
        onSolo={vi.fn()}
        onArm={vi.fn()}
        onSendA={vi.fn()}
        onSendB={vi.fn()}
      />,
    );
    expect(screen.getByText("No track selected")).toBeInTheDocument();
  });
});
