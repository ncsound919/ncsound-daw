import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Mixer } from "./Mixer";
import type { TrackInfo, TransportState } from "../types";

const PRESETS = ["VOCAL FOCUS", "808 WEIGHT", "VOCAL PRESENCE", "SUBTRACTIVE", "FULL CHAIN"];

function props(overrides = {}) {
  return {
    tracks: [],
    selectedTrack: 0,
    masterGainDb: 0,
    onSelectTrack: vi.fn(),
    onGain: vi.fn(),
    onPan: vi.fn(),
    onMute: vi.fn(),
    onSolo: vi.fn(),
    onSendA: vi.fn(),
    onSendB: vi.fn(),
    onArm: vi.fn(),
    onMasterGain: vi.fn(),
    onMasterDim: vi.fn(),
    onMasterMono: vi.fn(),
    onRack: vi.fn(),
    ...overrides,
  };
}

function track(overrides: Partial<TrackInfo> = {}): TrackInfo {
  return {
    index: 0,
    name: "DRUMS",
    instrumentName: "kit",
    gainDb: 0,
    pan: 0,
    muted: false,
    soloed: false,
    sendA: 0.2,
    sendB: 0.1,
    inserts: [],
    ...overrides,
  };
}

const TRANSPORT: TransportState = {
  playing: false,
  positionSeconds: 0,
  positionBar: 1,
  bpm: 120,
  loopEnabled: true,
  metronome: false,
  masterPeakLeft: 0.2,
  masterPeakRight: 0.1,
  masterDim: false,
  masterMono: false,
  trackPeaks: [0.3],
};

/** Host-shaped props: one named track and a live transport for meters/faders. */
function hostProps(overrides: Record<string, unknown> = {}) {
  return {
    ...props(),
    tracks: [track()],
    transport: TRANSPORT,
    ...overrides,
  };
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    width: 60,
    height: 200,
    top: 0,
    left: 0,
    right: 60,
    bottom: 200,
    toJSON: () => ({}),
  } as DOMRect);
});

afterEach(() => {
  vi.useRealTimers();
});

const pointer = (type: string, clientY: number) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientY });

describe("Mixer Mixology", () => {
  it("applies the picked preset and shows the host report", async () => {
    const apply = vi.fn().mockResolvedValue("MIXOLOGY / 5 INSERTS APPLIED");
    render(<Mixer {...props()} mixologyPresets={PRESETS} onApplyMixology={apply} />);

    for (const name of PRESETS) {
      expect(
        screen.getByRole("button", { name: "Apply Mixology preset " + name }),
      ).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "Apply Mixology preset 808 WEIGHT" }));
    expect(apply).toHaveBeenCalledWith(1);
    expect(await screen.findByText("MIXOLOGY / 5 INSERTS APPLIED")).toBeInTheDocument();
  });

  it("hides the Mixology section without presets", () => {
    render(<Mixer {...props()} />);
    expect(screen.queryByRole("group", { name: "Mixology presets" })).not.toBeInTheDocument();
  });
});

function tracks(count: number): TrackInfo[] {
  return Array.from({ length: count }, (_, index) => ({
    index,
    name: `Track ${index + 1}`,
    instrumentName: "Synth",
    gainDb: 0,
    pan: 0,
    muted: false,
    soloed: false,
  }));
}

describe("Mixer density", () => {
  it("renders 16 tracks in compact density at 1280", () => {
    render(<Mixer {...props({ tracks: tracks(16), viewportWidth: 1280 })} />);
    expect(screen.getByRole("group", { name: "Mixer" })).toHaveAttribute("data-density", "compact");
  });

  it("stays normal for 8 tracks at 1280", () => {
    render(<Mixer {...props({ tracks: tracks(8), viewportWidth: 1280 })} />);
    expect(screen.getByRole("group", { name: "Mixer" })).toHaveAttribute("data-density", "normal");
  });
});

describe("Mixer fit control", () => {
  it("keeps the user's manual density until the window changes", () => {
    const { rerender } = render(<Mixer {...props({ tracks: tracks(16), viewportWidth: 1280 })} />);

    fireEvent.click(screen.getByRole("button", { name: "Fit strips" }));
    expect(screen.getByRole("group", { name: "Mixer" })).toHaveAttribute("data-density", "normal");

    rerender(<Mixer {...props({ tracks: tracks(16), viewportWidth: 1300 })} />);
    expect(screen.getByRole("group", { name: "Mixer" })).toHaveAttribute("data-density", "compact");
  });
});

