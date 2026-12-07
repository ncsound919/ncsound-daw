import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Scope } from "./Scope";
import type { Renderer } from "./renderers/common";
import { recorder, type Recorder } from "../test/canvas";
import { installAnimationFrameQueue, type AnimationFrameQueue } from "../test/setup";

let queue: AnimationFrameQueue;

beforeEach(() => {
  queue = installAnimationFrameQueue();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function runFrame(timestamp: number) {
  expect(queue.frames.length).toBeGreaterThan(0);
  queue.pump(1, timestamp);
}

function makeRenderer(seed: number, grid: "log" | "linear" | "none" = "none") {
  const draw = vi.fn();
  const init = vi.fn(() => ({ seed }));
  const renderer: Renderer<{ level: number }, { seed: number }, { frame: number }> = {
    grid,
    init,
    draw,
  };
  return { renderer, draw, init };
}

describe("Scope", () => {
  let rec: Recorder;

  beforeEach(() => {
    rec = recorder();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(rec.ctx);
  });

  it("draws once per budgeted frame with the live params and frame", () => {
    const { renderer, draw, init } = makeRenderer(7);
    const frame = { frame: 42 };
    render(
      <Scope
        renderer={renderer}
        params={{ level: 0.5 }}
        width={300}
        height={200}
        getFrame={() => frame}
        label="Spectrum"
      />,
    );

    expect(init).toHaveBeenCalledOnce();
    runFrame(100);
    expect(draw).toHaveBeenCalledOnce();
    const [ctxArg, w, h, seconds, params, state, frameArg] = draw.mock.calls[0];
    expect(ctxArg).toBe(rec.ctx);
    expect([w, h, params, state, frameArg]).toEqual([294, 194, { level: 0.5 }, { seed: 7 }, frame]);
    expect(seconds).toEqual(expect.any(Number));

    // A frame inside the 32 ms budget is skipped.
    runFrame(116);
    expect(draw).toHaveBeenCalledOnce();
  });

  it("sizes the backing store for the device pixel ratio", () => {
    Object.defineProperty(window, "devicePixelRatio", { value: 2, configurable: true });
    const { renderer } = makeRenderer(1);
    const { container } = render(
      <Scope renderer={renderer} params={{ level: 0 }} width={300} height={200} label="Scope" />,
    );
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    runFrame(100);
    expect(canvas.width).toBe(588);
    expect(canvas.height).toBe(388);
  });

  it("draws the renderer's grid when it asks for one", () => {
    const { renderer } = makeRenderer(1, "log");
    render(
      <Scope renderer={renderer} params={{ level: 0 }} width={300} height={200} label="Scope" />,
    );
    runFrame(100);
    expect(rec.calls.some(([name]) => name === "lineTo")).toBe(true);
  });

  it("re-initialises its renderer state when the renderer changes", () => {
    const first = makeRenderer(1);
    const second = makeRenderer(2);
    const { rerender } = render(
      <Scope
        renderer={first.renderer}
        params={{ level: 0 }}
        width={300}
        height={200}
        label="Scope"
      />,
    );
    runFrame(100);
    expect(first.draw).toHaveBeenCalledOnce();

    rerender(
      <Scope
        renderer={second.renderer}
        params={{ level: 0 }}
        width={300}
        height={200}
        label="Scope"
      />,
    );
    expect(second.init).toHaveBeenCalled();
    runFrame(200);
    const call = second.draw.mock.calls[0];
    expect(call[0]).toBe(rec.ctx);
    expect(call.slice(1)).toEqual([
      294,
      194,
      expect.any(Number),
      { level: 0 },
      { seed: 2 },
      undefined,
    ]);
  });

  it("keeps drawing state for a renderer without init", () => {
    const draw = vi.fn();
    const renderer: Renderer<Record<string, never>, Record<string, never>> = { grid: "none", draw };
    render(<Scope renderer={renderer} params={{}} width={100} height={80} label="Plain" />);
    runFrame(100);
    const call = draw.mock.calls[0];
    expect(call[0]).toBe(rec.ctx);
    expect(call.slice(1)).toEqual([94, 74, expect.any(Number), {}, {}, undefined]);
  });

  it("does not schedule frames while paused", () => {
    const { renderer } = makeRenderer(1);
    const { rerender } = render(
      <Scope
        renderer={renderer}
        params={{ level: 0 }}
        width={300}
        height={200}
        label="Scope"
        paused
      />,
    );
    expect(queue.frames).toHaveLength(0);

    rerender(
      <Scope renderer={renderer} params={{ level: 0 }} width={300} height={200} label="Scope" />,
    );
    expect(queue.frames).toHaveLength(1);
    runFrame(100);
  });

  it("skips drawing when there is no 2D context", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { renderer, draw } = makeRenderer(1);
    render(
      <Scope renderer={renderer} params={{ level: 0 }} width={300} height={200} label="Scope" />,
    );
    expect(() => runFrame(100)).not.toThrow();
    expect(draw).not.toHaveBeenCalled();
  });

  it("rebuilds its loop when the size changes", () => {
    const { renderer } = makeRenderer(1);
    const { rerender } = render(
      <Scope renderer={renderer} params={{ level: 0 }} width={300} height={200} label="Scope" />,
    );
    rerender(
      <Scope renderer={renderer} params={{ level: 0 }} width={400} height={200} label="Scope" />,
    );
    expect(queue.cancel).toHaveBeenCalled();
    expect(queue.frames).toHaveLength(2);
  });

  it("renders its label, children and glass overlay", () => {
    const { renderer } = makeRenderer(1);
    const { container } = render(
      <Scope renderer={renderer} params={{ level: 0 }} width={300} height={200} label="EQ graph">
        <span>overlay</span>
      </Scope>,
    );
    expect(screen.getByRole("img", { name: "EQ graph" })).toBeInTheDocument();
    expect(screen.getByText("overlay")).toBeInTheDocument();
    expect(container.querySelector(".cs-scope")).not.toBeNull();
  });

  it("cancels its loop on unmount", () => {
    const { renderer } = makeRenderer(1);
    const { unmount } = render(
      <Scope renderer={renderer} params={{ level: 0 }} width={300} height={200} label="Scope" />,
    );
    unmount();
    expect(queue.cancel).toHaveBeenCalledWith(1);
  });
});
