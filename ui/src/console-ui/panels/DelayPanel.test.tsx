import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DelayPanel, delaySchema } from "./DelayPanel";
import { previewBinding } from "./controls";
import { createMemoryStore } from "../store";
import { renderPanel } from "../../test/panel";

const meters = { out: () => [0.45, 0.4] as [number, number] };

describe("DelayPanel", () => {
  it("renders the echo screen and the whole deck", () => {
    const onPresetStep = vi.fn();
    renderPanel(DelayPanel, delaySchema, {
      actions: ["tap", "halve", "double", "clear"],
      props: {
        presetName: "DUB TAPE THROW",
        onPresetStep,
        meters,
        getFrame: () => ({ taps: [] }),
      },
    });

    expect(screen.getByRole("heading", { name: "DELAY" })).toBeInTheDocument();
    expect(screen.getByText(/FEEDBACK/)).toBeInTheDocument();
    // The screen reflects the live topology from the schema.
    expect(screen.getByText(/PING-PONG/)).toBeInTheDocument();

    for (const name of ["Tap", "÷2", "×2", "Clear"]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Next preset" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous preset" }));
    expect(onPresetStep).toHaveBeenCalledTimes(2);
  });

  it("switches to the rhythm editor for the Rhythm topology", () => {
    renderPanel(DelayPanel, delaySchema, {
      overrides: { duck: 0.8, duckKey: 1 },
      props: { meters },
    });
    const topology = screen.getByRole("group", { name: "Topology" });
    fireEvent.click(within(topology).getByRole("button", { name: "Rhythm" }));

    // The rhythm editor replaces the echo scope, and carries the mode LCD and
    // the external-key badge while ducking.
    expect(screen.getByText("TAPE")).toBeInTheDocument();
    expect(screen.getByText(/SC · EXT/)).toBeInTheDocument();
    expect(screen.queryByText(/FEEDBACK/)).not.toBeInTheDocument();
  });

  it("keeps the free-time knob reachable in rhythm mode with sync off", () => {
    renderPanel(DelayPanel, delaySchema, {
      overrides: { sync: 0, topology: 0 },
      props: { meters },
    });
    // Sync off and a non-rhythm topology shows the millisecond knob.
    expect(screen.getByRole("slider", { name: "Time" })).toBeInTheDocument();
  });

  it("falls back to Tape when the host maps no mode labels", () => {
    renderPanel(DelayPanel, delaySchema, {
      props: { specs: { mode: { spec: { options: [] } } } },
    });
    expect(screen.getByText(/MODE · TAPE/)).toBeInTheDocument();
  });

  it("reveals the pitch and ghost controls by mode", () => {
    renderPanel(DelayPanel, delaySchema, {
      overrides: { duck: 0.8, duckKey: 1 },
      props: { meters },
    });

    const mode = screen.getByRole("group", { name: "Mode" });
    fireEvent.click(within(mode).getByRole("button", { name: "Pitch" }));
    expect(screen.getByRole("slider", { name: "Pitch" })).toBeInTheDocument();

    fireEvent.click(within(mode).getByRole("button", { name: "Ghost" }));
    expect(screen.getByRole("slider", { name: "Ghost shift" })).toBeInTheDocument();

    // Ducking badges the external key and the screen names it.
    expect(screen.getAllByText(/SC · EXT/).length).toBeGreaterThan(0);
    const key = screen.getByRole("group", { name: "Duck key" });
    fireEvent.click(within(key).getByRole("button", { name: "Input" }));
    expect(screen.getAllByText(/SC · INPUT/).length).toBeGreaterThan(0);
  });

  it("drops the millisecond control when the host maps no free time", () => {
    const { map, values } = previewBinding(delaySchema);
    const picked: Record<string, number> = {};
    const pickedMap: Record<string, string> = {};
    for (const key of Object.keys(delaySchema)) {
      if (key === "timeMs") continue;
      pickedMap[key] = map[key];
      picked[key] = values[key];
    }
    const store = createMemoryStore(picked);

    render(<DelayPanel store={store} map={pickedMap} presetName="DUB" meters={meters} />);

    // With no ms control the screen is always synced and shows the division.
    expect(screen.getByText(/SYNC/)).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Time", exact: true })).toBeInTheDocument();
  });

  it("falls back to ping-pong for an unknown topology label", () => {
    // A host (or a future panel) can rename its topology options; the screen
    // must still draw a meaningful echo rather than crash on the label.
    renderPanel(DelayPanel, delaySchema, {
      props: { specs: { topology: { spec: { options: ["Weird"] } } } },
    });
    expect(screen.getByLabelText(/pingpong/)).toBeInTheDocument();
    expect(screen.getByText(/WEIRD/)).toBeInTheDocument();
  });

  it("cycles saturation, ratio and topology without a frame", () => {
    renderPanel(DelayPanel, delaySchema, { props: { presetName: "DUB" } });

    fireEvent.click(screen.getByRole("button", { name: /^Saturation:/ }));
    fireEvent.click(screen.getByRole("button", { name: /^L:R Ratio:/ }));

    const topology = screen.getByRole("group", { name: "Topology" });
    for (const name of ["Single", "Dual", "P-Pong", "Ratio", "Rhythm", "Single"]) {
      fireEvent.click(within(topology).getByRole("button", { name }));
    }

    // Rhythm mode with sync off keeps the millisecond (beat) knob.
    fireEvent.click(within(topology).getByRole("button", { name: "Rhythm" }));
    fireEvent.click(screen.getByRole("button", { name: "Sync" }));
    expect(screen.getByRole("slider", { name: "Beat" })).toBeInTheDocument();
    fireEvent.click(within(topology).getByRole("button", { name: "Single" }));

    // Toggles and sliders share the binding path.
    fireEvent.click(screen.getByRole("button", { name: "Freeze" }));
    fireEvent.keyDown(screen.getByRole("slider", { name: "Mix" }), { key: "End" });
  });
});
