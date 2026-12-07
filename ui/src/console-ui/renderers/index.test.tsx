import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adsrRenderer,
  crushRenderer,
  eqRenderer,
  filterRenderer,
  historyRenderer,
  keysRenderer,
  lfoRenderer,
  lfoValue,
  lofiShape,
  scopeRenderer,
  shapeAt,
  shaperRenderer,
  slicesRenderer,
  spectrumRenderer,
  tapsRenderer,
  transferRenderer,
  vectorRenderer,
  waterfallRenderer,
  waveRenderer,
  wobbleRenderer,
} from "./index";
import { Scope } from "../Scope";
import { recorder } from "../../test/canvas";
import { installAnimationFrameQueue, type AnimationFrameQueue } from "../../test/setup";

const strokeCount = (calls: Array<[string, unknown[]]>) =>
  calls.filter(([name]) => name === "stroke").length;
const texts = (calls: Array<[string, unknown[]]>) =>
  calls.filter(([name]) => name === "fillText").map(([, args]) => String(args[0]));

describe("filterRenderer", () => {
  it("draws a modulated filter with a live cutoff frame", () => {
    const r = recorder();
    filterRenderer.draw(
      r.ctx,
      600,
      200,
      0.2,
      { fc: 500, q: 3, type: "hp", poles: 2, modOct: 0.5, modRate: 1 },
      {},
      { fc: 120 },
    );
    expect(r.calls.some(([name]) => name === "setLineDash")).toBe(true);
    expect(r.calls.some(([name]) => name === "closePath")).toBe(true);
    expect(texts(r.calls)).toEqual(["120 Hz"]);
    expect(strokeCount(r.calls)).toBeGreaterThan(1);
  });

  it("draws the default low-pass and clamps the label at the edge", () => {
    const r = recorder();
    filterRenderer.draw(r.ctx, 100, 80, 0, { fc: 4000 }, {});
    expect(texts(r.calls)).toEqual(["4.00 kHz"]);
    const labelCall = r.calls.find(([name]) => name === "fillText");
    expect(labelCall?.[1][1]).toBe(40); // min(w - 60, x + 8)
  });

  it("supports band-pass and 4-pole defaults", () => {
    const r = recorder();
    filterRenderer.draw(r.ctx, 300, 120, 1, { fc: 2000, type: "bp" }, {});
    expect(texts(r.calls)).toEqual(["2.00 kHz"]);
  });
});

describe("eqRenderer", () => {
  const bands = [
    { f: 1000, g: 6, q: 1, t: "b" as const },
    { f: 200, g: -4, q: 2, t: "ls" as const },
    { f: 5000, g: 3, q: 0.7, t: "hs" as const },
  ];

  it("draws live spectrum bars and every band shape across frames", () => {
    const r = recorder();
    const state = eqRenderer.init!();
    const params = { bands, hpf: 150, selected: 1, range: 24 };
    const frame = { spectrum: Array.from({ length: 64 }, (_, i) => i / 64) };
    eqRenderer.draw(r.ctx, 640, 240, 0.5, params, state, frame);
    eqRenderer.draw(r.ctx, 640, 240, 0.6, params, state, frame);
    expect(state.bars).toHaveLength(84);
    expect(r.calls.some(([name]) => name === "fillRect")).toBe(true);
    expect(r.calls.some(([name]) => name === "arc")).toBe(true);
    expect(texts(r.calls)).toContain("1");
  });

  it("uses a supplied curve without a spectrum frame", () => {
    const r = recorder();
    const state = eqRenderer.init!();
    eqRenderer.draw(r.ctx, 400, 160, 0, { bands: [bands[0]], selected: 0, curve: () => 3 }, state);
    expect(state.bars).toHaveLength(84);
    expect(r.calls.some(([name]) => name === "stroke")).toBe(true);
  });

  it("copes with no bands and an empty spectrum", () => {
    const r = recorder();
    const state = eqRenderer.init!();
    eqRenderer.draw(r.ctx, 320, 120, 1, { bands: [], hpf: 100 }, state, { spectrum: [] });
    expect(texts(r.calls)).toEqual(["100", "1k", "10k"]);
  });
});

