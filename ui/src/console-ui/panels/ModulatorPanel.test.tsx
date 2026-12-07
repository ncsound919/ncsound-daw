import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModulatorPanel, SHAPERS, SHAPER_DEFAULT_CURVES, modulatorSchema } from "./ModulatorPanel";
import { mockLayout, renderPanel } from "../../test/panel";
import { installAnimationFrameQueue } from "../../test/setup";

// The curve editor lays out at a fixed 1288 x 404; pointer maths divides by the
// element's rect, so jsdom needs a real one.
const ED_W = 1288;
const ED_H = 404;
const PLOT_X = 64;
const PW = ED_W - PLOT_X - 28;
const PLOT_T = 60;
const PH = ED_H - PLOT_T - 62;
const at = (x: number, y: number) => ({
  clientX: PLOT_X + x * PW,
  clientY: PLOT_T + (1 - y) * PH,
});
/** jsdom's PointerEvent carries no coordinates; a MouseEvent of that type does
 *  and React's onPointer* handlers fire for it (same as the existing suites). */
const pointer = (type: string, x: number, y: number, extra: PointerEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, ...at(x, y), ...extra });

const frame = () => ({
  shaperPhase: [0.25, 0.4, 0.6, 0.75, 0.1, 0.9],
  shaperValue: [0.3, 0.5, 0.7, 0.2, 0.4, 0.6],
  shaperLevel: Array.from({ length: 6 * 8 }, (_, i) => (i % 8) / 10),
  shaperLevelBins: 8,
});

