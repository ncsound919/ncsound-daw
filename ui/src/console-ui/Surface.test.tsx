import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Bus,
  ConsoleRoot,
  Face,
  Group,
  Key,
  Lcd,
  Led,
  Module,
  Seg,
  SidechainBadge,
} from "./Surface";

describe("ConsoleRoot", () => {
  it("scopes the console fonts and merges a custom class", () => {
    const { container } = render(
      <ConsoleRoot className="extra" style={{ padding: 4 }}>
        <span>inside</span>
      </ConsoleRoot>,
    );
    const root = container.querySelector(".cs-root");
    expect(root).toHaveClass("extra");
    expect(root).toHaveStyle({ padding: "4px" });
    expect(screen.getByText("inside")).toBeInTheDocument();
  });
});

describe("Face", () => {
  it("draws the grain layer over its children", () => {
    const { container } = render(
      <Face style={{ width: 100 }}>
        <span>face</span>
      </Face>,
    );
    expect(container.querySelector(".cs-grain")).not.toBeNull();
    expect(container.querySelector(".cs-face")).toHaveStyle({ width: "100px" });
  });
});

describe("Group", () => {
  it("renders the chip, extra slot and title", () => {
    render(
      <Group title="Noise" chip="#ff0000" extra={<span>EXTRA</span>}>
        <span>body</span>
      </Group>,
    );
    expect(screen.getByRole("region", { name: "Noise" })).toBeInTheDocument();
    expect(screen.getByText("EXTRA")).toBeInTheDocument();
    expect(screen.getByText("body")).toBeInTheDocument();
  });

  it("marks a bypassed group in its class and accessible name", () => {
    const { container } = render(
      <Group title="Drive" bypassed>
        <span>body</span>
      </Group>,
    );
    expect(screen.getByRole("region", { name: "Drive, bypassed" })).toBeInTheDocument();
    expect(container.querySelector(".cs-grp-bypassed")).not.toBeNull();
  });
});

describe("Module", () => {
  it("renders the number, chip, title, extra and LED", () => {
    render(
      <Module title="Filter" num="02" chip="#00ff00" led="mod" headerExtra={<span>HDR</span>}>
        <span>module</span>
      </Module>,
    );
    expect(screen.getByRole("region", { name: "Filter" })).toBeInTheDocument();
    expect(screen.getByText("02")).toBeInTheDocument();
    expect(screen.getByText("HDR")).toBeInTheDocument();
    expect(screen.getByText("module")).toBeInTheDocument();
  });

  it("dims a bypassed module and forces its LED off", () => {
    const { container } = render(
      <Module title="Space" bypassed led="on">
        <span>module</span>
      </Module>,
    );
    expect(screen.getByRole("region", { name: "Space, bypassed" })).toBeInTheDocument();
    expect(container.querySelector(".cs-module")).toHaveClass("cs-bypassed");
    expect(container.querySelector(".cs-led-on")).toBeNull();
  });

  it("omits optional header parts when not supplied", () => {
    const { container } = render(
      <Module title="Plain">
        <span>module</span>
      </Module>,
    );
    expect(container.querySelector(".cs-led")).toBeNull();
    expect(container.querySelector(".cs-mh")?.textContent).toBe("Plain");
  });
});

describe("Led", () => {
  it("renders each state and the pulse modifier", () => {
    const { container, rerender } = render(<Led />);
    expect(container.querySelector(".cs-led-on")).not.toBeNull();

    rerender(<Led state="mod" pulse />);
    expect(container.querySelector(".cs-led-mod")).not.toBeNull();
    expect(container.querySelector(".cs-led-pulse")).not.toBeNull();

    rerender(<Led state="off" />);
    expect(container.querySelector(".cs-led")?.className).toBe("cs-led");
    expect(container.querySelector(".cs-led-on")).toBeNull();
  });
});

describe("Key", () => {
  it("is a real button that reports presses and disabled state", () => {
    const onClick = vi.fn();
    render(
      <Key pressed onClick={onClick} label="Mute" className="wide" style={{ width: 80 }}>
        M
      </Key>,
    );
    const button = screen.getByRole("button", { name: "Mute" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveClass("cs-key", "wide");
    expect(button).toHaveStyle({ width: "80px" });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("defaults to unpressed and lets onClick be absent", () => {
    render(<Key>Plain</Key>);
    const button = screen.getByRole("button", { name: "Plain" });
    // Not a toggle unless the caller says so: no aria-pressed at all.
    expect(button).not.toHaveAttribute("aria-pressed");
    fireEvent.click(button);
  });

  it("does not fire while disabled", () => {
    const onClick = vi.fn();
    render(
      <Key onClick={onClick} disabled>
        Off
      </Key>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Off" }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("Seg", () => {
  const options = [
    { id: "a", label: "Alpha" },
    { id: "b", label: "Beta" },
  ] as const;

  it("marks the active option and reports picks", () => {
    const onChange = vi.fn();
    render(<Seg options={options} value="a" onChange={onChange} label="Mode" />);
    expect(screen.getByRole("group", { name: "Mode" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Alpha" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("still renders without an onChange", () => {
    render(<Seg options={options} value="b" label="Mode" />);
    fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
    expect(screen.getByRole("button", { name: "Beta" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Lcd, SidechainBadge and Bus", () => {
  it("renders an LCD with its style overrides", () => {
    const { container } = render(<Lcd style={{ width: 120 }}>1.20 kHz</Lcd>);
    expect(screen.getByText("1.20 kHz")).toBeInTheDocument();
    const lcd = container.querySelector(".cs-lcd");
    expect(lcd).toHaveStyle({ width: "120px" });
    expect(lcd).toHaveStyle({ display: "flex", alignItems: "center" });
  });

  it("names the external sidechain source", () => {
    render(<SidechainBadge source="KICK" />);
    expect(screen.getByText("SC · KICK")).toBeInTheDocument();
  });

  it("draws the bus at its offset and with the modulation colour", () => {
    const { container, rerender } = render(<Bus />);
    expect(container.querySelector(".cs-bus")).toHaveStyle({ top: "15px" });
    rerender(<Bus top={40} mod style={{ opacity: 0.5 }} />);
    const bus = container.querySelector(".cs-bus");
    expect(bus).toHaveClass("cs-bus-mod");
    expect(bus).toHaveStyle({ top: "40px", opacity: "0.5" });
  });
});
