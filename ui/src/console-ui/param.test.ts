import { describe, expect, it } from "vitest";
import {
  clamp01,
  formatValue,
  noteName,
  parseValue,
  toNorm,
  toValue,
  type ParamSpec,
} from "./param";

describe("clamp01", () => {
  it("clamps below, inside and above the unit range", () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(0.4)).toBe(0.4);
    expect(clamp01(2)).toBe(1);
  });
});

describe("noteName", () => {
  it("uses the MPC octave convention", () => {
    expect(noteName(36)).toBe("C1");
    expect(noteName(60)).toBe("C3");
    expect(noteName(61.4)).toBe("C#3");
    expect(noteName(-1)).toBe("B-3");
    expect(noteName(127)).toBe("G8");
  });
});

describe("toValue", () => {
  it("maps normalised values onto a linear range", () => {
    expect(toValue(0, { min: -12, max: 12 })).toBe(-12);
    expect(toValue(0.5, { min: -12, max: 12 })).toBe(0);
    expect(toValue(1, { min: -12, max: 12 })).toBe(12);
    expect(toValue(0.5, {})).toBe(0.5);
  });

  it("rounds option lists to their nearest index", () => {
    const spec: ParamSpec = { options: ["A", "B", "C"] };
    expect(toValue(0, spec)).toBe(0);
    expect(toValue(0.5, spec)).toBe(1);
    expect(toValue(1, spec)).toBe(2);
  });

  it("follows a log curve", () => {
    expect(toValue(0.5, { min: 20, max: 20000, curve: "log" })).toBeCloseTo(632.46, 1);
    expect(toValue(0, { min: 20, max: 20000, curve: "log" })).toBe(20);
  });

  it("throws for a log curve with a non-positive minimum", () => {
    expect(() => toValue(0.5, { min: 0, max: 100, curve: "log" })).toThrow(/min > 0/);
  });

  it("follows a JUCE skew", () => {
    // norm = ((v - min) / (max - min)) ^ skew, so 0.25 of the travel is 1/16 of the range.
    expect(toValue(0.25, { min: 100, max: 1000, skew: 0.5 })).toBeCloseTo(156.25);
    expect(toValue(0, { min: 100, max: 1000, skew: 0.5 })).toBe(100);
    // skew 1 is linear and must not take the exponential path.
    expect(toValue(0.5, { min: 100, max: 1000, skew: 1 })).toBeCloseTo(550);
  });

  it("clamps the normalised input", () => {
    expect(toValue(-1, { min: 0, max: 10 })).toBe(0);
    expect(toValue(3, { min: 0, max: 10 })).toBe(10);
  });
});

describe("toNorm", () => {
  it("maps a linear range back onto 0..1", () => {
    expect(toNorm(0, { min: -12, max: 12 })).toBe(0.5);
    expect(toNorm(12, { min: -12, max: 12 })).toBe(1);
    expect(toNorm(-99, { min: -12, max: 12 })).toBe(0);
  });

  it("handles option lists and degenerate ranges", () => {
    expect(toNorm(1, { options: ["A", "B", "C"] })).toBe(0.5);
    expect(toNorm(0, { options: ["A"] })).toBe(0);
    expect(toNorm(5, { min: 5, max: 5 })).toBe(0);
  });

  it("inverts log and skew curves", () => {
    expect(toNorm(632.455532, { min: 20, max: 20000, curve: "log" })).toBeCloseTo(0.5, 5);
    expect(toNorm(156.25, { min: 100, max: 1000, skew: 0.5 })).toBeCloseTo(0.25);
    expect(toNorm(550, { min: 100, max: 1000, skew: 0.5 })).toBeCloseTo(Math.SQRT1_2);
    expect(toNorm(100, { min: 100, max: 1000, skew: 0.5 })).toBe(0);
  });
});

