import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StereoMeter } from "./StereoMeter";

describe("StereoMeter", () => {
  it("renders nothing without a level tap", () => {
    const { container } = render(<StereoMeter />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a left and a right ladder with the requested label", () => {
    render(<StereoMeter read={() => [0.4, 0.6]} segments={12} label="Input level" />);
    expect(screen.getByRole("meter", { name: "Input level left" })).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "Input level right" })).toBeInTheDocument();
    expect(
      screen.getByRole("meter", { name: "Input level left" }).querySelectorAll("i"),
    ).toHaveLength(12);
  });

  it("defaults the label to Output level", () => {
    render(<StereoMeter read={() => [0, 0]} />);
    expect(screen.getByRole("meter", { name: "Output level left" })).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "Output level right" })).toBeInTheDocument();
  });
});
