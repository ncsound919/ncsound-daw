import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

function Boom({ error }: { error: unknown }) {
  throw error;
}

function Safe({ text = "recovered" }: { text?: string }) {
  return <span>{text}</span>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ErrorBoundary", () => {
  it("contains a render error and names the region", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary label="Sampler screen">
        <Boom error={new Error("voice blew up")} />
      </ErrorBoundary>,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Sampler screen hit an error and was stopped.");
    expect(alert).toHaveTextContent("voice blew up");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("reports the error once through onError instead of the console", () => {
    const onError = vi.fn();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary label="Mixer" onError={onError}>
        <Boom error={new Error("bad")} />
      </ErrorBoundary>,
    );

    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(onError.mock.calls[0][1]).toHaveProperty("componentStack");
    expect(consoleError).not.toHaveBeenCalledWith(
      expect.stringContaining("render failed"),
      expect.anything(),
      expect.anything(),
    );
  });

  it("logs through the console by default", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary label="Master screen">
        <Boom error={new Error("clipped")} />
      </ErrorBoundary>,
    );
    expect(consoleError).toHaveBeenCalledWith(
      "[Master screen] render failed:",
      expect.any(Error),
      expect.anything(),
    );
  });

  it("prints non-Error throws and empty messages", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = render(
      <ErrorBoundary label="A">
        <Boom error="plain text" />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("plain text");
    unmount();

    render(
      <ErrorBoundary label="B">
        <Boom error={new Error("")} />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Error");
  });

  it("falls back to an unknown-error message when the throw cannot be stringified", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const hostile = {
      toString() {
        throw new Error("no");
      },
    };
    render(
      <ErrorBoundary label="C">
        <Boom error={hostile} />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Unknown error");
  });

  it("clears itself when resetKeys change", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender } = render(
      <ErrorBoundary label="Panel" resetKeys={[0]}>
        <Boom error={new Error("first")} />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();

    rerender(
      <ErrorBoundary label="Panel" resetKeys={[1]}>
        <Safe />
      </ErrorBoundary>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("recovered")).toBeInTheDocument();
  });

  it("stays contained when the keys are unchanged", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const keys = [0];
    const { rerender } = render(
      <ErrorBoundary label="Panel" resetKeys={keys}>
        <Boom error={new Error("first")} />
      </ErrorBoundary>,
    );

    rerender(
      <ErrorBoundary label="Panel" resetKeys={keys}>
        <Safe />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("recovered")).toBeNull();
  });

  it("resets when resetKeys appear for the first time", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender } = render(
      <ErrorBoundary label="Panel">
        <Boom error={new Error("first")} />
      </ErrorBoundary>,
    );
    rerender(
      <ErrorBoundary label="Panel" resetKeys={[0]}>
        <Safe />
      </ErrorBoundary>,
    );
    expect(screen.getByText("recovered")).toBeInTheDocument();
  });

  it("tries the children again from the fallback button", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary label="Panel">
        <Boom error={new Error("always")} />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    // Still throwing, so the fallback returns rather than blanking the region.
    expect(screen.getByRole("alert")).toHaveTextContent("always");
  });
});
