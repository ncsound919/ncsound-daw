import { describe, expect, it } from "vitest";
import { EQ_TYPES, bandAudible, bandMagnitude, eqResponseDb, type EqBandDef } from "./eqMath";

const band = (patch: Partial<EqBandDef> = {}): EqBandDef => ({
  on: true,
  type: 0,
  freq: 1000,
  gain: 0,
  q: 0.7,
  slope: 0,
  ...patch,
});

const db = (m: number) => 20 * Math.log10(m);

describe("EQ_TYPES", () => {
  it("names the six band shapes", () => {
    expect(EQ_TYPES).toHaveLength(6);
    expect(EQ_TYPES[0]).toBe("Bell");
    expect(EQ_TYPES[5]).toBe("Notch");
  });
});

describe("bandAudible", () => {
  it("ignores off bands", () => {
    expect(bandAudible(band({ on: false, gain: 6 }))).toBe(false);
  });

  it("ignores gain bands with no gain and treats cuts/notches as audible", () => {
    expect(bandAudible(band({ type: 0, gain: 0 }))).toBe(false);
    expect(bandAudible(band({ type: 1, gain: 0.005 }))).toBe(false);
    expect(bandAudible(band({ type: 1, gain: 0.01 }))).toBe(true);
    expect(bandAudible(band({ type: 2, gain: -6 }))).toBe(true);
    expect(bandAudible(band({ type: 3, gain: 0 }))).toBe(true);
    expect(bandAudible(band({ type: 4, gain: 0 }))).toBe(true);
    expect(bandAudible(band({ type: 5, gain: 0 }))).toBe(true);
  });
});

describe("bandMagnitude", () => {
  it("returns unity for a band that cannot be heard", () => {
    expect(bandMagnitude(band({ on: false, gain: 12 }), 1000)).toBe(1);
    expect(bandMagnitude(band({ type: 0, gain: 0 }), 500)).toBe(1);
  });

  it("boosts and cuts a bell", () => {
    const boost = bandMagnitude(band({ type: 0, freq: 1000, gain: 6, q: 1 }), 1000);
    expect(boost).toBeGreaterThan(1.5);
    expect(db(boost)).toBeCloseTo(6, 0);

    const cut = bandMagnitude(band({ type: 0, freq: 1000, gain: -6, q: 1 }), 1000);
    expect(cut).toBeLessThan(1);
    expect(db(cut)).toBeCloseTo(-6, 0);

    // Away from the centre the bell returns towards unity.
    expect(bandMagnitude(band({ type: 0, freq: 1000, gain: 6, q: 1 }), 20000)).toBeCloseTo(1, 2);
  });

  it("barely changes a bell's DC gain with Q", () => {
    const a = bandMagnitude(band({ type: 0, freq: 500, gain: 9, q: 0.1 }), 10);
    const b = bandMagnitude(band({ type: 0, freq: 500, gain: 9, q: 18 }), 10);
    expect(a / b).toBeCloseTo(1, 1);
  });

  it("shelves the low and high end", () => {
    const low = band({ type: 1, freq: 100, gain: 6, slope: 0 });
    expect(bandMagnitude(low, 20)).toBeGreaterThan(1.2);
    expect(bandMagnitude(low, 20000)).toBeCloseTo(1, 1);

    const high = band({ type: 2, freq: 10000, gain: 6, slope: 0 });
    expect(bandMagnitude(high, 20000)).toBeGreaterThan(1.2);
    expect(bandMagnitude(high, 20)).toBeCloseTo(1, 1);
  });

  it("cuts above and below the corner and steepens with slope", () => {
    const shelf = (slope: number) => bandMagnitude(band({ type: 3, freq: 1000, slope }), 100);
    expect(shelf(0)).toBeLessThan(1);
    expect(shelf(1)).toBeLessThan(shelf(0));
    expect(shelf(3)).toBeLessThan(shelf(2));

    const lowPass = (slope: number) => bandMagnitude(band({ type: 4, freq: 1000, slope }), 15000);
    expect(lowPass(0)).toBeLessThan(1);
    expect(lowPass(3)).toBeLessThan(lowPass(0));
  });

  it("notches the centre frequency", () => {
    const notch = bandMagnitude(band({ type: 5, freq: 1000, q: 4 }), 1000);
    expect(db(notch)).toBeLessThan(-20);
    expect(bandMagnitude(band({ type: 5, freq: 1000, q: 4 }), 40)).toBeCloseTo(1, 1);
  });

  it("clamps frequency to the audio band and Q to a safe floor", () => {
    expect(Number.isFinite(bandMagnitude(band({ type: 0, freq: 1, gain: 6, q: -5 }), 1000))).toBe(
      true,
    );
    expect(
      Number.isFinite(bandMagnitude(band({ type: 0, freq: 40000, gain: 6 }), 1000, 48000)),
    ).toBe(true);
    expect(bandMagnitude(band({ type: 0, freq: 1000, gain: 6 }), 30000, 48000)).toBeLessThan(2);
  });

  it("honours a custom sample rate", () => {
    const b = band({ type: 4, freq: 1000, slope: 1 });
    const at48 = bandMagnitude(b, 1500, 48000);
    const at8 = bandMagnitude(b, 1500, 8000);
    expect(at8).not.toBeCloseTo(at48, 3);
    expect(at8).toBeLessThan(at48);
  });

  it("treats a zero sample rate without crashing", () => {
    expect(Number.isFinite(bandMagnitude(band({ type: 3, freq: 1000 }), 500, 0))).toBe(true);
  });

  it("rounds fractional slopes into the supported stage count", () => {
    const roundedDown = bandMagnitude(band({ type: 3, freq: 1000, slope: 0.4 }), 100);
    const none = bandMagnitude(band({ type: 3, freq: 1000, slope: 0 }), 100);
    expect(roundedDown).toBeCloseTo(none, 6);

    const roundedUp = bandMagnitude(band({ type: 3, freq: 1000, slope: 0.6 }), 100);
    const one = bandMagnitude(band({ type: 3, freq: 1000, slope: 1 }), 100);
    expect(roundedUp).toBeCloseTo(one, 6);
  });
});

describe("eqResponseDb", () => {
  it("is flat without bands", () => {
    expect(eqResponseDb([], 1000)).toBe(0);
  });

  it("adds the bands' responses in dB", () => {
    const b = band({ type: 0, freq: 1000, gain: 6, q: 1 });
    const one = eqResponseDb([b], 1000);
    const two = eqResponseDb([b, b], 1000);
    expect(two).toBeCloseTo(one * 2, 4);
  });

  it("ignores inaudible bands", () => {
    expect(eqResponseDb([band({ on: false, gain: 12 })], 1000)).toBe(0);
  });

  it("combines a cut and a boost", () => {
    const bands = [
      band({ type: 3, freq: 120, slope: 2 }),
      band({ type: 0, freq: 4000, gain: 3, q: 1 }),
    ];
    expect(eqResponseDb(bands, 50)).toBeLessThan(0);
    expect(eqResponseDb(bands, 4000)).toBeGreaterThan(0);
    expect(Number.isFinite(eqResponseDb(bands, 20000))).toBe(true);
  });
});
