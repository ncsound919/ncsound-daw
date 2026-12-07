import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { panelHarness, mockLayout } from "../../test/panel";
import { PanelScope, type Schema } from "./controls";
import { RhythmEditor, rhythmShapeGain } from "./RhythmEditor";

const rhythmSchema = {
  feedback: { label: "Feedback", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
  rhythmLength: { label: "Length", def: 0, spec: { options: ["1", "2", "3", "4"] } },
  rhythmGrid: {
    label: "Grid",
    def: 0,
    spec: { options: ["1/4", "1/8", "1/8T", "1/16", "1/16T", "1/32"] },
  },
  rhythmTaps: {
    label: "Taps",
    def: 0,
    spec: { options: ["1", "2", "3", "4", "5", "6", "7", "8"] },
  },
  rhythmShape: {
    label: "Shape",
    def: 0,
    spec: { options: ["Custom", "Decay", "Reverse", "Swell", "Fade"] },
  },
  rhythmPan: { label: "Pan", def: 0, spec: { options: ["Centre", "Left", "Right"] } },
  rhythmOne: { label: "One", def: 0.4, spec: { unit: "%", min: 0, max: 100 } },
  rhythmPos1: { label: "Pos 1", def: 0, spec: { unit: "%", min: 0, max: 100 } },
  rhythmPos2: { label: "Pos 2", def: 0.6, spec: { unit: "%", min: 0, max: 100 } },
  rhythmPos3: { label: "Pos 3", def: 0.3, spec: { unit: "%", min: 0, max: 100 } },
  rhythmPos4: { label: "Pos 4", def: 0.8, spec: { unit: "%", min: 0, max: 100 } },
  rhythmPos5: { label: "Pos 5", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
  rhythmPos6: { label: "Pos 6", def: 0.2, spec: { unit: "%", min: 0, max: 100 } },
  rhythmPos7: { label: "Pos 7", def: 0.9, spec: { unit: "%", min: 0, max: 100 } },
  rhythmPos8: { label: "Pos 8", def: 0.1, spec: { unit: "%", min: 0, max: 100 } },
  rhythmLvl1: { label: "Lvl 1", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
  rhythmLvl2: { label: "Lvl 2", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
  rhythmLvl3: { label: "Lvl 3", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
  rhythmLvl4: { label: "Lvl 4", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
  rhythmLvl5: { label: "Lvl 5", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
  rhythmLvl6: { label: "Lvl 6", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
  rhythmLvl7: { label: "Lvl 7", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
  rhythmLvl8: { label: "Lvl 8", def: 0.5, spec: { unit: "%", min: 0, max: 100 } },
} as const satisfies Schema;

function renderRhythm(
  overrides: Record<string, number> = {},
  options: { right?: React.ReactNode; map?: Record<string, string | undefined> } = {},
) {
  const { store, map } = panelHarness(rhythmSchema, overrides);
  const view = render(
    <PanelScope schema={rhythmSchema} store={store} map={options.map ?? map}>
      <RhythmEditor right={options.right} />
    </PanelScope>,
  );
  return { ...view, store };
}

const pointer = (type: string, init: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, ...init });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(26, 300));
});

describe("rhythmShapeGain", () => {
  it("matches the native delay shape curves", () => {
    expect(rhythmShapeGain(0, 0, 4)).toBe(1);
    expect(rhythmShapeGain(1, 0, 4)).toBe(1);
    expect(rhythmShapeGain(1, 3, 4)).toBeCloseTo(0.25);
    expect(rhythmShapeGain(2, 0, 4)).toBe(0.25);
    expect(rhythmShapeGain(2, 3, 4)).toBe(1);
    expect(rhythmShapeGain(3, 2, 5)).toBeGreaterThan(0.9);
    expect(rhythmShapeGain(4, 2, 5)).toBeLessThan(0.4);
    // A single tap has one rank, so every shape returns its start.
    expect(rhythmShapeGain(1, 0, 1)).toBe(1);
    expect(rhythmShapeGain(3, 0, 1)).toBe(0.25);
  });
});

describe("RhythmEditor", () => {
  it("draws the selected number of taps on the grid", () => {
    const { container } = renderRhythm({
      rhythmLength: 1 / 3,
      rhythmTaps: 3 / 7,
      rhythmShape: 1 / 4,
    });

    expect(
      screen.getByRole("group", { name: "Rhythm echo pattern, 2 beats, 4 taps" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Tap 1" })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Tap 4" })).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Tap 5" })).not.toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /The One/ })).toBeInTheDocument();

    // The shape marker appears for every selected tap when Shape is not Custom.
    expect(screen.getAllByTitle("Level after Shape")).toHaveLength(4);
    expect(container.querySelectorAll("svg line").length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText("PATTERN REPEATS")).toBeInTheDocument();
  });

  it("shows a single tap, no shape markers, and no repeat", () => {
    renderRhythm({ rhythmLength: 0, rhythmTaps: 0, rhythmShape: 0, feedback: 0 });

    expect(
      screen.getByRole("group", { name: "Rhythm echo pattern, 1 beats, 1 taps" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Tap 1" })).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Tap 2" })).not.toBeInTheDocument();
    expect(screen.queryByTitle("Level after Shape")).not.toBeInTheDocument();
    expect(screen.getByText("NO REPEAT · FEEDBACK 0")).toBeInTheDocument();
  });

  it("steps length, grid, taps, shape and pan with the cycle LCDs", () => {
    const { store } = renderRhythm({ rhythmShape: 1 / 4 });

    const cycle = (name: RegExp) => screen.getByRole("button", { name });

    fireEvent.click(cycle(/^Length:/));
    expect(store.get("rhythmLength")).toBeCloseTo(1 / 3);

    fireEvent.click(cycle(/^Grid:/));
    expect(store.get("rhythmGrid")).toBeCloseTo(1 / 5);

    fireEvent.click(cycle(/^Taps:/));
    expect(store.get("rhythmTaps")).toBeCloseTo(1 / 7);

    fireEvent.click(cycle(/^Shape:/));
    expect(store.get("rhythmShape")).toBeCloseTo(1 / 2);

    fireEvent.click(cycle(/^Pan:/));
    expect(store.get("rhythmPan")).toBeCloseTo(0.5);
  });

  it("drags a tap in time and level", () => {
    const { store } = renderRhythm({
      rhythmLength: 1 / 3,
      rhythmGrid: 3 / 5,
      rhythmTaps: 3 / 7,
    });
    const tap = screen.getByRole("slider", { name: "Tap 1" });

    fireEvent(tap, pointer("pointerdown", { clientX: 0, clientY: 0 }));
    fireEvent(tap, pointer("pointermove", { clientX: 600, clientY: -80 }));
    fireEvent(tap, pointer("pointerup"));

    expect(store.get("rhythmPos1")).toBeGreaterThan(0.3);
    expect(store.get("rhythmLvl1")).toBeGreaterThan(0.5);
    expect(store.log.some((line) => line.startsWith("start:"))).toBe(true);
    expect(store.log.some((line) => line.startsWith("end:"))).toBe(true);

    // A move without a drag is ignored.
    fireEvent(tap, pointer("pointermove", { clientX: 100, clientY: 10 }));
    fireEvent(tap, pointer("pointerup"));
  });

  it("moves a tap with the keyboard", () => {
    const { store } = renderRhythm({ rhythmLength: 1 / 3, rhythmGrid: 0, rhythmTaps: 0 });
    const tap = screen.getByRole("slider", { name: "Tap 1" });

    fireEvent.keyDown(tap, { key: "ArrowRight" });
    expect(store.get("rhythmPos1")).toBeGreaterThan(0);
    fireEvent.keyDown(tap, { key: "ArrowLeft" });
    expect(store.get("rhythmPos1")).toBe(0);

    fireEvent.keyDown(tap, { key: "ArrowUp" });
    expect(store.get("rhythmLvl1")).toBeCloseTo(0.55);
    fireEvent.keyDown(tap, { key: "ArrowDown" });
    expect(store.get("rhythmLvl1")).toBeCloseTo(0.5);

    // Other keys are ignored.
    fireEvent.keyDown(tap, { key: "a" });
  });

  it("clamps a tap at the edges while nudging", () => {
    const { store } = renderRhythm({ rhythmLength: 0, rhythmGrid: 0, rhythmTaps: 0 });
    const tap = screen.getByRole("slider", { name: "Tap 1" });

    fireEvent.keyDown(tap, { key: "ArrowLeft" });
    expect(store.get("rhythmPos1")).toBe(0);

    fireEvent.keyDown(tap, { key: "ArrowDown" });
    expect(store.get("rhythmLvl1")).toBeCloseTo(0.45);
  });

  it("lets shift place a tap off the grid", () => {
    const { store } = renderRhythm({ rhythmLength: 1 / 3, rhythmGrid: 0, rhythmTaps: 0 });
    const tap = screen.getByRole("slider", { name: "Tap 1" });

    fireEvent(tap, pointer("pointerdown", { clientX: 0, clientY: 0 }));
    fireEvent(tap, pointer("pointermove", { clientX: 123, clientY: 0, shiftKey: true }));
    fireEvent(tap, pointer("pointerup"));

    // 123 panel px across ~1232 px of plot: free placement, not snapped to 1/8.
    expect(store.get("rhythmPos1")).toBeGreaterThan(0.05);
    expect(store.get("rhythmPos1")).toBeLessThan(0.2);
  });

  it("drags and nudges The One", () => {
    const { store } = renderRhythm();
    const one = screen.getByRole("slider", { name: /The One/ });

    fireEvent(one, pointer("pointerdown", { clientX: 0, clientY: 0 }));
    fireEvent(one, pointer("pointermove", { clientX: 0, clientY: -100 }));
    fireEvent(one, pointer("pointerup"));
    expect(store.get("rhythmOne")).toBeGreaterThan(0.4);

    fireEvent(one, pointer("pointerdown", { clientX: 0, clientY: 0 }));
    fireEvent(one, pointer("pointerup"));
    fireEvent(one, pointer("pointermove", { clientX: 0, clientY: -100 }));

    fireEvent.keyDown(one, { key: "ArrowUp" });
    expect(store.get("rhythmOne")).toBeGreaterThan(0.4);
    fireEvent.keyDown(one, { key: "ArrowDown" });
    fireEvent.keyDown(one, { key: "a" });
  });

  it("omits The One when the host does not map it, and renders the extra header slot", () => {
    const { map } = panelHarness(rhythmSchema);
    const withoutOne = { ...map, rhythmOne: undefined };
    renderRhythm({}, { map: withoutOne, right: <span>EXTRA</span> });

    expect(screen.queryByRole("slider", { name: /The One/ })).not.toBeInTheDocument();
    expect(screen.getByText("EXTRA")).toBeInTheDocument();
  });
});
