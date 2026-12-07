import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pads, padLabel, type PadInfo } from "./Pads";
import { mockLayout } from "../../test/panel";

const pads: PadInfo[] = Array.from({ length: 128 }, (_, i) => ({
  index: i,
  name: i < 3 ? `SAMPLE ${i + 1}` : "",
  hasSample: i < 3,
  slice: i === 1 ? 2 : undefined,
}));

const pointer = (type: string, init: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, ...init });

function setup(over: Partial<Parameters<typeof Pads>[0]> = {}) {
  const onSelect = vi.fn();
  const onTrigger = vi.fn();
  const onRelease = vi.fn();
  const onDropFiles = vi.fn();
  const view = render(
    <Pads
      pads={pads}
      bank={0}
      selected={0}
      onSelect={onSelect}
      onTrigger={onTrigger}
      onRelease={onRelease}
      onDropFiles={onDropFiles}
      {...over}
    />,
  );
  return {
    ...view,
    onSelect,
    onTrigger,
    onRelease,
    onDropFiles,
    rerenderPads: (next: Partial<Parameters<typeof Pads>[0]>) =>
      view.rerender(
        <Pads
          pads={pads}
          bank={0}
          selected={0}
          onSelect={onSelect}
          onTrigger={onTrigger}
          onRelease={onRelease}
          onDropFiles={onDropFiles}
          {...over}
          {...next}
        />,
      ),
  };
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout(86, 72));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Pads", () => {
  it("labels pads in hardware order and marks samples, slices and selection", () => {
    setup();

    expect(padLabel(0)).toBe("A01");
    expect(padLabel(15)).toBe("A16");
    expect(padLabel(127)).toBe("H16");

    const group = screen.getByRole("group", { name: "Pads, bank A" });
    expect(group).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Pad A01, SAMPLE 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Pad A02, SAMPLE 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pad A04, empty" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pad A16, empty" })).toBeInTheDocument();
    expect(screen.getByText("S03")).toBeInTheDocument();
  });

  it("computes velocity from the strike point and triggers on pointer down", () => {
    const { onSelect, onTrigger, onRelease } = setup();
    const pad = screen.getByRole("button", { name: "Pad A05, empty" });

    // Centre of the pad: full velocity.
    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 43, clientY: 36 }));
    expect(onSelect).toHaveBeenCalledWith(4);
    expect(onTrigger).toHaveBeenCalledWith(4, 1);

    // Edge: still audible, but softer.
    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 0, clientY: 0 }));
    expect(onTrigger.mock.calls[1][1]).toBeLessThan(1);
    expect(onTrigger.mock.calls[1][1]).toBeGreaterThan(0);
    expect(onTrigger.mock.calls[1][1]).toBeGreaterThanOrEqual(0.15);

    // Right-click does nothing.
    fireEvent(pad, pointer("pointerdown", { button: 2, clientX: 50, clientY: 50 }));
    expect(onTrigger).toHaveBeenCalledTimes(2);

    fireEvent(pad, pointer("pointerup"));
    expect(onRelease).toHaveBeenCalledWith(4);

    // Releasing an unheld slot is a no-op.
    fireEvent(pad, pointer("pointerup"));
    expect(onRelease).toHaveBeenCalledTimes(1);
    fireEvent(pad, pointer("pointercancel"));
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("releases the pad that was struck even after the bank changes", () => {
    const { onRelease, rerenderPads } = setup();
    const pad = screen.getByRole("button", { name: "Pad A01, SAMPLE 1" });

    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 40, clientY: 40 }));
    rerenderPads({ bank: 1 });

    const next = screen.getByRole("button", { name: "Pad B01, empty" });
    fireEvent(next, pointer("pointerup"));
    expect(onRelease).toHaveBeenCalledWith(0);
  });

  it("honours full level and 16 levels", () => {
    const { onSelect, onTrigger, onRelease } = setup({
      fullLevel: true,
      sixteenLevels: true,
      selected: 2,
    });

    expect(screen.getByRole("button", { name: /Pad A16, velocity 127/ })).toBeInTheDocument();
    expect(screen.getAllByText("SAMPLE 3").length).toBeGreaterThan(0);

    const pad = screen.getByRole("button", { name: /Pad A09, velocity/ });
    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 0, clientY: 0 }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(onTrigger).toHaveBeenCalledWith(2, 9 / 16);

    fireEvent(pad, pointer("pointerup"));
    expect(onRelease).toHaveBeenCalledWith(2);
  });

  it("uses the selected sample name for 16 levels, or Level when empty", () => {
    const first = setup({ sixteenLevels: true, selected: 0 });
    expect(screen.getAllByText("SAMPLE 1").length).toBeGreaterThan(0);
    first.unmount();

    setup({ sixteenLevels: true, selected: 7 });
    expect(screen.getAllByText("Level").length).toBeGreaterThan(0);
  });

  it("plays from the keyboard, with shift and repeat rules", () => {
    const { onSelect, onTrigger, onRelease } = setup();
    const pad = screen.getByRole("button", { name: "Pad A01, SAMPLE 1" });

    fireEvent.keyDown(pad, { key: " " });
    expect(onSelect).toHaveBeenCalledWith(0);
    expect(onTrigger).toHaveBeenCalledWith(0, 0.8);
    fireEvent.keyUp(pad, { key: " " });
    expect(onRelease).toHaveBeenCalledWith(0);

    fireEvent.keyDown(pad, { key: "Enter", shiftKey: true });
    expect(onTrigger).toHaveBeenLastCalledWith(0, 1);

    fireEvent.keyDown(pad, { key: " ", repeat: true });
    expect(onTrigger).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(pad, { key: "x" });
    fireEvent.keyUp(pad, { key: "x" });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("drops files onto the pad under the pointer", () => {
    const { onSelect, onDropFiles, rerenderPads } = setup();
    const pad = screen.getByRole("button", { name: "Pad A03, SAMPLE 3" });
    const file = new File(["x"], "kick.wav", { type: "audio/wav" });

    fireEvent.dragOver(pad, { dataTransfer: { types: ["Files"], dropEffect: "" } });
    fireEvent.dragLeave(pad);
    fireEvent.drop(pad, { dataTransfer: { types: ["Files"], files: [file] } });
    expect(onSelect).toHaveBeenCalledWith(2);
    expect(onDropFiles).toHaveBeenCalledWith(2, [file]);

    // A non-file drag is ignored.
    fireEvent.dragOver(pad, { dataTransfer: { types: ["text/plain"], dropEffect: "" } });
    fireEvent.drop(pad, { dataTransfer: { types: ["text/plain"], files: [] } });
    expect(onDropFiles).toHaveBeenCalledTimes(1);

    // Drag-leave on a different slot leaves the highlighted one alone.
    fireEvent.dragOver(pad, { dataTransfer: { types: ["Files"], dropEffect: "" } });
    const other = screen.getByRole("button", { name: "Pad A05, empty" });
    fireEvent.dragLeave(other);
    rerenderPads({});
    expect(screen.getByRole("group", { name: "Pads, bank A" })).toBeInTheDocument();
  });

  it("has no drop targets when the host cannot load files", () => {
    setup({ onDropFiles: undefined });
    const pad = screen.getByRole("button", { name: "Pad A01, SAMPLE 1" });

    fireEvent.dragOver(pad, { dataTransfer: { types: ["Files"], dropEffect: "" } });
    fireEvent.drop(pad, { dataTransfer: { types: ["Files"], files: [] } });
    expect(screen.getByRole("button", { name: "Pad A01, SAMPLE 1" })).toBeInTheDocument();
  });

  it("has no release path when the host has no release", () => {
    const { onTrigger } = setup({ onRelease: undefined });
    const pad = screen.getByRole("button", { name: "Pad A01, SAMPLE 1" });

    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 40, clientY: 40 }));
    expect(onTrigger).toHaveBeenCalledWith(0, expect.any(Number));
    fireEvent(pad, pointer("pointerup"));
    fireEvent.keyDown(pad, { key: " " });
    fireEvent.keyUp(pad, { key: " " });
    expect(onTrigger).toHaveBeenCalledTimes(2);
  });

  it("clears the strike flash after its timer", () => {
    vi.useFakeTimers();
    const { onTrigger } = setup();
    const pad = screen.getByRole("button", { name: "Pad A01, SAMPLE 1" });

    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 40, clientY: 40 }));
    expect(onTrigger).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    // Second strike replaces the first timer without unmounting.
    fireEvent(pad, pointer("pointerdown", { button: 0, clientX: 40, clientY: 40 }));
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onTrigger).toHaveBeenCalledTimes(2);
  });

  it("falls back to empty labels and a custom size", () => {
    setup({ pads: [], size: 40 });
    expect(screen.getByRole("button", { name: "Pad A01, empty" })).toBeInTheDocument();
  });
});
