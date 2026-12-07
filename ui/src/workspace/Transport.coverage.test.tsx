import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TransportState } from "../types";
import { Transport } from "./Transport";
import { mockLayout } from "../test/panel";

const PITCH = { transpose: 0, pitchCents: 0, tuningHz: 440 };

const TRANSPORT: TransportState = {
  playing: false,
  positionSeconds: 0,
  positionBar: 2.5,
  bpm: 128,
  loopEnabled: true,
  metronome: false,
  masterPeakLeft: 0.2,
  masterPeakRight: 0.1,
  masterDim: false,
  masterMono: false,
  trackPeaks: [],
};

function props(overrides: Partial<React.ComponentProps<typeof Transport>> = {}) {
  return {
    transport: TRANSPORT,
    onPlay: vi.fn(),
    onStop: vi.fn(),
    onRewind: vi.fn(),
    onBpm: vi.fn(),
    onLoop: vi.fn(),
    onMetronome: vi.fn(),
    ...overrides,
  };
}

const pointer = (type: string, clientX = 0, clientY = 100, extra: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, ...extra });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout());
  (HTMLElement.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture =
    vi.fn();
  (
    HTMLElement.prototype as unknown as { releasePointerCapture: () => void }
  ).releasePointerCapture = vi.fn();
});