describe("spectrumRenderer", () => {
  it("smooths live spectrum buckets and keeps its bars between draws", () => {
    const r = recorder();
    const state = spectrumRenderer.init!();
    spectrumRenderer.draw(r.ctx, 400, 120, 0, {}, state, {
      spectrum: Array.from({ length: 32 }, (_, i) => i / 32),
    });
    const first = state.bars.slice();
    spectrumRenderer.draw(r.ctx, 400, 120, 0.1, { height: 0.6 }, state, {
      spectrum: Array.from({ length: 32 }, () => 1),
    });
    expect(state.bars).toHaveLength(84);
    expect(state.bars[0]).toBeGreaterThan(first[0]);
    expect(r.calls.some(([name]) => name === "fillRect")).toBe(true);
  });

  it("draws the still preview shape with no frame and an empty spectrum", () => {
    const r = recorder();
    const state = spectrumRenderer.init!();
    spectrumRenderer.draw(r.ctx, 300, 100, 0, {}, state);
    spectrumRenderer.draw(r.ctx, 300, 100, 0, {}, state, { spectrum: [] });
    expect(texts(r.calls)).toEqual(["100", "1k", "10k", "100", "1k", "10k"]);
  });
});

describe("historyRenderer", () => {
  it("draws live gain-reduction history from a frame", () => {
    const r = recorder();
    const state = historyRenderer.init!();
    historyRenderer.draw(r.ctx, 400, 100, 0, {}, state, { gr: 0.5, level: 0.4 });
    expect(state.hist).toEqual([[0.5, 0.4]]);
    expect(texts(r.calls)).toEqual(["GR", "IN"]);
  });

  it("falls back to the synthetic history and trims to the width", () => {
    const r = recorder();
    const state = historyRenderer.init!();
    for (let i = 0; i < 8; i++) historyRenderer.draw(r.ctx, 10, 40, i * 0.1, {}, state);
    expect(state.hist.length).toBeLessThanOrEqual(5);
    expect(strokeCount(r.calls)).toBeGreaterThan(0);
  });
});

describe("tapsRenderer", () => {
  it("draws the synthetic pattern for every topology", () => {
    for (const topology of ["single", "dual", "pingpong", "ratio"] as const) {
      const r = recorder();
      tapsRenderer.draw(r.ctx, 500, 160, 0.4, { feedback: 0.6, topology, taps: 4 }, {});
      expect(strokeCount(r.calls)).toBeGreaterThan(0);
    }
  });

  it("draws blobs, diffusion and ducking", () => {
    const r = recorder();
    tapsRenderer.draw(
      r.ctx,
      500,
      160,
      1.3,
      { feedback: 0.7, topology: "dual", duck: true, blobs: true, diffusion: true, rate: 3 },
      {},
    );
    expect(r.calls.some(([name]) => name === "ellipse")).toBe(true);
    expect(texts(r.calls).some((text) => text.startsWith("DUCK "))).toBe(true);
  });

  it("draws live taps with a provided span and ducking", () => {
    const r = recorder();
    tapsRenderer.draw(
      r.ctx,
      600,
      180,
      0,
      { feedback: 0.5, topology: "pingpong" },
      {},
      {
        left: [{ ms: 100, level: 0.6 }],
        right: [{ ms: 3000, level: 0.3 }],
        spanMs: 3200,
        duck: 0.5,
      },
    );
    expect(texts(r.calls)).toContain("DUCK 50%");
    expect(texts(r.calls)).toContain("1.25 s");
    expect(strokeCount(r.calls)).toBeGreaterThan(2);
  });

  it("defaults the missing side, duck gain and a short span", () => {
    const r = recorder();
    tapsRenderer.draw(
      r.ctx,
      500,
      160,
      0,
      { feedback: 0.5, topology: "single" },
      {},
      { right: [{ ms: 1000, level: 0.4 }], spanMs: 1100 },
    );
    expect(texts(r.calls)).toContain("1 s");
  });

  it("draws blobs for a centre-panned single tap", () => {
    const r = recorder();
    tapsRenderer.draw(r.ctx, 500, 160, 0.2, { feedback: 0.6, topology: "single", blobs: true }, {});
    expect(r.calls.some(([name]) => name === "lineTo")).toBe(true);
  });

  it("derives the live span when the host omits it", () => {
    const r = recorder();
    tapsRenderer.draw(
      r.ctx,
      500,
      160,
      0,
      { feedback: 0.5, topology: "single" },
      {},
      { left: [{ ms: 1500, level: 0.4 }], right: [], duck: 1 },
    );
    expect(texts(r.calls)).toContain("1.25 s");

    const empty = recorder();
    tapsRenderer.draw(empty.ctx, 500, 160, 0, { feedback: 0.5, topology: "single" }, {}, {});
    expect(strokeCount(empty.calls)).toBeGreaterThan(0);
  });
});

