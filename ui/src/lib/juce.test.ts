import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_NATIVE_TIMEOUT_MS,
  abortPendingNativeCalls,
  addBackendEventListener,
  getNativeFunction,
  isEmbedded,
  pendingNativeCallCount,
  registeredFunctions,
} from "./juce";

type JuceBackendLike = {
  listeners: Map<string, (data: unknown) => void>;
  addEventListener: (event: string, cb: (data: unknown) => void) => void;
  emitEvent: (event: string, data: unknown) => void;
  emitted: { event: string; data: unknown }[];
};

function fakeBackend(): JuceBackendLike {
  const listeners = new Map<string, (data: unknown) => void>();
  const emitted: { event: string; data: unknown }[] = [];
  return {
    listeners,
    emitted,
    addEventListener(event, cb) {
      listeners.set(event, cb);
    },
    emitEvent(event, data) {
      emitted.push({ event, data });
    },
  };
}

function install(backend: JuceBackendLike, initialisationData?: Record<string, unknown>) {
  window.__JUCE__ = {
    backend,
    initialisationData,
  } as unknown as NonNullable<Window["__JUCE__"]>;
}

function complete(backend: JuceBackendLike, promiseId: number, result: unknown) {
  backend.listeners.get("__juce__complete")?.({ promiseId, result });
}

beforeEach(() => {
  abortPendingNativeCalls();
  delete window.__JUCE__;
});

afterEach(() => {
  abortPendingNativeCalls();
  delete window.__JUCE__;
  vi.useRealTimers();
});

describe("isEmbedded", () => {
  it("is false outside JUCE and true once a backend exists", () => {
    expect(isEmbedded()).toBe(false);
    install(fakeBackend());
    expect(isEmbedded()).toBe(true);
  });
});

describe("getNativeFunction", () => {
  it("rejects calls made without a backend", async () => {
    const call = getNativeFunction("getState");
    await expect(call()).rejects.toThrow("Not running inside JUCE");
    expect(pendingNativeCallCount()).toBe(0);
  });

  it("posts an invoke event and resolves the matching completion", async () => {
    const backend = fakeBackend();
    install(backend);

    const promise = getNativeFunction("setBpm")(128, "extra");
    expect(backend.listeners.has("__juce__complete")).toBe(true);
    expect(backend.emitted).toHaveLength(1);
    expect(backend.emitted[0]).toEqual({
      event: "__juce__invoke",
      data: { name: "setBpm", params: [128, "extra"], resultId: 0 },
    });
    expect(pendingNativeCallCount()).toBe(1);

    const { resultId } = backend.emitted[0].data as { resultId: number };
    complete(backend, resultId, { bpm: 128 });
    await expect(promise).resolves.toEqual({ bpm: 128 });
    expect(pendingNativeCallCount()).toBe(0);
  });

  it("ignores completions that are not pending", async () => {
    const backend = fakeBackend();
    install(backend);
    const promise = getNativeFunction("getState")();
    expect(() => complete(backend, 999, {})).not.toThrow();
    expect(pendingNativeCallCount()).toBe(1);

    // Settle the real call so the case leaves nothing in flight.
    const { resultId } = backend.emitted[0].data as { resultId: number };
    complete(backend, resultId, "done");
    await expect(promise).resolves.toBe("done");
  });

  it("times out a call that never completes", async () => {
    vi.useFakeTimers();
    install(fakeBackend());
    const promise = getNativeFunction("getState", 25)();
    const expectation = expect(promise).rejects.toThrow(
      'Native call "getState" timed out after 25ms',
    );
    await vi.advanceTimersByTimeAsync(25);
    await expectation;
    expect(pendingNativeCallCount()).toBe(0);
  });

  it("uses the documented default deadline", () => {
    expect(DEFAULT_NATIVE_TIMEOUT_MS).toBe(180_000);
  });

  it("rejects when the backend throws while posting the invoke", async () => {
    const backend = fakeBackend();
    backend.emitEvent = () => {
      throw new Error("post failed");
    };
    install(backend);
    await expect(getNativeFunction("getState")()).rejects.toThrow("post failed");
    expect(pendingNativeCallCount()).toBe(0);
  });

  it("stringifies a non-Error thrown by the backend", async () => {
    const backend = fakeBackend();
    backend.emitEvent = () => {
      throw "bridge gone";
    };
    install(backend);
    await expect(getNativeFunction("getState")()).rejects.toThrow("bridge gone");
  });

  it("fails in-flight calls when the backend is replaced", async () => {
    vi.useFakeTimers();
    install(fakeBackend());
    const promise = getNativeFunction("getState", 60_000)();
    const expectation = expect(promise).rejects.toThrow("JUCE backend replaced");

    install(fakeBackend());
    await vi.advanceTimersByTimeAsync(50);
    await expectation;
    expect(pendingNativeCallCount()).toBe(0);
  });

  it("fails in-flight calls when the backend disconnects", async () => {
    vi.useFakeTimers();
    install(fakeBackend());
    const promise = getNativeFunction("getState", 60_000)();
    const expectation = expect(promise).rejects.toThrow("JUCE backend disconnected");

    delete window.__JUCE__;
    await vi.advanceTimersByTimeAsync(50);
    await expectation;
  });

  it("binds the completion listener again after a backend swap", async () => {
    const first = fakeBackend();
    install(first);
    const bound = getNativeFunction("getState");

    const second = fakeBackend();
    install(second);
    const promise = bound();
    expect(second.listeners.has("__juce__complete")).toBe(true);

    const { resultId } = second.emitted[0].data as { resultId: number };
    complete(second, resultId, "second");
    await expect(promise).resolves.toBe("second");
  });

  it("abortPendingNativeCalls rejects everything with the requested reason", async () => {
    const backend = fakeBackend();
    install(backend);
    const a = getNativeFunction("getState", 60_000)();
    const b = getNativeFunction("undo", 60_000)();
    const expectA = expect(a).rejects.toThrow("test reset");
    const expectB = expect(b).rejects.toThrow("test reset");

    abortPendingNativeCalls("test reset");
    await Promise.all([expectA, expectB]);
    expect(pendingNativeCallCount()).toBe(0);
  });
});

