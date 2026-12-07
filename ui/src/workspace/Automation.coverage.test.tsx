import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AutomationLaneDraft, AutomationParam } from "../types";
import { Automation } from "./Automation";
import { mockLayout } from "../test/panel";

function baseDraft(overrides: Partial<AutomationLaneDraft> = {}): AutomationLaneDraft {
  return {
    param: "volume",
    curve: "linear",
    points: [
      { beat: 4, value: 0.6 },
      { beat: 1, value: 0.2 },
    ],
    ...overrides,
  };
}

const pointer = (type: string, clientX: number, clientY: number, extra: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, ...extra });

function Harness({
  initial,
  onDraft,
  onParam,
  persisted = true,
  track = 0,
  lengthBeats,
}: {
  initial: AutomationLaneDraft;
  onDraft: (draft: AutomationLaneDraft) => void;
  onParam: (param: AutomationParam) => void;
  persisted?: boolean;
  track?: number;
  lengthBeats?: number;
}) {
  const [draft, setDraft] = useState(initial);
  // Mirrors the host pushing a new lane (curve change, undo) into the editor.
  useEffect(() => setDraft(initial), [initial]);
  const commit = (next: AutomationLaneDraft) => {
    setDraft(next);
    onDraft(next);
  };
  return (
    <Automation
      track={track}
      draft={draft}
      onDraft={commit}
      onParam={onParam}
      persisted={persisted}
      lengthBeats={lengthBeats}
    />
  );
}

const surface = () => screen.getByRole("application");
const points = () => document.querySelectorAll(".ws-auto-point");

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout());
  (HTMLElement.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture =
    vi.fn();
  (
    HTMLElement.prototype as unknown as { releasePointerCapture: () => void }
  ).releasePointerCapture = vi.fn();
});