describe("formatValue", () => {
  const at = (norm: number, spec: ParamSpec) => formatValue(norm, spec);

  it("formats Hz at all three magnitudes", () => {
    expect(at(0, { unit: "Hz", min: 500, max: 5000 })).toBe("500 Hz");
    expect(at(0.5, { unit: "Hz", min: 200, max: 2000 })).toBe("1.10 kHz");
    expect(at(1, { unit: "Hz", min: 5000, max: 20000 })).toBe("20.0 kHz");
  });

  it("formats signed dB and dBTP values", () => {
    expect(at(0.75, { unit: "dB", min: -12, max: 12 })).toBe("+6.0 dB");
    expect(at(0.25, { unit: "dB", min: -12, max: 12 })).toBe("−6.0 dB");
    expect(at(0.5, { unit: "dBTP", min: -2, max: 0, decimals: 2 })).toBe("−1.00 dBTP");
    expect(at(0.5, { unit: "dB", min: 0, max: 10 })).toBe("+5.0 dB");
  });

  it("formats milliseconds as ms or seconds", () => {
    expect(at(0.004, { unit: "ms", min: 1, max: 2000 })).toBe("9.0 ms");
    expect(at(0.5, { unit: "ms", min: 1, max: 500 })).toBe("251 ms");
    expect(at(0.5, { unit: "ms", min: 1, max: 2000 })).toBe("1.00 s");
  });

  it("formats seconds, percent, semitones and cents", () => {
    expect(at(0.5, { unit: "s", min: 0, max: 4 })).toBe("2.00 s");
    expect(at(0.25, { unit: "%", min: 0, max: 100 })).toBe("25%");
    expect(at(0.75, { unit: "st", min: -12, max: 12 })).toBe("+6 st");
    expect(at(0.1, { unit: "ct", min: -100, max: 100 })).toBe("−80 ct");
  });

  it("formats ratios, pan, multiples, rates, degrees and BPM", () => {
    expect(at(0.5, { unit: "ratio", min: 1, max: 20 })).toBe("10.5:1");
    expect(at(0.5, { unit: "pan", min: -50, max: 50 })).toBe("C");
    expect(at(0.2, { unit: "pan", min: -50, max: 50 })).toBe("L30");
    expect(at(0.8, { unit: "pan", min: -50, max: 50 })).toBe("R30");
    expect(at(0.5, { unit: "x", min: 0.5, max: 2 })).toBe("×1.25");
    expect(at(0.5, { unit: "rate", min: 0.1, max: 20 })).toBe("10.05 Hz");
    expect(at(0.25, { unit: "deg", min: 0, max: 360 })).toBe("90°");
    expect(at(0.5, { unit: "bpm", min: 20, max: 300 })).toBe("160.0 BPM");
  });

  it("formats notes as a name and a number", () => {
    expect(at(60 / 127, { unit: "note", min: 0, max: 127 })).toContain("· 60");
  });

  it("shows the selected option label", () => {
    expect(at(0.5, { options: ["A", "B", "C"] })).toBe("B");
  });

  it("falls back to a plain number with an optional unit", () => {
    expect(at(0.5, { min: 0, max: 10, decimals: 1 })).toBe("5.0");
    expect(at(0.5, { min: 0, max: 10, decimals: 0, unit: "ticks" })).toBe("5 ticks");
  });
});

describe("parseValue", () => {
  it("matches option labels case-insensitively and accepts 1-based numbers", () => {
    const spec: ParamSpec = { options: ["Tape", "BBD", "Digital"] };
    expect(parseValue("bbd", spec)).toBe(1);
    expect(parseValue("2", spec)).toBe(1);
    expect(parseValue("99", spec)).toBe(2);
    expect(parseValue("wat", spec)).toBeNaN();
  });

  it("parses pan positions", () => {
    const spec: ParamSpec = { unit: "pan", min: -50, max: 50 };
    expect(parseValue("L20", spec)).toBe(-20);
    expect(parseValue("r5", spec)).toBe(5);
    expect(parseValue("C", spec)).toBe(0);
    expect(parseValue("C10", spec)).toBe(0);
  });

  it("parses note names", () => {
    const spec: ParamSpec = { unit: "note", min: 0, max: 127 };
    expect(parseValue("C4", spec)).toBe(72);
    expect(parseValue("F#3", spec)).toBe(66);
    expect(parseValue("Bb2", spec)).toBe(58);
    expect(parseValue("C-1", spec)).toBe(12);
    expect(parseValue("H4", spec)).toBeNaN();
  });

  it("accepts formatted units and human shorthand", () => {
    expect(parseValue("1.2 kHz", { unit: "Hz", min: 20, max: 20000 })).toBe(1200);
    expect(parseValue("1.2k", { unit: "Hz", min: 20, max: 20000 })).toBe(1200);
    expect(parseValue("−3 dB", { unit: "dB", min: -24, max: 6 })).toBe(-3);
    expect(parseValue("1,5", { unit: "dB", min: -24, max: 6 })).toBe(1.5);
    expect(parseValue("×1.5", { unit: "x", min: 0.5, max: 2 })).toBe(1.5);
    expect(parseValue("1.5 s", { unit: "ms", min: 1, max: 5000 })).toBe(1500);
    expect(parseValue("250 ms", { unit: "s", min: 0, max: 5 })).toBe(0.25);
  });

  it("returns NaN for text that is not a value", () => {
    expect(parseValue("", { unit: "dB" })).toBeNaN();
    expect(parseValue("loud", { unit: "dB" })).toBeNaN();
  });
});