describe("waterfallRenderer", () => {
  it("draws defaults across slices", () => {
    const r = recorder();
    waterfallRenderer.draw(r.ctx, 500, 200, 0, { predelay: 0.2, decay: 0.3 });
    expect(r.calls.some(([name]) => name === "fill")).toBe(true);
    expect(texts(r.calls)).toContain("TIME →");
  });

  it("honours slice count, damping and a low cut", () => {
    const r = recorder();
    waterfallRenderer.draw(r.ctx, 500, 200, 3.7, {
      predelay: 0.05,
      decay: 0.9,
      hfDamp: 0.9,
      lowCut: 0.8,
      slices: 4,
    });
    expect(strokeCount(r.calls)).toBeGreaterThan(2);
    expect(r.calls.some(([name]) => name === "setLineDash")).toBe(true);
  });
});

describe("shapeAt", () => {
  const pts: Array<[number, number]> = [
    [0, 0],
    [0.5, 1],
    [1, 0],
  ];

  it("interpolates inside a segment", () => {
    expect(shapeAt(pts, 0)).toBeCloseTo(0);
    expect(shapeAt(pts, 0.25)).toBeCloseTo(0.5);
    expect(shapeAt(pts, 0.75)).toBeCloseTo(0.5);
  });

  it("wraps phases and falls back to the last point", () => {
    expect(shapeAt(pts, 1.25)).toBeCloseTo(0.5);
    expect(shapeAt(pts, -0.25)).toBeCloseTo(0.5);
    expect(shapeAt([[0, 0.4]], 0.9)).toBe(0.4);
    expect(shapeAt([], 0.5)).toBe(0);
  });
});

describe("shaperRenderer", () => {
  const lanes = [
    {
      name: "Filter",
      color: "#ffae3a",
      enabled: true,
      points: [
        [0, 0.2],
        [0.5, 1],
        [1, 0.2],
      ] as Array<[number, number]>,
    },
    {
      name: "Pan",
      color: "#3cd6dd",
      enabled: false,
      points: [
        [0, 0.8],
        [1, 0],
      ] as Array<[number, number]>,
    },
  ];

  it("draws selected and dimmed lanes with a live phase", () => {
    const r = recorder();
    shaperRenderer.draw(r.ctx, 400, 160, 0.3, { lanes, selected: 0 }, {}, { phase: 0.3 });
    expect(r.calls.some(([name]) => name === "arc")).toBe(true);
    expect(r.calls.some(([name]) => name === "fillRect")).toBe(true);
    expect(strokeCount(r.calls)).toBeGreaterThan(3);
  });

  it("uses a fill override and custom layout without a frame", () => {
    const r = recorder();
    shaperRenderer.draw(
      r.ctx,
      400,
      160,
      2,
      {
        lanes: [{ ...lanes[0], fill: "rgba(255,0,0,.2)" }, lanes[1]],
        selected: 1,
        steps: 4,
        rate: 2,
        top: 6,
        bottom: 10,
      },
      {},
    );
    expect(r.calls.some(([name]) => name === "fill")).toBe(true);
  });

  it("copes with an out-of-range selection and zero steps", () => {
    const r = recorder();
    shaperRenderer.draw(r.ctx, 200, 80, 0, { lanes, selected: 9, steps: 0 }, {});
    expect(r.calls.some(([name]) => name === "stroke")).toBe(true);
  });
});

describe("crushRenderer", () => {
  it("draws held and jittered samples", () => {
    const r = recorder();
    crushRenderer.draw(r.ctx, 400, 120, 0.2, { levels: 8, holdPx: 8, jitter: 0.2 });
    expect(r.calls.some(([name]) => name === "fillRect")).toBe(false);
    expect(strokeCount(r.calls)).toBeGreaterThan(2);
  });

  it("clamps zero levels and hold widths", () => {
    const r = recorder();
    crushRenderer.draw(r.ctx, 400, 120, 4.5, { levels: 0, holdPx: 0 });
    expect(strokeCount(r.calls)).toBeGreaterThan(2);
  });
});

