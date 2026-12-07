import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { REVERB_QUALITY, ReverbPanel, reverbSchema } from "./ReverbPanel";
import { previewBinding } from "./controls";
import { createMemoryStore } from "../store";
import { renderPanel } from "../../test/panel";

const meters = {
  in: () => [0.25, 0.2] as [number, number],
  out: () => [0.4, 0.35] as [number, number],
};

describe("ReverbPanel", () => {
  it("reports that no impulse is loaded", () => {
    renderPanel(ReverbPanel, reverbSchema, {
      actions: ["loadIr", "resetLoudness"],
      props: { presetName: "PLATE", irName: null },
    });

    expect(screen.getByRole("heading", { name: "REVERB" })).toBeInTheDocument();
    expect(screen.getByText("NO IMPULSE")).toBeInTheDocument();
    expect(screen.getByText("Drop a .wav impulse")).toBeInTheDocument();
    expect(screen.getByText("No impulse loaded")).toBeInTheDocument();
    // No host latency is shown until the host reports one.
    expect(screen.queryByText("LATENCY")).not.toBeInTheDocument();
  });

  it("shows the loaded impulse, its RT60 and reported latency", () => {
    const getFrame = vi.fn(() => ({ spectrum: [0.1, 0.2, 0.3] }));
    renderPanel(ReverbPanel, reverbSchema, {
      actions: ["loadIr"],
      props: {
        presetName: "STONE ROOM",
        irName: "Stone_Room_2.4s.wav",
        rt60: 2.41,
        latencySamples: 256,
        meters,
        getFrame,
      },
    });

    expect(screen.getByText("2.41")).toBeInTheDocument();
    expect(screen.getAllByText("Stone_Room_2.4s.wav").length).toBeGreaterThan(0);
    expect(screen.getByText("LATENCY")).toBeInTheDocument();
    expect(screen.getByText("256 SMP")).toBeInTheDocument();
    // The readout names the tilt when the host maps it.
    expect(screen.getByText(/TILT/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
  });

  it("cycles quality and drives every toggle", () => {
    const onPresetStep = vi.fn();
    renderPanel(ReverbPanel, reverbSchema, {
      actions: ["loadIr"],
      props: {
        presetName: "PLATE",
        onPresetStep,
        irName: "plate.wav",
        meters,
        getFrame: () => undefined,
      },
    });

    const quality = screen.getByRole("group", { name: "Quality" });
    for (const name of REVERB_QUALITY) {
      fireEvent.click(within(quality).getByRole("button", { name }));
    }

    for (const name of ["Sync Pre", "Reverse", "Normalise", "Wet Solo", "Freeze"]) {
      fireEvent.click(screen.getByRole("button", { name }));
      fireEvent.click(screen.getByRole("button", { name }));
    }

    // Knobs take keyboard and pointer input through the same binding.
    const pre = screen.getByRole("slider", { name: "Pre-Delay" });
    fireEvent.keyDown(pre, { key: "ArrowUp" });
    fireEvent.keyDown(pre, { key: "ArrowDown", shiftKey: true });
    fireEvent.wheel(pre, { deltaY: -100 });
    fireEvent.wheel(pre, { deltaY: 100 });
    fireEvent.doubleClick(pre);
    fireEvent.pointerDown(pre, { button: 0, pointerId: 1, clientY: 40 });
    fireEvent.pointerMove(pre, { pointerId: 1, clientY: 60 });
    fireEvent.pointerUp(pre, { pointerId: 1 });

    fireEvent.click(screen.getByRole("button", { name: "Next preset" }));
    expect(onPresetStep).toHaveBeenCalledWith(1);
  });

  it("drops the optional readouts when the host maps fewer keys", () => {
    const { map, values } = previewBinding(reverbSchema);
    const picked: Record<string, number> = {};
    const pickedMap: Record<string, string> = {};
    for (const key of Object.keys(reverbSchema)) {
      if (key === "tilt" || key === "quality") continue;
      pickedMap[key] = map[key];
      picked[key] = values[key];
    }
    const store = createMemoryStore(picked);

    render(
      <ReverbPanel
        store={store}
        map={pickedMap}
        irName={null}
        presetName="PLATE"
        meters={meters}
      />,
    );

    expect(screen.queryByText(/TILT/)).not.toBeInTheDocument();
    // The screen still names the pre-delay and width.
    expect(screen.getByText(/PRE .* · WIDTH /)).toBeInTheDocument();
  });
});
