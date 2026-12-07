import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatusBar } from "./StatusBar";

afterEach(() => {
  vi.useRealTimers();
});

describe("StatusBar", () => {
  it("shows READY, the default shortcuts and the session counters", () => {
    render(<StatusBar activeTracks={8} trackCapacity={64} clipCount={12} pluginCount={3} />);
    expect(screen.getByRole("status")).toHaveTextContent("READY");
    expect(screen.getByText(/V SELECT \/ T TRIM/)).toBeInTheDocument();
    expect(screen.getByText(/8 OF 64 TRACKS/)).toHaveTextContent("12 CLIPS");
    expect(screen.getByText(/12 CLIPS/)).toHaveTextContent("3 PLUG-INS");
  });

  it("reports an over-capacity session, an alert message and custom hints", () => {
    const { container } = render(
      <StatusBar
        message="TRACK LIMIT REACHED"
        alert
        hints="CLICK A STRIP"
        activeTracks={70}
        trackCapacity={64}
        clipCount={0}
        pluginCount={0}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("TRACK LIMIT REACHED");
    expect(screen.getByText(/70\/64 TRACKS/)).toBeInTheDocument();
    expect(screen.getByText("CLICK A STRIP")).toBeInTheDocument();
    expect(container.querySelector(".ws-status-led")).toHaveClass("is-alert");
  });

  it("advances its clock every minute", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T09:05:00"));
    render(<StatusBar activeTracks={1} trackCapacity={64} clipCount={0} pluginCount={0} />);
    expect(screen.getByText(/09:05$/)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText(/09:06$/)).toBeInTheDocument();
  });
});
