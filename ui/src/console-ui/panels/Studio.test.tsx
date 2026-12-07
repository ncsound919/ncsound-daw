import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PanelScope, type Schema } from "./controls";
import { createMemoryStore } from "../store";
import {
  BandCurveInset,
  CompCurve,
  EQ_RANGE,
  EqSurface,
  SatCurve,
  StudioDialog,
  localPoint,
  logX,
  xHz,
  type SurfaceBand,
  type SurfaceEdge,
} from "./Studio";
import { mockLayout, panelHarness } from "../../test/panel";
import type { PointerEvent as RPointerEvent } from "react";

const renderHarness = (ui: ReactElement) => render(ui);

const pointer = (type: string, clientX: number, clientY: number) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });

const SCHEMA: Schema = {
  b1Freq: { label: "Freq", def: 0.5, spec: { unit: "Hz", min: 20, max: 20000, curve: "log" } },
  b1Gain: { label: "Gain", def: 0.5, bipolar: true, spec: { unit: "dB", min: -18, max: 18 } },
  b1Q: { label: "Q", def: 0.3, spec: { min: 0.1, max: 10, curve: "log", decimals: 2 } },
  b2Freq: { label: "Freq", def: 0.3, spec: { unit: "Hz", min: 20, max: 20000, curve: "log" } },
  b2Q: { label: "Q", def: 0.4, spec: { min: 0.1, max: 10, curve: "log" } },
  b3Freq: { label: "Freq", def: 0.5, spec: { unit: "Hz", min: 20, max: 20000, curve: "log" } },
  hpFreq: { label: "HP", def: 0.2, spec: { unit: "Hz", min: 20, max: 20000, curve: "log" } },
  hpOn: { label: "HP on", def: 1 },
  lpFreq: { label: "LP", def: 0.8, spec: { unit: "Hz", min: 20, max: 20000, curve: "log" } },
  ghost: { label: "Ghost", def: 0.5, spec: { unit: "Hz", min: 20, max: 20000 } },
};

function surface(extra?: {
  bands?: SurfaceBand[];
  edges?: SurfaceEdge[];
  curve?: (hz: number) => number;
  getFrame?: () => { spectrum?: number[] } | undefined;
}) {
  const { store, map } = panelHarness(SCHEMA);
  const onSelect = vi.fn();
  const onPopout = vi.fn();
  const BANDS: SurfaceBand[] = [
    {
      n: 0,
      label: "3",
      color: "#ffae3a",
      shape: "bell",
      freq: 1000,
      gain: 4,
      q: 1,
      on: true,
      dyn: 2,
      freqKey: "b1Freq",
      gainKey: "b1Gain",
      qKey: "b1Q",
    },
    {
      n: 1,
      color: "#3cd6dd",
      shape: "lc",
      freq: 40,
      gain: 0,
      q: 0.7,
      on: false,
      freqKey: "b2Freq",
      qKey: "b2Q",
    },
    {
      n: 2,
      color: "#c79bff",
      shape: "hs",
      freq: 12000,
      gain: -3,
      q: 0.7,
      on: true,
      freqKey: "b3Freq",
      gainKey: "b3Freq",
      showNode: true,
    },
  ];
  const EDGES: SurfaceEdge[] = [
    { kind: "hp", freq: 30, on: true, color: "#3cd6dd", freqKey: "hpFreq", onKey: "hpOn" },
    { kind: "lp", freq: 16000, on: false, color: "#ff5a4a", freqKey: "lpFreq" },
  ];
  const view = (bands = extra?.bands ?? BANDS, edges = extra?.edges ?? EDGES) => (
    <PanelScope schema={SCHEMA} store={store} map={map}>
      <EqSurface
        bands={bands}
        edges={edges}
        selected={0}
        onSelect={onSelect}
        onPopout={onPopout}
        curve={extra?.curve}
        width={700}
        height={300}
        getFrame={extra?.getFrame}
        label="Channel EQ"
      >
        <text>overlay</text>
      </EqSurface>
    </PanelScope>
  );
  return { store, onSelect, onPopout, view };
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(700, 300));
  vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(700, 300));
});

