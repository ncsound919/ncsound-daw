import { describe, expect, it } from "vitest";
import {
  CURVE_CAPACITY,
  CURVE_SHAPES,
  DEFAULT_CURVE,
  addPoint,
  evaluateCurve,
  flipH,
  flipV,
  movePoint,
  nudgeCurve,
  parseCurve,
  randomizeY,
  removePoint,
  repeatCurve,
  sampleCurve,
  serializeCurve,
  setWeight,
  sortCurve,
  type CurvePoint,
} from "./curve";

const p = (x: number, y: number, w: 0 | 1 | 2 = 0): CurvePoint => ({ x, y, w });

describe("curve evaluation", () => {
  it("returns the centre for a degenerate curve", () => {
    expect(evaluateCurve([], 0.4)).toBe(0.5);
  });

  it("interpolates between points with each weight", () => {
    expect(evaluateCurve([p(0, 0, 0), p(1, 1, 0)], 0.5)).toBeCloseTo(0.5);
    // Medium is smoothstep: at the midpoint it is still 0.5.
    expect(evaluateCurve([p(0, 0, 1), p(1, 1, 1)], 0.5)).toBeCloseTo(0.5);
    // Soft is cosine.
    expect(evaluateCurve([p(0, 0, 2), p(1, 1, 2)], 0.25)).toBeCloseTo(0.1464, 3);
  });

  it("wraps across the end of the cycle", () => {
    const curve = [p(0, 0), p(0.5, 1)];
    // Between 0.5 and 1.0 the last point joins the first.
    expect(evaluateCurve(curve, 0.75)).toBeCloseTo(0.5);
    expect(evaluateCurve(curve, 1.25)).toBeCloseTo(0.5);
    expect(evaluateCurve(curve, -0.25)).toBeCloseTo(0.5);
  });

  it("handles points at the same x and a phase before the first point", () => {
    const curve = [p(0.2, 0), p(0.2, 1), p(0.6, 1)];
    // The second point at the same x starts its segment.
    expect(evaluateCurve(curve, 0.2)).toBe(1);
    expect(evaluateCurve(curve, 0.1)).toBeGreaterThan(0);
  });
});

describe("curve parsing", () => {
  it("falls back to the default for malformed text", () => {
    for (const text of [
      undefined,
      "",
      "CV2|2|0,0,0|1,1,0",
      "CV1|1|0,0,0",
      "CV1|4|0,0,0",
      "CV1|2|0,0,0|1,1",
      "CV1|2|x,0,0|1,1,0",
      "CV1|2|0,0,9|1,1,0",
      `CV1|${CURVE_CAPACITY + 1}|0,0,0|1,1,0`,
    ]) {
      expect(parseCurve(text)).toEqual(DEFAULT_CURVE);
    }
  });

  it("parses, clamps and sorts valid text", () => {
    const curve = parseCurve("CV1|3|0.9,1.4,2|0.1,-1,0|0.5,0.5,1");
    // Coordinates arrive through float32, like the plugin's stored curve.
    curve.forEach((q, i) => expect(q.x).toBeCloseTo([0.1, 0.5, 0.9][i], 6));
    expect(curve[0].y).toBe(0);
    expect(curve[2].y).toBe(1);
    expect(curve[2].w).toBe(2);
  });

  it("round-trips through the CV1 text", () => {
    const curve = [p(0, 0.25, 2), p(Math.fround(0.3333333), 0.5, 1), p(1, 1, 0)];
    const back = parseCurve(serializeCurve(curve));
    expect(back).toHaveLength(curve.length);
    back.forEach((q, i) => {
      expect(q.x).toBeCloseTo(curve[i].x, 6);
      expect(q.y).toBeCloseTo(curve[i].y, 6);
      expect(q.w).toBe(curve[i].w);
    });
  });
});

describe("curve edits", () => {
  it("sorts stably by x", () => {
    const a = p(0.5, 1),
      b = p(0.5, 2);
    expect(sortCurve([a, b, p(0, 0)])).toEqual([p(0, 0), a, b]);
  });

  it("adds, replaces and refuses at capacity", () => {
    const base = [p(0, 0), p(1, 1)];
    const added = addPoint(base, 0.5, 0.5, 1);
    expect(added.index).toBe(1);
    expect(added.curve).toHaveLength(3);

    const replaced = addPoint(base, 0.5, 0.25);
    expect(replaced.curve).toHaveLength(3);
    expect(replaced.curve[1]).toEqual(p(0.5, 0.25));

    const full = Array.from({ length: CURVE_CAPACITY }, (_, i) => p(i / 100, 0));
    expect(addPoint(full, 0.5, 0.5).index).toBe(-1);
  });

  it("removes only interior points", () => {
    const curve = [p(0, 0), p(0.5, 1), p(1, 0)];
    expect(removePoint(curve, 1)).toEqual([p(0, 0), p(1, 0)]);
    expect(removePoint(curve, -1)).toEqual(curve);
    expect(removePoint(curve, 3)).toEqual(curve);
    expect(removePoint([p(0, 0), p(1, 1)], 0)).toHaveLength(2);
  });

  it("moves points and keeps the moved index after sorting", () => {
    const curve = [p(0.1, 0), p(0.5, 1), p(0.9, 0)];
    const moved = movePoint(curve, 1, 0.95, 0.75);
    expect(moved.index).toBe(2);
    expect(moved.curve[2].x).toBe(0.95);
    // Out-of-range indices are returned untouched.
    expect(movePoint(curve, -1, 0.2, 0.2)).toEqual({ curve, index: -1 });
    expect(movePoint(curve, 9, 0.2, 0.2).curve).toEqual(curve);
  });

  it("sets a weight, flips and repeats", () => {
    const curve = [p(0, 0), p(0.5, 1)];
    expect(setWeight(curve, 1, 2)[1].w).toBe(2);
    expect(flipH(curve).map((q) => q.x)).toEqual([0.5, 1]);
    expect(flipV(curve).map((q) => q.y)).toEqual([1, 0]);
    expect(repeatCurve(curve, 2)).toHaveLength(4);
    expect(repeatCurve(curve, 1)).toEqual(curve);
    // Capacity caps the tiling.
    expect(repeatCurve(curve, 1000).length).toBeLessThanOrEqual(CURVE_CAPACITY);
  });

  it("shifts cyclically", () => {
    const shifted = nudgeCurve([p(0, 0), p(0.5, 1)], 0.5);
    expect(shifted.map((q) => q.x)).toEqual([0, 0.5]);
  });

  it("randomises levels deterministically, including the zero seed", () => {
    const once = randomizeY(DEFAULT_CURVE, 0);
    const twice = randomizeY(DEFAULT_CURVE, 0);
    expect(once).toEqual(twice);
    expect(once[0].y).toBeGreaterThanOrEqual(0);
    expect(once[0].y).toBeLessThanOrEqual(1);
    expect(randomizeY(DEFAULT_CURVE, 7)).not.toEqual(once);
  });

  it("samples the whole cycle and wraps the endpoint", () => {
    const points = sampleCurve(CURVE_SHAPES.sine, 8);
    expect(points).toHaveLength(9);
    expect(points[0][0]).toBe(0);
    expect(points[8][0]).toBe(1);
    // The final sample uses just under 1.0, matching the cycle start value.
    expect(points[8][1]).toBeCloseTo(evaluateCurve(CURVE_SHAPES.sine, 0.999999));
  });
});
