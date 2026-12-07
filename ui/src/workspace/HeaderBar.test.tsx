import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HeaderBar, type HeaderBarProps } from "./HeaderBar";

function base(overrides: Partial<HeaderBarProps> = {}): HeaderBarProps {
  return {
    view: "mix",
    onView: vi.fn(),
    onNewSession: vi.fn(),
    onAddTrack: vi.fn(),
    onRemoveTrack: vi.fn(),
    onMuteSelected: vi.fn(),
    onSoloSelected: vi.fn(),
    ...overrides,
  };
}

function pick(menu: string, item: string) {
  fireEvent.click(screen.getByRole("button", { name: menu }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
}

describe("HeaderBar menus", () => {
  it("opens every menu and closes it on an outside pointer or Escape", () => {
    render(<HeaderBar {...base()} />);

    fireEvent.click(screen.getByRole("button", { name: "FILE" }));
    expect(screen.getByRole("menu", { name: "FILE" })).toBeInTheDocument();
    expect(screen.getByText("SESSION")).toBeInTheDocument();
    expect(screen.getByText("EXPORT")).toBeInTheDocument();
    expect(screen.getByText("AGENT")).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu", { name: "FILE" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "EDIT" })).toBeNull();
  });

  it("closes an open menu from its own button and switches menus", () => {
    render(<HeaderBar {...base()} />);

    const file = screen.getByRole("button", { name: "FILE" });
    fireEvent.click(file);
    expect(file).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(file);
    expect(file).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(file);
    fireEvent.click(screen.getByRole("button", { name: "TRACK" }));
    expect(screen.getByRole("menu", { name: "TRACK" })).toBeInTheDocument();
    expect(screen.queryByRole("menu", { name: "FILE" })).toBeNull();
  });

  it("opens a menu with ArrowDown and moves focus through its items", async () => {
    render(<HeaderBar {...base()} />);
    const track = screen.getByRole("button", { name: "TRACK" });

    fireEvent.keyDown(track, { key: "ArrowDown" });
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "Add Instrument Track" })).toHaveFocus(),
    );

    const menu = screen.getByRole("menu", { name: "TRACK" });
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: "Add Audio Track" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "End" });
    expect(screen.getByRole("menuitem", { name: "Solo Selected Track" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Home" });
    expect(screen.getByRole("menuitem", { name: "Add Instrument Track" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(screen.getByRole("menuitem", { name: "Solo Selected Track" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "x" });
    expect(screen.getByRole("menu", { name: "TRACK" })).toBeInTheDocument();
  });

  it("runs every wired FILE, EDIT and TRACK command", () => {
    const props = base({
      onOpenSession: vi.fn(),
      onSaveSession: vi.fn(),
      onSaveSessionAs: vi.fn(),
      onImportAudio: vi.fn(),
      onCollectMedia: vi.fn(),
      onMixdownWav: vi.fn(),
      onExportStems: vi.fn(),
      hasSelection: true,
      onSplitSelected: vi.fn(),
      onDuplicateSelected: vi.fn(),
      onDeleteSelected: vi.fn(),
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      undoDepth: 2,
      redoDepth: 1,
      onTranscribeSelected: vi.fn(),
      onAddMarker: vi.fn(),
      onNextMarker: vi.fn(),
      onPreviousMarker: vi.fn(),
      onDeleteMarker: vi.fn(),
      onReverseClip: vi.fn(),
      onNormalizeClip: vi.fn(),
      onLoadMasterPlugin: vi.fn(),
      onRemoveMasterPlugin: vi.fn(),
      canRemoveMasterPlugin: true,
      onCaptureMasterAb: vi.fn(),
      onRecallMasterAb: vi.fn(),
      canCaptureMasterAb: true,
      onScanPlugins: vi.fn(),
      mixologyPresets: ["WARM BUS", "LOUD MODERN"],
      onApplyMixology: vi.fn(),
      onSelectPrevious: vi.fn(),
      onSelectNext: vi.fn(),
    });
    render(<HeaderBar {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "FILE" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Reset Transport" }));
    expect(props.onNewSession).toHaveBeenCalledTimes(1);

    pick("FILE", "Open Session…");
    expect(props.onOpenSession).toHaveBeenCalledTimes(1);
    pick("FILE", "Save Session");
    expect(props.onSaveSession).toHaveBeenCalledTimes(1);
    pick("FILE", "Save Session As…");
    expect(props.onSaveSessionAs).toHaveBeenCalledTimes(1);
    pick("FILE", "Import Audio…");
    expect(props.onImportAudio).toHaveBeenCalledTimes(1);
    pick("FILE", "Collect Media…");
    expect(props.onCollectMedia).toHaveBeenCalledTimes(1);
    pick("FILE", "Mixdown WAV…");
    expect(props.onMixdownWav).toHaveBeenCalledTimes(1);
    pick("FILE", "Export Stems…");
    expect(props.onExportStems).toHaveBeenCalledTimes(1);

    pick("EDIT", "Split at Playhead");
    expect(props.onSplitSelected).toHaveBeenCalledTimes(1);
    pick("EDIT", "Duplicate Clip");
    expect(props.onDuplicateSelected).toHaveBeenCalledTimes(1);
    pick("EDIT", "Delete Clip");
    expect(props.onDeleteSelected).toHaveBeenCalledTimes(1);
    pick("EDIT", "Undo (2)");
    expect(props.onUndo).toHaveBeenCalledTimes(1);
    pick("EDIT", "Redo (1)");
    expect(props.onRedo).toHaveBeenCalledTimes(1);
    pick("EDIT", "Edit MIDI Clip");
    expect(props.onView).toHaveBeenCalledWith("piano");
    pick("EDIT", "Edit Automation Lanes");
    expect(props.onView).toHaveBeenCalledWith("automation");
    pick("EDIT", "Transcribe Clip to MIDI");
    expect(props.onTranscribeSelected).toHaveBeenCalledTimes(1);
    pick("EDIT", "Add Marker at Playhead");
    expect(props.onAddMarker).toHaveBeenCalledTimes(1);
    pick("EDIT", "Go to Next Marker");
    expect(props.onNextMarker).toHaveBeenCalledTimes(1);
    pick("EDIT", "Go to Previous Marker");
    expect(props.onPreviousMarker).toHaveBeenCalledTimes(1);
    pick("EDIT", "Delete Marker at Playhead");
    expect(props.onDeleteMarker).toHaveBeenCalledTimes(1);
    pick("EDIT", "Reverse Clip");
    expect(props.onReverseClip).toHaveBeenCalledTimes(1);
    pick("EDIT", "Normalize Clip");
    expect(props.onNormalizeClip).toHaveBeenCalledTimes(1);
    pick("EDIT", "Load Master Plugin…");
    expect(props.onLoadMasterPlugin).toHaveBeenCalledTimes(1);
    pick("EDIT", "Remove Master Plugin");
    expect(props.onRemoveMasterPlugin).toHaveBeenCalledTimes(1);
    pick("EDIT", "Capture Master A/B");
    expect(props.onCaptureMasterAb).toHaveBeenCalledTimes(1);
    pick("EDIT", "Recall Master A/B");
    expect(props.onRecallMasterAb).toHaveBeenCalledTimes(1);
    pick("EDIT", "Scan Plugins (VST3)");
    expect(props.onScanPlugins).toHaveBeenCalledTimes(1);
    pick("EDIT", "WARM BUS");
    expect(props.onApplyMixology).toHaveBeenCalledWith(0);
    pick("EDIT", "LOUD MODERN");
    expect(props.onApplyMixology).toHaveBeenCalledWith(1);

    pick("TRACK", "Add Instrument Track");
    pick("TRACK", "Add Audio Track");
    pick("TRACK", "Add Return Track");
    expect(props.onAddTrack).toHaveBeenCalledTimes(3);
    pick("TRACK", "Remove Last Track");
    expect(props.onRemoveTrack).toHaveBeenCalledTimes(1);
    pick("TRACK", "Select Previous Track");
    expect(props.onSelectPrevious).toHaveBeenCalledTimes(1);
    pick("TRACK", "Select Next Track");
    expect(props.onSelectNext).toHaveBeenCalledTimes(1);
    pick("TRACK", "Mute Selected Track");
    expect(props.onMuteSelected).toHaveBeenCalledTimes(1);
    pick("TRACK", "Solo Selected Track");
    expect(props.onSoloSelected).toHaveBeenCalledTimes(1);
  });

  it("keeps unwired entries honest and disabled", () => {
    render(<HeaderBar {...base()} />);

    fireEvent.click(screen.getByRole("button", { name: "FILE" }));
    expect(screen.getByRole("menuitem", { name: /^Open Session/ })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: /^Open Session/ })).toHaveAttribute(
      "title",
      "Not wired to the bridge yet",
    );
    expect(screen.getByRole("menuitem", { name: /Mixdown FLAC/ })).toHaveAttribute(
      "title",
      "Desktop app FILE → Export",
    );
    fireEvent.keyDown(window, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    expect(screen.getByRole("menuitem", { name: "Split at Playhead" })).toHaveAttribute(
      "title",
      "Select a clip first",
    );
    expect(screen.getByRole("menuitem", { name: "Transcribe Clip to MIDI" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: /^Undo/ })).toHaveAttribute(
      "title",
      "Not wired to the bridge yet",
    );
    expect(screen.getByRole("menuitem", { name: "Remove Master Plugin" })).toHaveAttribute(
      "title",
      "Not wired to the bridge yet",
    );
    expect(screen.queryByRole("menuitem", { name: /Load Master Plugin/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Capture Master A/B" })).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "TRACK" }));
    expect(screen.getByRole("menuitem", { name: "Select Previous Track" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "Select Next Track" })).toBeDisabled();
  });

  it("explains the track limits", () => {
    render(<HeaderBar {...base({ canAddTrack: false, canRemoveTrack: false })} />);
    fireEvent.click(screen.getByRole("button", { name: "TRACK" }));

    expect(screen.getByRole("menuitem", { name: "Add Instrument Track" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "Add Instrument Track" })).toHaveAttribute(
      "title",
      "Maximum 8 tracks",
    );
    expect(screen.getByRole("menuitem", { name: "Remove Last Track" })).toHaveAttribute(
      "title",
      "At least one track",
    );
  });

  it("disables undo and redo when the stacks are empty", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    render(<HeaderBar {...base({ onUndo, onRedo })} />);
    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));

    expect(screen.getByRole("menuitem", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "Undo" })).toHaveAttribute(
      "title",
      "Nothing to undo",
    );
    expect(screen.getByRole("menuitem", { name: "Redo" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "Redo" })).toHaveAttribute(
      "title",
      "Nothing to redo",
    );
  });
});

describe("HeaderBar master A/B", () => {
  it("captures and recalls the master snapshot from the EDIT menu", () => {
    const onCaptureMasterAb = vi.fn();
    const onRecallMasterAb = vi.fn();
    render(
      <HeaderBar {...base({ onCaptureMasterAb, onRecallMasterAb, canCaptureMasterAb: true })} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Capture Master A/B" }));
    expect(onCaptureMasterAb).toHaveBeenCalledTimes(1);

    // The menu closes after each action, like the native menus do.
    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Recall Master A/B" }));
    expect(onRecallMasterAb).toHaveBeenCalledTimes(1);
  });

  it("hides the entries when the host has no routes", () => {
    render(<HeaderBar {...base()} />);

    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    expect(screen.queryByRole("menuitem", { name: "Capture Master A/B" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Recall Master A/B" })).toBeNull();
  });

  it("disables capture until a master plugin is loaded", () => {
    render(<HeaderBar {...base({ onCaptureMasterAb: vi.fn(), canCaptureMasterAb: false })} />);

    fireEvent.click(screen.getByRole("button", { name: "EDIT" }));
    expect(screen.getByRole("menuitem", { name: "Capture Master A/B" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "Capture Master A/B" })).toHaveAttribute(
      "title",
      "No master plugin loaded",
    );
  });
});

describe("HeaderBar status reporting", () => {
  it("renders status when provided", () => {
    render(<HeaderBar {...base({ status: "EXPORT / no active tracks", statusIsError: true })} />);
    const statusEl = screen.getByRole("status");
    expect(statusEl).toHaveTextContent("EXPORT / no active tracks");
    expect(statusEl).toHaveAttribute("aria-invalid", "true");
  });

  it("does not render role status when no status is provided", () => {
    render(<HeaderBar {...base()} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("renders status without aria-invalid when status is not an error", () => {
    render(<HeaderBar {...base({ status: "SESSION / cancelled", statusIsError: false })} />);
    const statusEl = screen.getByRole("status");
    expect(statusEl).toHaveTextContent("SESSION / cancelled");
    expect(statusEl).not.toHaveAttribute("aria-invalid");
  });

  it("styles an error status differently from a normal one", () => {
    const { rerender } = render(
      <HeaderBar {...base({ status: "BOUNCE / failed", statusIsError: true })} />,
    );
    expect(screen.getByRole("status")).toHaveClass("is-error");
    expect(screen.getByRole("status")).toHaveAttribute("aria-invalid", "true");

    rerender(<HeaderBar {...base({ status: "READY" })} />);
    expect(screen.getByRole("status")).not.toHaveClass("is-error");
    expect(screen.getByRole("status")).not.toHaveAttribute("aria-invalid");
  });
});

describe("HeaderBar help dialogs", () => {
  it("opens, traps and closes each HELP dialog", () => {
    render(<HeaderBar {...base({ dspLoad: 0.42 })} />);

    pick("HELP", "About NCSound Music Hub");
    expect(screen.getByRole("dialog", { name: "About" })).toBeInTheDocument();
    expect(screen.getByText(/NCSound Music Hub \/ DAW/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    pick("HELP", "Preferences");
    const prefs = screen.getByRole("dialog", { name: "Preferences" });
    expect(within(prefs).getByText("42%")).toBeInTheDocument();
    expect(within(prefs).getByText("up to 8")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("dialog", { name: "Preferences" }));
    expect(screen.getByRole("dialog", { name: "Preferences" })).toBeInTheDocument();
    fireEvent.click(document.querySelector(".ws-dialog-backdrop") as HTMLElement);
    expect(screen.queryByRole("dialog")).toBeNull();

    pick("HELP", "Keyboard Shortcuts");
    const dialog = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText("Play / pause (Pro Tools transport)")).toBeInTheDocument();

    const close = screen.getByRole("button", { name: "Close" });
    close.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(close).toHaveFocus();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("reports the full session and a full track rack in preferences", () => {
    render(
      <HeaderBar
        {...base({
          view: "settings",
          canAddTrack: false,
          dspLoad: undefined,
        })}
      />,
    );

    pick("HELP", "Preferences");
    const prefs = screen.getByRole("dialog", { name: "Preferences" });
    expect(within(prefs).getByText("Settings")).toBeInTheDocument();
    expect(within(prefs).getByText("8 / 8 — full")).toBeInTheDocument();
    expect(within(prefs).getAllByText("—").length).toBeGreaterThan(0);
  });
});

describe("HeaderBar view tabs", () => {
  it("walks the view tabs with the roving keyboard model", () => {
    const onView = vi.fn();
    render(<HeaderBar {...base({ view: "mix", onView })} />);

    const mix = screen.getByRole("tab", { name: "Mix" });
    mix.focus();
    fireEvent.keyDown(mix, { key: "ArrowRight" });
    expect(onView).toHaveBeenLastCalledWith("inspector");
    expect(screen.getByRole("tab", { name: "Channel" })).toHaveFocus();

    fireEvent.keyDown(screen.getByRole("tab", { name: "Channel" }), { key: "End" });
    expect(onView).toHaveBeenLastCalledWith("settings");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Settings" }), { key: "Home" });
    expect(onView).toHaveBeenLastCalledWith("arrange");
    // The handler follows the controlled `view` prop, which stays on Mix here.
    fireEvent.keyDown(screen.getByRole("tab", { name: "Arrange" }), { key: "ArrowLeft" });
    expect(onView).toHaveBeenLastCalledWith("arrange");
    expect(screen.getByRole("tab", { name: "Arrange" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Arrange" }), { key: "ArrowRight" });
    expect(onView).toHaveBeenLastCalledWith("inspector");

    const calls = onView.mock.calls.length;
    fireEvent.keyDown(screen.getByRole("tab", { name: "Arrange" }), { key: "x" });
    expect(onView).toHaveBeenCalledTimes(calls);
  });

  it("titles each view tab with its descriptor", () => {
    render(<HeaderBar {...base()} />);
    expect(screen.getByRole("tab", { name: "Piano Roll" })).toHaveAttribute(
      "title",
      "Note editor for the selected clip",
    );
    expect(screen.getByRole("tab", { name: "Automation" })).toHaveAttribute(
      "title",
      "Volume and pan automation lanes",
    );
  });
});

describe("HeaderBar DSP load", () => {
  it("shows DSP load, FIT and the NEW button", () => {
    const onFit = vi.fn();
    const onNewSession = vi.fn();
    const { rerender } = render(<HeaderBar {...base({ dspLoad: 0.42, onFit, onNewSession })} />);

    expect(screen.getByText("42%")).toBeInTheDocument();
    expect(document.querySelectorAll(".ws-dsp-bars .is-on")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "FIT" }));
    expect(onFit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "NEW" }));
    expect(onNewSession).toHaveBeenCalledTimes(1);

    rerender(<HeaderBar {...base({ dspLoad: 5 })} />);
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(document.querySelectorAll(".ws-dsp-bars .is-on")).toHaveLength(10);

    rerender(<HeaderBar {...base({ dspLoad: -2 })} />);
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(document.querySelectorAll(".ws-dsp-bars .is-on")).toHaveLength(0);

    rerender(<HeaderBar {...base()} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "FIT" })).toBeNull();
  });
});
