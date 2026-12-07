import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { InsertSlot } from "../types";
import {
  OVERLAY_MODULES,
  OverlayFace,
  chainFromInserts,
  moduleById,
  moduleForInsert,
  panelFor,
  previewReadout,
} from "./overlayFx";

describe("overlay module registry", () => {
  it("resolves every declared module and its stock panel", () => {
    for (const module of OVERLAY_MODULES) {
      expect(moduleById(module.id)).toBe(module);
      expect(panelFor(module.id).Panel).toBeTruthy();
    }
  });

  it("throws for an unknown module instead of inventing one", () => {
    expect(() => moduleById("nope" as never)).toThrow("unknown overlay module nope");
  });

  it("maps insert names onto stock modules and ignores foreign plug-ins", () => {
    expect(moduleForInsert("Overlay Retro Color")).toBe("lofi");
    expect(moduleForInsert("Overlay Channel Strip")).toBe("strip");
    expect(moduleForInsert("Overlay Delay")).toBe("delay");
    expect(moduleForInsert("Overlay Reverb")).toBe("reverb");
    expect(moduleForInsert("Overlay Modulator")).toBe("modulator");
    expect(moduleForInsert("Overlay Master")).toBe("master");
    expect(moduleForInsert("Pro-Q 3")).toBeNull();
    expect(moduleForInsert(undefined)).toBeNull();
  });

  it("keeps stock modules in insert order without duplicates", () => {
    const inserts: InsertSlot[] = [
      { name: "Overlay Delay" },
      { name: "Pro-Q 3" },
      { name: "Overlay Retro Color" },
      { name: "Overlay Delay" },
    ];
    expect(chainFromInserts(inserts)).toEqual(["delay", "lofi"]);
    expect(chainFromInserts(undefined)).toEqual([]);
  });

  it("reads the preview values and honours the readout limit", () => {
    const rows = previewReadout("delay");
    expect(rows.length).toBeGreaterThan(10);
    expect(rows[0]).toEqual(
      expect.objectContaining({ key: expect.any(String), label: expect.any(String) }),
    );
    expect(previewReadout("delay", 3)).toHaveLength(3);
  });
});

describe("OverlayFace", () => {
  it("renders the stock faceplate at the requested scale", () => {
    render(<OverlayFace id="delay" scale={0.25} label="TRACK 1 · DELAY" presetName="DUB" />);
    const group = screen.getByRole("group", { name: "TRACK 1 · DELAY faceplate preview" });
    expect(group).toHaveStyle({ width: "330px", height: "195px" });
    expect(screen.getByText("DUB")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "DELAY" })).toBeInTheDocument();
  });

  it("falls back to the module name and its own preset", () => {
    render(<OverlayFace id="reverb" />);
    expect(
      screen.getByRole("group", { name: "Overlay Reverb faceplate preview" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "REVERB" })).toBeInTheDocument();
  });
});