describe("lofiShape / transferRenderer", () => {
  it("covers every distortion curve and both fold directions", () => {
    for (let mode = 0; mode <= 5; mode++) {
      for (const x of [-3, -0.5, 0, 0.5, 3]) {
        expect(Number.isFinite(lofiShape(x, mode))).toBe(true);
      }
    }
    expect(lofiShape(0, 1)).toBeCloseTo(0);
  });

  it("draws distort curves for each mode", () => {
    for (let mode = 0; mode <= 5; mode++) {
      const r = recorder();
      transferRenderer.draw(r.ctx, 200, 120, 0, {
        distOn: true,
        mode,
        driveDb: 12,
        distMix: 0.7,
        digOn: false,
        levels: 16,
        digMix: 0,
      });
      expect(strokeCount(r.calls)).toBeGreaterThan(0);
    }
  });

  it("draws the digital quantiser and the bypassed curve", () => {
    const digital = recorder();
    transferRenderer.draw(digital.ctx, 200, 120, 0, {
      distOn: false,
      mode: 0,
      driveDb: 0,
      distMix: 0,
      digOn: true,
      levels: 8,
      digMix: 0.5,
    });
    expect(strokeCount(digital.calls)).toBeGreaterThan(1);

    const clean = recorder();
    transferRenderer.draw(clean.ctx, 200, 120, 0, {
      distOn: false,
      mode: 0,
      driveDb: 0,
      distMix: 0,
      digOn: false,
      levels: 8,
      digMix: 0,
    });
    expect(texts(clean.calls)).toEqual(["IN", "OUT"]);
  });
});

describe("wobbleRenderer", () => {
  it("draws wobble and noise", () => {
    const r = recorder();
    wobbleRenderer.draw(r.ctx, 400, 120, 1, { wow: 0.6, noise: 0.4 });
    expect(r.calls.some(([name]) => name === "fillRect")).toBe(true);
  });

  it("draws a clean line when both controls are zero", () => {
    const r = recorder();
    wobbleRenderer.draw(r.ctx, 400, 120, 0, { wow: 0, noise: 0 });
    expect(r.calls.some(([name]) => name === "fillRect")).toBe(false);
    expect(strokeCount(r.calls)).toBe(2);
  });
});

describe("vectorRenderer", () => {
  it("draws live left/right samples", () => {
    const r = recorder();
    const left = Array.from({ length: 512 }, (_, i) => Math.sin(i / 10));
    const right = Array.from({ length: 512 }, (_, i) => Math.cos(i / 10));
    vectorRenderer.draw(r.ctx, 160, 160, 0, { width: 0.5 }, {}, { left, right });
    expect(r.calls.filter(([name]) => name === "fillRect").length).toBeGreaterThan(400);
    expect(texts(r.calls)).toEqual(["M", "L", "R"]);
  });

  it("draws the synthetic vector with no frame", () => {
    const r = recorder();
    vectorRenderer.draw(r.ctx, 160, 160, 2, { width: 1 }, {});
    expect(r.calls.filter(([name]) => name === "fillRect").length).toBe(420);
  });

  it("ignores a half-provided frame", () => {
    const r = recorder();
    vectorRenderer.draw(r.ctx, 160, 160, 0, { width: 0.2 }, {}, { left: [0, 0.1] });
    expect(r.calls.filter(([name]) => name === "fillRect").length).toBe(420);
  });
});

describe("adsrRenderer", () => {
  it("walks every envelope stage", () => {
    const r = recorder();
    // Attack, decay, hold and release each land on a different branch.
    for (const t of [0, 0.05, 0.3, 1.2, 1.5, 2.5]) {
      adsrRenderer.draw(r.ctx, 300, 140, t, { a: 0.1, d: 0.2, s: 0.6, r: 0.3 });
    }
    expect(r.calls.some(([name]) => name === "fill")).toBe(true);
    expect(r.calls.some(([name]) => name === "arc")).toBe(true);
  });

  it("accepts a colour and zero attack", () => {
    const r = recorder();
    adsrRenderer.draw(r.ctx, 300, 140, 0, { a: 0, d: 0.2, s: 0.5, r: 0.4, color: "#3cd6dd" });
    expect(r.ctx.strokeStyle).toBe("#3cd6dd");
    expect(r.calls.some(([name]) => name === "stroke")).toBe(true);
  });
});