function tracksWithInsert(track: number, slot: number, name = "Pro-Q"): TrackInfo[] {
  const list = tracks(track + 1);
  list[track] = {
    ...list[track],
    inserts: Array.from({ length: 8 }, (_, index) => ({
      name: index === slot ? name : "",
      missing: false,
      bypassed: false,
    })),
  };
  return list;
}

describe("Mixer insert bypass", () => {
  it("alt-clicks a loaded slot to bypass it", () => {
    const onBypass = vi.fn();
    render(<Mixer {...props({ tracks: tracksWithInsert(0, 0), onBypass })} />);

    fireEvent.click(screen.getByLabelText(/Insert 1/), { altKey: true });
    expect(onBypass).toHaveBeenCalledWith(0, 0, true);
  });

  it("a plain click still opens the browser instead of bypassing", () => {
    const onBypass = vi.fn();
    const onInsert = vi.fn();
    render(<Mixer {...props({ tracks: tracksWithInsert(0, 0), onBypass, onInsert })} />);

    fireEvent.click(screen.getByLabelText(/Insert 1/));
    expect(onInsert).toHaveBeenCalledWith(0, 0);
    expect(onBypass).not.toHaveBeenCalled();
  });
});

function makeDragData() {
  const store = new Map<string, string>();
  return {
    setData: (type: string, value: string) => {
      store.set(type, value);
    },
    getData: (type: string) => store.get(type) ?? "",
    clearData: () => {
      store.clear();
    },
  };
}

function twoInserts(): TrackInfo[] {
  const list = tracks(1);
  list[0] = {
    ...list[0],
    inserts: Array.from({ length: 8 }, (_, index) => ({
      name: index === 0 ? "Pro-Q" : index === 1 ? "Pro-C" : "",
      missing: false,
      bypassed: false,
    })),
  };
  return list;
}

