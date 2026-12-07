// Vitest setup shared by every test file.
import "@testing-library/jest-dom/vitest";
import { act, cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import type { Mock } from "vitest";

afterEach(() => {
  cleanup();
});

// uPlot reads a dppx media query when its module loads to track pixel-ratio
// changes. jsdom has no matchMedia at all, so importing a chart module throws
// before any test body runs.
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

/**
 * jsdom *defines* getContext but throws "Not implemented", and the context it
 * returns lacks most of the 2D API. Every canvas in the workspace — uPlot,
 * the scopes and the hand-drawn faceplates — needs one, so install a no-op
 * recorder for the whole suite. Unknown members resolve to a no-op function:
 * that keeps the stub honest without listing the entire 2D API or patching
 * methods into the context from individual tests.
 */
function canvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => {} };
  const values: Record<string | symbol, unknown> = {
    canvas,
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
  };
  return new Proxy(values, {
    get(target, key) {
      if (key in target) return target[key];
      if (typeof key !== "string") return undefined;
      switch (key) {
        case "measureText":
          return () => ({ width: 0 }) as TextMetrics;
        case "createLinearGradient":
        case "createRadialGradient":
        case "createConicGradient":
          return () => gradient;
        case "createPattern":
          return () => null;
        case "getLineDash":
          return () => [];
        case "isPointInPath":
        case "isPointInStroke":
          return () => false;
        case "getImageData":
          return (_x: number, _y: number, width = 1, height = 1) => ({
            data: new Uint8ClampedArray(Math.max(4, width * height * 4)),
            width,
            height,
          });
        default:
          return () => {};
      }
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

// A real canvas hands back the same context object every time; Scope reads
// getContext on each animation frame, so tests must not allocate a fresh stub
// (and lose style/dash state) per frame.
const canvasContexts = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();

if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    let context = canvasContexts.get(this);
    if (!context) {
      context = canvasContext(this);
      canvasContexts.set(this, context);
    }
    return context;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

// jsdom has no Path2D. uPlot and the hand-drawn faces build paths with it, so
// without a stub the first arc/moveTo throws and the draw path never runs.
if (typeof globalThis.Path2D === "undefined") {
  class Path2DStub {
    addPath() {}
    arc() {}
    arcTo() {}
    bezierCurveTo() {}
    closePath() {}
    ellipse() {}
    lineTo() {}
    moveTo() {}
    quadraticCurveTo() {}
    rect() {}
    roundRect() {}
  }
  (globalThis as unknown as { Path2D?: unknown }).Path2D = Path2DStub;
}

export interface AnimationFrameQueue {
  /** Callbacks waiting for a frame. Drained by every pump. */
  frames: FrameRequestCallback[];
  /** The callback the last pump ran, kept after the queue drains. */
  last: FrameRequestCallback | undefined;
  cancel: Mock;
  /**
   * Run the queued callbacks inside `act`. Defaults to one frame at 1000 ms;
   * later frames step by 40 ms unless the test passes its own clock.
   */
  pump(times?: number, start?: number, step?: number): void;
}

/**
 * Swap the real animation clock for a queue the test drives. Components that
 * paint on requestAnimationFrame need deterministic frames: jsdom's own clock
 * fires on its own schedule and cannot be stepped by hand.
 *
 * Call from `beforeEach`; the globals stay stubbed until the test file's
 * `afterEach` calls `vi.unstubAllGlobals()`.
 */
export function installAnimationFrameQueue(): AnimationFrameQueue {
  const frames: FrameRequestCallback[] = [];
  let nextId = 1;
  let last: FrameRequestCallback | undefined;
  const cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return nextId++;
  });
  vi.stubGlobal("cancelAnimationFrame", cancel);
  return {
    frames,
    get last() {
      return last;
    },
    cancel,
    pump(times = 1, start = 1000, step = 40) {
      act(() => {
        for (let frame = 0; frame < times; frame++) {
          const due = frames.splice(0);
          const timestamp = start + frame * step;
          for (const callback of due) {
            last = callback;
            callback(timestamp);
          }
        }
      });
    },
  };
}
