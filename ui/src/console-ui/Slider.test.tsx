import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Slider } from "./Slider";
import type { ParamSpec } from "./param";

const DB: ParamSpec = { unit: "dB", min: -24, max: 24, decimals: 1 };

const pointer = (type: string, init: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init });

const rect = {
  x: 0,
  y: 0,
  width: 220,
  height: 20,
  top: 0,
  left: 0,
  right: 220,
  bottom: 20,
  toJSON: () => ({}),
} as DOMRect;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(rect);
});

function track() {
  return screen.getByRole("slider", { name: "Gain" });
}

describe("Slider", () => {
  it("renders the label, value and aria range", () => {
    render(<Slider label="Gain" value={0.5} spec={DB} />);
    expect(screen.getByText("Gain")).toBeInTheDocument();
    expect(screen.getByText("0.0 dB")).toBeInTheDocument();
    expect(track()).toHaveAttribute("aria-valuemin", "0");
    expect(track()).toHaveAttribute("aria-valuemax", "100");
    expect(track()).toHaveAttribute("aria-valuenow", "50");
    expect(track()).toHaveAttribute("aria-valuetext", "0.0 dB");
  });

  it("jumps to a click on the groove and brackets the gesture", () => {
    const onChange = vi.fn();
    const onGesture = vi.fn();
    render(<Slider label="Gain" value={0.5} onChange={onChange} onGesture={onGesture} />);

    fireEvent(track(), pointer("pointerdown", { clientX: 20 }));
    expect(onGesture).toHaveBeenLastCalledWith("start");
    expect(onChange.mock.calls.at(-1)?.[0]).toBeCloseTo(0.0588, 3);
  });

  it("keeps a relative drag when the thumb itself is grabbed", () => {
    const onChange = vi.fn();
    render(<Slider label="Gain" value={0.5} onChange={onChange} />);

    // 110 px is the centre of the thumb at 0.5 of a 204 px travel.
    fireEvent(track(), pointer("pointerdown", { clientX: 110 }));
    fireEvent(track(), pointer("pointermove", { clientX: 130 }));
    expect(onChange.mock.calls.at(-1)?.[0]).toBeCloseTo(0.598, 3);

    onChange.mockClear();
    fireEvent(track(), pointer("pointermove", { clientX: 130 }));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent(track(), pointer("pointerup", { clientX: 130 }));
    fireEvent(track(), pointer("pointermove", { clientX: 180 }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("uses the fine factor mid-drag with Shift", () => {
    const onChange = vi.fn();
    const onGesture = vi.fn();
    render(<Slider label="Gain" value={0.5} onChange={onChange} onGesture={onGesture} />);

    fireEvent(track(), pointer("pointerdown", { clientX: 110 }));
    fireEvent(track(), pointer("pointermove", { clientX: 130, shiftKey: true }));
    expect(onChange.mock.calls.at(-1)?.[0]).toBeCloseTo(0.5098, 3);
    fireEvent(track(), pointer("pointerup", { clientX: 130 }));
    expect(onGesture).toHaveBeenLastCalledWith("end");
  });

  it("ignores secondary buttons and ends cancelled drags", () => {
    const onChange = vi.fn();
    const onGesture = vi.fn();
    render(<Slider label="Gain" value={0.5} onChange={onChange} onGesture={onGesture} />);

    fireEvent(track(), pointer("pointerdown", { button: 2, clientX: 20 }));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent(track(), pointer("pointerdown", { clientX: 110 }));
    fireEvent(track(), pointer("pointercancel", { clientX: 110 }));
    expect(onGesture).toHaveBeenLastCalledWith("end");
  });

  it("steps with the keyboard, wheel and double-click reset", () => {
    const onChange = vi.fn();
    const onGesture = vi.fn();
    render(
      <Slider
        label="Gain"
        value={0.5}
        defaultValue={0.25}
        onChange={onChange}
        onGesture={onGesture}
      />,
    );
    const el = track();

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
    fireEvent.keyDown(el, { key: "Tab" });
    expect(onChange).toHaveBeenCalledTimes(9);

    fireEvent.wheel(el, { deltaY: -120 });
    expect(onChange).toHaveBeenLastCalledWith(0.52);
    fireEvent.wheel(el, { deltaY: 120, shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(0.498);

    fireEvent.doubleClick(el);
    expect(onChange).toHaveBeenLastCalledWith(0.25);
  });

  it("updates itself when uncontrolled and stays put when controlled", () => {
    const { rerender } = render(<Slider label="Gain" spec={DB} defaultValue={0.5} />);
    fireEvent.keyDown(track(), { key: "End" });
    expect(track()).toHaveAttribute("aria-valuenow", "100");

    rerender(<Slider label="Gain" spec={DB} value={0.5} />);
    fireEvent.keyDown(track(), { key: "End" });
    expect(track()).toHaveAttribute("aria-valuenow", "50");
  });

  it("draws a bipolar fill from the centre", () => {
    const { container } = render(<Slider label="Gain" value={0.25} bipolar width={220} />);
    const fill = container.querySelector(".cs-slider-fill") as HTMLElement;
    const mid = container.querySelector(".cs-slider-zero") as HTMLElement;
    // thumb at 0.25 * 204 = 51, centre of the 16 px thumb = 59; mid is 110.
    expect(fill).toHaveStyle({ left: "59px", width: "51px" });
    expect(mid).toHaveStyle({ left: "110px" });
  });

  it("uses the off colour and a custom accent", () => {
    const { container, rerender } = render(<Slider label="Gain" value={0.5} off />);
    expect(container.querySelector(".cs-slider-fill")).toHaveStyle({ background: "#555" });

    rerender(<Slider label="Gain" value={0.5} accent="#35d0d8" />);
    expect(container.querySelector(".cs-slider-fill")).toHaveStyle({ background: "#35d0d8" });
  });

  it("highlights while hovered and shows FINE during a fine drag", () => {
    const { container } = render(<Slider label="Gain" value={0.5} onChange={() => {}} />);
    fireEvent.pointerOver(track());
    expect(container.querySelector(".cs-slider")).toHaveClass("cs-active");

    fireEvent(track(), pointer("pointerdown", { clientX: 110 }));
    fireEvent(track(), pointer("pointermove", { clientX: 130, shiftKey: true }));
    expect(screen.getByText(/FINE/)).toBeInTheDocument();

    fireEvent(track(), pointer("pointerup", { clientX: 130 }));
    fireEvent.pointerOut(track());
    expect(container.querySelector(".cs-slider")).not.toHaveClass("cs-active");
  });

  it("accepts an id", () => {
    render(<Slider label="Gain" id="gain-slider" value={0.5} />);
    expect(track()).toHaveAttribute("id", "gain-slider");
  });
});