describe("addBackendEventListener", () => {
  it("delivers events while subscribed and stops after unsubscribe", () => {
    const backend = fakeBackend();
    install(backend);
    const callback = vi.fn();
    const off = addBackendEventListener("stateChanged", callback);

    backend.listeners.get("stateChanged")?.({ bpm: 90 });
    expect(callback).toHaveBeenCalledWith({ bpm: 90 });

    off();
    backend.listeners.get("stateChanged")?.({ bpm: 100 });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("attaches lazily when the backend appears after the subscription", () => {
    vi.useFakeTimers();
    const callback = vi.fn();
    const off = addBackendEventListener("transportChanged", callback);

    const backend = fakeBackend();
    install(backend);
    vi.advanceTimersByTime(100);
    expect(backend.listeners.has("transportChanged")).toBe(true);

    backend.listeners.get("transportChanged")?.({ playing: true });
    expect(callback).toHaveBeenCalledWith({ playing: true });
    off();
  });

  it("clears the pending attach timer on unsubscribe", () => {
    vi.useFakeTimers();
    const off = addBackendEventListener("stateChanged", vi.fn());
    expect(vi.getTimerCount()).toBe(1);
    off();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("can be unsubscribed before a late backend attaches", () => {
    vi.useFakeTimers();
    const callback = vi.fn();
    const off = addBackendEventListener("stateChanged", callback);
    off();

    const backend = fakeBackend();
    install(backend);
    vi.advanceTimersByTime(500);
    expect(backend.listeners.has("stateChanged")).toBe(false);
  });

  it("does not attach twice once a backend is bound", () => {
    install(fakeBackend());
    const onAdd = vi.spyOn(window.__JUCE__!.backend, "addEventListener");
    addBackendEventListener("stateChanged", vi.fn());
    addBackendEventListener("stateChanged", vi.fn());
    expect(onAdd).toHaveBeenCalledTimes(2);
  });
});

describe("registeredFunctions", () => {
  it("returns the injected function list, or an empty list", () => {
    expect(registeredFunctions()).toEqual([]);
    install(fakeBackend(), { __juce__functions: ["getState", "undo"] });
    expect(registeredFunctions()).toEqual(["getState", "undo"]);

    install(fakeBackend(), { __juce__functions: "not-an-array" });
    expect(registeredFunctions()).toEqual([]);
  });
});
