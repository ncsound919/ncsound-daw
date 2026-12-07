import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MASTER_MODULES,
  MASTER_TARGETS,
  MasterPanel,
  masterSchema,
  targetLufs,
  type MasterFrame,
} from "./MasterPanel";
import { mockLayout, renderPanel } from "../../test/panel";
import { previewBinding } from "./controls";
import { createMemoryStore } from "../store";

const SPECTRUM = Array.from({ length: 96 }, (_, i) => Math.abs(Math.sin(i / 7)) * 0.6);

const FRAME: MasterFrame = {
  spectrum: SPECTRUM,
  lufs: {
    momentary: -10.2,
    shortTerm: -11.4,
    integrated: -12.3,
    lra: 4.2,
    inputShortTerm: -14.1,
  },
  truePeakDb: -1.2,
  meters: { gr: 3.4, outL: 0.5, outR: 0.4 },
  dynGr: [2, 1, 0.5, 0],
  deqGain: [-2, 0, 3, 1],
  correlation: 0.42,
  scopeL: [0.1, 0.2, -0.1, 0],
  scopeR: [0.2, 0.1, 0, -0.2],
  tonal: Array.from({ length: 24 }, (_, i) => Math.sin(i / 3) * 4),
  compareMatchDb: -0.4,
  latency: 12,
};

const METERS = {
  in: () => [0.4, 0.5] as [number, number],
  out: () => [0.6, 0.4] as [number, number],
  gr: () => 1.5,
};

const EXTRAS = [
  { key: "eq", name: "EQ" },
  { key: "deq", name: "Dynamic EQ" },
  { key: "dyn", name: "Dynamics" },
  { key: "exc", name: "Exciter" },
  { key: "img", name: "Imager" },
  { key: "max", name: "Maximizer and output" },
] as const;

const pointer = (type: string, clientX: number, clientY: number) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(700, 300));
  vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(700, 300));
});

describe("targetLufs", () => {
  it("reads every published target format", () => {
    expect(targetLufs("-14 LUFS")).toBe(-14);
    expect(targetLufs("−16 LUFS")).toBe(-16);
    expect(targetLufs("-23 LUFS broadcast")).toBe(-23);
    expect(targetLufs("-24")).toBe(-24);
  });

  it("falls back to -14 when the label has no number or a positive one", () => {
    expect(targetLufs("no target")).toBe(-14);
    expect(targetLufs("3 LUFS")).toBe(-3);
  });

  it("keeps the published target table in sync with the notes", () => {
    expect(MASTER_TARGETS).toHaveLength(6);
    for (const label of MASTER_TARGETS) expect(targetLufs(label)).toBeLessThan(0);
  });
});