describe("Transport coverage", () => {
  it("shows the musical position and master peak in dBFS", () => {
    render(<Transport {...props()} />);

    expect(screen.getByText("002|03|000")).toBeInTheDocument();
    const meter = screen.getByRole("meter", { name: "Master peak" });
    expect(meter).toHaveAttribute("aria-valuetext", "-14.0 dBFS");
    expect(screen.getByText("-14.0")).toBeInTheDocument();
  });

  it("reads silence as an em dash instead of a fabricated floor", () => {
    render(
      <Transport
        {...props({ transport: { ...TRANSPORT, masterPeakLeft: 0, masterPeakRight: 0.0009 } })}
      />,
    );
    const meter = screen.getByRole("meter", { name: "Master peak" });
    expect(meter).toHaveAttribute("aria-valuetext", "silent");
    expect(meter).toHaveAttribute("aria-valuenow", "-60");
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("clamps an over-hot master peak at 0 dBFS", () => {
    render(
      <Transport
        {...props({ transport: { ...TRANSPORT, masterPeakLeft: 4, masterPeakRight: 1 } })}
      />,
    );
    expect(screen.getByRole("meter", { name: "Master peak" })).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  });

  it("drives every transport button", () => {
    const list = props();
    render(<Transport {...list} />);

    fireEvent.click(screen.getByRole("button", { name: "Return to bar 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    fireEvent.click(screen.getByRole("button", { name: "Toggle loop" }));
    fireEvent.click(screen.getByRole("button", { name: "Toggle metronome" }));

    expect(list.onRewind).toHaveBeenCalledTimes(1);
    expect(list.onStop).toHaveBeenCalledTimes(1);
    expect(list.onPlay).toHaveBeenCalledWith(true);
    expect(list.onLoop).toHaveBeenCalledWith(false);
    expect(list.onMetronome).toHaveBeenCalledWith(true);
  });

  it("shows pause while playing and records when the host route exists", () => {
    const onRecord = vi.fn();
    const onPlay = vi.fn();
    const { rerender } = render(
      <Transport
        {...props({
          transport: { ...TRANSPORT, playing: true },
          onRecord,
          onPlay,
          recording: false,
        })}
      />,
    );

    const pause = screen.getByRole("button", { name: "Pause" });
    expect(pause).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pause);
    expect(onPlay).toHaveBeenCalledWith(false);

    const record = screen.getByRole("button", { name: "Record" });
    expect(record).not.toBeDisabled();
    fireEvent.click(record);
    expect(onRecord).toHaveBeenCalledWith(true);

    rerender(
      <Transport
        {...props({
          transport: { ...TRANSPORT, playing: true },
          onRecord,
          onPlay,
          recording: true,
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Record" }));
    expect(onRecord).toHaveBeenLastCalledWith(false);
  });

  it("keeps record disabled and explains why without a host route", () => {
    render(<Transport {...props()} />);

    const record = screen.getByRole("button", { name: "Record" });
    expect(record).toBeDisabled();
    expect(record).toHaveAttribute("title", "Recording is not available");
  });

  it("drags the tempo, with a fine drag when shift is held", () => {
    const list = props();
    render(<Transport {...list} />);
    const tempo = screen.getByRole("spinbutton", { name: "Tempo" });

    fireEvent(tempo, pointer("pointerdown", 0, 100));
    fireEvent(tempo, pointer("pointermove", 0, 80));
    expect(list.onBpm).toHaveBeenLastCalledWith(133);

    fireEvent(tempo, pointer("pointermove", 0, 60, { shiftKey: true }));
    expect(list.onBpm).toHaveBeenLastCalledWith(130);

    fireEvent(tempo, pointer("pointerup", 0, 60));
    fireEvent(tempo, pointer("pointermove", 0, 20));
    expect(list.onBpm).toHaveBeenCalledTimes(2);
  });

  it("clamps a tempo drag to the engine's 20..300 range", () => {
    const list = props();
    render(<Transport {...list} />);
    const tempo = screen.getByRole("spinbutton", { name: "Tempo" });

    fireEvent(tempo, pointer("pointerdown", 0, 100));
    fireEvent(tempo, pointer("pointermove", 0, 5000));
    expect(list.onBpm).toHaveBeenLastCalledWith(20);

    fireEvent(tempo, pointer("pointermove", 0, -5000));
    expect(list.onBpm).toHaveBeenLastCalledWith(300);

    fireEvent(tempo, pointer("pointercancel"));
    fireEvent(tempo, pointer("pointermove", 0, 0));
    expect(list.onBpm).toHaveBeenCalledTimes(2);
  });

  it("resets the tempo on double-click and handles every tempo key", () => {
    const list = props();
    render(<Transport {...list} />);
    const tempo = screen.getByRole("spinbutton", { name: "Tempo" });

    fireEvent.doubleClick(tempo);
    expect(list.onBpm).toHaveBeenLastCalledWith(120);

    const cases: [string, boolean, number][] = [
      ["ArrowUp", false, 129],
      ["ArrowRight", false, 129],
      ["ArrowUp", true, 128.1],
      ["ArrowDown", false, 127],
      ["ArrowLeft", false, 127],
      ["PageUp", false, 138],
      ["PageDown", false, 118],
      ["Home", false, 20],
      ["End", false, 300],
    ];
    for (const [key, shiftKey, expected] of cases) {
      fireEvent.keyDown(tempo, { key, shiftKey });
      expect(list.onBpm).toHaveBeenLastCalledWith(expected);
    }

    const calls = list.onBpm.mock.calls.length;
    fireEvent.keyDown(tempo, { key: "a" });
    expect(list.onBpm).toHaveBeenCalledTimes(calls);
  });

  it("clamps tempo keys at the range ends", () => {
    const atFloor = props({ transport: { ...TRANSPORT, bpm: 20 } });
    const { unmount } = render(<Transport {...atFloor} />);
    fireEvent.keyDown(screen.getByRole("spinbutton", { name: "Tempo" }), { key: "ArrowDown" });
    expect(atFloor.onBpm).toHaveBeenLastCalledWith(20);
    unmount();

    const atCeiling = props({ transport: { ...TRANSPORT, bpm: 300 } });
    render(<Transport {...atCeiling} />);
    fireEvent.keyDown(screen.getByRole("spinbutton", { name: "Tempo" }), { key: "ArrowUp" });
    expect(atCeiling.onBpm).toHaveBeenLastCalledWith(300);
  });

  it("carries the global pitch control only when the host wires it", () => {
    const onGlobalPitch = vi.fn();
    const { rerender } = render(<Transport {...props()} />);
    expect(screen.queryByRole("group", { name: "Global pitch" })).toBeNull();

    rerender(<Transport {...props({ globalPitch: PITCH, onGlobalPitch })} />);
    // The section and the shared pitch knob group both carry the name.
    expect(document.querySelector(".ws-transport-pitch")).not.toBeNull();
    expect(screen.getAllByRole("group", { name: "Global pitch" }).length).toBeGreaterThan(0);
  });

  it("renders a fractional position with its bar/beat/tick readout", () => {
    render(<Transport {...props({ transport: { ...TRANSPORT, positionBar: 1.5 } })} />);
    expect(screen.getByText("001|03|000")).toBeInTheDocument();
  });
});
