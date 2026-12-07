import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Knob } from "./Knob";
import type { ParamSpec } from "./param";

const DB: ParamSpec = { unit: "dB", min: -24, max: 24, decimals: 1 };

const pointer = (type: string, init: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init });

function slider(name = "Gain") {
  return screen.getByRole("slider", { name });
}

describe("Knob", () => {
  it("renders an accessible slider with the real range and formatted value", () => {
    render(<Knob label="Gain" value={0.5} spec={DB} showValue />);
    const el = slider();
    expect(el).toHaveAttribute("aria-valuemin", "-24");
    expect(el).toHaveAttribute("aria-valuemax", "24");
    expect(el).toHaveAttribute("aria-valuenow", "0");
    expect(el).toHaveAttribute("aria-valuetext", "0.0 dB");
    expect(el).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("0.0")).toBeInTheDocument();
    expect(screen.getByText("dB")).toBeInTheDocument();
  });

  it("exposes options as a 0..100 position", () => {
    render(<Knob label="Mode" value={1} spec={{ options: ["A", "B", "C"] }} />);
    const el = slider("Mode");
    expect(el).toHaveAttribute("aria-valuemin", "0");
    expect(el).toHaveAttribute("aria-valuemax", "100");
    expect(el).toHaveAttribute("aria-valuenow", "100");
    expect(el).toHaveAttribute("aria-valuetext", "C");
  });

  it("drags vertically, brackets the gesture and ignores non-primary buttons", () => {
    const onChange = vi.fn();
    const onGesture = vi.fn();
    render(<Knob label="Gain" value={0.5} spec={DB} onChange={onChange} onGesture={onGesture} />);

    fireEvent(slider(), pointer("pointerdown", { button: 2, clientY: 100 }));
    fireEvent(slider(), pointer("pointermove", { clientY: 80 }));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent(slider(), pointer("pointerdown", { clientY: 100 }));
    expect(onGesture).toHaveBeenLastCalledWith("start");

    fireEvent(slider(), pointer("pointermove", { clientY: 80 }));
    expect(onChange).toHaveBeenLastCalledWith(0.6);

    // A move with no vertical delta must not commit the same value again.
    onChange.mockClear();
    fireEvent(slider(), pointer("pointermove", { clientY: 80 }));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent(slider(), pointer("pointerup", { clientY: 80 }));
    expect(onGesture).toHaveBeenLastCalledWith("end");

    onChange.mockClear();
    fireEvent(slider(), pointer("pointermove", { clientY: 40 }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("uses the fine factor while Shift is held mid-drag", () => {
    const onChange = vi.fn();
    const onGesture = vi.fn();
    render(<Knob label="Gain" value={0.5} onChange={onChange} onGesture={onGesture} />);

    fireEvent(slider(), pointer("pointerdown", { clientY: 100 }));
    fireEvent(slider(), pointer("pointermove", { clientY: 80, shiftKey: true }));
    expect(onChange).toHaveBeenLastCalledWith(0.51);
    expect(onGesture.mock.calls).toEqual([["start"]]);

    fireEvent(slider(), pointer("pointerup", { clientY: 80 }));
    expect(onGesture).toHaveBeenLastCalledWith("end");
  });

  it("ends a cancelled drag too", () => {
    const onGesture = vi.fn();
    render(<Knob label="Gain" value={0.5} onChange={() => {}} onGesture={onGesture} />);
    fireEvent(slider(), pointer("pointerdown", { clientY: 100 }));
    fireEvent(slider(), pointer("pointercancel", { clientY: 100 }));
    expect(onGesture).toHaveBeenLastCalledWith("end");
  });

  it("steps with the keyboard and resets from the default", () => {
    const onChange = vi.fn();
    const onGesture = vi.fn();
    render(
      <Knob
        label="Gain"
        value={0.5}
        defaultValue={0.25}
        onChange={onChange}
        onGesture={onGesture}
      />,
    );
    const el = slider();

    fireEvent.keyDown(el, { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith(0.52);
    fireEvent.keyDown(el, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(0.52);
    fireEvent.keyDown(el, { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith(0.48);
    fireEvent.keyDown(el, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith(0.48);
    fireEvent.keyDown(el, { key: "PageUp" });
    expect(onChange).toHaveBeenLastCalledWith(0.6);
    fireEvent.keyDown(el, { key: "PageDown" });
    expect(onChange).toHaveBeenLastCalledWith(0.4);
    fireEvent.keyDown(el, { key: "Home" });
    expect(onChange).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(el, { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(el, { key: "Delete" });
    expect(onChange).toHaveBeenLastCalledWith(0.25);
    expect(onGesture.mock.calls).toEqual([
      ["start"],
      ["end"],
      ["start"],
      ["end"],
      ["start"],
      ["end"],
      ["start"],
      ["end"],
      ["start"],
      ["end"],
      ["start"],
      ["end"],
      ["start"],
      ["end"],
      ["start"],
      ["end"],
      ["start"],
      ["end"],
    ]);
  });

  it("ignores keys it does not own", () => {
    const onChange = vi.fn();
    render(<Knob label="Gain" value={0.5} onChange={onChange} />);
    fireEvent.keyDown(slider(), { key: "Tab" });
    fireEvent.keyDown(slider(), { key: "a" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("steps with the wheel, coarsely and finely", () => {
    const onChange = vi.fn();
    render(<Knob label="Gain" value={0.5} onChange={onChange} />);
    const el = slider();

    fireEvent.wheel(el, { deltaY: -120 });
    expect(onChange).toHaveBeenLastCalledWith(0.52);
    fireEvent.wheel(el, { deltaY: 120 });
    expect(onChange).toHaveBeenLastCalledWith(0.48);
    fireEvent.wheel(el, { deltaY: -120, shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(0.502);
  });

  it("resets on double-click", () => {
    const onChange = vi.fn();
    render(<Knob label="Gain" value={0.9} defaultValue={0.5} onChange={onChange} />);
    fireEvent.doubleClick(slider());
    expect(onChange).toHaveBeenCalledWith(0.5);
  });

  it("updates an uncontrolled knob without a value prop", () => {
    render(<Knob label="Gain" defaultValue={0.5} spec={DB} showValue />);
    fireEvent.keyDown(slider(), { key: "ArrowUp" });
    expect(slider()).toHaveAttribute("aria-valuetext", "+1.0 dB");
  });

  it("shows a live tooltip with the modulation range on hover and drag", () => {
    render(
      <Knob
        label="Cutoff"
        value={0.5}
        modDepth={0.3}
        modSource="LFO 2"
        showValue
        onChange={() => {}}
      />,
    );
    const el = slider("Cutoff");

    fireEvent.pointerOver(el);
    const tip = screen.getByRole("status");
    expect(tip).toHaveTextContent("LFO 2 ±30%");

    fireEvent(slider("Cutoff"), pointer("pointerdown", { clientY: 100 }));
    fireEvent(slider("Cutoff"), pointer("pointermove", { clientY: 90, shiftKey: true }));
    expect(screen.getByRole("status")).toHaveTextContent("FINE ×0.1");

    fireEvent.pointerOut(slider("Cutoff"));
    fireEvent(slider("Cutoff"), pointer("pointerup", { clientY: 90 }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("supports the off, debug-hit, title and id presentation states", () => {
    const { container } = render(
      <Knob label="Gain" value={0.5} off debugHit title="Master gain" id="gain-knob" />,
    );
    expect(slider()).toHaveAttribute("id", "gain-knob");
    expect(container.querySelector(".cs-knob")).toHaveClass("cs-off");
    expect(container.querySelector(".cs-knob")).toHaveAttribute("title", "Master gain");
    expect(container.querySelector(".cs-knob-hit")).toHaveClass("cs-debug-hit");
  });

  it("hides the modulation ring while bypassed", () => {
    const { container } = render(<Knob label="Gain" value={0.5} modDepth={0.4} off />);
    expect(container.querySelector(".cs-knob-modring")).toBeNull();
  });

  it("scales the pointer for the larger dials", () => {
    const { container } = render(<Knob label="Gain" size="xl" value={0.5} spec={DB} />);
    expect(container.querySelector(".cs-knob-ptr")).toHaveStyle({ width: "4px" });
    expect(screen.queryByText("dB")).toBeNull();
  });

  it("calls the context-menu hook with client coordinates", () => {
    const onContextMenu = vi.fn();
    render(<Knob label="Gain" value={0.5} onContextMenu={onContextMenu} />);
    fireEvent.contextMenu(slider(), { clientX: 120, clientY: 30 });
    expect(onContextMenu).toHaveBeenCalledWith(120, 30);
  });

  it("leaves the browser context menu alone without a hook", () => {
    render(<Knob label="Gain" value={0.5} />);
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    const allowed = fireEvent(slider(), event);
    expect(allowed).toBe(true);
  });

  describe("numeric entry", () => {
    function openEditor() {
      fireEvent.doubleClick(slider("Gain"));
      return screen.getByRole("textbox", { name: "Gain value" });
    }

    it("commits a typed value on Enter and clamps it to the range", () => {
      const onChange = vi.fn();
      render(<Knob label="Gain" editable value={0.5} spec={DB} onChange={onChange} />);
      const input = openEditor();
      expect(input).toHaveValue("0.0 dB");

      fireEvent.change(input, { target: { value: "6" } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(onChange).toHaveBeenLastCalledWith(0.625);

      fireEvent.change(openEditor(), { target: { value: "99" } });
      fireEvent.keyDown(screen.getByRole("textbox", { name: "Gain value" }), { key: "Enter" });
      expect(onChange).toHaveBeenLastCalledWith(1);
    });

    it("commits on blur and ignores text that is not a value", () => {
      const onChange = vi.fn();
      render(<Knob label="Gain" editable value={0.5} spec={DB} onChange={onChange} />);

      const input = openEditor();
      fireEvent.change(input, { target: { value: "nonsense" } });
      fireEvent.blur(input);
      expect(onChange).not.toHaveBeenCalled();

      fireEvent.change(openEditor(), { target: { value: "-6" } });
      fireEvent.blur(screen.getByRole("textbox", { name: "Gain value" }));
      expect(onChange).toHaveBeenLastCalledWith(0.375);
    });

    it("cancels with Escape", () => {
      const onChange = vi.fn();
      render(<Knob label="Gain" editable value={0.5} spec={DB} onChange={onChange} />);

      const input = openEditor();
      fireEvent.change(input, { target: { value: "9" } });
      fireEvent.keyDown(input, { key: "Escape" });
      expect(screen.queryByRole("textbox", { name: "Gain value" })).toBeNull();
      expect(onChange).not.toHaveBeenCalled();
    });

    it("accepts an option label and normalises it", () => {
      const onChange = vi.fn();
      render(
        <Knob
          label="Gain"
          editable
          value={0}
          spec={{ options: ["Tape", "BBD", "Digital"] }}
          onChange={onChange}
        />,
      );
      const input = openEditor();
      fireEvent.change(input, { target: { value: "Digital" } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(onChange).toHaveBeenLastCalledWith(1);
    });
  });
});
