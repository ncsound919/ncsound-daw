import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  createMemoryStore,
  createStateStore,
  optionIndex,
  optionNorm,
  useBinder,
  type ParamStore,
} from "./store";

function makeStore(values: Record<string, number> = {}) {
  let revision = 0;
  const listeners = new Set<() => void>();
  const store: ParamStore = {
    get: (id) => values[id],
    set: (id, value) => {
      values[id] = value;
      revision += 1;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => revision,
  };
  return store;
}

describe("useBinder", () => {
  it("reads the fresh store value after a change", () => {
    const store = makeStore({ "track.0.gain": 0.5 });
    const { result } = renderHook(() => useBinder(store, { gain: "track.0.gain" }));

    expect(result.current("gain")?.value).toBe(0.5);

    act(() => store.set("track.0.gain", 0.8));

    expect(result.current("gain")?.value).toBe(0.8);
  });

  it("returns null for an unmapped key or an unknown parameter", () => {
    const store = makeStore();
    const { result } = renderHook(() => useBinder(store, { gain: "track.0.gain" }));

    expect(result.current("missing")).toBeNull();
    expect(result.current("gain")).toBeNull();
  });

  it("writes edits back through the same parameter id", () => {
    const store = makeStore({ "track.0.gain": 0.5 });
    const { result } = renderHook(() => useBinder(store, { gain: "track.0.gain" }));

    act(() => result.current("gain")?.onChange(0.25));

    expect(store.get("track.0.gain")).toBe(0.25);
  });

  it("forwards gestures to a store that supports them", () => {
    const gesture = vi.fn();
    const store = { ...makeStore({ gain: 0.5 }), gesture };
    const { result } = renderHook(() => useBinder(store, { gain: "gain" }));

    act(() => result.current("gain")?.onGesture("start"));
    act(() => result.current("gain")?.onGesture("end"));

    expect(gesture.mock.calls).toEqual([
      ["gain", "start"],
      ["gain", "end"],
    ]);
  });
});

describe("optionIndex / optionNorm", () => {
  it("maps normalised positions onto discrete options", () => {
    expect(optionIndex(0, 0)).toBe(0);
    expect(optionIndex(0.9, 1)).toBe(0);
    expect(optionIndex(0, 3)).toBe(0);
    expect(optionIndex(0.5, 3)).toBe(1);
    expect(optionIndex(1, 3)).toBe(2);
  });

  it("maps an index back onto a normalised position", () => {
    expect(optionNorm(0, 0)).toBe(0);
    expect(optionNorm(5, 1)).toBe(0);
    expect(optionNorm(0, 3)).toBe(0);
    expect(optionNorm(1, 3)).toBe(0.5);
    expect(optionNorm(2, 3)).toBe(1);
  });
});

describe("createMemoryStore", () => {
  it("stores normalised values and clamps writes", () => {
    const store = createMemoryStore({ gain: 0.5 });
    expect(store.get("gain")).toBe(0.5);
    expect(store.get("other")).toBeUndefined();

    store.set("gain", 2);
    expect(store.get("gain")).toBe(1);
    store.set("gain", -1);
    expect(store.get("gain")).toBe(0);
  });

  it("ignores writes to unknown ids without bumping the version", () => {
    const store = createMemoryStore({ gain: 0.5 });
    const before = store.version();
    store.set("nope", 0.9);
    expect(store.get("nope")).toBeUndefined();
    expect(store.version()).toBe(before);
  });

  it("notifies subscribers until they unsubscribe", () => {
    const store = createMemoryStore({ gain: 0.5 });
    const listener = vi.fn();
    const off = store.subscribe(listener);

    store.set("gain", 0.6);
    expect(listener).toHaveBeenCalledOnce();
    expect(store.version()).toBe(1);

    off();
    store.set("gain", 0.7);
    expect(listener).toHaveBeenCalledOnce();
  });

  it("logs gestures and actions and reports supported actions", () => {
    const store = createMemoryStore({ gain: 0.5 }, ["tap", "clear"]);
    store.gesture?.("gain", "start");
    store.gesture?.("gain", "end");
    store.action?.("tap");
    expect(store.log).toEqual(["start:gain", "end:gain", "action:tap"]);
    expect(store.hasAction?.("tap")).toBe(true);
    expect(store.hasAction?.("missing")).toBe(false);
  });
});

interface Source {
  values: Record<string, number>;
  actions?: string[];
}

describe("createStateStore", () => {
  function stateStore() {
    const write = vi.fn((id: string, value: number, source: Source) => {
      source.values[id] = value;
    });
    const gesture = vi.fn();
    const action = vi.fn();
    const store = createStateStore<Source>({
      read: (source, id) => source.values[id],
      write,
      gesture,
      actions: (source) => source.actions ?? [],
      action,
    });
    return { store, write, gesture, action };
  }

  it("is inert until it is pointed at a source", () => {
    const { store, write, gesture, action } = stateStore();
    expect(store.get("gain")).toBeUndefined();
    store.set("gain", 0.5);
    store.gesture("gain", "start");
    store.action("tap");
    expect(store.hasAction("tap")).toBe(false);
    expect(write).not.toHaveBeenCalled();
    expect(gesture).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
  });

  it("reads the current source and notifies on update", () => {
    const { store } = stateStore();
    const listener = vi.fn();
    store.subscribe(listener);

    store.update({ values: { gain: 0.4 } });
    expect(store.get("gain")).toBe(0.4);
    expect(store.version()).toBe(1);
    expect(listener).toHaveBeenCalledOnce();

    store.subscribe(() => {})();
    store.update({ values: { gain: 0.5 } });
    expect(store.version()).toBe(2);
  });

  it("writes through with the current source and shows the optimistic value", () => {
    const { store, write } = stateStore();
    const source: Source = { values: { gain: 0.2 } };
    store.update(source);

    store.set("gain", 0.9);
    expect(write).toHaveBeenCalledWith("gain", 0.9, source);
    expect(store.get("gain")).toBe(0.9);

    // The host echo replaces the optimistic value.
    store.update(source);
    expect(store.get("gain")).toBe(0.9);
  });

  it("keeps an open gesture's pending value across host pushes", () => {
    const { store, gesture } = stateStore();
    const source: Source = { values: { gain: 0.2 } };
    store.update(source);

    store.gesture("gain", "start");
    expect(gesture).toHaveBeenCalledWith("gain", "start", source);
    store.set("gain", 0.9);

    store.update({ values: { gain: 0.2 } });
    expect(store.get("gain")).toBe(0.9);

    store.gesture("gain", "end");
    expect(gesture).toHaveBeenLastCalledWith("gain", "end", expect.anything());
    store.update({ values: { gain: 0.2 } });
    expect(store.get("gain")).toBe(0.2);
  });

  it("drops a pending value when the host echoes after the gesture", () => {
    const { store } = stateStore();
    store.update({ values: { gain: 0.2 } });
    store.set("gain", 1);
    store.update({ values: { gain: 0.6 } });
    expect(store.get("gain")).toBe(0.6);
  });

  it("returns undefined when the source has no mapping", () => {
    const { store } = stateStore();
    store.update({ values: {} });
    expect(store.get("gain")).toBeUndefined();
  });

  it("exposes host actions and forwards one-shot actions", () => {
    const { store, action } = stateStore();
    const source: Source = { values: {}, actions: ["tap"] };
    store.update(source);

    expect(store.hasAction("tap")).toBe(true);
    expect(store.hasAction("clear")).toBe(false);
    store.action("tap");
    expect(action).toHaveBeenCalledWith("tap", source);
  });

  it("increments its version on writes as well as pushes", () => {
    const { store } = stateStore();
    store.update({ values: { gain: 0.2 } });
    const before = store.version();
    store.set("gain", 0.3);
    expect(store.version()).toBe(before + 1);
  });
});