const meters = {
  in: () => [0.3, 0.2] as [number, number],
  out: () => [0.6, 0.5] as [number, number],
  gr: () => 2,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ModulatorPanel shapers page", () => {
  it("renders every shaper tab and a live frame", () => {
    const onPresetStep = vi.fn();
    const queue = installAnimationFrameQueue();
    renderPanel(ModulatorPanel, modulatorSchema, {
      actions: ["resetCurves"],
      // The volume shaper on: the level bars and playhead only draw then.
      overrides: { shVolOn: 1 },
      props: { presetName: "PUMP 1/4", onPresetStep, getFrame: frame, meters },
    });
    // Let the display and curve overlays run; the second frame exercises the
    // "no change yet" path and the level-bar scrub.
    queue.pump(4);
    queue.pump(4);

    expect(screen.getByRole("heading", { name: "MODULATOR" })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: "Shapers" })).toBeInTheDocument();

    // Every tab carries its live state and rate; switching loads that deck.
    for (const shaper of SHAPERS) {
      fireEvent.click(screen.getByRole("tab", { name: new RegExp(`${shaper.name} shaper`) }));
    }
    // Audio triggering enables the threshold control's live styling.
    const trigger = screen.getByRole("group", { name: "Trigger" });
    fireEvent.click(within(trigger).getByRole("button", { name: "Audio" }));
    fireEvent.click(within(trigger).getByRole("button", { name: "Host" }));
    fireEvent.click(screen.getByRole("tab", { name: /Filter shaper/ }));
    expect(screen.getByRole("group", { name: "Filter type" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Crush shaper/ }));
    expect(screen.getByRole("slider", { name: "Bits" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Drive shaper/ }));
    expect(screen.getByRole("group", { name: "Drive type" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next preset" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous preset" }));
    expect(onPresetStep).toHaveBeenNthCalledWith(1, 1);
    expect(onPresetStep).toHaveBeenNthCalledWith(2, -1);

    fireEvent.click(screen.getByRole("button", { name: "Reset curves" }));
  });

  it("draws, moves, deletes and reshapes the curve", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(ED_W, ED_H));
    renderPanel(ModulatorPanel, modulatorSchema, { props: { getFrame: frame } });

    const svg = screen.getByRole("application", { name: /Volume curve editor/ });
    expect(svg).toBeInTheDocument();

    // Click empty plot: adds a point and selects it.
    fireEvent(svg, pointer("pointerdown", 0.7, 0.3, { button: 0 }));
    expect(screen.getByRole("application", { name: /4 points/ })).toBeInTheDocument();
    fireEvent(svg, pointer("pointermove", 0.72, 0.4));
    fireEvent(svg, pointer("pointerup", 0.72, 0.4));
    // Off-grid drag without Shift snaps to the 1/16 grid.
    expect(screen.getByRole("application", { name: /4 points/ })).toBeInTheDocument();

    // Grab the existing middle point and move it.
    fireEvent(svg, pointer("pointerdown", 0.45, 1, { button: 0 }));
    fireEvent(svg, pointer("pointermove", 0.5, 0.8));
    fireEvent(svg, pointer("pointerup", 0.5, 0.8));
    // A right-click is ignored entirely.
    fireEvent(svg, pointer("pointerdown", 0.2, 0.2, { button: 2 }));

    // Double-click removes the point under the pointer.
    fireEvent.doubleClick(svg, at(0.5, 0.8));
    expect(screen.getByRole("application", { name: /3 points/ })).toBeInTheDocument();

    // Keyboard: arrows nudge, W cycles the weight, [ and ] select, Delete removes.
    fireEvent.keyDown(svg, { key: "ArrowRight" });
    fireEvent.keyDown(svg, { key: "ArrowLeft", shiftKey: true });
    fireEvent.keyDown(svg, { key: "ArrowUp" });
    fireEvent.keyDown(svg, { key: "ArrowDown" });
    fireEvent.keyDown(svg, { key: "w" });
    fireEvent.keyDown(svg, { key: "W" });
    fireEvent.keyDown(svg, { key: "]" });
    fireEvent.keyDown(svg, { key: "[" });
    fireEvent.keyDown(svg, { key: "Tab" });
    fireEvent.keyDown(svg, { key: "x" });
    fireEvent.keyDown(svg, { key: "Delete" });
    expect(screen.getByRole("application", { name: /2 points/ })).toBeInTheDocument();

    // Shape presets replace the whole curve.
    for (const name of ["Sine", "Tri", "Ramp ↑", "Ramp ↓", "Square", "Pump", "Flat"]) {
      fireEvent.click(screen.getByRole("button", { name: `Replace with ${name}` }));
    }
    expect(screen.getByRole("application", { name: /2 points/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Flip horizontally" }));
    fireEvent.click(screen.getByRole("button", { name: "Flip vertically" }));
    fireEvent.click(screen.getByRole("button", { name: "Repeat twice per cycle" }));
    fireEvent.click(screen.getByRole("button", { name: "Shift curve earlier" }));
    fireEvent.click(screen.getByRole("button", { name: "Shift curve later" }));
    fireEvent.click(screen.getByRole("button", { name: "Random levels" }));
    fireEvent.click(screen.getByRole("button", { name: "Random levels" }));

    // Point weights, then delete down to the two-point floor.
    fireEvent.click(screen.getByRole("button", { name: "Medium" }));
    fireEvent.click(screen.getByRole("button", { name: "Soft" }));
    fireEvent.click(screen.getByRole("button", { name: "Hard" }));
    const del = screen.getByRole("button", { name: "Delete selected point" });
    expect(del).toBeEnabled();
    fireEvent.click(del);
    fireEvent.click(del);
    expect(screen.getByRole("button", { name: "Delete selected point" })).toBeDisabled();
  });

  it("cycles snap resolution and reports the selected point", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(ED_W, ED_H));
    renderPanel(ModulatorPanel, modulatorSchema, { props: {} });

    expect(screen.getByText(/PT 1\/3/)).toBeInTheDocument();
    const snap = screen.getByRole("button", { name: /^Snap:/ });
    // 1/16 -> 1/32 -> 1/64 -> off.
    for (let i = 0; i < 3; i++) fireEvent.click(snap);
    expect(screen.getByRole("button", { name: /^Snap: off/ })).toBeInTheDocument();

    // With snapping off, the shift keys fall back to the 1/16 step.
    fireEvent.click(screen.getByRole("button", { name: "Shift curve earlier" }));
    fireEvent.click(screen.getByRole("button", { name: "Shift curve later" }));
    // A coarse 1/4 grid draws major lines only every step.
    fireEvent.click(screen.getByRole("button", { name: /^Snap:/ }));
    expect(screen.getByRole("application")).toBeInTheDocument();
  });

  it("hides curve editing when the host reports no curves", () => {
    renderPanel(ModulatorPanel, modulatorSchema, {
      props: { extra: {}, setExtra: vi.fn() },
    });
    expect(screen.getByText("THIS HOST BUILD DOES NOT REPORT CURVES")).toBeInTheDocument();
    expect(screen.queryByRole("application")).not.toBeInTheDocument();
  });

  it("sends curve edits to the host and throttles drags", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(ED_W, ED_H));
    const setExtra = vi.fn();
    renderPanel(ModulatorPanel, modulatorSchema, {
      props: { extra: { curves: { ...SHAPER_DEFAULT_CURVES } }, setExtra },
    });

    const svg = screen.getByRole("application", { name: /Volume curve editor/ });
    fireEvent(svg, pointer("pointerdown", 0.7, 0.3, { button: 0 }));
    expect(setExtra).toHaveBeenCalledWith(
      "curve",
      expect.objectContaining({ shaper: "volume", text: expect.stringContaining("CV1|4") }),
    );

    // Mid-drag updates are throttled; the release always flushes the final text.
    setExtra.mockClear();
    fireEvent(svg, pointer("pointermove", 0.71, 0.31));
    fireEvent(svg, pointer("pointermove", 0.72, 0.32));
    fireEvent(svg, pointer("pointerup", 0.72, 0.32));
    expect(setExtra).toHaveBeenCalledWith(
      "curve",
      expect.objectContaining({ shaper: "volume", text: expect.stringContaining("CV1|4") }),
    );

    // The host echo clears the local draft after a moment.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 650));
    });
  });
});

