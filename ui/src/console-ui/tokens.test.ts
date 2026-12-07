import { describe, expect, it } from "vitest";
import {
  DRAG_TRAVEL,
  FINE_FACTOR,
  FRAME_MS,
  HIT_PAD,
  WHEEL_STEP,
  WHEEL_STEP_FINE,
  alpha,
  color,
  font,
  keySize,
  knobSize,
  system,
} from "./tokens";

describe("tokens", () => {
  it("exposes the dial ladder", () => {
    expect(knobSize).toEqual({ s: 42, m: 54, l: 68, xl: 82, xxl: 96 });
    expect(HIT_PAD).toBe(8);
  });

  it("exposes gesture constants", () => {
    expect(DRAG_TRAVEL).toBe(200);
    expect(FINE_FACTOR).toBe(0.1);
    expect(WHEEL_STEP).toBe(0.02);
    expect(WHEEL_STEP_FINE).toBe(0.002);
    expect(FRAME_MS).toBe(32);
  });

  it("exposes button geometry", () => {
    expect(keySize.minW).toBeGreaterThanOrEqual(44);
    expect(keySize.gap).toBe(8);
  });

  it("keeps every colour a six-digit hex", () => {
    for (const value of [...Object.values(color), ...Object.values(system)]) {
      expect(value).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("names the two font stacks", () => {
    expect(font.ui).toContain("Archivo");
    expect(font.mono).toContain("JetBrains Mono");
  });

  it("alpha() converts a hex colour to rgba", () => {
    expect(alpha("#ff8a00", 0.5)).toBe("rgba(255,138,0,0.5)");
    expect(alpha("#000000", 1)).toBe("rgba(0,0,0,1)");
    expect(alpha("#fff3dc", 0.25)).toBe("rgba(255,243,220,0.25)");
  });
});
