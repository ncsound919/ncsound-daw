import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PluginInfo } from "../types";
import { Browser } from "./Browser";

function plugin(name: string, vendor = "Acme", path?: string): PluginInfo {
  return {
    id: `${vendor}.${name}`.toLowerCase(),
    name,
    vendor,
    category: "effect",
    format: "VST3",
    path: path ?? `C:/VST3/${name}.vst3`,
  };
}

function entry(overrides: Partial<PluginInfo> = {}): PluginInfo {
  return {
    id: "acme.delay",
    name: "Delay",
    vendor: "Acme",
    category: "effect",
    scanned: true,
    ...overrides,
  };
}

const PLUGINS: PluginInfo[] = [
  entry({ id: "b", name: "Beta Verb", vendor: "Zen", category: "effect", path: "/b.vst3" }),
  entry({ id: "a", name: "Alpha Synth", vendor: "Acme", category: "instrument" }),
  entry({ id: "c", name: "Beta Verb", vendor: "Other", category: "effect" }),
  entry({ id: "d", name: "Missing One", category: "effect", missing: true }),
];

describe("Browser", () => {
  it("sorts the catalogue by name instead of scan order", () => {
    render(<Browser plugins={[plugin("Zebra"), plugin("Alpha"), plugin("Mango")]} />);

    const rows = Array.from(document.querySelectorAll(".ws-browser-row-name")).map(
      (node) => node.textContent,
    );

    expect(rows).toEqual(["Alpha", "Mango", "Zebra"]);
  });

  it("marks a plug-in that exists in more than one copy", () => {
    render(
      <Browser
        plugins={[
          plugin("Vox", "Acme", "C:/a/Vox.vst3"),
          plugin("Vox", "Acme", "C:/b/Vox.vst3"),
          plugin("Solo"),
        ]}
      />,
    );

    const copies = Array.from(document.querySelectorAll(".ws-browser-row-tag"))
      .map((node) => node.textContent)
      .filter((text) => text?.startsWith("×"));

    expect(copies).toEqual(["×2", "×2"]);
  });

  it("shows bundle progress while scanning", () => {
    const { getByRole } = render(
      <Browser plugins={[]} scanning={true} progress={0.48} status="12/25" />,
    );
    expect(getByRole("progressbar")).toHaveAttribute("aria-valuenow", "48");
    expect(getByRole("status")).toHaveTextContent("12/25");
  });

  it("renders the target, sorted catalogue, copy counts and details", () => {
    render(<Browser plugins={PLUGINS} targetName="TRACK 2" targetSlot={3} />);

    const rows = screen.getAllByRole("button", { name: /Alpha Synth|Beta Verb|Missing One/ });
    expect(rows[0]).toHaveTextContent("Alpha Synth");
    expect(rows[1]).toHaveTextContent("Beta Verb");
    expect(rows[1]).toHaveTextContent("×2");
    expect(screen.getByText(/TARGET/)).toHaveTextContent("TRACK 2");
    expect(screen.getByText(/SLOT/)).toHaveTextContent("4");
    expect(screen.getByRole("heading", { name: "Alpha Synth" })).toBeInTheDocument();
    expect(screen.getByText("4 of 4 plug-ins")).toBeInTheDocument();
  });

  it("filters by category and by search text", () => {
    render(<Browser plugins={PLUGINS} />);

    fireEvent.click(screen.getByRole("button", { name: "Instruments" }));
    expect(screen.getByText("1 of 4 plug-ins")).toBeInTheDocument();
    expect(screen.queryByText("Beta Verb")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Effects" }));
    const search = screen.getByLabelText("Search plug-ins");
    fireEvent.change(search, { target: { value: "zen" } });
    expect(screen.getByText("1 of 4 plug-ins")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Beta Verb" })).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "no such thing" } });
    expect(screen.getByText("No plug-in matches that search.")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("4 of 4 plug-ins")).toBeInTheDocument();
  });

  it("treats an uncategorised plug-in as an effect", () => {
    render(<Browser plugins={[entry({ id: "u", name: "Unknown", category: undefined })]} />);
    expect(screen.getByText("FX")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Effects" }));
    expect(screen.getByText("1 of 1 plug-ins")).toBeInTheDocument();
    expect(screen.getByText("Effect")).toBeInTheDocument();
  });

  it("says the catalogue is empty rather than inventing plug-ins", () => {
    render(<Browser plugins={[]} />);
    expect(screen.getByText("No plug-ins indexed yet.")).toBeInTheDocument();
    expect(screen.getByText("Select a plug-in to see its details.")).toBeInTheDocument();
    expect(screen.getByText("0 of 0 plug-ins")).toBeInTheDocument();
  });

  it("shows scan progress, disables the scan button and reports status", () => {
    const onScan = vi.fn();
    render(
      <Browser
        plugins={PLUGINS}
        scanning
        progress={0.42}
        status="Scanning VST3 folders"
        onScan={onScan}
      />,
    );
    expect(screen.getByRole("progressbar")).toHaveTextContent("SCANNING 42%");
    expect(screen.getAllByText("Scanning VST3 folders").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Scanning" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Scanning" }));
    expect(onScan).not.toHaveBeenCalled();
  });

  it("rescans when idle and shows the footer status", () => {
    const onScan = vi.fn();
    render(<Browser plugins={PLUGINS} onScan={onScan} status="Indexed 4 plug-ins" />);
    fireEvent.click(screen.getByRole("button", { name: "Scan" }));
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Indexed 4 plug-ins");
  });

  it("loads from a double-click, Enter and the Load button", () => {
    const onLoad = vi.fn();
    render(<Browser plugins={PLUGINS} onLoad={onLoad} />);

    const first = screen.getByRole("button", { name: /Alpha Synth/ });
    fireEvent.doubleClick(first);
    expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ name: "Alpha Synth" }));

    fireEvent.keyDown(first, { key: "Enter" });
    expect(onLoad).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    expect(onLoad).toHaveBeenCalledTimes(3);
  });

  it("moves the selection with the arrow keys and wraps at the ends", () => {
    render(<Browser plugins={PLUGINS} />);
    const rows = screen.getAllByRole("button", { name: /Alpha Synth|Beta Verb|Missing One/ });

    fireEvent.keyDown(rows[0], { key: "ArrowDown" });
    expect(screen.getByRole("heading", { name: "Beta Verb" })).toBeInTheDocument();
    fireEvent.keyDown(rows[0], { key: "ArrowUp" });
    expect(screen.getByRole("heading", { name: "Alpha Synth" })).toBeInTheDocument();
  });

  it("disables Load without a handler and for a missing plug-in", () => {
    const { unmount } = render(<Browser plugins={PLUGINS} />);
    expect(screen.getByRole("button", { name: "Load" })).toBeDisabled();
    unmount();

    render(<Browser plugins={[PLUGINS[3]]} onLoad={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Missing" })).toBeDisabled();
  });

  it("resets the selection when the target changes", () => {
    const { rerender } = render(<Browser plugins={PLUGINS} targetName="TRACK 1" />);
    fireEvent.click(screen.getByTitle("/b.vst3"));
    expect(screen.getByRole("heading", { name: "Beta Verb" })).toBeInTheDocument();

    rerender(<Browser plugins={PLUGINS} targetName="TRACK 2" />);
    expect(screen.getByRole("heading", { name: "Alpha Synth" })).toBeInTheDocument();
  });
});
