import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HZ_SPEC, PITCH_SPEC, PitchKnobs, TRANSPOSE_SPEC } from "./PitchKnobs";

describe("PitchKnobs", () => {
  it("renders three labelled knobs for the current pitch", () => {
    const onChange = vi.fn();
    render(
      <PitchKnobs
        value={{ transpose: 2, pitchCents: -10, tuningHz: 442 }}
        onChange={onChange}
        label="Global"
      />,
    );
    const group = screen.getByRole("group", { name: /Global pitch/i });
    expect(within(group).getByLabelText(/Transpose/i)).toBeInTheDocument();
    expect(within(group).getByLabelText(/Cents/i)).toBeInTheDocument();
    expect(within(group).getByLabelText(/Tuning/i)).toBeInTheDocument();
  });

  it("exposes the shared param specs (transpose ±48 st, pitch ±100 ct, Hz 415–466)", () => {
    expect(TRANSPOSE_SPEC.min).toBe(-48);
    expect(TRANSPOSE_SPEC.max).toBe(48);
    expect(PITCH_SPEC.min).toBe(-100);
    expect(HZ_SPEC.min).toBe(415);
    expect(HZ_SPEC.max).toBe(466);
  });

  it("writes transposition back in rounded semitones", () => {
    const onChange = vi.fn();
    render(
      <PitchKnobs value={{ transpose: 0, pitchCents: 0, tuningHz: 440 }} onChange={onChange} />,
    );
    fireEvent.keyDown(screen.getByRole("slider", { name: "Transpose" }), { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith({ transpose: 2 });

    fireEvent.keyDown(screen.getByRole("slider", { name: "Transpose" }), { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith({ transpose: -2 });

    fireEvent.doubleClick(screen.getByRole("slider", { name: "Transpose" }));
    expect(onChange).toHaveBeenLastCalledWith({ transpose: 0 });
  });

  it("writes cents back in rounded cent steps", () => {
    const onChange = vi.fn();
    render(
      <PitchKnobs value={{ transpose: 0, pitchCents: 0, tuningHz: 440 }} onChange={onChange} />,
    );
    fireEvent.keyDown(screen.getByRole("slider", { name: "Cents" }), { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith({ pitchCents: -4 });
    fireEvent.keyDown(screen.getByRole("slider", { name: "Cents" }), { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith({ pitchCents: 100 });
  });

  it("accepts a typed reference frequency on the editable tuning knob", () => {
    const onChange = vi.fn();
    render(
      <PitchKnobs value={{ transpose: 0, pitchCents: 0, tuningHz: 440 }} onChange={onChange} />,
    );
    fireEvent.doubleClick(screen.getByRole("slider", { name: "Tuning" }));
    const input = screen.getByRole("textbox", { name: "Tuning value" });
    fireEvent.change(input, { target: { value: "442" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith({ tuningHz: 442 });

    fireEvent.doubleClick(screen.getByRole("slider", { name: "Tuning" }));
    const again = screen.getByRole("textbox", { name: "Tuning value" });
    fireEvent.change(again, { target: { value: "450.5" } });
    fireEvent.keyDown(again, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith({ tuningHz: 450.5 });
  });

  it("switches to the compact row on request", () => {
    const { container } = render(
      <PitchKnobs
        compact
        value={{ transpose: 0, pitchCents: 0, tuningHz: 440 }}
        onChange={() => {}}
      />,
    );
    expect(container.querySelector(".ws-pitch-row")).toHaveClass("is-compact");
    expect(screen.getByRole("group", { name: "Pitch pitch" })).toBeInTheDocument();
  });
});
