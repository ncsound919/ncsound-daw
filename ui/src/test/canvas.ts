// Recording CanvasRenderingContext2D for renderer tests. The shared stub in
// src/test/setup.ts covers the whole 2D surface as no-ops; this recorder adds
// the call log that renderer assertions inspect.
import type { Ctx } from "../console-ui/renderers/common";

export interface Recorder {
  ctx: Ctx;
  calls: Array<[string, unknown[]]>;
}

export function recorder(): Recorder {
  const calls: Array<[string, unknown[]]> = [];
  const values: Record<string | symbol, unknown> = {};
  const gradient = { addColorStop: () => {} };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_target, key) {
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => gradient;
      if (key === "createPattern") return () => null;
      if (key === "measureText") return (text: string) => ({ width: text.length * 6 });
      if (key in values) return values[key];
      return (...args: unknown[]) => {
        calls.push([String(key), args]);
      };
    },
    set(_target, key, value) {
      values[key] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as Ctx, calls };
}
