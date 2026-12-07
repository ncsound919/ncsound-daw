import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LOFI_NOISE_TYPES, LoFiPanel, lofiSchema } from "./LoFiPanel";
import { previewBinding } from "./controls";
import { createMemoryStore } from "../store";
import { renderPanel } from "../../test/panel";
import { installAnimationFrameQueue } from "../../test/setup";
import { recorder } from "../../test/canvas";

const meters = {
  in: () => [0.3, 0.2] as [number, number],
  out: () => [0.6, 0.55] as [number, number],
};

const peaks = () => Array.from({ length: 32 }, (_, i) => (i % 8) / 10);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LoFiPanel", () => {
  it("renders the full chain with a live frame and loaded noise", () => {
    renderPanel(LoFiPanel, lofiSchema, {
      actions: ["loadNoise"],
      overrides: {
        noiseOn: 1,
        distortOn: 1,
        digitalOn: 1,
        spaceOn: 1,
        magneticOn: 1,
        wobbleOn: 1,
      },
      props: {
        presetName: "BROKEN CASSETTE",
        noiseSampleName: "crackle.wav",
        noisePeaks: peaks,
        meters,
        getFrame: () => ({ spectrum: [0.2, 0.4, 0.1] }),
      },
    });

    expect(screen.getByRole("heading", { name: "LO-FI" })).toBeInTheDocument();
    expect(
      screen.getByText("NOISE → WOBBLE → DISTORT → DIGITAL → SPACE → MAGNETIC"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Loaded noise sample crackle.wav/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Output spectrum with the master EQ curve/)).toBeInTheDocument();
    expect(screen.getByLabelText("Input level left")).toBeInTheDocument();
    expect(screen.getByLabelText("Output level right")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
  });

  it("cycles noise types until the sample slot is selected", () => {
    renderPanel(LoFiPanel, lofiSchema, {
      actions: ["loadNoise"],
      overrides: { noiseOn: 1 },
      props: { noiseSampleName: "", noisePeaks: peaks },
    });

    const cycle = screen.getByRole("button", { name: /^Noise type:/ });
    for (let i = 0; i < LOFI_NOISE_TYPES.length; i++) fireEvent.click(cycle);

    // Cycling wraps back to Vinyl, then select the Sample slot explicitly.
    fireEvent.click(cycle);
    fireEvent.click(cycle);
    fireEvent.click(cycle);
    fireEvent.click(cycle);
    expect(screen.getByText("SAMPLE")).toBeInTheDocument();
  });

  it("toggles every module and drives the master EQ", () => {
    renderPanel(LoFiPanel, lofiSchema, {
      props: { noisePeaks: peaks, meters },
    });

    // Module headers expose On/Off bypass keys; every module starts bypassed.
    for (const toggle of screen.getAllByRole("button", { name: "Off" })) {
      fireEvent.click(toggle);
      fireEvent.click(toggle);
    }
    for (const name of ["EQ", "Digital cut"]) {
      const toggle = screen.queryByRole("button", { name });
      if (!toggle) continue;
      fireEvent.click(toggle);
      fireEvent.click(toggle);
    }

    // Tone mode and slope are segmented choices.
    const toneMode = screen.getByRole("group", { name: "Tone mode" });
    fireEvent.click(within(toneMode).getByRole("button", { name: "Mid" }));
    fireEvent.click(within(toneMode).getByRole("button", { name: "Tilt" }));
    const slope = screen.getByRole("group", { name: "Slope" });
    fireEvent.click(within(slope).getByRole("button", { name: "Hard" }));
    fireEvent.click(within(slope).getByRole("button", { name: "Soft" }));

    // Distortion and noise are enum cycles.
    fireEvent.click(screen.getByRole("button", { name: /^Type:/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Noise type:/ }));

    // A control can be typed into. Three modules call their amount control
    // "Amount"; the first (wobble) is enough to drive the binding path.
    const drive = screen.getAllByRole("slider", { name: "Amount" })[0];
    fireEvent.keyDown(drive, { key: "Home" });
    fireEvent.wheel(drive, { deltaY: -120, shiftKey: true });
  });

  it("renders without a noise loader, peaks or a frame", () => {
    renderPanel(LoFiPanel, lofiSchema, {
      props: { noiseSampleName: undefined },
    });

    expect(screen.getByLabelText("No noise sample loaded")).toBeInTheDocument();
    expect(screen.getByLabelText("Master EQ curve (preview spectrum)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load" })).not.toBeInTheDocument();
    expect(screen.getByText("NOISE OFF")).toBeInTheDocument();
  });

  it("works with only the master keys mapped", () => {
    const { map, values } = previewBinding(lofiSchema);
    const keep = new Set([
      "magnitude",
      "flux",
      "inputGain",
      "output",
      "width",
      "eqOn",
      "tone",
      "toneMode",
      "lowCut",
      "highCut",
      "cutSlope",
    ]);
    const picked: Record<string, number> = {};
    const pickedMap: Record<string, string> = {};
    for (const key of keep) {
      pickedMap[key] = map[key];
      picked[key] = values[key];
    }
    const store = createMemoryStore(picked);

    render(<LoFiPanel store={store} map={pickedMap} presetName="CLEAN" />);

    // No module is mapped, so the chain says so rather than inventing state.
    expect(screen.getByText("ALL MODULES OFF")).toBeInTheDocument();
    // The EQ is mapped and on, so the curve section renders.
    expect(screen.getByRole("group", { name: "Tone mode" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "EQ" }));
  });

  it("steps presets", () => {
    const onPresetStep = vi.fn();
    renderPanel(LoFiPanel, lofiSchema, {
      props: { presetName: "BROKEN CASSETTE", onPresetStep },
    });
    fireEvent.click(screen.getByRole("button", { name: "Next preset" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous preset" }));
    expect(onPresetStep.mock.calls).toEqual([[1], [-1]]);
  });

  it("draws the shelf EQ curve in tilt mode", () => {
    const queue = installAnimationFrameQueue();
    const { ctx, calls } = recorder();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof original;
    try {
      renderPanel(LoFiPanel, lofiSchema, {
        overrides: { eqOn: 1, toneMode: 0 },
        props: { noisePeaks: peaks },
      });
      queue.pump(4);

      expect(calls.some(([name]) => name === "stroke")).toBe(true);
      expect(calls.some(([name]) => name === "lineTo")).toBe(true);
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });

  it("draws the master EQ curve for both tone modes and every cut stage", async () => {
    const queue = installAnimationFrameQueue();
    renderPanel(LoFiPanel, lofiSchema, {
      overrides: {
        eqOn: 1,
        toneMode: 1,
        lowCut: 0.3,
        highCut: 0.6,
        cutSlope: 1,
      },
      props: { noisePeaks: peaks, meters },
    });

    // The curve is read by the scope once per frame; pump frames in each tone
    // mode so both biquad paths (peak and shelf) execute.
    queue.pump(4);
    const toneMode = screen.getByRole("group", { name: "Tone mode" });
    fireEvent.click(within(toneMode).getByRole("button", { name: "Tilt" }));
    queue.pump(4);
    fireEvent.click(within(toneMode).getByRole("button", { name: "Mid" }));
    queue.pump(4);

    // With the EQ bypassed the curve is flat and the cuts are skipped.
    fireEvent.click(screen.getByRole("button", { name: "EQ" }));
    queue.pump(4);
  });
});
