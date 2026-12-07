import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MidiNote } from "../types";
import { PianoRoll } from "./PianoRoll";
import { mockLayout } from "../test/panel";

const pointer = (type: string, clientX: number, clientY: number, extra: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, ...extra });

const NOTE: MidiNote = { startBeat: 2, lengthBeats: 1, pitch: 60, velocity: 100 };

function setup(initialNotes: MidiNote[] = []) {
  const onEdited = vi.fn();
  const onTranscribe = vi.fn();
  const view = render(
    <PianoRoll
      clipName="LEAD"
      lengthBeats={16}
      initialNotes={initialNotes}
      onEdited={onEdited}
      onTranscribe={onTranscribe}
    />,
  );
  return { ...view, onEdited, onTranscribe };
}

const grid = () => screen.getByTitle("Click to add a note");
const notes = () => document.querySelectorAll(".pr-note");
const velocity = () => document.querySelectorAll(".pr-velocity-bar");

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(mockLayout());
  (HTMLElement.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture =
    vi.fn();
  (
    HTMLElement.prototype as unknown as { releasePointerCapture: () => void }
  ).releasePointerCapture = vi.fn();
});

describe("PianoRoll coverage", () => {
  it("draws a note, refuses a duplicate and reports one commit", () => {
    const { onEdited } = setup();

    fireEvent(grid(), pointer("pointerdown", 352, 0));
    expect(notes()).toHaveLength(1);
    expect(onEdited).toHaveBeenCalledTimes(1);
    expect(onEdited).toHaveBeenCalledWith([
      { startBeat: 8, lengthBeats: 0.25, pitch: 84, velocity: 100 },
    ]);

    fireEvent(grid(), pointer("pointerdown", 352, 0));
    expect(notes()).toHaveLength(1);
    expect(onEdited).toHaveBeenCalledTimes(1);
  });

  it("paints a run of notes and commits the stroke on pointer up", () => {
    const { onEdited } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Paint tool" }));

    fireEvent(grid(), pointer("pointerdown", 0, 0));
    fireEvent(grid(), pointer("pointermove", 44, 0));
    expect(onEdited).not.toHaveBeenCalled();
    fireEvent(grid(), pointer("pointerup", 44, 0));

    expect(onEdited).toHaveBeenCalledTimes(1);
    expect(onEdited.mock.calls[0][0]).toHaveLength(2);
    expect(notes()).toHaveLength(2);
  });

  it("flushes a paint stroke when the pointer leaves the grid", () => {
    const { onEdited } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Paint tool" }));

    fireEvent(grid(), pointer("pointerdown", 0, 0));
    fireEvent(grid(), pointer("pointermove", 44, 18));
    fireEvent.pointerLeave(grid());

    expect(onEdited).toHaveBeenCalledTimes(1);
    expect(onEdited.mock.calls[0][0]).toHaveLength(2);
  });

  it("erases by click and by drag, committing once", () => {
    const { onEdited } = setup([
      { startBeat: 0, lengthBeats: 0.25, pitch: 84, velocity: 100 },
      { startBeat: 1, lengthBeats: 0.25, pitch: 84, velocity: 100 },
      { startBeat: 8, lengthBeats: 0.25, pitch: 60, velocity: 100 },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Erase tool" }));

    fireEvent(grid(), pointer("pointerdown", 0, 0));
    fireEvent(grid(), pointer("pointermove", 44, 0));
    expect(onEdited).not.toHaveBeenCalled();
    fireEvent(grid(), pointer("pointerup", 44, 0));

    expect(onEdited).toHaveBeenCalledTimes(1);
    expect(onEdited.mock.calls[0][0]).toHaveLength(1);
    expect(notes()).toHaveLength(1);
  });

  it("does nothing when erase misses every note", () => {
    const { onEdited } = setup([NOTE]);
    fireEvent.click(screen.getByRole("button", { name: "Erase tool" }));
    fireEvent(grid(), pointer("pointerdown", 700, 800));
    fireEvent(grid(), pointer("pointerup", 700, 800));
    expect(onEdited).not.toHaveBeenCalled();
  });

  it("moves a note by dragging it", () => {
    const { onEdited } = setup([NOTE]);
    const note = notes()[0] as HTMLElement;

    fireEvent(note, pointer("pointerdown", 100, 440));
    fireEvent(grid(), pointer("pointermove", 144, 422));
    expect(onEdited).not.toHaveBeenCalled();
    fireEvent(grid(), pointer("pointerup", 144, 422));

    expect(onEdited).toHaveBeenCalledTimes(1);
    expect(onEdited).toHaveBeenCalledWith([
      { startBeat: 3, lengthBeats: 1, pitch: 61, velocity: 100 },
    ]);
  });

  it("resizes a note from its right edge", () => {
    const { onEdited } = setup([NOTE]);
    const note = notes()[0] as HTMLElement;

    fireEvent(note, pointer("pointerdown", 800, 440));
    fireEvent(grid(), pointer("pointermove", 844, 440));
    fireEvent(grid(), pointer("pointerup", 844, 440));

    expect(onEdited.mock.calls[0][0][0].lengthBeats).toBe(2);
  });

  it("clamps a move to the clip and the pitch range", () => {
    const { onEdited } = setup([NOTE]);
    const note = notes()[0] as HTMLElement;

    fireEvent(note, pointer("pointerdown", 100, 440));
    fireEvent(grid(), pointer("pointermove", -4000, -4000));
    fireEvent(grid(), pointer("pointerup", -4000, -4000));

    expect(onEdited.mock.calls[0][0][0]).toEqual({
      startBeat: 0,
      lengthBeats: 1,
      pitch: 84,
      velocity: 100,
    });
  });

  it("ignores a drag that never started", () => {
    const { onEdited } = setup([NOTE]);
    fireEvent(grid(), pointer("pointermove", 200, 200));
    fireEvent(grid(), pointer("pointerup", 200, 200));
    expect(onEdited).not.toHaveBeenCalled();
  });

  it("adjusts velocity by dragging and by keyboard", () => {
    const { onEdited } = setup([NOTE]);
    const bar = velocity()[0] as HTMLElement;

    fireEvent(bar, pointer("pointerdown", 100, 100));
    fireEvent(grid(), pointer("pointermove", 100, 80));
    fireEvent(grid(), pointer("pointerup", 100, 80));
    expect(onEdited.mock.calls.at(-1)?.[0][0].velocity).toBe(127);

    fireEvent.keyDown(velocity()[0] as HTMLElement, { key: "ArrowDown" });
    expect(onEdited.mock.calls.at(-1)?.[0][0].velocity).toBe(122);
    fireEvent.keyDown(velocity()[0] as HTMLElement, { key: "ArrowDown", shiftKey: true });
    expect(onEdited.mock.calls.at(-1)?.[0][0].velocity).toBe(121);
    fireEvent.keyDown(velocity()[0] as HTMLElement, { key: "ArrowUp", shiftKey: true });
    expect(onEdited.mock.calls.at(-1)?.[0][0].velocity).toBe(122);
    fireEvent.keyDown(velocity()[0] as HTMLElement, { key: "ArrowRight" });
    expect(onEdited.mock.calls.at(-1)?.[0][0].velocity).toBe(127);
    fireEvent.keyDown(velocity()[0] as HTMLElement, { key: "ArrowLeft" });
    expect(onEdited.mock.calls.at(-1)?.[0][0].velocity).toBe(122);
    fireEvent.keyDown(velocity()[0] as HTMLElement, { key: "Home" });
    expect(onEdited.mock.calls.at(-1)?.[0][0].velocity).toBe(100);
    fireEvent.keyDown(velocity()[0] as HTMLElement, { key: "End" });
    expect(onEdited.mock.calls.at(-1)?.[0][0].velocity).toBe(127);

    const calls = onEdited.mock.calls.length;
    fireEvent.keyDown(velocity()[0] as HTMLElement, { key: "x" });
    expect(onEdited).toHaveBeenCalledTimes(calls);
  });

  it("selects, deselects and deletes notes from the keyboard", () => {
    const { onEdited } = setup([NOTE, { ...NOTE, startBeat: 5 }]);
    const first = notes()[0] as HTMLElement;

    fireEvent.keyDown(first, { key: "Enter" });
    expect(first).toHaveAttribute("aria-pressed", "true");
    const deleteButton = screen.getByRole("button", { name: "Delete" });
    expect(deleteButton).not.toBeDisabled();

    fireEvent.keyDown(first, { key: " " });
    expect(first).toHaveAttribute("aria-pressed", "true");

    fireEvent.keyDown(screen.getByRole("application", { name: "Piano roll for LEAD" }), {
      key: "Escape",
    });
    expect(notes()).toHaveLength(2);

    fireEvent.keyDown(first, { key: "Delete" });
    expect(onEdited).toHaveBeenCalled();
    expect(notes()).toHaveLength(1);
  });

  it("deletes the selected note with Delete on the editor", () => {
    const { onEdited } = setup([NOTE]);
    fireEvent.keyDown(notes()[0] as HTMLElement, { key: "Enter" });

    fireEvent.keyDown(screen.getByRole("application", { name: "Piano roll for LEAD" }), {
      key: "Delete",
    });
    expect(notes()).toHaveLength(0);
    expect(onEdited).toHaveBeenCalledTimes(1);
  });

  it("deletes the selected note with Backspace on the editor", () => {
    const { onEdited } = setup([NOTE]);
    fireEvent.keyDown(notes()[0] as HTMLElement, { key: "Enter" });

    fireEvent.keyDown(screen.getByRole("application", { name: "Piano roll for LEAD" }), {
      key: "Backspace",
    });
    expect(notes()).toHaveLength(0);
    expect(onEdited).toHaveBeenCalledTimes(1);
  });

  it("removes a note with right-click and alt-click without deleting two", () => {
    setup([NOTE, { ...NOTE, startBeat: 5 }]);

    fireEvent.contextMenu(notes()[0] as HTMLElement);
    expect(notes()).toHaveLength(1);

    fireEvent(notes()[0] as HTMLElement, pointer("pointerdown", 100, 440, { altKey: true }));
    expect(notes()).toHaveLength(0);
  });

  it("quantises starts and lengths to the snap", () => {
    const { onEdited } = setup([{ startBeat: 0.3, lengthBeats: 0.6, pitch: 60, velocity: 100 }]);
    fireEvent.click(screen.getByTitle("Round starts and lengths to the snap"));
    expect(onEdited).toHaveBeenCalledWith([
      { startBeat: 0.25, lengthBeats: 0.5, pitch: 60, velocity: 100 },
    ]);
  });

  it("transposes the selection, or every note when nothing is selected", () => {
    const { onEdited } = setup([NOTE, { ...NOTE, startBeat: 5, pitch: 64 }]);

    fireEvent.click(screen.getByTitle("Transpose up one octave"));
    expect(onEdited.mock.calls.at(-1)?.[0].map((note: MidiNote) => note.pitch)).toEqual([72, 76]);

    fireEvent(notes()[1] as HTMLElement, pointer("pointerdown", 100, 440));
    fireEvent(grid(), pointer("pointerup", 100, 440));
    fireEvent.click(screen.getByTitle("Transpose down one octave"));
    expect(onEdited.mock.calls.at(-1)?.[0].map((note: MidiNote) => note.pitch)).toEqual([72, 64]);
  });

  it("clamps octave transposition at the grid's pitch range", () => {
    const { onEdited } = setup([
      { startBeat: 0, lengthBeats: 1, pitch: 36, velocity: 100 },
      { startBeat: 4, lengthBeats: 1, pitch: 84, velocity: 100 },
    ]);
    fireEvent.click(screen.getByTitle("Transpose down one octave"));
    expect(onEdited.mock.calls.at(-1)?.[0].map((note: MidiNote) => note.pitch)).toEqual([36, 72]);
    fireEvent.click(screen.getByTitle("Transpose up one octave"));
    expect(onEdited.mock.calls.at(-1)?.[0].map((note: MidiNote) => note.pitch)).toEqual([48, 84]);
  });

  it("changes the snap and draws on the new division", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Note snap"), { target: { value: "1" } });

    fireEvent(grid(), pointer("pointerdown", 60, 0));
    expect(notes()[0]).toHaveAttribute("aria-label", "Note C6 at beat 1");
  });

  it("locks drawn notes into the selected key and scale", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Scale"), { target: { value: "major" } });
    fireEvent.click(screen.getByRole("button", { name: "LOCK" }));
    expect(screen.getByRole("button", { name: "LOCK" })).toHaveAttribute("aria-pressed", "true");

    // Row for pitch 61 is out of C major; the lock folds it to B/C.
    fireEvent(grid(), pointer("pointerdown", 352, 414));
    expect(notes()[0]).toHaveAttribute("aria-label", "Note C4 at beat 8");
  });

  it("honours the scale root when folding notes", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Scale"), { target: { value: "major" } });
    fireEvent.change(screen.getByLabelText("Scale root"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "LOCK" }));

    // D# is out of D major; the lock folds it down to D.
    fireEvent(grid(), pointer("pointerdown", 0, 378));
    expect(notes()[0]).toHaveAttribute("aria-label", "Note D4 at beat 0");
  });

  it("zooms with the buttons and the ctrl-wheel, and clamps the range", () => {
    setup();
    const readout = () => document.querySelector(".ws-lcd-mini")?.textContent;
    expect(readout()).toBe("44 PX/BEAT");

    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(readout()).toBe("35 PX/BEAT");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(readout()).toBe("44 PX/BEAT");

    fireEvent.wheel(grid(), { deltaY: -100, ctrlKey: true });
    expect(readout()).toBe("53 PX/BEAT");
    fireEvent.wheel(grid(), { deltaY: 100, ctrlKey: true });
    expect(readout()).toBe("44 PX/BEAT");

    fireEvent.wheel(grid(), { deltaY: 100 });
    expect(readout()).toBe("44 PX/BEAT");

    for (let i = 0; i < 30; i += 1) fireEvent.wheel(grid(), { deltaY: 100, metaKey: true });
    expect(readout()).toBe("14 PX/BEAT");
    for (let i = 0; i < 30; i += 1) fireEvent.wheel(grid(), { deltaY: -100, altKey: true });
    expect(readout()).toBe("180 PX/BEAT");
  });

  it("offers the voice-to-MIDI route and the persistence hint", () => {
    const { onTranscribe, rerender } = setup();
    fireEvent.click(screen.getByRole("button", { name: "VOICE→MIDI" }));
    expect(onTranscribe).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/CLIP DRAFT/)).toBeInTheDocument();

    rerender(
      <PianoRoll clipName="LEAD" lengthBeats={16} initialNotes={[]} persisted onEdited={vi.fn()} />,
    );
    expect(screen.getByText(/SAVED WITH THE SESSION/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "VOICE→MIDI" })).toBeNull();
  });

  it("shows the erase empty state and the bar count", () => {
    setup();
    expect(screen.getByText(/4 BARS · 0 NOTES/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Erase tool" }));
    expect(screen.getByText("NO NOTES · CLICK TO PAINT AWAY")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Draw tool" }));
    expect(screen.getByText("NO NOTES · CLICK TO ADD")).toBeInTheDocument();
  });

  it("resyncs when the host replaces the clip notes", () => {
    const { rerender } = setup([NOTE]);
    expect(notes()).toHaveLength(1);
    rerender(
      <PianoRoll
        clipName="LEAD"
        lengthBeats={16}
        initialNotes={[
          { ...NOTE, startBeat: 9 },
          { ...NOTE, startBeat: 10 },
        ]}
        onEdited={vi.fn()}
      />,
    );
    expect(notes()).toHaveLength(2);
  });

  it("treats a pointer event without coordinates as the grid origin", () => {
    setup();
    fireEvent(grid(), new Event("pointerdown", { bubbles: true, cancelable: true }));
    expect(notes()).toHaveLength(1);
    expect(notes()[0]).toHaveAttribute("aria-label", "Note C6 at beat 0");
  });

  it("right-click on a note is not a delete when the browser owns the menu", () => {
    setup([NOTE]);
    const note = notes()[0] as HTMLElement;
    fireEvent(note, pointer("pointerdown", 100, 440, { button: 2 }));
    expect(notes()).toHaveLength(1);
  });

  it("sizes a note to the clip end", () => {
    setup();
    fireEvent(grid(), pointer("pointerdown", 44 * 15.75, 0));
    expect(notes()[0]).toHaveAttribute("aria-label", "Note C6 at beat 15.75");
  });
});