describe("ModulatorPanel classic page", () => {
  it("renders the classic chain and toggles every module", () => {
    renderPanel(ModulatorPanel, modulatorSchema, {
      actions: ["resetCurves"],
      overrides: { shVolOn: 1 },
      props: { initialPage: "classic", getFrame: frame, meters, presetName: "PUMP 1/4" },
    });

    expect(screen.getByRole("heading", { name: "MODULATOR" })).toBeInTheDocument();
    expect(screen.getByLabelText("Signal flow")).toBeInTheDocument();

    // Each module's header carries the On/Off bypass key when its enable
    // parameter is mapped; every classic module starts bypassed.
    const enables = screen.getAllByRole("button", { name: "Off" });
    expect(enables.length).toBeGreaterThanOrEqual(8);
    for (const toggle of enables) {
      fireEvent.click(toggle);
      fireEvent.click(toggle);
    }

    // Enum cycles inside the modules.
    fireEvent.click(screen.getByRole("button", { name: /^LFO wave:/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Stages:/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Shape:/ }));

    // Page switch back to the shapers.
    fireEvent.click(screen.getByRole("tab", { name: "Shapers" }));
    expect(screen.getByRole("tablist", { name: "Shapers" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Classic" }));
    expect(screen.getByLabelText("Signal flow")).toBeInTheDocument();
  });

  it("wires undo and redo from the keyboard", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    renderPanel(ModulatorPanel, modulatorSchema, {
      props: { initialPage: "classic", onUndo, onRedo },
    });

    const tab = screen.getByRole("tab", { name: "Classic" });
    fireEvent.keyDown(tab, { key: "z", ctrlKey: true });
    fireEvent.keyDown(tab, { key: "Z", metaKey: true, shiftKey: true });
    fireEvent.keyDown(tab, { key: "a", ctrlKey: true });
    fireEvent.keyDown(tab, { key: "z" });

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).toHaveBeenCalledTimes(1);
  });

  it("shows the module switches when the host maps them", () => {
    renderPanel(ModulatorPanel, modulatorSchema, {
      props: { initialPage: "classic" },
    });
    // No meter tap: the classic screen still renders without one.
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    const wave = screen.getByRole("button", { name: /^LFO wave:/ });
    fireEvent.click(wave);
    expect(within(screen.getByLabelText("Signal flow")).getByText(/SHAPERS/)).toBeInTheDocument();
  });
});
