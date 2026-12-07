import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  VibeBoxPanel,
  VIBE_CONSOLES,
  VIBE_MACHINES,
  VIBE_RPM,
  vibeboxSchema,
} from "./VibeBoxPanel";
import { previewBinding } from "./controls";
import { createMemoryStore } from "../store";
import { renderPanel } from "../../test/panel";

const meters = {
  in: () => [0.2, 0.3] as [number, number],
  out: () => [0.5, 0.4] as [number, number],
};

/** A host that maps only some keys: everything else must stay hidden. */
function partial(keys: string[], overrides: Record<string, number> = {}) {
  const { map, values } = previewBinding(vibeboxSchema, overrides);
  const picked: Record<string, number> = {};
  const pickedMap: Record<string, string> = {};
  for (const key of keys) {
    if (!map[key]) continue;
    pickedMap[key] = map[key];
    picked[key] = values[key];
  }
  return { store: createMemoryStore(picked), map: pickedMap };
}

describe("VibeBoxPanel", () => {
  it("renders the turntable, decimator and print chain", () => {
    const onPresetStep = vi.fn();
    renderPanel(VibeBoxPanel, vibeboxSchema, {
      actions: ["dice", "loadNoise"],
      overrides: { vinylOn: 1, consoleOn: 1, machineOn: 1 },
      props: {
        presetName: "DUSTY 12-BIT KEYS",
        onPresetStep,
        noiseSampleName: "crackle_rec_01.wav",
      },
    });

    expect(screen.getByRole("heading", { name: "VIBEBOX" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Turntable spinning at 33⅓ RPM/ })).toBeInTheDocument();
    expect(screen.getByText("crackle_rec_01.wav")).toBeInTheDocument();
    expect(screen.getByLabelText(/Decimation/)).toBeInTheDocument();
    expect(screen.getByText(/BRITISH DESK/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dice" }));
    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    fireEvent.click(screen.getByRole("button", { name: "Next preset" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous preset" }));
    expect(onPresetStep).toHaveBeenCalledTimes(2);
  });

  it("cycles every engine choice and toggles the stages", () => {
    renderPanel(VibeBoxPanel, vibeboxSchema, {
      actions: ["dice", "loadNoise"],
      props: { noiseSampleName: null },
    });

    // Decimate choices.
    fireEvent.click(screen.getByRole("slider", { name: "Bits" }));
    fireEvent.click(screen.getByRole("group", { name: "Quantize" }).querySelector("button")!);
    fireEvent.click(screen.getByRole("button", { name: "AA Pre" }));
    fireEvent.click(screen.getByRole("button", { name: "AA Post" }));
    fireEvent.click(screen.getByRole("button", { name: "Dither" }));

    // Vinyl choices.
    fireEvent.click(
      within(screen.getByRole("group", { name: "RPM" })).getByRole("button", { name: "45" }),
    );
    fireEvent.keyDown(screen.getByRole("slider", { name: "Pressing age" }), { key: "ArrowUp" });
    // Enable keys show On/Off; every engine group starts enabled.
    for (const toggle of screen.getAllByRole("button", { name: "On" })) {
      fireEvent.click(toggle);
      fireEvent.click(toggle);
    }
    // With the console and the machine off, the print chain is CLEAN.
    for (const toggle of screen.getAllByRole("button", { name: "On" })) fireEvent.click(toggle);
    expect(screen.getByText("CLEAN")).toBeInTheDocument();
    for (const off of screen.getAllByRole("button", { name: "Off" })) fireEvent.click(off);

    // Console and machine.
    fireEvent.click(
      within(screen.getByRole("group", { name: "Console model" })).getByRole("button", {
        name: VIBE_CONSOLES[2],
      }),
    );
    fireEvent.click(
      within(screen.getByRole("group", { name: "Desk position" })).getByRole("button", {
        name: "Mix Bus",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("group", { name: "Machine" })).getByRole("button", {
        name: VIBE_MACHINES[3],
      }),
    );
  });

  it("runs the deck without a vinyl stage or a sample loader", () => {
    const { store, map } = partial([
      "magnitude",
      "mix",
      "output",
      "space",
      "decOn",
      "bits",
      "rate",
      "jitter",
      "aaPre",
      "aaPost",
      "dither",
      "quantize",
      "postFilter",
      "machineOn",
      "machine",
      "machineAmount",
      "machineAge",
      "pitchDown",
    ]);
    render(<VibeBoxPanel store={store} map={map} meters={meters} noiseSampleName={undefined} />);

    // No vinyl keys at all: the turntable and its loader are gone, and the
    // scopes widen to fill the faceplate.
    expect(screen.queryByRole("img", { name: /Turntable/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load" })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Decimation/)).toBeInTheDocument();
    // No console keys: the chain is just the machine.
    expect(screen.getByText(VIBE_MACHINES[0].toUpperCase())).toBeInTheDocument();
  });

  it("reports decimation off and a stopped platter", () => {
    renderPanel(VibeBoxPanel, vibeboxSchema, {
      overrides: { decOn: 0, vinylOn: 0 },
      props: { noiseSampleName: "surface.wav" },
    });

    expect(screen.getByText("DECIMATE OFF")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Turntable stopped" })).toBeInTheDocument();
    // The built-in surface is named when the host reports a null sample.
    expect(screen.getByText("surface.wav")).toBeInTheDocument();
  });

  it("names each print-chain combination", () => {
    const consoleOnly = renderPanel(VibeBoxPanel, vibeboxSchema, {
      overrides: { consoleOn: 1, machineOn: 0 },
    });
    expect(screen.getByText(/^BRITISH DESK$/)).toBeInTheDocument();
    consoleOnly.unmount();

    renderPanel(VibeBoxPanel, vibeboxSchema, {
      overrides: { consoleOn: 0, machineOn: 1 },
    });
    expect(screen.getByText(VIBE_MACHINES[0].toUpperCase())).toBeInTheDocument();
  });

  it("renders a deck without a mapped magnitude control", () => {
    const { map, values } = previewBinding(vibeboxSchema);
    const picked: Record<string, number> = {};
    const pickedMap: Record<string, string> = {};
    for (const key of ["mix", "output", "space", "decOn", "bits", "rate", "jitter"]) {
      pickedMap[key] = map[key];
      picked[key] = values[key];
    }
    render(<VibeBoxPanel store={createMemoryStore(picked)} map={pickedMap} />);

    // The magnitude group only renders the knobs it can bind.
    expect(screen.queryByRole("slider", { name: "Magnitude" })).not.toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Mix" })).toBeInTheDocument();
  });

  it("falls back to the default names when the host maps bare switches", () => {
    // Switches are mapped but their model lists are not: the chain falls back
    // to the first console/machine name instead of showing a blank stage.
    const { map, values } = previewBinding(vibeboxSchema);
    const keys = ["consoleOn", "machineOn", "vinylOn", "rpm", "decOn", "bits"];
    const picked: Record<string, number> = {};
    const pickedMap: Record<string, string> = {};
    for (const key of keys) {
      pickedMap[key] = map[key];
      picked[key] = values[key];
    }
    render(<VibeBoxPanel store={createMemoryStore(picked)} map={pickedMap} />);

    expect(screen.queryByText(/BRITISH DESK/)).not.toBeInTheDocument();
    expect(screen.queryByText(VIBE_MACHINES[0].toUpperCase())).not.toBeInTheDocument();
    expect(screen.getByText("CLEAN")).toBeInTheDocument();
    // RPM alone is enough to render the platter.
    expect(screen.getByRole("img", { name: /Turntable/ })).toBeInTheDocument();
  });

  it("falls back to the default console and machine names", () => {
    renderPanel(VibeBoxPanel, vibeboxSchema, {
      props: {
        specs: {
          consoleModel: { spec: { options: [] } },
          machine: { spec: { options: [] } },
        },
      },
    });

    // Both stages stay on, but an empty label list falls back to the first
    // name rather than rendering a blank chain.
    expect(screen.getByText(/BRITISH DESK → 12-BIT DRUM SAMPLER/)).toBeInTheDocument();
  });

  it("labels a missing sample as the built-in surface", () => {
    renderPanel(VibeBoxPanel, vibeboxSchema, {
      props: { noiseSampleName: null },
    });
    expect(screen.getByText("Built-in surface")).toBeInTheDocument();
    expect(screen.getByText(`${VIBE_RPM[0]} RPM · WEAR`, { exact: false })).toBeInTheDocument();
  });
});
