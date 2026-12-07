import { describe, expect, it } from "vitest";
import { butterworthQ, stripBandDb, stripResponseDb, type StripShape } from "./eqCurve";

const band = (
  shape: StripShape,
  over: Partial<{ freq: number; gain: number; q: number; slope: number }> = {},
) => ({
  shape,
  freq: 1000,
  gain: 0,
  q: 0.7,
  slope: 0,
  ...over,
});

describe("butterworthQ", () => {
  it("uses the documented pole positions", () => {
    expect(butterworthQ(1, 0)).toBeCloseTo(0.7071, 4);
    expect(butterworthQ(2, 0)).toBeCloseTo(1 / (2 * Math.sin(Math.PI / 8)), 6);
    expect(butterworthQ(2, 1)).toBeCloseTo(1 / (2 * Math.sin((3 * Math.PI) / 8)), 6);
    // An impossible stage count is clamped to one rather than dividing by zero.
    expect(butterworthQ(0, 0)).toBeCloseTo(0.7071, 4);
  });
});

describe("stripBandDb", () => {
  it("is flat for an all-pass band", () => {
    expect(stripBandDb(band("ap"), 100)).toBe(0);
    expect(stripBandDb(band("ap", { gain: 12 }), 1000)).toBe(0);
    expect(stripBandDb(band("ap"), 1000)).toBeCloseTo(0, 10);
  });

  it("is exactly 0 dB for a bell at unity gain", () => {
    expect(stripBandDb(band("bell"), 1000)).toBeCloseTo(0, 4);
    expect(stripBandDb(band("bell"), 100)).toBeCloseTo(0, 4);
  });

  it("boosts and cuts a bell by its gain at the centre", () => {
    expect(stripBandDb(band("bell", { gain: 6 }), 1000)).toBeCloseTo(6, 1);
    expect(stripBandDb(band("bell", { gain: -6 }), 1000)).toBeCloseTo(-6, 1);
    expect(stripBandDb(band("bell", { gain: 12, q: 3 }), 1000)).toBeCloseTo(12, 1);
  });

  it("shelves lift the band they name and leave the other end alone", () => {
    const ls = band("ls", { gain: 8, freq: 200 });
    expect(stripBandDb(ls, 20)).toBeCloseTo(8, 0);
    expect(Math.abs(stripBandDb(ls, 20000))).toBeLessThan(0.5);

    const hs = band("hs", { gain: -8, freq: 5000 });
    expect(stripBandDb(hs, 20000)).toBeCloseTo(-8, 0);
    expect(Math.abs(stripBandDb(hs, 20))).toBeLessThan(0.5);
  });

  it("cuts with the expected slope across 12 to 48 dB/oct", () => {
    const lc = band("lc", { freq: 1000, slope: 0 });
    expect(stripBandDb(lc, 1000)).toBeCloseTo(-3, 1);
    expect(stripBandDb(lc, 100)).toBeLessThan(-20);
    expect(stripBandDb(band("lc", { freq: 1000, slope: 3 }), 100)).toBeLessThan(-60);

    const hc = band("hc", { freq: 1000, slope: 1 });
    expect(stripBandDb(hc, 1000)).toBeCloseTo(-3, 1);
    expect(stripBandDb(hc, 10000)).toBeLessThan(-20);
  });

  it("notches and band-passes around the centre", () => {
    expect(stripBandDb(band("notch", { q: 4 }), 1000)).toBeLessThan(-20);
    expect(stripBandDb(band("notch", { q: 4 }), 20)).toBeCloseTo(0, 0);
    expect(stripBandDb(band("bp", { q: 4 }), 1000)).toBeCloseTo(0, 0);
    expect(stripBandDb(band("bp", { q: 4 }), 20)).toBeLessThan(-20);
  });

  it("clamps frequencies outside the audio band and honours the sample rate", () => {
    expect(Number.isFinite(stripBandDb(band("bell", { gain: 3 }), 0))).toBe(true);
    expect(Number.isFinite(stripBandDb(band("bell", { gain: 3 }), 100000, 44100))).toBe(true);
    expect(Number.isFinite(stripBandDb(band("lc", { freq: 1, slope: 3 }), 1000, 96000))).toBe(true);
    expect(Number.isFinite(stripBandDb(band("hs", { freq: 30000, gain: 6 }), 1000, 48000))).toBe(
      true,
    );
  });

  it("clamps a non-positive Q instead of dividing by zero", () => {
    expect(Number.isFinite(stripBandDb(band("bell", { q: 0 }), 1000))).toBe(true);
    expect(Number.isFinite(stripBandDb(band("notch", { q: -1 }), 1000))).toBe(true);
  });

  it("rounds fractional slopes to whole stages", () => {
    const two = stripBandDb(band("lc", { slope: 1.4 }), 500);
    const one = stripBandDb(band("lc", { slope: 1 }), 500);
    expect(two).toBeCloseTo(one, 5);
  });
});

describe("stripResponseDb", () => {
  it("sums the bands in dB", () => {
    const bands = [
      band("bell", { gain: 6 }),
      band("bell", { freq: 150, gain: -3 }),
      band("lc", { freq: 40, slope: 3 }),
    ];
    const total = stripResponseDb(bands, 1000);
    const sum = bands.reduce((acc, b) => acc + stripBandDb(b, 1000), 0);
    expect(total).toBeCloseTo(sum, 10);
  });

  it("is silent for an empty rack", () => {
    expect(stripResponseDb([], 1000)).toBe(0);
    expect(stripResponseDb([], 1000, 96000)).toBe(0);
  });
});
