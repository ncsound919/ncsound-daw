import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  CODE_PATTERN,
  ROLES,
  allowed,
  isCode,
  normalizeCode,
  validateOp,
  type Op,
  type Role,
} from "./protocol";

const TRACK = "t0";

describe("remote protocol constants", () => {
  it("keeps the code alphabet unambiguous", () => {
    expect(CODE_ALPHABET).toHaveLength(32);
    expect(CODE_ALPHABET).not.toMatch(/[ILOU]/);
    expect(CODE_LENGTH).toBe(8);
    expect(CODE_PATTERN.test("01234567")).toBe(true);
    expect(ROLES).toEqual(["engineer", "mixer", "viewer"]);
  });
});

describe("normalizeCode", () => {
  it("folds case, punctuation and phone-keyboard confusions", () => {
    expect(normalizeCode("ab-cd ef.gh")).toBe("ABCDEFGH");
    expect(normalizeCode("OIL0o")).toBe("01100");
    expect(normalizeCode("  ab_cd  ")).toBe("ABCD");
  });

  it("treats missing input as empty", () => {
    expect(normalizeCode(undefined as unknown as string)).toBe("");
    expect(normalizeCode(null as unknown as string)).toBe("");
  });
});

describe("isCode", () => {
  it("accepts only eight unambiguous characters", () => {
    expect(isCode("ABCD2345")).toBe(true);
    expect(isCode("abcd2345")).toBe(false);
    expect(isCode("ABCD234")).toBe(false);
    expect(isCode("ABCD23456")).toBe(false);
    expect(isCode("ABCI2345")).toBe(false);
    expect(isCode("ABCD-345")).toBe(false);
  });
});

describe("validateOp", () => {
  it("rejects anything that is not a keyed object", () => {
    for (const raw of [null, undefined, 3, "op", [], [{}], {}, { k: 3 }]) {
      expect(validateOp(raw)).toBeNull();
    }
  });

  it("rejects unknown kinds", () => {
    expect(validateOp({ k: "explode", track: TRACK })).toBeNull();
  });

  describe("param", () => {
    it("accepts volume and pan inside their ranges", () => {
      expect(validateOp({ k: "param", track: TRACK, param: "volume", value: 0.4 })).toEqual({
        k: "param",
        track: TRACK,
        param: "volume",
        value: 0.4,
      });
      expect(validateOp({ k: "param", track: TRACK, param: "pan", value: -1 })).toEqual({
        k: "param",
        track: TRACK,
        param: "pan",
        value: -1,
      });
      expect(validateOp({ k: "param", track: TRACK, param: "pan", value: 1 })).toEqual({
        k: "param",
        track: TRACK,
        param: "pan",
        value: 1,
      });
    });

    it("rejects bad track ids, names, non-finite values and out-of-range values", () => {
      const base = { k: "param", track: TRACK, param: "volume", value: 0.5 };
      expect(validateOp({ ...base, track: "" })).toBeNull();
      expect(validateOp({ ...base, track: 7 })).toBeNull();
      expect(validateOp({ ...base, track: "x".repeat(65) })).toBeNull();
      expect(validateOp({ ...base, param: "gain" })).toBeNull();
      expect(validateOp({ ...base, value: Number.NaN })).toBeNull();
      expect(validateOp({ ...base, value: Number.POSITIVE_INFINITY })).toBeNull();
      expect(validateOp({ ...base, value: "0.5" })).toBeNull();
      expect(validateOp({ ...base, value: -0.01 })).toBeNull();
      expect(validateOp({ ...base, value: 1.01 })).toBeNull();
      expect(validateOp({ ...base, param: "pan", value: -1.2 })).toBeNull();
      expect(validateOp({ ...base, param: "pan", value: 1.2 })).toBeNull();
    });
  });

  describe("toggle", () => {
    it("accepts the three boolean switches", () => {
      for (const param of ["mute", "solo", "armed"] as const) {
        expect(validateOp({ k: "toggle", track: TRACK, param, value: true })).toEqual({
          k: "toggle",
          track: TRACK,
          param,
          value: true,
        });
      }
    });

    it("rejects unknown switches and non-boolean values", () => {
      const base = { k: "toggle", track: TRACK, param: "mute", value: true };
      expect(validateOp({ ...base, param: "bypass" })).toBeNull();
      expect(validateOp({ ...base, value: 1 })).toBeNull();
      expect(validateOp({ ...base, track: "" })).toBeNull();
    });
  });

  describe("rename", () => {
    it("trims the name and keeps the track id", () => {
      expect(validateOp({ k: "rename", track: TRACK, name: "  Lead Vox  " })).toEqual({
        k: "rename",
        track: TRACK,
        name: "Lead Vox",
      });
    });

    it("rejects empty, oversized and non-string names", () => {
      const base = { k: "rename", track: TRACK, name: "Lead" };
      expect(validateOp({ ...base, name: "   " })).toBeNull();
      expect(validateOp({ ...base, name: "x".repeat(65) })).toBeNull();
      expect(validateOp({ ...base, name: 3 })).toBeNull();
      expect(validateOp({ ...base, track: "" })).toBeNull();
    });
  });

  describe("tempo", () => {
    it("accepts the documented range and its boundaries", () => {
      expect(validateOp({ k: "tempo", bpm: 120 })).toEqual({ k: "tempo", bpm: 120 });
      expect(validateOp({ k: "tempo", bpm: 20 })).toEqual({ k: "tempo", bpm: 20 });
      expect(validateOp({ k: "tempo", bpm: 300 })).toEqual({ k: "tempo", bpm: 300 });
    });

    it("rejects out-of-range and non-finite tempo", () => {
      expect(validateOp({ k: "tempo", bpm: 19.9 })).toBeNull();
      expect(validateOp({ k: "tempo", bpm: 300.1 })).toBeNull();
      expect(validateOp({ k: "tempo", bpm: "120" })).toBeNull();
      expect(validateOp({ k: "tempo", bpm: Number.NaN })).toBeNull();
    });
  });

  describe("transport", () => {
    it("accepts play, stop and record without a position", () => {
      for (const cmd of ["play", "stop", "record"] as const) {
        expect(validateOp({ k: "transport", cmd })).toEqual({ k: "transport", cmd });
      }
    });

    it("accepts locate at its boundaries and drops the optional field", () => {
      expect(validateOp({ k: "transport", cmd: "locate", beats: 0 })).toEqual({
        k: "transport",
        cmd: "locate",
        beats: 0,
      });
      expect(validateOp({ k: "transport", cmd: "locate", beats: 1_000_000 })).toEqual({
        k: "transport",
        cmd: "locate",
        beats: 1_000_000,
      });
    });

    it("rejects locate without a valid position and unknown commands", () => {
      expect(validateOp({ k: "transport", cmd: "locate" })).toBeNull();
      expect(validateOp({ k: "transport", cmd: "locate", beats: -1 })).toBeNull();
      expect(validateOp({ k: "transport", cmd: "locate", beats: 1_000_001 })).toBeNull();
      expect(validateOp({ k: "transport", cmd: "locate", beats: Number.NaN })).toBeNull();
      expect(validateOp({ k: "transport", cmd: "panic" })).toBeNull();
    });
  });
});

