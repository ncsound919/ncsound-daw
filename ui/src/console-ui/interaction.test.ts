import { describe, expect, it } from "vitest";
import { dragStep, keyStep, knobAngles, modRange, wheelStep } from "./interaction";
import { DRAG_TRAVEL, FINE_FACTOR, WHEEL_STEP, WHEEL_STEP_FINE } from "./tokens";

describe("dragStep", () => {
  it("moves by the pixel delta over the full travel", () => {
    expect(dragStep(0.5, DRAG_TRAVEL / 4, false)).toBeCloseTo(0.75);
    expect(dragStep(0.5, -DRAG_TRAVEL, false)).toBe(0);
  });

  it("applies the fine factor and still clamps to 0..1", () => {
    expect(dragStep(0.5, DRAG_TRAVEL / 2, true)).toBeCloseTo(0.5 + FINE_FACTOR / 2);
    expect(dragStep(0.99, DRAG_TRAVEL, true)).toBe(1);
    expect(dragStep(0.01, -DRAG_TRAVEL, true)).toBe(0);
  });

  it("accepts a custom travel", () => {
    expect(dragStep(0.25, 50, false, 200)).toBeCloseTo(0.5);
  });
});

describe("wheelStep", () => {
  it("steps up on a negative delta and down on a positive one", () => {
    expect(wheelStep(0.5, -1, false)).toBeCloseTo(0.5 + WHEEL_STEP);
    expect(wheelStep(0.5, 1, false)).toBeCloseTo(0.5 - WHEEL_STEP);
  });

  it("uses the fine step while Shift is held", () => {
    expect(wheelStep(0.5, -1, true)).toBeCloseTo(0.5 + WHEEL_STEP_FINE);
    expect(wheelStep(0.5, 1, true)).toBeCloseTo(0.5 - WHEEL_STEP_FINE);
  });

  it("ignores a zero delta and clamps at the ends", () => {
    expect(wheelStep(0.5, 0, false)).toBe(0.5);
    expect(wheelStep(1, -1, false)).toBe(1);
    expect(wheelStep(0, 1, false)).toBe(0);
  });
});

describe("keyStep", () => {
  it("handles the arrow keys in both directions", () => {
    expect(keyStep(0.5, "ArrowUp", false, 0.5)).toBeCloseTo(0.5 + WHEEL_STEP);
    expect(keyStep(0.5, "ArrowRight", false, 0.5)).toBeCloseTo(0.5 + WHEEL_STEP);
    expect(keyStep(0.5, "ArrowDown", false, 0.5)).toBeCloseTo(0.5 - WHEEL_STEP);
    expect(keyStep(0.5, "ArrowLeft", false, 0.5)).toBeCloseTo(0.5 - WHEEL_STEP);
  });

  it("uses the fine step for arrows when Shift is held", () => {
    expect(keyStep(0.5, "ArrowUp", true, 0.5)).toBeCloseTo(0.5 + WHEEL_STEP_FINE);
  });

  it("handles PageUp/PageDown, Home and End", () => {
    expect(keyStep(0.5, "PageUp", false, 0.5)).toBeCloseTo(0.6);
    expect(keyStep(0.5, "PageDown", false, 0.5)).toBeCloseTo(0.4);
    expect(keyStep(0.9, "PageUp", false, 0.5)).toBe(1);
    expect(keyStep(0.1, "PageDown", false, 0.5)).toBe(0);
    expect(keyStep(0.5, "Home", false, 0.5)).toBe(0);
    expect(keyStep(0.5, "End", false, 0.5)).toBe(1);
  });

  it("resets to the default on Delete and Backspace", () => {
    expect(keyStep(0.9, "Delete", false, 0.25)).toBe(0.25);
    expect(keyStep(0.9, "Backspace", false, 1.4)).toBe(1);
  });

  it("returns null for keys it does not own", () => {
    expect(keyStep(0.5, "Tab", false, 0.5)).toBeNull();
    expect(keyStep(0.5, "a", false, 0.5)).toBeNull();
  });
});

describe("knobAngles", () => {
  it("sweeps 270 degrees from -135", () => {
    expect(knobAngles(0, false)).toEqual({ pointerDeg: -135, fillFrom: 0, fillTo: 0 });
    expect(knobAngles(0.5, false)).toEqual({ pointerDeg: 0, fillFrom: 0, fillTo: 135 });
    expect(knobAngles(1, false)).toEqual({ pointerDeg: 135, fillFrom: 0, fillTo: 270 });
  });

  it("fills from twelve o'clock for bipolar controls", () => {
    expect(knobAngles(0, true)).toEqual({ pointerDeg: -135, fillFrom: 0, fillTo: 135 });
    expect(knobAngles(0.5, true)).toEqual({ pointerDeg: 0, fillFrom: 135, fillTo: 135 });
    expect(knobAngles(1, true)).toEqual({ pointerDeg: 135, fillFrom: 135, fillTo: 270 });
  });

  it("clamps out-of-range values", () => {
    expect(knobAngles(-4, false).pointerDeg).toBe(-135);
    expect(knobAngles(4, false).pointerDeg).toBe(135);
  });
});

describe("modRange", () => {
  it("is symmetric around the value and clamps to the dial", () => {
    const mid = modRange(0.5, 0.25);
    expect(mid.fromPointer).toBeCloseTo(-135 + 270 * 0.25);
    expect(mid.toPointer).toBeCloseTo(-135 + 270 * 0.75);
    expect(modRange(0, 0.5).fromDeg).toBe(0);
    expect(modRange(1, 0.5).toDeg).toBe(270);
    expect(modRange(0.5, 4).toDeg).toBe(270);
  });
});
