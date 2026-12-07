import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installAnimationFrameQueue, type AnimationFrameQueue } from "../test/setup";

interface PlotInstance {
  initialData: unknown;
  setDataCalls: unknown[];
  destroyed: boolean;
  options: Record<string, unknown>;
  ctx: {
    calls: string[];
    stops: string[];
    createLinearGradient: () => { addColorStop: (at: number, css: string) => void };
  };
  bbox: { height: number };
  data: Array<Array<number | null>>;
  valToPos: (value: number, scale: string, canvas: boolean) => number;
}

const plots = vi.hoisted(() => {
  const instances: Array<{
    initialData: unknown;
    setDataCalls: unknown[];
    destroyed: boolean;
    options: Record<string, unknown>;
    ctx: {
      calls: string[];
      stops: string[];
      createLinearGradient: () => { addColorStop: (at: number, css: string) => void };
    };
    bbox: { height: number };
    data: Array<Array<number | null>>;
    valToPos: (value: number, scale: string, canvas: boolean) => number;
  }> = [];

  class UPlotMock {
    static pxRatio = 1;
    setDataCalls: unknown[] = [];
    destroyed = false;
    initialData: unknown;
    options: Record<string, unknown>;
    bbox = { height: 164 };
    data: Array<Array<number | null>> = [[], [], []];
    ctx = {
      calls: [] as string[],
      stops: [] as string[],
      save: () => this.ctx.calls.push("save"),
      restore: () => this.ctx.calls.push("restore"),
      beginPath: () => this.ctx.calls.push("beginPath"),
      moveTo: () => this.ctx.calls.push("moveTo"),
      lineTo: () => this.ctx.calls.push("lineTo"),
      stroke: () => this.ctx.calls.push("stroke"),
      createLinearGradient: () => {
        const gradient = {
          addColorStop: (at: number, css: string) => {
            this.ctx.stops.push(`${at}:${css}`);
          },
        };
        return gradient;
      },
    };

    constructor(options: Record<string, unknown>, data: unknown, _target: HTMLElement) {
      this.options = options;
      this.initialData = data;
      instances.push(this);
    }

    setData(data: unknown) {
      this.setDataCalls.push(data);
    }

    destroy() {
      this.destroyed = true;
    }

    valToPos(value: number, _scale: string, _canvas: boolean) {
      this.ctx.calls.push("valToPos");
      return value;
    }
  }

  return { instances, UPlotMock };
});

vi.mock("uplot", () => ({ default: plots.UPlotMock }));

import { TimePlot } from "./TimePlot";

let queue: AnimationFrameQueue;