describe("Automation coverage", () => {
  it("shows the empty lane and the draft footer", () => {
    render(
      <Harness
        initial={{ param: "volume", curve: "linear", points: [] }}
        onDraft={vi.fn()}
        onParam={vi.fn()}
        persisted={false}
      />,
    );

    expect(screen.getByText("CLICK TO ADD A BREAKPOINT")).toBeInTheDocument();
    expect(screen.getByText("0 POINTS · −60 TO +6 DB")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByText(/DRAFT LANE/)).toBeInTheDocument();
  });

  it("adds a snapped breakpoint from the surface and clears the lane", () => {
    const onDraft = vi.fn();
    render(
      <Harness
        initial={{ param: "volume", curve: "linear", points: [] }}
        onDraft={onDraft}
        onParam={vi.fn()}
      />,
    );

    fireEvent(surface(), pointer("pointerdown", 200, 120));
    // 200/800 * 16 beats = 4; 1 - 120/400 = 0.7.
    expect(onDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ points: [{ beat: 4, value: 0.7 }] }),
    );
    expect(points()).toHaveLength(1);
    expect(screen.getByText("1 POINTS · −60 TO +6 DB")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onDraft).toHaveBeenLastCalledWith(expect.objectContaining({ points: [] }));
    expect(points()).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("ignores a right-click on the surface", () => {
    const onDraft = vi.fn();
    render(
      <Harness
        initial={{ param: "volume", curve: "linear", points: [] }}
        onDraft={onDraft}
        onParam={vi.fn()}
      />,
    );

    fireEvent(surface(), pointer("pointerdown", 200, 120, { button: 2 }));
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("sorts points by beat and draws linear, step and smooth paths", () => {
    const { rerender } = render(
      <Harness initial={baseDraft()} onDraft={vi.fn()} onParam={vi.fn()} />,
    );

    // The host sent beat 4 before beat 1; both render in time order.
    const labels = [...points()].map((point) => point.getAttribute("aria-label"));
    expect(labels[0]).toContain("beat 1.00");
    expect(labels[1]).toContain("beat 4.00");
    const linear = document.querySelector(".ws-auto-line path")?.getAttribute("d") ?? "";
    expect(linear).toContain("L");

    rerender(
      <Harness initial={baseDraft({ curve: "step" })} onDraft={vi.fn()} onParam={vi.fn()} />,
    );
    const step = document.querySelector(".ws-auto-line path")?.getAttribute("d") ?? "";
    expect(step).toContain("H");
    expect(step).toContain("V");

    rerender(
      <Harness initial={baseDraft({ curve: "smooth" })} onDraft={vi.fn()} onParam={vi.fn()} />,
    );
    const smooth = document.querySelector(".ws-auto-line path")?.getAttribute("d") ?? "";
    expect(smooth).toContain("C");
  });

  it("changes parameter and curve through the host", () => {
    const onDraft = vi.fn();
    const onParam = vi.fn();
    render(<Harness initial={baseDraft()} onDraft={onDraft} onParam={onParam} />);

    fireEvent.change(screen.getByLabelText("Automation parameter"), {
      target: { value: "pan" },
    });
    expect(onParam).toHaveBeenCalledWith("pan");

    fireEvent.change(screen.getByLabelText("Automation curve"), { target: { value: "step" } });
    expect(onDraft).toHaveBeenLastCalledWith(expect.objectContaining({ curve: "step" }));
  });

  it("drags a point and commits once on pointer up", () => {
    const onDraft = vi.fn();
    render(<Harness initial={baseDraft()} onDraft={onDraft} onParam={vi.fn()} />);
    const first = points()[0] as HTMLElement;

    fireEvent(first, pointer("pointerdown", 50, 320));
    expect(onDraft).not.toHaveBeenCalled();

    fireEvent(surface(), pointer("pointermove", 400, 80));
    expect(onDraft).not.toHaveBeenCalled();

    fireEvent(surface(), pointer("pointerup", 400, 80));
    expect(onDraft).toHaveBeenCalledTimes(1);
    expect(onDraft.mock.calls[0][0].points).toEqual([
      { beat: 8, value: 0.8 },
      { beat: 4, value: 0.6 },
    ]);
  });

  it("flushes a drag when the pointer leaves the surface", () => {
    const onDraft = vi.fn();
    render(<Harness initial={baseDraft()} onDraft={onDraft} onParam={vi.fn()} />);

    fireEvent(points()[1] as HTMLElement, pointer("pointerdown", 200, 160));
    fireEvent(surface(), pointer("pointermove", 300, 200));
    fireEvent.pointerLeave(surface());

    expect(onDraft).toHaveBeenCalledTimes(1);
    expect(onDraft.mock.calls[0][0].points).toHaveLength(2);
  });

  it("deletes with alt-click and supports undo", () => {
    const onDraft = vi.fn();
    render(<Harness initial={baseDraft()} onDraft={onDraft} onParam={vi.fn()} />);

    fireEvent(points()[0] as HTMLElement, pointer("pointerdown", 50, 320, { altKey: true }));
    expect(onDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ points: [{ beat: 4, value: 0.6 }] }),
    );
    expect(points()).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Undo" })).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        points: [
          { beat: 4, value: 0.6 },
          { beat: 1, value: 0.2 },
        ],
      }),
    );
  });

  it("nudges and deletes points from the keyboard", () => {
    const onDraft = vi.fn();
    render(
      <Harness
        initial={baseDraft({ points: [{ beat: 4, value: 0.5 }] })}
        onDraft={onDraft}
        onParam={vi.fn()}
      />,
    );
    // The point is re-keyed when its beat changes, so re-query each time.
    const point = () => points()[0] as HTMLElement;
    point().focus();

    fireEvent.keyDown(point(), { key: "ArrowUp" });
    expect(onDraft.mock.calls.at(-1)?.[0].points[0].value).toBeCloseTo(0.55);

    fireEvent.keyDown(point(), { key: "ArrowDown", shiftKey: true });
    expect(onDraft.mock.calls.at(-1)?.[0].points[0].value).toBeCloseTo(0.54);

    fireEvent.keyDown(point(), { key: "ArrowRight" });
    expect(onDraft.mock.calls.at(-1)?.[0].points[0].beat).toBe(4.25);

    // A shift nudge is below the 0.25 snap grid, so the beat stays put.
    fireEvent.keyDown(point(), { key: "ArrowLeft", shiftKey: true });
    expect(onDraft.mock.calls.at(-1)?.[0].points[0].beat).toBe(4.25);

    fireEvent.keyDown(point(), { key: "ArrowLeft" });
    expect(onDraft.mock.calls.at(-1)?.[0].points[0].beat).toBe(4);

    const calls = onDraft.mock.calls.length;
    fireEvent.keyDown(point(), { key: "PageUp" });
    expect(onDraft).toHaveBeenCalledTimes(calls);

    fireEvent.keyDown(point(), { key: "Delete" });
    expect(onDraft.mock.calls.at(-1)?.[0].points).toEqual([]);
    expect(points()).toHaveLength(0);
  });

  it("deletes a point with Backspace", () => {
    const onDraft = vi.fn();
    render(
      <Harness
        initial={baseDraft({ points: [{ beat: 2, value: 0.5 }] })}
        onDraft={onDraft}
        onParam={vi.fn()}
      />,
    );
    fireEvent.keyDown(points()[0] as HTMLElement, { key: "Backspace" });
    expect(onDraft.mock.calls.at(-1)?.[0].points).toEqual([]);
  });

  it("clamps a click outside the surface into the lane", () => {
    const onDraft = vi.fn();
    render(
      <Harness
        initial={{ param: "volume", curve: "linear", points: [] }}
        onDraft={onDraft}
        onParam={vi.fn()}
      />,
    );

    fireEvent(surface(), pointer("pointerdown", -50, 900));
    expect(onDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ points: [{ beat: 0, value: 0 }] }),
    );

    fireEvent(surface(), pointer("pointerdown", 2000, -50));
    expect(onDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        points: [
          { beat: 0, value: 0 },
          { beat: 16, value: 1 },
        ],
      }),
    );
  });

  it("handles a zero-sized surface without NaN", () => {
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue({
      ...mockLayout(),
      width: 0,
      height: 0,
    });
    const onDraft = vi.fn();
    render(
      <Harness
        initial={{ param: "volume", curve: "linear", points: [] }}
        onDraft={onDraft}
        onParam={vi.fn()}
      />,
    );

    fireEvent(surface(), pointer("pointerdown", 100, 100));
    expect(onDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ points: [{ beat: 0, value: 0.5 }] }),
    );
  });

  it("honours a custom lane length", () => {
    const onDraft = vi.fn();
    render(
      <Harness
        initial={{ param: "volume", curve: "linear", points: [] }}
        onDraft={onDraft}
        onParam={vi.fn()}
        lengthBeats={8}
      />,
    );

    fireEvent(surface(), pointer("pointerdown", 400, 200));
    expect(onDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ points: [{ beat: 4, value: 0.5 }] }),
    );
  });

  it("describes the pan lane and both persisted footers", () => {
    const { rerender } = render(
      <Harness
        initial={baseDraft({ param: "pan", points: [] })}
        onDraft={vi.fn()}
        onParam={vi.fn()}
      />,
    );
    expect(screen.getByText("0 POINTS · LEFT TO RIGHT")).toBeInTheDocument();
    expect(screen.getByText(/LANE WRITES THE TRACK PAN/)).toBeInTheDocument();

    rerender(<Harness initial={baseDraft({ points: [] })} onDraft={vi.fn()} onParam={vi.fn()} />);
    expect(screen.getByText(/LANE WRITES THE TRACK FADER/)).toBeInTheDocument();
  });

  it("treats coordinate-less pointer events as the origin and ignores empty gestures", () => {
    const onDraft = vi.fn();
    render(
      <Harness
        initial={{ param: "volume", curve: "linear", points: [] }}
        onDraft={onDraft}
        onParam={vi.fn()}
      />,
    );

    fireEvent(surface(), new Event("pointerdown", { bubbles: true, cancelable: true }));
    expect(onDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ points: [{ beat: 0, value: 1 }] }),
    );

    // Moves, releases and leaves with no gesture are inert.
    fireEvent(surface(), pointer("pointermove", 100, 100));
    fireEvent(surface(), pointer("pointerup", 100, 100));
    fireEvent.pointerLeave(surface());
    expect(onDraft).toHaveBeenCalledTimes(1);
  });

  it("nudges one point while leaving the others alone", () => {
    const onDraft = vi.fn();
    render(
      <Harness
        initial={baseDraft({
          points: [
            { beat: 1, value: 0.2 },
            { beat: 4, value: 0.6 },
          ],
        })}
        onDraft={onDraft}
        onParam={vi.fn()}
      />,
    );

    fireEvent.keyDown(points()[1] as HTMLElement, { key: "ArrowUp" });
    expect(onDraft.mock.calls.at(-1)?.[0].points).toEqual([
      { beat: 1, value: 0.2 },
      { beat: 4, value: 0.65 },
    ]);
  });

  it("draws a one-point smooth or step lane as a line", () => {
    const { rerender } = render(
      <Harness
        initial={baseDraft({ curve: "smooth", points: [{ beat: 2, value: 0.4 }] })}
        onDraft={vi.fn()}
        onParam={vi.fn()}
      />,
    );
    expect(document.querySelector(".ws-auto-line path")?.getAttribute("d")).toBe("M 12.50,60.00");

    rerender(
      <Harness
        initial={baseDraft({ curve: "step", points: [{ beat: 2, value: 0.4 }] })}
        onDraft={vi.fn()}
        onParam={vi.fn()}
      />,
    );
    expect(document.querySelector(".ws-auto-line path")?.getAttribute("d")).toBe("M 12.50,60.00");
  });

  it("resets its undo history when the lane changes", () => {
    const onDraft = vi.fn();
    const { rerender } = render(
      <Harness initial={baseDraft()} onDraft={onDraft} onParam={vi.fn()} />,
    );

    fireEvent(points()[0] as HTMLElement, pointer("pointerdown", 50, 320, { altKey: true }));
    expect(screen.getByRole("button", { name: "Undo" })).not.toBeDisabled();

    rerender(<Harness track={2} initial={baseDraft()} onDraft={onDraft} onParam={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });
});