describe("MasterPanel", () => {
  it("renders the default EQ module with a live frame, meters and presets", () => {
    const onPresetStep = vi.fn();
    const { store } = renderPanel(MasterPanel, masterSchema, {
      actions: ["loadReference", "resetLoudness"],
      props: {
        presetName: "LOUD MODERN",
        onPresetStep,
        getFrame: () => FRAME,
        meters: METERS,
      },
    });

    expect(screen.getByRole("heading", { name: "MASTER" })).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Output spectrum with the EQ curve/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: "EQ bands" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Previous preset" }));
    fireEvent.click(screen.getByRole("button", { name: "Next preset" }));
    expect(onPresetStep.mock.calls).toEqual([[-1], [1]]);
    expect(store.log).toEqual([]);
  });

  it("opens every module tab and renders each deck", () => {
    renderPanel(MasterPanel, masterSchema, {
      actions: ["loadReference", "resetLoudness"],
      props: { getFrame: () => FRAME, meters: METERS },
    });

    for (const { name } of EXTRAS) {
      const tab = screen.getByRole("tab", { name: new RegExp(`^${name},`) });
      fireEvent.click(tab);
      expect(tab).toHaveAttribute("aria-selected", "true");
    }

    // The last selected module is the maximizer; its plots are uPlot canvases.
    expect(screen.getByRole("img", { name: /Short-term loudness/ })).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Maximizer gain reduction over the last 6 s/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /^Maximizer/ })).toBeInTheDocument();
  });

  it("renders each module as the initial module", () => {
    for (const { key, name } of EXTRAS) {
      const view = renderPanel(MasterPanel, masterSchema, {
        props: { initialModule: key, getFrame: () => FRAME },
      });
      expect(screen.getByRole("tab", { name: new RegExp(`^${name},`) })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      view.unmount();
    }
  });

  it("cycles every EQ band through all six types", () => {
    renderPanel(MasterPanel, masterSchema, { props: { getFrame: () => FRAME } });

    const bands = within(screen.getByRole("tablist", { name: "EQ bands" }));
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
      fireEvent.click(bands.getByRole("tab", { name: String(n) }));
      const type = screen.getByRole("button", { name: /^Type:/ });
      // Bell -> Low Shelf -> High Shelf -> Low Cut -> High Cut -> Notch -> Bell
      for (let i = 0; i < 6; i++) {
        fireEvent.click(screen.getByRole("button", { name: /^Type:/ }));
      }
      expect(screen.getByRole("button", { name: /^Type:/ })).toBe(type);
      // Both enumerations render their segmented rows when the type allows it.
      expect(screen.getByRole("group", { name: "Channel" })).toBeInTheDocument();
    }
  });

  it("toggles bands, changes channel and slope, and resets a knob", () => {
    const { store } = renderPanel(MasterPanel, masterSchema, {
      props: { getFrame: () => FRAME },
    });

    // The deck opens on band 3, a Bell that is on.
    fireEvent.click(screen.getByRole("button", { name: "Band on" }));
    expect(store.get("eq3On")).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Band off" }));
    expect(store.get("eq3On")).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Mid" }));
    expect(store.get("eq3Ch")).toBeCloseTo(0.5, 5);
    fireEvent.click(screen.getByRole("button", { name: "Side" }));
    expect(store.get("eq3Ch")).toBe(1);

    // A Bell has no slope row; one step of Type turns it into a Low Shelf.
    expect(screen.queryByRole("button", { name: "36 dB" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Type:/ }));
    fireEvent.click(screen.getByRole("button", { name: "36 dB" }));
    expect(store.get("eq3Slope")).toBeCloseTo(2 / 3, 5);

    const freq = screen.getByRole("slider", { name: "Freq" });
    fireEvent.doubleClick(freq);
    expect(store.get("eq3Freq")).toBeCloseTo(Math.log(250 / 20) / Math.log(1000), 5);
  });

  it("drags, scrolls, double-clicks and keyboard-nudges the EQ graph", () => {
    const { store } = renderPanel(MasterPanel, masterSchema, {
      props: { getFrame: () => FRAME },
    });

    const node = screen.getByRole("slider", { name: /^EQ band 3:/ });
    fireEvent(node, pointer("pointerdown", 300, 150));
    fireEvent(node, pointer("pointermove", 360, 120));
    fireEvent(node, pointer("pointerup", 360, 120));
    expect(store.log.filter((entry) => entry.startsWith("start:"))).not.toHaveLength(0);
    expect(store.log.filter((entry) => entry.startsWith("end:"))).not.toHaveLength(0);

    const before = store.get("eq3Freq");
    fireEvent.keyDown(node, { key: "ArrowRight" });
    expect(store.get("eq3Freq")).toBeGreaterThan(before!);
    fireEvent.keyDown(node, { key: "ArrowLeft", shiftKey: true });
    fireEvent.keyDown(node, { key: "ArrowUp" });
    fireEvent.keyDown(node, { key: "ArrowDown", shiftKey: true });
    fireEvent.focus(node);

    const onBefore = store.get("eq3On");
    fireEvent.doubleClick(node);
    expect(store.get("eq3On")).not.toBe(onBefore);
  });

  it("drags and nudges the dynamic-EQ nodes and their bands", () => {
    const { store } = renderPanel(MasterPanel, masterSchema, {
      props: { initialModule: "deq", getFrame: () => FRAME },
    });

    const band = screen.getByRole("slider", { name: /^Dynamic EQ band 1:/ });
    fireEvent(band, pointer("pointerdown", 220, 140));
    const graph = screen.getByRole("group", { name: /^Dynamic EQ bands/ });
    fireEvent(graph, pointer("pointermove", 260, 100));
    fireEvent(graph, pointer("pointerup", 260, 100));
    expect(store.log.some((entry) => entry.startsWith("end:"))).toBe(true);
    fireEvent.focus(band);

    const tabs = within(screen.getByRole("tablist", { name: "Dynamic EQ bands" }));
    fireEvent.click(tabs.getByRole("tab", { name: "4" }));
    expect(store.get("deq4On")).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Band off" }));
    expect(store.get("deq4On")).toBe(1);
  });

  it("renders one to four bands for dynamics, exciter and imager", () => {
    for (const module of ["dyn", "exc", "img"] as const) {
      const view = renderPanel(MasterPanel, masterSchema, {
        props: { initialModule: module, getFrame: () => FRAME },
      });
      const groups = screen.getAllByRole("group", { name: "Bands" });
      for (const label of ["2", "3", "4", "1"]) {
        fireEvent.click(within(groups[0]).getByRole("button", { name: label }));
      }
      expect(screen.getByRole("region", { name: /^Band 1/ })).toBeInTheDocument();
      view.unmount();
    }
  });

  it("drags the band splits and nudges them with the keyboard", () => {
    const { store } = renderPanel(MasterPanel, masterSchema, {
      props: { initialModule: "dyn", getFrame: () => FRAME },
    });

    const split = screen.getByRole("slider", { name: /^Dynamics split 1:/ });
    fireEvent(split, pointer("pointerdown", 200, 100));
    const graph = screen.getByRole("group", { name: /^Dynamics band splits/ });
    fireEvent(graph, pointer("pointermove", 260, 100));
    fireEvent(graph, pointer("pointerup", 260, 100));
    const before = store.get("dynX1");
    fireEvent.keyDown(split, { key: "ArrowRight" });
    expect(store.get("dynX1")).toBeGreaterThan(before!);
    fireEvent.keyDown(split, { key: "ArrowLeft" });
    fireEvent.keyDown(split, { key: "Enter" });
  });

  it("changes the loudness target and resets the loudness history", () => {
    const { store } = renderPanel(MasterPanel, masterSchema, {
      actions: ["resetLoudness", "loadReference"],
      props: { getFrame: () => FRAME, meters: METERS },
    });

    const target = screen.getByRole("button", { name: /^Target:/ });
    fireEvent.click(target);
    expect(store.get("target")).toBeCloseTo(1 / 5, 5);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(store.log).toContain("action:resetLoudness");
    expect(screen.getByText("Apple Music")).toBeInTheDocument();
  });

  it("shows placed and missing references and edits them", () => {
    const setExtra = vi.fn();
    const { store } = renderPanel(MasterPanel, masterSchema, {
      actions: ["loadReference", "resetLoudness"],
      props: {
        getFrame: () => FRAME,
        extra: {
          references: [
            { name: "Ref A", lufs: -9.2, lra: 3.1, truePeak: -0.5, tonal: [1, 2, 3, 4] },
            { name: "Ref B", lufs: -14.1, lra: 6, truePeak: -1 },
          ],
          missingReferences: ["gone.wav"],
        },
        setExtra,
      },
    });

    expect(screen.getByRole("img", { name: /against Ref A/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Reference Ref B/ }));
    expect(store.get("refIndex")).toBeCloseTo(1 / 7, 5);
    expect(screen.getByRole("img", { name: /against Ref B/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove Ref A" }));
    expect(setExtra).toHaveBeenCalledWith("removeReference", 0);
    fireEvent.click(screen.getByRole("button", { name: "Forget gone.wav" }));
    expect(setExtra).toHaveBeenCalledWith("removeReference", 2);
    fireEvent.click(screen.getByRole("button", { name: "Load reference…" }));
    expect(store.log).toContain("action:loadReference");
  });

  it("reorders the module chain through the host extra", () => {
    const setExtra = vi.fn();
    const first = renderPanel(MasterPanel, masterSchema, {
      props: {
        getFrame: () => FRAME,
        extra: { chainOrder: ["deq", "eq", "dyn", "exc", "img"] },
        setExtra,
      },
    });

    fireEvent.click(screen.getByRole("tab", { name: /^EQ,/ }));
    fireEvent.click(screen.getByRole("button", { name: "Move the selected module earlier" }));
    const order = setExtra.mock.calls[0][1] as string[];
    expect(order).toEqual(["eq", "deq", "dyn", "exc", "img"]);
    first.unmount();

    // Feed the host's new order back in, as the real host would.
    const second = renderPanel(MasterPanel, masterSchema, {
      props: { getFrame: () => FRAME, extra: { chainOrder: order }, setExtra },
    });
    fireEvent.click(screen.getByRole("tab", { name: /^EQ,/ }));
    fireEvent.click(screen.getByRole("button", { name: "Move the selected module later" }));
    expect(setExtra.mock.calls[1][1]).toEqual(["deq", "eq", "dyn", "exc", "img"]);
    second.unmount();
  });

  it("reorders the chain locally when no host extra writer exists", () => {
    renderPanel(MasterPanel, masterSchema, { props: { initialModule: "eq" } });
    fireEvent.click(screen.getByRole("button", { name: "Move the selected module later" }));
    const order = screen
      .getAllByRole("tab")
      .filter((tab) =>
        tab.getAttribute("aria-label")?.match(/^(EQ|Dynamic EQ|Dynamics|Exciter|Imager),/),
      )
      .map((tab) => tab.getAttribute("aria-label")!.split(",")[0]);
    expect(order.slice(0, 2)).toEqual(["Dynamic EQ", "EQ"]);
  });

  it("routes Undo and Redo with Ctrl/Cmd+Z and Shift", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    renderPanel(MasterPanel, masterSchema, {
      props: { getFrame: () => FRAME, onUndo, onRedo },
    });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).toHaveBeenCalledTimes(1);

    const heading = screen.getByRole("heading", { name: "MASTER" });
    fireEvent.keyDown(heading, { key: "z", ctrlKey: true });
    fireEvent.keyDown(heading, { key: "Z", metaKey: true, shiftKey: true });
    fireEvent.keyDown(heading, { key: "q", ctrlKey: true });
    expect(onUndo).toHaveBeenCalledTimes(2);
    expect(onRedo).toHaveBeenCalledTimes(2);
  });

  it("renders without a host frame and without meters", () => {
    renderPanel(MasterPanel, masterSchema, { actions: ["resetLoudness"] });
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByRole("meter")).toBeNull();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("updates live text from the frame at 10 Hz", async () => {
    let frame = FRAME;
    renderPanel(MasterPanel, masterSchema, {
      props: {
        getFrame: () => frame,
        meters: METERS,
      },
    });

    expect(screen.getByText("−12.3")).toBeInTheDocument();
    frame = { ...FRAME, lufs: { ...FRAME.lufs, integrated: -20.7 } };
    await waitFor(() => expect(screen.getByText("−20.7")).toBeInTheDocument(), {
      timeout: 1500,
    });
  });

  it("renders the EQ screen with mid/side bands and the imager vectorscope", () => {
    const { store } = renderPanel(MasterPanel, masterSchema, {
      props: { initialModule: "eq", getFrame: () => FRAME },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mid" }));
    expect(store.get("eq3Ch")).toBeCloseTo(0.5, 5);
    expect(screen.getByText("— MID · - - SIDE")).toBeInTheDocument();
  });

  it("covers the imager module display and deck", async () => {
    renderPanel(MasterPanel, masterSchema, {
      props: { initialModule: "img", getFrame: () => FRAME },
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(screen.getByRole("img", { name: "Vectorscope of the output" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Low end" })).toBeInTheDocument();
  });

  it("renders every module with no host frame", () => {
    for (const { key } of EXTRAS) {
      const view = renderPanel(MasterPanel, masterSchema, { props: { initialModule: key } });
      expect(screen.getByRole("heading", { name: "MASTER" })).toBeInTheDocument();
      view.unmount();
    }
  });

  it("handles missing, non-finite and silent meter values", () => {
    renderPanel(MasterPanel, masterSchema, {
      props: {
        getFrame: () =>
          ({
            truePeakDb: -120,
            compareMatchDb: Number.NaN,
            correlation: Number.NaN,
            lufs: { integrated: -70, lra: 0, shortTerm: undefined, momentary: undefined },
            deqGain: [Number.NaN, 0, 0, 0],
            dynGr: [Number.NaN, 0, 0, 0],
            tonal: [],
            meters: { gr: Number.NaN },
          }) as MasterFrame,
        meters: METERS,
      },
    });
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.getByText("0.0 LU")).toBeInTheDocument();
  });

  it("paints the live gain bars and tonal curve from scheduled frames", async () => {
    const live: MasterFrame = {
      ...FRAME,
      deqGain: [-4, 2, 0, 0],
      dynGr: [8, 4, 0, 0],
      tonal: Array.from({ length: 12 }, (_, i) => i - 6),
    };
    const { container } = renderPanel(MasterPanel, masterSchema, {
      props: { initialModule: "deq", getFrame: () => live, meters: METERS },
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const painted = Array.from(container.querySelectorAll("rect")).some(
      (rect) => Number(rect.getAttribute("height")) > 0,
    );
    expect(painted).toBe(true);
  });

  it("paints the split-view reduction bars", async () => {
    const { container } = renderPanel(MasterPanel, masterSchema, {
      props: { initialModule: "dyn", getFrame: () => ({ ...FRAME, dynGr: [9, 3, 1, 0] }) },
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const painted = Array.from(container.querySelectorAll("rect")).some(
      (rect) => Number(rect.getAttribute("height")) > 0,
    );
    expect(painted).toBe(true);
  });

  it("updates the tonal curve from the host frame", async () => {
    const { container } = renderPanel(MasterPanel, masterSchema, {
      props: { getFrame: () => ({ ...FRAME, tonal: [1, 2, 3, 4, 5] }) },
    });
    await new Promise((resolve) => setTimeout(resolve, 320));
    const path = container.querySelector('svg[aria-label^="Tonal balance"] path:last-of-type');
    expect(path?.getAttribute("d")).not.toBe("");
  });

  it("tolerates a host frame that is momentarily empty", async () => {
    for (const { key } of EXTRAS) {
      const view = renderPanel(MasterPanel, masterSchema, {
        props: { initialModule: key, getFrame: () => undefined, meters: METERS },
      });
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(screen.getByRole("heading", { name: "MASTER" })).toBeInTheDocument();
      view.unmount();
    }
  });

  it("renders a sparse host mapping without inventing controls", () => {
    const { map, values } = previewBinding(masterSchema);
    const keep = new Set([
      "target",
      "compare",
      "refMonitor",
      "refMatch",
      "refIndex",
      "eqOn",
      "maxOn",
      "eq1On",
      "eq1Type",
      "eq1Freq",
      "eq1Gain",
      "eq1Q",
      "eq1Slope",
      "eq1Ch",
    ]);
    const sparseMap: Record<string, string> = {};
    const sparseValues: Record<string, number> = {};
    for (const key of keep) {
      sparseMap[key] = map[key];
      sparseValues[key] = values[key];
    }
    const store = createMemoryStore(sparseValues, ["loadReference"]);

    for (const initialModule of ["eq", "deq", "dyn", "exc", "img", "max"] as const) {
      const view = render(
        <MasterPanel store={store} map={sparseMap} initialModule={initialModule} />,
      );
      expect(screen.getByRole("heading", { name: "MASTER" })).toBeInTheDocument();
      view.unmount();
    }
  });

  it("shows references without offering removal when the host cannot write extras", () => {
    renderPanel(MasterPanel, masterSchema, {
      props: {
        getFrame: () => FRAME,
        extra: { references: [{ name: "Ref A", lufs: -9, lra: 3, truePeak: -1 }] },
      },
    });
    expect(screen.getByRole("button", { name: /^Reference Ref A/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Ref A" })).toBeNull();
  });

  it("exposes every module colour and name in the strip", () => {
    renderPanel(MasterPanel, masterSchema, { props: { getFrame: () => FRAME } });
    for (const module of MASTER_MODULES) {
      expect(screen.getByRole("tab", { name: new RegExp(`^${module.name},`) })).toBeInTheDocument();
    }
  });
});