beforeEach(() => {
  plots.instances.length = 0;
  queue = installAnimationFrameQueue();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderPlot(
  read?: () => number | undefined,
  refLine?: number,
  options: {
    seconds?: number;
    fill?: boolean;
    refText?: string;
    width?: number;
    height?: number;
  } = {},
) {
  return render(
    <TimePlot
      width={options.width ?? 600}
      height={options.height ?? 170}
      label="Loudness history"
      color="#ffae3a"
      fill={options.fill ?? true}
      seconds={options.seconds ?? 6}
      y={[-30, -4]}
      refLine={refLine}
      refText={options.refText}
      read={read}
    />,
  );
}

function drawFrame(timestamp: number) {
  expect(queue.frames.length).toBeGreaterThan(0);
  queue.pump(1, timestamp);
}

function instance(): PlotInstance {
  return plots.instances[0] as unknown as PlotInstance;
}

describe("TimePlot surface", () => {
  it("layers the Scope-style glass and scanline finish over the plot well", () => {
    const { container } = renderPlot();

    const well = container.querySelector('[role="img"]');
    const overlay = container.querySelector('[data-surface-finish="scope-glass"]');
    expect(well?.getAttribute("style")).toContain("0 0 8px rgba(255,138,0,.14)");
    expect(overlay?.getAttribute("style")).toContain("inset 0 0 18px rgba(0,0,0,.7)");
    expect(overlay?.getAttribute("style")).toContain(
      "linear-gradient(165deg, rgba(255,255,255,.09) 0%, rgba(255,255,255,.02) 28%, transparent 42%)",
    );
    expect(overlay?.getAttribute("style")).toContain(
      "repeating-linear-gradient(0deg, rgba(0,0,0,.16) 0 1px, transparent 1px 3px)",
    );
  });

  it("plots fresh host values and updates the reference line without rebuilding", () => {
    const read = vi.fn(() => -12.5);
    const { rerender } = renderPlot(read, -14);
    const plot = plots.instances[0];

    drawFrame(40);
    expect(read).toHaveBeenCalledOnce();
    expect(plot.setDataCalls.at(-1)).toEqual([[0], [-12.5], [-14]]);

    rerender(
      <TimePlot
        width={600}
        height={170}
        label="Loudness history"
        color="#ffae3a"
        fill
        seconds={6}
        y={[-30, -4]}
        refLine={-16}
        read={read}
      />,
    );
    drawFrame(80);
    expect(plots.instances).toHaveLength(1);
    expect(plot.setDataCalls.at(-1)).toEqual([
      [-0.04, 0],
      [-12.5, -12.5],
      [-16, -16],
    ]);
  });

  it("keeps axes and the reference line but no trace when host data is absent", () => {
    renderPlot(undefined, -14);
    const plot = instance();
    expect(plot.initialData).toEqual([
      [-6, 0],
      [null, null],
      [-14, -14],
    ]);
    drawFrame(40);
    expect(plot.setDataCalls.at(-1)).toEqual([
      [-6, 0],
      [null, null],
      [-14, -14],
    ]);
  });

  it("cancels its animation frame and destroys uPlot on unmount", () => {
    const { unmount } = renderPlot(() => -12);
    const plot = plots.instances[0];
    unmount();
    expect(queue.cancel).toHaveBeenCalledWith(1);
    expect(plot.destroyed).toBe(true);
  });
});

describe("TimePlot chart configuration", () => {
  it("fixes both scales and formats the time and value axes", () => {
    renderPlot(() => -12, -14);
    const options = instance().options as {
      scales: { x: { range: () => [number, number] }; y: { range: [number, number] } };
      axes: Array<{ values: (u: unknown, splits: number[]) => string[] }>;
      series: unknown[];
    };

    expect(options.scales.x.range()).toEqual([-6, 0]);
    expect(options.scales.y.range).toEqual([-30, -4]);
    expect(options.axes[0].values(null, [0, -2, -6])).toEqual(["now", "-2s", "-6s"]);
    expect(options.axes[1].values(null, [-30, -4])).toEqual(["-30", "-4"]);
    expect(options.series).toHaveLength(3);
    expect((options.series[2] as { dash: number[] }).dash).toEqual([5, 4]);
  });

  it("builds the amber fill gradient only when fill is requested", () => {
    renderPlot(() => -12, undefined, { fill: true });
    const withFill = instance();
    const options = withFill.options as {
      series: Array<{ fill?: (u: unknown) => unknown }>;
    };
    expect(typeof options.series[1].fill).toBe("function");
    const gradient = options.series[1].fill?.(withFill);
    expect(gradient).toBeTruthy();
    expect(withFill.ctx.stops).toEqual(["0:rgba(255,138,0,.28)", "1:rgba(255,138,0,0)"]);

    plots.instances.length = 0;
    renderPlot(() => -12, undefined, { fill: false });
    const withoutFill = instance().options as {
      series: Array<{ fill?: (u: unknown) => unknown }>;
    };
    expect(withoutFill.series[1].fill).toBeUndefined();
  });

  it("re-strokes the trace with the glow, skipping gaps", () => {
    renderPlot(() => -12, -14);
    const plot = instance();
    const options = plot.options as {
      hooks: { drawSeries: Array<(u: unknown, seriesIdx: number) => void> };
    };

    plot.data = [
      [0, 1, 2, 3, 4],
      [null, -10, -12, null, -14],
      [-14, -14, -14, -14, -14],
    ];
    options.hooks.drawSeries[0](plot, 1);
    expect(plot.ctx.calls.filter((call) => call === "stroke")).toHaveLength(1);

    // Other series (axes, reference line) are not re-stroked by the hook.
    plot.ctx.calls.length = 0;
    options.hooks.drawSeries[0](plot, 2);
    expect(plot.ctx.calls).not.toContain("stroke");
  });

  it("shows the reference caption only when both parts are supplied", () => {
    const { rerender, container } = renderPlot(undefined, -14, { refText: "-14 LUFS" });
    expect(container.textContent).toContain("-14 LUFS");

    rerender(
      <TimePlot
        width={600}
        height={170}
        label="Loudness history"
        color="#ffae3a"
        seconds={6}
        y={[-30, -4]}
        refText="-14 LUFS"
      />,
    );
    expect(container.textContent).not.toContain("-14 LUFS");
  });

  it("rebuilds the plot when its geometry or window changes", () => {
    const first = renderPlot(() => -12);
    expect(plots.instances).toHaveLength(1);

    first.rerender(
      <TimePlot
        width={700}
        height={170}
        label="Loudness history"
        color="#ffae3a"
        fill
        seconds={6}
        y={[-30, -4]}
      />,
    );
    expect(plots.instances).toHaveLength(2);
    expect(plots.instances[0].destroyed).toBe(true);
  });

  it("rolls the trace window and stores non-finite readings as gaps", () => {
    let current: number | undefined = -10;
    renderPlot(() => current, undefined, { seconds: 0.1 });
    const plot = instance();

    // cap = ceil(100 / 32) + 1 = 5 points.
    for (let i = 1; i <= 8; i++) drawFrame(i * 40);
    const latest = plot.setDataCalls.at(-1) as Array<Array<number | null>>;
    expect(latest[0]).toHaveLength(5);
    expect(latest[1]).toHaveLength(5);

    current = Number.NaN;
    drawFrame(360);
    const withGap = plot.setDataCalls.at(-1) as Array<Array<number | null>>;
    expect(withGap[1].at(-1)).toBeNull();
  });

  it("paints a blank frame before the first reading", () => {
    let current: number | undefined = undefined;
    renderPlot(() => current, -14);
    const plot = instance();
    plot.setDataCalls.length = 0;
    drawFrame(40);
    expect(plot.setDataCalls.at(-1)).toEqual([
      [-6, 0],
      [null, null],
      [-14, -14],
    ]);

    current = -9;
    drawFrame(80);
    expect((plot.setDataCalls.at(-1) as Array<Array<number | null>>)[1].at(-1)).toBe(-9);
  });
});