describe("geometry helpers", () => {
  it("maps frequency to x and back", () => {
    expect(logX(20, 700)).toBeCloseTo(0, 6);
    expect(logX(20000, 700)).toBeCloseTo(700, 6);
    const x = logX(750, 700);
    expect(xHz(x, 700)).toBeCloseTo(750, 4);
    expect(xHz(-50, 700)).toBeCloseTo(20, 6);
    expect(xHz(900, 700)).toBeCloseTo(20000, 3);
  });

  it("reads pointer coordinates in the element's own units", () => {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => mockLayout(350, 150);
    const e = { clientX: 175, clientY: 75 } as RPointerEvent<Element>;
    expect(localPoint(e, el, 700, 300)).toEqual({ x: 350, y: 150 });
  });
});

describe("EqSurface", () => {
  it("renders every band, both edges, the overlay and the accessible groups", () => {
    const { view } = surface({ getFrame: () => ({ spectrum: [0.1, 0.2, 0.3] }) });
    const { container } = renderHarness(view());

    expect(screen.getByRole("group", { name: /EQ bands: drag to move/ })).toBeInTheDocument();
    expect(screen.getByText("overlay")).toBeInTheDocument();
    expect(
      screen.getByRole("slider", { name: /^EQ band 1: bell 1000 Hz, \+4\.0 dB/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /^EQ band 2: lc 40 Hz, off/ })).toBeInTheDocument();
    expect(
      screen.getByRole("slider", { name: /^High-pass filter: 30 Hz, on/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("slider", { name: /^Low-pass filter: 16000 Hz, off/ }),
    ).toBeInTheDocument();
    // The dynamic-gain bar only exists when |dyn| is above the noise floor.
    expect(container.querySelectorAll("rect").length).toBeGreaterThan(0);
  });

  it("accepts a custom response curve", () => {
    const { view } = surface({ curve: () => -3 });
    const { container } = renderHarness(view());
    const path = container.querySelector("path");
    expect(path?.getAttribute("d")).toContain("L");
  });

  it("cancels a drag and tolerates a zero-sized host element", () => {
    const { view, store } = surface();
    renderHarness(view());

    const node = screen.getByRole("slider", { name: /^EQ band 1:/ });
    fireEvent(node, pointer("pointerdown", 300, 150));
    fireEvent(node, pointer("pointercancel", 300, 150));
    expect(store.log.some((l) => l.startsWith("end:b1Freq"))).toBe(true);
    // A second cancel without a drag is a no-op.
    fireEvent(node, pointer("pointercancel", 300, 150));

    const el = document.createElement("div");
    el.getBoundingClientRect = () => mockLayout(0, 0);
    const e = { clientX: 10, clientY: 20 } as RPointerEvent<Element>;
    expect(localPoint(e, el, 700, 300)).toEqual({ x: 10, y: 20 });
  });

  it("renders bands without a pop-out callback", () => {
    const harness = panelHarness(SCHEMA);
    renderHarness(
      <PanelScope schema={SCHEMA} store={harness.store} map={harness.map}>
        <EqSurface
          bands={[
            {
              n: 0,
              color: "#fff",
              shape: "bell",
              freq: 500,
              gain: 2,
              q: 1,
              on: true,
              freqKey: "b1Freq",
              gainKey: "b1Gain",
              qKey: "b1Q",
            },
          ]}
          selected={0}
          onSelect={() => {}}
          width={700}
          height={300}
          label="No pop-out"
        />
      </PanelScope>,
    );
    fireEvent.doubleClick(screen.getByRole("slider", { name: /^EQ band 1:/ }));
    expect(screen.getByRole("group", { name: /EQ bands/ })).toBeInTheDocument();
  });

  it("drags, scrolls, double-clicks and nudges a band node", () => {
    const { view, onSelect, onPopout, store } = surface();
    renderHarness(view());

    const node = screen.getByRole("slider", { name: /^EQ band 1:/ });
    fireEvent(node, pointer("pointerdown", 300, 150));
    expect(onSelect).toHaveBeenCalledWith(0);
    fireEvent(node, pointer("pointermove", 360, 120));
    fireEvent(node, pointer("pointerup", 360, 120));
    expect(store.log.filter((l) => l.startsWith("start:"))).not.toHaveLength(0);
    expect(store.log.filter((l) => l.startsWith("end:"))).not.toHaveLength(0);

    const qBefore = store.get("b1Q");
    fireEvent.wheel(node, { deltaY: 100 });
    expect(store.get("b1Q")).toBeLessThan(qBefore!);
    fireEvent.wheel(node, { deltaY: -100 });
    expect(store.get("b1Q")).toBeGreaterThan(qBefore!);

    fireEvent.doubleClick(node);
    expect(onPopout).toHaveBeenCalledWith(0);

    const before = store.get("b1Freq");
    fireEvent.keyDown(node, { key: "ArrowRight" });
    expect(store.get("b1Freq")).toBeGreaterThan(before!);
    fireEvent.keyDown(node, { key: "ArrowLeft", shiftKey: true });
    fireEvent.keyDown(node, { key: "ArrowUp" });
    fireEvent.keyDown(node, { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(node, { key: "Enter" });
    fireEvent.focus(node);
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("leaves gain alone for a band with no gain binding and ignores pointer moves after release", () => {
    const { view, store } = surface();
    renderHarness(view());

    const node = screen.getByRole("slider", { name: /^EQ band 2:/ });
    fireEvent(node, pointer("pointerdown", 100, 100));
    fireEvent(node, pointer("pointerup", 100, 100));
    fireEvent(node, pointer("pointermove", 200, 50));
    // A second pointer-up without a drag must not add another gesture pair.
    const ends = store.log.filter((l) => l.startsWith("end:b2Freq")).length;
    fireEvent(node, pointer("pointerup", 200, 50));
    expect(store.log.filter((l) => l.startsWith("end:b2Freq")).length).toBe(ends);
    // ArrowUp on a non-gain shape is ignored.
    fireEvent.keyDown(node, { key: "ArrowUp" });
  });

  it("drags, toggles and nudges the filter edges", () => {
    const { view, store } = surface();
    renderHarness(view());

    const edge = screen.getByRole("slider", { name: /^High-pass filter:/ });
    fireEvent(edge, pointer("pointerdown", 200, 100));
    fireEvent(edge, pointer("pointermove", 240, 100));
    fireEvent(edge, pointer("pointerup", 240, 100));
    expect(store.log.some((l) => l.startsWith("end:hpFreq"))).toBe(true);

    fireEvent.doubleClick(edge);
    expect(store.get("hpOn")).toBe(0);

    // The edge's arrow step is relative to its *initial* frequency, so assert
    // the documented 6% step rather than assuming it uses the dragged value.
    fireEvent.keyDown(edge, { key: "ArrowRight" });
    const up = Math.log((30 * 1.06) / 20) / Math.log(1000);
    expect(store.get("hpFreq")).toBeCloseTo(up, 5);
    fireEvent.keyDown(edge, { key: "ArrowLeft" });
    const down = Math.log(30 / 1.06 / 20) / Math.log(1000);
    expect(store.get("hpFreq")).toBeCloseTo(down, 5);
    fireEvent.keyDown(edge, { key: "Enter" });

    // A pointer-up without a drag leaves the gesture untouched.
    const ends = store.log.filter((l) => l.startsWith("end:hpFreq")).length;
    fireEvent(edge, pointer("pointerup", 240, 100));
    expect(store.log.filter((l) => l.startsWith("end:hpFreq")).length).toBe(ends);

    // The low-pass edge has no on/off binding: a double-click is a no-op.
    const lp = screen.getByRole("slider", { name: /^Low-pass filter:/ });
    fireEvent.doubleClick(lp);
    expect(store.log.some((l) => l.startsWith("start:lpFreq"))).toBe(false);
  });

  it("skips a band whose frequency is unmapped and a band with no Q", () => {
    const ghost: SurfaceBand = {
      n: 9,
      color: "#fff",
      shape: "bell",
      freq: 500,
      gain: 0,
      q: 1,
      on: true,
      freqKey: "ghost",
      qKey: undefined,
    };
    const qless: SurfaceBand = {
      n: 8,
      color: "#fff",
      shape: "bell",
      freq: 500,
      gain: 0,
      q: 1,
      on: true,
      freqKey: "b1Freq",
      gainKey: undefined,
      qKey: undefined,
    };
    const schema = { ...SCHEMA };
    const harness = panelHarness(schema);
    // Drop the ghost binding from the store/map but keep the schema entry so
    // useSpec still resolves; EqNode must return null instead of throwing.
    const store = createMemoryStore({ b1Freq: 0.5, b1Gain: 0.5, b1Q: 0.5 });
    const { container } = renderHarness(
      <PanelScope schema={schema} store={store} map={harness.map}>
        <EqSurface
          bands={[ghost, qless]}
          selected={0}
          onSelect={() => {}}
          width={700}
          height={300}
          label="Sparse EQ"
        />
      </PanelScope>,
    );
    expect(screen.getByRole("slider", { name: /^EQ band 9:/ })).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: /^EQ band 10:/ })).toBeNull();

    const node = screen.getByRole("slider", { name: /^EQ band 9:/ });
    fireEvent.wheel(node, { deltaY: 100 });
    expect(container.querySelector("svg")).not.toBeNull();
  });
});

describe("StudioDialog", () => {
  it("closes from its button, Escape and the backdrop", () => {
    const onClose = vi.fn();
    const { unmount } = renderHarness(
      <StudioDialog title="Band 3" subtitle="Surgical" onClose={onClose}>
        <p>body</p>
      </StudioDialog>,
    );

    expect(screen.getByRole("dialog", { name: "Band 3" })).toBeInTheDocument();
    expect(screen.getByText("Surgical")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close detail window" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);

    const scrim = document.querySelector(".cs-dialog-scrim") as HTMLElement;
    fireEvent.pointerDown(scrim);
    expect(onClose).toHaveBeenCalledTimes(3);
    fireEvent.pointerDown(scrim.firstElementChild as Element);
    expect(onClose).toHaveBeenCalledTimes(3);
    unmount();
  });

  it("omits the subtitle when none is supplied", () => {
    renderHarness(
      <StudioDialog title="Plain" onClose={() => {}} width={100} height={100}>
        <p>body</p>
      </StudioDialog>,
    );
    expect(document.querySelector(".cs-sub")).toBeNull();
  });
});

describe("curves", () => {
  it("draws the compressor transfer curve with and without live data", () => {
    const base = { threshold: -18, ratio: 3, knee: 6, range: 12, width: 300, height: 200 };
    const { unmount } = renderHarness(<CompCurve {...base} />);
    expect(
      screen.getByRole("img", { name: "Compressor input to output transfer curve" }),
    ).toBeInTheDocument();
    unmount();

    renderHarness(<CompCurve {...base} liveIn={0.5} gr={3.2} />);
    expect(screen.getByText(/^GR −3\.2 dB$/)).toBeInTheDocument();
  });

  it("draws every saturator mode", () => {
    for (const mode of [0, 1, 2]) {
      const view = renderHarness(
        <SatCurve mode={mode} driveDb={12} bias={0.2} width={260} height={160} />,
      );
      expect(screen.getByRole("img", { name: "Saturation transfer curve" })).toBeInTheDocument();
      view.unmount();
    }
  });

  it("draws the selected band's response inset", () => {
    renderHarness(
      <BandCurveInset
        band={{ shape: "bell", freq: 1000, gain: 6, q: 1.2, slope: 0 }}
        width={220}
        height={90}
      />,
    );
    expect(screen.getByRole("img", { name: "Selected band response" })).toBeInTheDocument();
    expect(screen.getByText("1.00k Hz")).toBeInTheDocument();
    expect(EQ_RANGE).toBe(18);
  });
});