describe("lfoValue / lfoRenderer", () => {
  it("covers every waveform phase", () => {
    for (const shape of ["sin", "tri", "saw", "sqr", "rnd"] as const) {
      for (const phase of [0, 0.25, 0.5, 0.75, 1.25]) {
        const v = lfoValue(shape, phase);
        expect(v).toBeGreaterThanOrEqual(-1);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    expect(lfoValue("tri", 0.25)).toBeCloseTo(0);
    expect(lfoValue("sqr", 0.25)).toBe(1);
    expect(lfoValue("sqr", 0.75)).toBe(-1);
  });

  it("draws each shape with and without a live phase", () => {
    for (const shape of ["sin", "tri", "saw", "sqr", "rnd"] as const) {
      const r = recorder();
      lfoRenderer.draw(r.ctx, 300, 100, 0.7, { shape, cycles: 3, rate: 1, color: "#fff" }, {});
      expect(strokeCount(r.calls)).toBeGreaterThan(0);
    }
    const framed = recorder();
    lfoRenderer.draw(framed.ctx, 300, 100, 0, { shape: "sin" }, {}, { phase: 0.4 });
    expect(framed.calls.some(([name]) => name === "arc")).toBe(true);
  });
});

describe("waveRenderer", () => {
  it("synthesises peaks once, then reuses them across draws", () => {
    const r = recorder();
    const state = waveRenderer.init!();
    waveRenderer.draw(r.ctx, 300, 100, 0.5, { loopStart: 0.1, loopEnd: 0.9, xfade: 0.2 }, state, {
      playhead: 0.4,
    });
    expect(state.peaks).toHaveLength(100);
    waveRenderer.draw(r.ctx, 300, 100, 0.6, { loopStart: 0.1, loopEnd: 0.9 }, state);
    expect(state.peaks).toHaveLength(100);
    expect(r.calls.some(([name]) => name === "setLineDash")).toBe(true);
  });

  it("scales a host peak array and skips motion when the host says so", () => {
    const r = recorder();
    const state = waveRenderer.init!();
    waveRenderer.draw(
      r.ctx,
      300,
      100,
      0,
      {
        loopStart: 0,
        loopEnd: 1,
        peaks: Array.from({ length: 24 }, () => 0.5),
        xfade: 0,
      },
      state,
    );
    expect(state.peaks).toHaveLength(100);
    const before = r.calls.filter(([name]) => name === "arc").length;
    waveRenderer.draw(r.ctx, 300, 100, 0, { loopStart: 0, loopEnd: 1, demoMotion: false }, state);
    expect(r.calls.filter(([name]) => name === "arc").length).toBe(before);
  });

  it("accepts an empty host peak array and no playhead", () => {
    const r = recorder();
    const state = waveRenderer.init!();
    waveRenderer.draw(r.ctx, 120, 60, 0, { loopStart: 0.2, loopEnd: 0.8, peaks: [] }, state);
    expect(state.peaks).toHaveLength(40);
    expect(strokeCount(r.calls)).toBeGreaterThan(0);
  });
});

describe("scopeRenderer", () => {
  it("draws host samples", () => {
    const r = recorder();
    scopeRenderer.draw(
      r.ctx,
      300,
      100,
      0,
      {},
      {},
      {
        samples: Array.from({ length: 64 }, (_, i) => Math.sin(i / 4)),
      },
    );
    expect(strokeCount(r.calls)).toBe(1);
  });

  it("draws the synthetic waveform with custom cutoff and cycles", () => {
    const r = recorder();
    scopeRenderer.draw(r.ctx, 300, 100, 1, { cutoff: 8, cycles: 4 }, {});
    expect(strokeCount(r.calls)).toBe(1);
  });

  it("falls back when the host frame is empty", () => {
    const r = recorder();
    scopeRenderer.draw(r.ctx, 300, 100, 0, {}, {}, { samples: [] });
    expect(strokeCount(r.calls)).toBe(1);
  });
});

describe("slicesRenderer", () => {
  const slices = [
    { start: 0, end: 0.25 },
    { start: 0.25, end: 0.5 },
    { start: 0.5, end: 1 },
  ];

  it("draws demo peaks, slice shading, beats, trim and a playhead", () => {
    const r = recorder();
    const state = slicesRenderer.init!();
    const params = {
      slices,
      selected: 1,
      threshold: 0.2,
      beats: 4,
      trim: { start: 0.1, end: 0.9 },
      top: 20,
    };
    slicesRenderer.draw(r.ctx, 400, 160, 0, params, state, { playhead: 0.5 });
    expect(state.demo).toHaveLength(200);
    slicesRenderer.draw(r.ctx, 400, 160, 0.1, params, state);
    expect(texts(r.calls)).toContain("START");
    expect(texts(r.calls)).toContain("01");
    expect(r.calls.some(([name]) => name === "strokeRect")).toBe(true);
  });

  it("draws host peaks without overlays", () => {
    const r = recorder();
    const state = slicesRenderer.init!();
    slicesRenderer.draw(
      r.ctx,
      400,
      160,
      0,
      {
        peaks: Array.from({ length: 64 }, (_, i) => (i % 7) / 7),
        slices: [],
        beats: 0,
      },
      state,
    );
    expect(state.demo).toHaveLength(0);
    expect(r.calls.some(([name]) => name === "fillRect")).toBe(true);
    expect(r.calls.some(([name]) => name === "strokeRect")).toBe(false);
  });

  it("falls back from an empty peak array and tolerates a stale selection", () => {
    const r = recorder();
    const state = slicesRenderer.init!();
    slicesRenderer.draw(
      r.ctx,
      200,
      80,
      0,
      { peaks: [], slices, selected: 9, trim: { start: 0, end: 1 } },
      state,
    );
    expect(state.demo).toHaveLength(100);
    expect(strokeCount(r.calls)).toBeGreaterThan(0);
  });
});

describe("keysRenderer", () => {
  it("highlights notes from params and a root marker", () => {
    const r = recorder();
    keysRenderer.draw(r.ctx, 300, 80, 0, { notes: [60, 64, 67], root: 60, low: 48, count: 25 }, {});
    expect(r.calls.filter(([name]) => name === "fillRect").length).toBeGreaterThan(10);
  });

  it("lets the live frame override the params", () => {
    const a = recorder();
    const b = recorder();
    keysRenderer.draw(a.ctx, 300, 80, 0, { notes: [], low: 48, count: 25 }, {}, { notes: [60] });
    keysRenderer.draw(b.ctx, 300, 80, 0, { notes: [60], low: 48, count: 25 }, {}, {});
    expect(a.calls.length).toBe(b.calls.length);
  });

  it("uses the default range and lights active black keys", () => {
    const defaults = recorder();
    keysRenderer.draw(defaults.ctx, 300, 80, 0, {}, {});
    expect(defaults.calls.filter(([name]) => name === "fillRect").length).toBe(40);

    const active = recorder();
    // A#4 is the last black key drawn, so its fill is the final colour set.
    keysRenderer.draw(active.ctx, 300, 80, 0, { low: 48, count: 25 }, {}, { notes: [70] });
    // The black key's fill is the active amber, not the dark key colour.
    expect(active.ctx.fillStyle).toBe("#ff8a00");
  });

  it("returns when no white keys are drawn", () => {
    const r = recorder();
    keysRenderer.draw(r.ctx, 300, 80, 0, { low: 61, count: 1 }, {});
    expect(r.calls).toHaveLength(0);
  });

  it("draws black keys only when a preceding white key exists", () => {
    const r = recorder();
    keysRenderer.draw(r.ctx, 300, 80, 0, { low: 61, count: 3 }, {});
    // One white key (D4) with its separator, and one black key (D#4); C#4
    // has no preceding white key, so it is skipped.
    expect(r.calls.filter(([name]) => name === "fillRect").length).toBe(3);
  });
});

describe("Scope integration", () => {
  let queue: AnimationFrameQueue;

  beforeEach(() => {
    queue = installAnimationFrameQueue();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("drives a renderer from the animation frame and stops on unmount", () => {
    const r = recorder();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() =>
      r.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    try {
      const view = render(
        <Scope
          renderer={filterRenderer}
          params={{ fc: 800 }}
          width={240}
          height={120}
          label="Filter response"
        />,
      );
      expect(queue.frames.length).toBeGreaterThan(0);
      queue.pump(1, 100);
      expect(r.calls.some(([name]) => name === "clearRect")).toBe(true);
      expect(strokeCount(r.calls)).toBeGreaterThan(0);
      view.unmount();
      expect(queue.cancel).toHaveBeenCalled();
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });
});