describe("allowed", () => {
  const param: Op = { k: "param", track: TRACK, param: "volume", value: 0.5 };
  const pan: Op = { k: "param", track: TRACK, param: "pan", value: 0.5 };
  const mute: Op = { k: "toggle", track: TRACK, param: "mute", value: true };
  const solo: Op = { k: "toggle", track: TRACK, param: "solo", value: true };
  const armed: Op = { k: "toggle", track: TRACK, param: "armed", value: true };
  const play: Op = { k: "transport", cmd: "play" };
  const stop: Op = { k: "transport", cmd: "stop" };
  const record: Op = { k: "transport", cmd: "record" };
  const locate: Op = { k: "transport", cmd: "locate", beats: 4 };
  const tempo: Op = { k: "tempo", bpm: 128 };
  const rename: Op = { k: "rename", track: TRACK, name: "Drums" };

  const roles: Role[] = ["engineer", "mixer", "viewer"];

  it("gives engineers every op", () => {
    for (const op of [param, pan, mute, solo, armed, play, stop, record, locate, tempo, rename]) {
      expect(allowed("engineer", op)).toBe(true);
    }
  });

  it("gives viewers nothing", () => {
    for (const op of [param, pan, mute, solo, armed, play, stop, record, locate, tempo, rename]) {
      expect(allowed("viewer", op)).toBe(false);
    }
  });

  it("gives mixers levels, pans, mute/solo and playback but not record", () => {
    expect(allowed("mixer", param)).toBe(true);
    expect(allowed("mixer", pan)).toBe(true);
    expect(allowed("mixer", mute)).toBe(true);
    expect(allowed("mixer", solo)).toBe(true);
    expect(allowed("mixer", armed)).toBe(false);
    expect(allowed("mixer", play)).toBe(true);
    expect(allowed("mixer", stop)).toBe(true);
    expect(allowed("mixer", locate)).toBe(true);
    expect(allowed("mixer", record)).toBe(false);
    expect(allowed("mixer", tempo)).toBe(false);
    expect(allowed("mixer", rename)).toBe(false);
  });

  it("has an opinion for every role", () => {
    expect(roles).toHaveLength(3);
  });
});
