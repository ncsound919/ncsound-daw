import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Meter } from "./Meter";
import { installAnimationFrameQueue, type AnimationFrameQueue } from "../test/setup";

let queue: AnimationFrameQueue;

beforeEach(() => {
  queue = installAnimationFrameQueue();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function runFrame(timestamp: number) {
  expect(queue.frames.length).toBeGreaterThan(0);
  queue.pump(1, timestamp);
}

function cells(container: HTMLElement) {
  return Array.from(container.querySelectorAll(".cs-meter i"));
}

describe("Meter", () => {
  it("lights the ladder in the low, mid and high bands", () => {
    const { container, rerender } = render(<Meter read={() => 0.5} />);
    runFrame(100);
    let lit = cells(container);
    expect(lit).toHaveLength(18);
    expect(lit[8].className).toBe("cs-lit-low");
    expect(lit[9].className).toBe("");

    rerender(<Meter read={() => 0.95} />);
    runFrame(200);
    lit = cells(container);
    expect(lit[13].className).toBe("cs-lit-mid");
    expect(lit[16].className).toBe("cs-lit-high");
    expect(lit[12].className).toBe("cs-lit-low");
  });

  it("paints every lit segment amber for gain reduction", () => {
    const { container } = render(<Meter read={() => 0.5} kind="gr" label="Gain reduction" />);
    runFrame(100);
    const lit = cells(container);
    expect(lit[8].className).toBe("cs-lit-gr");
    expect(lit[9].className).toBe("");
    expect(container.querySelector(".cs-meter")).toHaveAttribute("aria-label", "Gain reduction");
  });

  it("clamps levels into the ladder and skips redraws that change nothing", () => {
    const { container, rerender } = render(<Meter read={() => -1} />);
    runFrame(100);
    expect(cells(container).every((cell) => cell.className === "")).toBe(true);

    rerender(<Meter read={() => 2} />);
    runFrame(200);
    const lit = cells(container);
    expect(lit).toHaveLength(18);
    expect(lit[17].className).toBe("cs-lit-high");
    expect(lit[0].className).toBe("cs-lit-low");

    // Same value on a later frame: the DOM is left alone.
    const before = cells(container).map((cell) => cell.className);
    runFrame(300);
    expect(cells(container).map((cell) => cell.className)).toEqual(before);
  });

  it("throttles frames to the protocol budget", () => {
    const read = vi.fn(() => 0.5);
    const { container } = render(<Meter read={read} />);
    runFrame(100);
    read.mockClear();
    // 16 ms after the last paint is inside the 32 ms budget.
    runFrame(116);
    expect(read).not.toHaveBeenCalled();
    expect(cells(container)[8].className).toBe("cs-lit-low");
  });

  it("supports vertical geometry and custom segment counts", () => {
    const { container } = render(
      <Meter read={() => 1} vertical segments={4} thickness={6} length={120} />,
    );
    const meter = container.querySelector(".cs-meter") as HTMLElement;
    expect(meter).toHaveClass("cs-meter-v");
    expect(meter).toHaveStyle({ width: "6px", height: "120px" });
    expect(cells(container)).toHaveLength(4);
  });

  it("restarts its loop when the segment count changes", () => {
    const { container, rerender } = render(<Meter read={() => 0.5} segments={8} />);
    runFrame(100);
    expect(cells(container)).toHaveLength(8);

    const pending = queue.frames.length;
    rerender(<Meter read={() => 0.5} segments={6} />);
    expect(queue.frames).toHaveLength(pending + 1);
    runFrame(200);
    expect(cells(container)).toHaveLength(6);
    expect(cells(container)[0].className).toBe("cs-lit-low");
    expect(cells(container)[2].className).toBe("cs-lit-mid");
    expect(cells(container)[3].className).toBe("");
  });

  it("cancels its frame on unmount and survives a late callback", () => {
    const { unmount, container } = render(<Meter read={() => 0.5} />);
    runFrame(100);
    const late = queue.last!;

    unmount();
    expect(queue.cancel).toHaveBeenCalled();
    expect(() => late(200)).not.toThrow();
    expect(container.querySelector(".cs-meter")).toBeNull();
  });
});
