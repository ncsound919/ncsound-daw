import { describe, expect, it } from "vitest";
import {
  AMBER,
  CREAM,
  drawGrid,
  filterDb,
  glow,
  hash,
  label,
  logX,
  noGlow,
  polyline,
  xHz,
} from "./common";
import { recorder } from "../../test/canvas";

describe("renderer helpers", () => {
  it("hashes deterministically into 0..1", () => {
    const a = hash(3.25);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
    expect(hash(3.25)).toBe(a);
    expect(hash(-8.5)).toBeGreaterThanOrEqual(0);
  });

  it("maps frequency to x and back", () => {
    expect(logX(20, 800)).toBeCloseTo(0);
    expect(logX(20000, 800)).toBeCloseTo(800);
    expect(xHz(0, 800)).toBeCloseTo(20);
    expect(xHz(800, 800)).toBeCloseTo(20000);
    // Both directions agree for a mid-band frequency.
    expect(xHz(logX(1000, 640), 640)).toBeCloseTo(1000, 5);
  });

  it("records glow state and clears it", () => {
    const { ctx } = recorder();
    glow(ctx, AMBER, 12);
    expect(ctx.shadowColor).toBe(AMBER);
    expect(ctx.shadowBlur).toBe(12);
    noGlow(ctx);
    expect(ctx.shadowBlur).toBe(0);
  });

  it("builds polylines with a move then line segments", () => {
    const { ctx, calls } = recorder();
    polyline(ctx, [
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
    expect(calls.map(([name]) => name)).toEqual(["beginPath", "moveTo", "lineTo", "lineTo"]);
    expect(calls[1][1]).toEqual([0, 1]);
    const empty = recorder();
    polyline(empty.ctx, []);
    expect(empty.calls.map(([name]) => name)).toEqual(["beginPath"]);
  });

  it("draws a label at the 11 px type floor", () => {
    const small = recorder();
    label(small.ctx, "GR", 4, 10, CREAM, 9);
    expect(small.ctx.font).toBe('11px "Share Tech Mono", monospace');
    expect(small.ctx.fillStyle).toBe(CREAM);
    expect(small.calls[0]).toEqual(["fillText", ["GR", 4, 10]]);

    const custom = recorder();
    label(custom.ctx, "IN", 1, 2);
    expect(custom.ctx.font).toBe('11px "Share Tech Mono", monospace');
    expect(custom.ctx.fillStyle).toBe("rgba(255,174,58,.6)");

    const large = recorder();
    label(large.ctx, "OUT", 0, 0, AMBER, 16);
    expect(large.ctx.font).toBe('16px "Share Tech Mono", monospace');
  });

  it("draws log and linear grids", () => {
    const log = recorder();
    drawGrid(log.ctx, 400, 200, "log");
    expect(log.ctx.strokeStyle).toBe("rgba(255,174,58,.07)");
    // 3 decade lines + 5 minor lines + 3 horizontal lines.
    expect(log.calls.filter(([name]) => name === "moveTo").length).toBe(11);
    expect(log.calls.some(([name]) => name === "stroke")).toBe(true);

    const linear = recorder();
    drawGrid(linear.ctx, 400, 200, "linear");
    // 7 vertical lines + 3 horizontals.
    expect(linear.calls.filter(([name]) => name === "moveTo").length).toBe(10);
    expect(linear.calls.some(([name]) => name === "lineTo")).toBe(true);
  });

  it("computes filter magnitude for every type and pole count", () => {
    // At the cutoff, a 2-pole LP is -3 dB; 4 poles doubles it.
    expect(filterDb(1000, 1000, Math.SQRT1_2, "lp", 2)).toBeCloseTo(-3.01, 1);
    expect(filterDb(1000, 1000, Math.SQRT1_2, "lp", 4)).toBeCloseTo(-6.02, 1);
    // HP and BP denominators peak at the cutoff; the 4-pole HP is -6 dB and the
    // BP numerator cancels the denominator exactly (unity).
    expect(filterDb(1000, 1000, 0.707, "hp", 4)).toBeCloseTo(-6.02, 1);
    expect(filterDb(1000, 1000, 0.707, "bp", 4)).toBeCloseTo(0, 5);
    // Defaults are type "lp", poles 4.
    expect(filterDb(1000, 1000, Math.SQRT1_2)).toBeCloseTo(-6.02, 1);
    // The LP passes the band below cutoff and is steeply attenuated above it.
    expect(filterDb(20, 2000, 0.707, "lp", 4)).toBeCloseTo(0, 4);
    expect(filterDb(20000, 1000, 0.707, "lp", 4)).toBeLessThan(-60);
  });
});
