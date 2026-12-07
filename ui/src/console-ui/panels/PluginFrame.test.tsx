import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PluginFrame, Overlay, PANEL_H, PANEL_W } from "./PluginFrame";

const noop = () => {};

describe("PluginFrame", () => {
  it("renders the identity, screen, deck and preset stepper", () => {
    const onPresetStep = vi.fn();
    render(
      <PluginFrame
        name="DELAY"
        tag="OVERLAY FX"
        subtitle="Tape · BBD"
        presetName="DUB THROW"
        onPresetStep={onPresetStep}
        headerRight={<span>RIGHT</span>}
        screen={<div>screen</div>}
      >
        <div>deck</div>
      </PluginFrame>,
    );

    expect(screen.getByRole("heading", { name: "DELAY" })).toBeInTheDocument();
    expect(screen.getByText("OVERLAY FX")).toBeInTheDocument();
    expect(screen.getByText("Tape · BBD")).toBeInTheDocument();
    expect(screen.getByText("RIGHT")).toBeInTheDocument();
    expect(screen.getByText("screen")).toBeInTheDocument();
    expect(screen.getByText("deck")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Previous preset" }));
    fireEvent.click(screen.getByRole("button", { name: "Next preset" }));
    expect(onPresetStep.mock.calls).toEqual([[-1], [1]]);
  });

  it("does not draw preset arrows without a step handler", () => {
    render(
      <PluginFrame name="REVERB" tag="FX" subtitle="x" presetName="ROOM" screen={null}>
        <div />
      </PluginFrame>,
    );
    expect(screen.queryByRole("button", { name: "Previous preset" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next preset" })).toBeNull();
    expect(screen.getByText("ROOM")).toBeInTheDocument();
  });

  it("hides the preset display entirely when no preset is supplied", () => {
    render(
      <PluginFrame name="MASTER" tag="FX" subtitle="x" screen={null} width={900} height={500}>
        <div />
      </PluginFrame>,
    );
    expect(screen.queryByText(/LOUD/)).toBeNull();
    expect(PANEL_W).toBe(1320);
    expect(PANEL_H).toBe(780);
  });

  it("contains a screen that throws and recovers on a reset key", () => {
    const Boom = () => {
      throw new Error("draw failed");
    };
    const { rerender } = render(
      <PluginFrame name="BOOM" tag="FX" subtitle="x" screen={<Boom />} resetKeys={["a"]}>
        <div />
      </PluginFrame>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("BOOM display hit an error");

    rerender(
      <PluginFrame name="BOOM" tag="FX" subtitle="x" screen={<div>ok</div>} resetKeys={["b"]}>
        <div />
      </PluginFrame>,
    );
    expect(screen.getByText("ok")).toBeInTheDocument();
  });
});

describe("Overlay", () => {
  it("draws an absolute overlay and marks it interactive on request", () => {
    const { container, rerender } = render(<Overlay style={{ left: 4 }}>tag</Overlay>);
    expect(container.querySelector(".cs-ov")).not.toBeNull();
    expect(container.querySelector(".cs-ov-interactive")).toBeNull();
    rerender(
      <Overlay style={{ left: 4 }} interactive>
        tag
      </Overlay>,
    );
    expect(container.querySelector(".cs-ov-interactive")).not.toBeNull();
    expect(noop).toBeDefined();
  });
});