describe("Mixer insert reorder", () => {
  it("drops slot 0 onto empty slot 2 and calls moveInsert", () => {
    const onMove = vi.fn();
    render(<Mixer {...props({ tracks: twoInserts(), onMove })} />);
    const dt = makeDragData() as unknown as DataTransfer;

    fireEvent.dragStart(screen.getByLabelText("Insert 1 Pro-Q"), { dataTransfer: dt });
    fireEvent.drop(screen.getByLabelText("Insert 3 Insert 3 is empty"), { dataTransfer: dt });
    expect(onMove).toHaveBeenCalledWith(0, 0, 2);
  });

  it("refuses to drop onto a slot that already holds a plugin", () => {
    const onMove = vi.fn();
    render(<Mixer {...props({ tracks: twoInserts(), onMove })} />);
    const dt = makeDragData() as unknown as DataTransfer;

    fireEvent.dragStart(screen.getByLabelText("Insert 1 Pro-Q"), { dataTransfer: dt });
    fireEvent.drop(screen.getByLabelText("Insert 2 Pro-C"), { dataTransfer: dt });
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe("Mixer plugin editor", () => {
  it("opens the editor for a loaded slot", async () => {
    const onOpenEditor = vi.fn().mockResolvedValue({ ok: true });
    render(<Mixer {...props({ tracks: tracksWithInsert(0, 0), onOpenEditor })} />);

    fireEvent.doubleClick(screen.getByLabelText("Insert 1 Pro-Q"));
    expect(onOpenEditor).toHaveBeenCalledWith(0, 0);
  });

  it("surfaces the error when the slot has no plugin", async () => {
    const onOpenEditor = vi.fn().mockResolvedValue({ ok: false, error: "no plugin in slot" });
    render(<Mixer {...props({ tracks: tracksWithInsert(0, 0), onOpenEditor })} />);

    fireEvent.doubleClick(screen.getByLabelText("Insert 1 Pro-Q"));
    expect(await screen.findByRole("alert")).toHaveTextContent("no plugin in slot");
  });
});

describe("Mixer automation read", () => {
  it("toggles AUTO off for the strip's track", () => {
    const onAutomationRead = vi.fn();
    render(<Mixer {...props({ tracks: tracks(3), onAutomationRead })} />);

    fireEvent.click(screen.getByRole("button", { name: "AUTO Track 2" }));
    expect(onAutomationRead).toHaveBeenCalledWith(1, false);
  });

  it("reflects the parked state from the host", () => {
    const list = tracks(1);
    list[0] = { ...list[0], automationRead: false };
    render(<Mixer {...props({ tracks: list, onAutomationRead: vi.fn() })} />);

    expect(screen.getByRole("button", { name: "AUTO Track 1" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

describe("Mixer faders", () => {
  it("drags, wheels, double-clicks and keys a channel fader", () => {
    const onGain = vi.fn();
    render(<Mixer {...hostProps({ onGain })} />);
    const fader = screen.getByRole("slider", { name: "DRUMS gain" });

    fireEvent(fader, pointer("pointerdown", 100));
    expect(onGain).toHaveBeenCalled();
    onGain.mockClear();

    fireEvent(window, pointer("pointermove", 60));
    expect(onGain).toHaveBeenCalled();
    fireEvent(window, pointer("pointercancel", 60));
    expect(fader).not.toHaveClass("is-dragging");

    const wheel = (deltaY: number) => {
      const event = new Event("wheel", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "deltaY", { value: deltaY });
      fireEvent(fader, event);
    };
    wheel(-100);
    expect(onGain).toHaveBeenLastCalledWith(0, 0.5);
    wheel(100);
    expect(onGain).toHaveBeenLastCalledWith(0, -0.5);

    fireEvent.doubleClick(fader);
    expect(onGain).toHaveBeenLastCalledWith(0, 0);

    for (const key of ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]) {
      fireEvent.keyDown(fader, { key });
    }
    expect(onGain).toHaveBeenLastCalledWith(0, 6);
    fireEvent.keyDown(fader, { key: "Tab" });
  });

  it("ignores a pointer-down on a zero-height rail and cleans up on unmount", () => {
    const onGain = vi.fn();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      toJSON: () => ({}),
    } as DOMRect);

    const { unmount } = render(<Mixer {...hostProps({ onGain })} />);
    const fader = screen.getByRole("slider", { name: "DRUMS gain" });
    fireEvent(fader, pointer("pointerdown", 10));
    expect(onGain).not.toHaveBeenCalled();
    unmount();

    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      width: 60,
      height: 200,
      top: 0,
      left: 0,
      right: 60,
      bottom: 200,
      toJSON: () => ({}),
    } as DOMRect);
    const second = render(<Mixer {...hostProps({ onGain })} />);
    fireEvent(screen.getByRole("slider", { name: "DRUMS gain" }), pointer("pointerdown", 150));
    second.unmount();
    expect(() => fireEvent(window, pointer("pointermove", 20))).not.toThrow();
  });

  it("drags the master fader", () => {
    const onMasterGain = vi.fn();
    render(<Mixer {...hostProps({ onMasterGain })} />);
    const fader = screen.getByRole("slider", { name: "Master gain" });
    fireEvent(fader, pointer("pointerdown", 200));
    expect(onMasterGain).toHaveBeenCalledWith(-60);
    fireEvent(window, pointer("pointerup", 200));
    fireEvent.keyDown(fader, { key: "End" });
    expect(onMasterGain).toHaveBeenLastCalledWith(6);
  });
});

describe("Mixer strip controls", () => {
  it("selects, arms, mutes, solos, sends and opens the rack", () => {
    const list = hostProps();
    render(<Mixer {...list} />);

    fireEvent.click(screen.getByRole("region", { name: "DRUMS channel" }));
    expect(list.onSelectTrack).toHaveBeenCalledWith(0);

    fireEvent.click(screen.getByRole("button", { name: "Arm DRUMS" }));
    expect(list.onArm).toHaveBeenCalledWith(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Mute DRUMS" }));
    expect(list.onMute).toHaveBeenCalledWith(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Solo DRUMS" }));
    expect(list.onSolo).toHaveBeenCalledWith(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Rack DRUMS" }));
    expect(list.onRack).toHaveBeenCalledWith(0);
    fireEvent.click(screen.getByRole("button", { name: "AUTO DRUMS" }));
  });

  it("sends pan and send knobs through the callbacks", () => {
    const list = hostProps();
    render(<Mixer {...list} />);
    for (const [name, key] of [
      ["Pan", "onPan"],
      ["Reverb send", "onSendA"],
      ["Delay send", "onSendB"],
    ] as const) {
      fireEvent.keyDown(screen.getByRole("slider", { name }), { key: "ArrowUp" });
      expect(list[key]).toHaveBeenCalledWith(0, expect.any(Number));
    }
  });

  it("cycles the insert bank and labels missing plug-ins", () => {
    const inserts = Array.from({ length: 8 }, (_, slot) => ({
      name: slot === 0 ? "Overlay Delay" : slot === 5 ? "Gone" : "",
      missing: slot === 5,
      bypassed: slot === 0,
    }));
    render(<Mixer {...hostProps({ tracks: [track({ inserts })] })} />);

    expect(screen.getByLabelText("Insert 1 Overlay Delay")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Switch insert bank" }));
    expect(screen.getByLabelText("Insert 6 Gone is missing")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Switch insert bank" }));
    expect(screen.getByLabelText("Insert 1 Overlay Delay")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("disables insert slots with no host route and surfaces editor rejections", async () => {
    const { unmount } = render(<Mixer {...hostProps()} />);
    expect(screen.getByLabelText("Insert 1 Insert 1 is empty")).toBeDisabled();
    unmount();

    const onOpenEditor = vi.fn().mockRejectedValue(new Error("no host"));
    render(
      <Mixer
        {...hostProps({
          tracks: [track({ inserts: [{ name: "Overlay Delay" }] })],
          onOpenEditor,
        })}
      />,
    );
    fireEvent.doubleClick(screen.getByLabelText("Insert 1 Overlay Delay"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Editor unavailable");
  });

  it("refuses malformed and cross-track insert drops", () => {
    const onMove = vi.fn();
    const two = [
      track({
        index: 0,
        inserts: [{ name: "Overlay Delay" }],
      }),
      track({ index: 1, name: "BASS", inserts: [{ name: "Pro-Q" }] }),
    ];
    render(<Mixer {...hostProps({ tracks: two, onMove })} />);

    const store = new Map<string, string>();
    const dt = {
      setData: (type: string, value: string) => store.set(type, value),
      getData: (type: string) => store.get(type) ?? "",
    } as unknown as DataTransfer;

    fireEvent.dragStart(screen.getByLabelText("Insert 1 Overlay Delay"), { dataTransfer: dt });
    fireEvent.drop(screen.getAllByLabelText("Insert 2 Insert 2 is empty")[1], { dataTransfer: dt });
    expect(onMove).not.toHaveBeenCalled();

    store.set("application/x-nc-insert", "garbage");
    fireEvent.drop(screen.getAllByLabelText("Insert 2 Insert 2 is empty")[1], { dataTransfer: dt });
    expect(onMove).not.toHaveBeenCalled();

    store.set("application/x-nc-insert", "1:0");
    fireEvent.drop(screen.getAllByLabelText("Insert 2 Insert 2 is empty")[0], { dataTransfer: dt });
    expect(onMove).not.toHaveBeenCalled();

    store.set("application/x-nc-insert", "0:0");
    fireEvent.drop(screen.getByLabelText("Insert 1 Overlay Delay"), { dataTransfer: dt });
    expect(onMove).not.toHaveBeenCalled();
  });

  it("opens the master rack, insert, strip and monitoring controls", () => {
    const list = hostProps({
      onMasterRack: vi.fn(),
      onMasterInsert: vi.fn(),
      onOpenStrip: vi.fn(),
      onOpenMasterPanel: vi.fn(),
    });
    const { rerender } = render(<Mixer {...list} />);

    fireEvent.click(screen.getByRole("button", { name: "Open master rack" }));
    expect(list.onMasterRack).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Load master insert" }));
    expect(list.onMasterInsert).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Channel strip" }));
    expect(list.onOpenStrip).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Master rack" }));
    expect(list.onOpenMasterPanel).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Dim master output" }));
    expect(list.onMasterDim).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Mono master output" }));
    expect(list.onMasterMono).toHaveBeenCalledWith(true);

    expect(screen.getByRole("button", { name: "Master A/B" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Automix" })).toBeDisabled();

    rerender(<Mixer {...hostProps()} />);
    expect(screen.getByRole("button", { name: "Load master insert" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Channel strip" })).not.toBeInTheDocument();
  });
});

describe("Mixer meters and master visualiser", () => {
  it("holds a falling peak for 900 ms and marks clipping", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <Mixer {...hostProps({ transport: { ...TRANSPORT, trackPeaks: [0.99] } })} />,
    );
    const hold = document.querySelector(".ws-meter-hold") as HTMLElement;
    const high = hold.style.bottom;
    expect(document.querySelector(".ws-meter-col.is-clip")).not.toBeNull();

    rerender(<Mixer {...hostProps({ transport: { ...TRANSPORT, trackPeaks: [0.1] } })} />);
    expect((document.querySelector(".ws-meter-hold") as HTMLElement).style.bottom).toBe(high);
    act(() => vi.advanceTimersByTime(900));
    expect((document.querySelector(".ws-meter-hold") as HTMLElement).style.bottom).not.toBe(high);
  });

  it("cycles spectrum, LUFS and stereo readouts from the keyboard and pointer", () => {
    render(<Mixer {...hostProps()} />);
    const viz = screen.getByRole("button", { name: /Master spectrum readout/ });
    fireEvent.click(viz);
    expect(screen.getByRole("button", { name: /Master lufs readout/ })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("button", { name: /Master lufs readout/ }), {
      key: "Enter",
    });
    expect(screen.getByRole("button", { name: /Master stereo readout/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Master stereo readout/ }));
    expect(screen.getByRole("button", { name: /Master spectrum readout/ })).toBeInTheDocument();
  });

  it("opens and closes the large visualiser", () => {
    render(<Mixer {...hostProps()} />);
    fireEvent.doubleClick(screen.getByRole("group", { name: "Master visualizer" }));
    expect(screen.getByRole("dialog", { name: "Master visualizer large" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "CLOSE" }));
    expect(
      screen.queryByRole("dialog", { name: "Master visualizer large" }),
    ).not.toBeInTheDocument();

    fireEvent.doubleClick(screen.getByRole("group", { name: "Master visualizer" }));
    fireEvent.click(screen.getByRole("dialog", { name: "Master visualizer large" }));
    expect(
      screen.queryByRole("dialog", { name: "Master visualizer large" }),
    ).not.toBeInTheDocument();
  });

  it("shows honest mastering tips for no signal, hot peaks, gain, dim and mono", () => {
    const { rerender } = render(
      <Mixer
        {...hostProps({ transport: { ...TRANSPORT, masterPeakLeft: 0, masterPeakRight: 0 } })}
      />,
    );
    expect(screen.getByText(/No signal yet/)).toBeInTheDocument();
    expect(screen.getByText(/Industry target/)).toBeInTheDocument();

    rerender(
      <Mixer
        {...hostProps({
          masterGainDb: 5,
          transport: {
            ...TRANSPORT,
            masterPeakLeft: 1.4,
            masterPeakRight: 1.4,
            masterDim: true,
            masterMono: true,
          },
        })}
      />,
    );
    expect(screen.getByText(/is over −1/)).toBeInTheDocument();
    expect(screen.getByText(/is hot/)).toBeInTheDocument();
    expect(screen.getByText(/Master gain \+5.0/)).toBeInTheDocument();
    expect(screen.getByText(/DIM is on/)).toBeInTheDocument();
    expect(screen.getByText(/MONO is on/)).toBeInTheDocument();

    rerender(
      <Mixer
        {...hostProps({
          transport: { ...TRANSPORT, masterPeakLeft: 0.8, masterPeakRight: 0.2 },
        })}
      />,
    );
    expect(screen.getByText(/leave 1 dB of true-peak headroom/)).toBeInTheDocument();

    rerender(
      <Mixer
        {...hostProps({
          transport: { ...TRANSPORT, masterPeakLeft: 0.2, masterPeakRight: 0.2 },
        })}
      />,
    );
    expect(screen.getByText(/quiet for streaming/)).toBeInTheDocument();
  });
});

describe("Mixer optional host data and failures", () => {
  it("renders without a transport, inserts or an empty Mixology list", () => {
    render(
      <Mixer
        {...hostProps({
          transport: undefined,
          tracks: [{ ...track(), inserts: undefined }],
          mixologyPresets: [],
        })}
      />,
    );
    expect(screen.getByRole("group", { name: "Mixer" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Mixology presets" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dim master output" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("leaves a double-click alone and ignores drags without a move route", () => {
    const inserts = [{ name: "Overlay Delay", missing: false }];
    render(<Mixer {...hostProps({ tracks: [track({ inserts })] })} />);

    const viz = screen.getByRole("button", { name: /Master spectrum readout/ });
    fireEvent.click(viz, { detail: 2 });
    expect(screen.getByRole("button", { name: /Master spectrum readout/ })).toBeInTheDocument();

    const store = new Map<string, string>();
    const dt = {
      setData: (type: string, value: string) => store.set(type, value),
      getData: (type: string) => store.get(type) ?? "",
    } as unknown as DataTransfer;
    const slot = screen.getByLabelText("Insert 1 Overlay Delay");
    fireEvent.dragStart(slot, { dataTransfer: dt });
    fireEvent.drop(screen.getByLabelText("Insert 2 Insert 2 is empty"), { dataTransfer: dt });
    expect(store.size).toBe(0);
  });

  it("logs a rejected preset instead of throwing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const apply = vi.fn().mockRejectedValue(new Error("no host"));
    render(<Mixer {...hostProps({ mixologyPresets: ["VOCAL FOCUS"], onApplyMixology: apply })} />);
    fireEvent.click(screen.getByRole("button", { name: "Apply Mixology preset VOCAL FOCUS" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(error).toHaveBeenCalled();
  });
});
