import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createMemoryStore } from "../store";
import { ChannelStripPanel, channelStripSchema, STRIP_SHAPES } from "./ChannelStripPanel";
import { renderPanel } from "../../test/panel";
import { recorder } from "../../test/canvas";
import { installAnimationFrameQueue } from "../../test/setup";

const FRAME = {
  spectrum: Array.from({ length: 64 }, (_, i) => Math.sin(i / 6) * 0.5 + 0.5),
  gr: 3.5,
  level: 0.4,
};

const METERS = {
  in: () => [0.4, 0.3] as [number, number],
  out: () => [0.5, 0.2] as [number, number],
  gr: () => 2.5,
};

const eqRegion = () => within(screen.getByRole("region", { name: /^EQ/ }));

describe("ChannelStripPanel", () => {
  it("renders the full chain with a live frame", () => {
    renderPanel(ChannelStripPanel, channelStripSchema, {
      overrides: { scExternal: 1 },
      props: {
        presetName: "KEYS · WARM LIFT",
        onPresetStep: vi.fn(),
        getFrame: () => FRAME,
        meters: METERS,
        eqCurve: (hz: number) => (hz > 1000 ? -3 : 2),
        sidechainSource: "KICK",
      },
    });

    expect(screen.getByRole("heading", { name: "CHANNEL STRIP" })).toBeInTheDocument();
    expect(screen.getByText("GAIN REDUCTION")).toBeInTheDocument();
    expect(screen.getByText("SC · KICK")).toBeInTheDocument();
    expect(screen.getAllByRole("meter").length).toBeGreaterThan(0);
    expect(document.querySelectorAll(".cs-knob").length).toBeGreaterThan(20);
  });

  it("selects each EQ band and survives every band shape", () => {
    renderPanel(ChannelStripPanel, channelStripSchema, { props: { getFrame: () => FRAME } });

    for (let band = 1; band <= 4; band++) {
      fireEvent.click(screen.getByRole("button", { name: `Band ${band}` }));
      // Every band page owns a big gain knob, frequency, Q and its shape seg.
      expect(screen.getByRole("slider", { name: "Gain" })).toBeInTheDocument();
      expect(screen.getByRole("group", { name: `Band ${band} shape` })).toBeInTheDocument();
    }

    // Cycle the third band through all eight shapes, including the notch and
    // band-pass paths that rewrite the drawn gain.
    fireEvent.click(screen.getByRole("button", { name: "Band 3" }));
    for (const shape of STRIP_SHAPES) {
      fireEvent.click(eqRegion().getByRole("button", { name: shape }));
    }
    expect(eqRegion().getByRole("button", { name: "All Pass" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Bypassing the EQ leaves the page editable and marks the group bypassed.
    fireEvent.click(eqRegion().getByRole("button", { name: "On" }));
    expect(screen.getByRole("region", { name: "EQ, bypassed" })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Gain" })).toBeInTheDocument();
  });

  it("opens the HP·LP page without reading a band that does not exist", () => {
    // Regression: the page number (4) was used as a band index, so this threw
    // `control "band5Dyn" missing from schema` and the ErrorBoundary replaced
    // the whole deck.
    renderPanel(ChannelStripPanel, channelStripSchema, { props: { getFrame: () => FRAME } });

    fireEvent.click(screen.getByRole("button", { name: "High-pass and low-pass filters" }));

    expect(screen.getAllByText("Slope dB/oct")).toHaveLength(2);
    const hpSlope = within(screen.getByRole("group", { name: "HPF slope" }));
    expect(hpSlope.getByRole("button", { name: "48" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "LPF slope" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "High-pass and low-pass filters" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Both filters stay editable from this page.
    fireEvent.click(hpSlope.getByRole("button", { name: "48" }));
    expect(hpSlope.getByRole("button", { name: "48" })).toHaveAttribute("aria-pressed", "true");

    // Returning to a band page must still work.
    fireEvent.click(screen.getByRole("button", { name: "Band 1" }));
    expect(screen.getByRole("group", { name: "Band 1 shape" })).toBeInTheDocument();
  });

  it("walks the compressor characters and the detail page", () => {
    renderPanel(ChannelStripPanel, channelStripSchema, { props: { getFrame: () => FRAME } });

    for (const character of [
      "VCA",
      "FET",
      "Opto",
      "VariMu",
      "Bus",
      "Punch",
      "Transparent",
      "Limiter",
    ]) {
      fireEvent.click(screen.getByRole("button", { name: character }));
      expect(screen.getByRole("button", { name: character })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    }

    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("slider", { name: "Lookahead" })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Hold" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Comp" }));
    expect(screen.getByRole("slider", { name: "Threshold" })).toBeInTheDocument();
  });

  it("edits saturation, output and the strip template", () => {
    renderPanel(ChannelStripPanel, channelStripSchema, { props: { getFrame: () => FRAME } });

    const sat = within(screen.getByRole("region", { name: /^Sat/ }));
    fireEvent.click(sat.getByRole("button", { name: "Off" }));
    expect(screen.getByRole("region", { name: "Sat" })).toBeInTheDocument();
    for (const mode of ["Tape", "Tube", "Diode", "Soft", "Warm", "Fold", "Fuzz", "Crunch"]) {
      fireEvent.click(sat.getByRole("button", { name: mode }));
      expect(sat.getByRole("button", { name: mode })).toHaveAttribute("aria-pressed", "true");
    }
    fireEvent.click(screen.getByRole("button", { name: "Mono" }));

    // The template LCD steps through every preset name.
    const template = screen.getByRole("button", { name: /^Template:/ });
    for (let i = 0; i < 9; i++) fireEvent.click(template);
    expect(screen.getByRole("button", { name: /^Template:/ })).toHaveTextContent("⇅");
  });

  it("draws the scope and both meters on animation frames", () => {
    const { ctx, calls } = recorder();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof original;
    const queue = installAnimationFrameQueue();

    try {
      renderPanel(ChannelStripPanel, channelStripSchema, {
        props: { getFrame: () => FRAME, meters: METERS },
      });

      // Pump several frames so the throttled scope and meter loops run.
      queue.pump(4, 50, 50);

      expect(calls.some(([name]) => name === "clearRect")).toBe(true);
      expect(calls.some(([name]) => name === "lineTo" || name === "stroke")).toBe(true);
      expect(
        document.querySelectorAll(
          ".cs-meter i.cs-lit-low, .cs-meter i.cs-lit-mid, .cs-meter i.cs-lit-high, .cs-meter i.cs-lit-gr",
        ).length,
      ).toBeGreaterThan(0);
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
      vi.unstubAllGlobals();
    }
  });

  it("renders a partial host map without inventing controls", () => {
    const store = createMemoryStore({
      tr: 0.5,
      ph: 0,
      ct: 1,
      cr: 0.2,
      hf: 0.1,
      hs: 1 / 3,
    });
    const map = {
      trim: "tr",
      phase: "ph",
      compThresh: "ct",
      compRatio: "cr",
      hpfFreq: "hf",
      hpfSlope: "hs",
    };
    render(<ChannelStripPanel store={store} map={map} />);

    expect(screen.getByRole("heading", { name: "CHANNEL STRIP" })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Trim" })).toBeInTheDocument();
    // Only the high-pass exists, and no band page is offered.
    expect(screen.queryByRole("button", { name: "Band 1" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "High-pass and low-pass filters" }));
    expect(screen.getAllByText("Slope dB/oct")).toHaveLength(1);
    expect(screen.getByRole("group", { name: "HPF slope" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "LPF slope" })).not.toBeInTheDocument();
  });
});
