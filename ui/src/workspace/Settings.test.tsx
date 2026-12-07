import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  SettingsPanel,
  accentHot,
  loadSettings,
  type UiSettings,
} from "./Settings";

const bridge = vi.hoisted(() => ({
  embedded: false,
  getAudioState: vi.fn(),
  applyAudioSettings: vi.fn(),
}));

vi.mock("../lib/bridge", () => ({ backend: bridge }));

vi.mock("../remote/RemoteHostPanel", () => ({
  RemoteHostPanel: ({ relayUrl }: { relayUrl: string }) => (
    <div data-testid="remote-stub">{relayUrl}</div>
  ),
  useRemoteHost: () => ({}),
}));

class MemoryStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

function installStorage(storage: Storage = new MemoryStorage() as unknown as Storage) {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  return storage;
}

const AUDIO_STATE = {
  deviceType: "Windows Audio",
  outputDevice: "Speakers",
  sampleRate: 48000,
  bufferSize: 128,
  outputChannels: 2,
  inputChannels: 2,
  open: true,
  currentRate: 48000,
  currentBuffer: 128,
  device: "Speakers",
  overruns: 2,
  blocks: 120,
  types: [
    { name: "Windows Audio", outputs: ["Speakers", "Headphones"] },
    { name: "ASIO", outputs: ["RME Babyface"] },
  ],
};

function settings(overrides: Partial<UiSettings> = {}): UiSettings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

function stubMediaDevices(list: unknown[] | Error) {
  const enumerateDevices = vi.fn(() =>
    list instanceof Error ? Promise.reject(list) : Promise.resolve(list),
  );
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { enumerateDevices },
  });
  return enumerateDevices;
}

beforeEach(() => {
  bridge.embedded = false;
  bridge.getAudioState.mockReset().mockResolvedValue(AUDIO_STATE);
  bridge.applyAudioSettings.mockReset();
  // Node 26 defines a global `localStorage` placeholder (undefined without
  // --localstorage-file), and this jsdom build does not replace it. Install a
  // real in-memory implementation so the settings persistence path runs.
  installStorage();
});

const INITIAL_PLATFORM = navigator.platform;

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(navigator, "platform", { configurable: true, value: INITIAL_PLATFORM });
  Reflect.deleteProperty(navigator, "requestMIDIAccess");
  Reflect.deleteProperty(navigator, "mediaDevices");
});

describe("SettingsPanel", () => {
  it("renders the remote card and every section", () => {
    render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);
    expect(screen.getByLabelText("Settings")).toBeInTheDocument();
    expect(screen.getByTestId("remote-stub")).toHaveTextContent(/^ws:\/\//);
    for (const heading of [
      "Mixer remote",
      "Accent",
      "Track tint (strips & heads)",
      "Clip colour",
      "Loop contrast",
      "Session (DAW)",
      "Audio interface",
      "MIDI controller",
      "Density",
    ]) {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
  });

  it("writes an accent choice to storage and reports it", () => {
    const onChange = vi.fn();
    render(<SettingsPanel settings={settings()} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Cyan accent" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ accent: "#4dd0e1" }));
    expect(JSON.parse(localStorage.getItem("ncsound-ui-settings") ?? "{}").accent).toBe("#4dd0e1");
  });

  it("updates every range and toggle", () => {
    const onChange = vi.fn();
    render(<SettingsPanel settings={settings()} onChange={onChange} />);

    const ranges = screen.getAllByRole("slider") as HTMLInputElement[];
    expect(ranges).toHaveLength(8);
    const values = [12, 70, 30, 140, 72, 1.5, 3.5, 2];
    ranges.forEach((range, index) => fireEvent.change(range, { target: { value: values[index] } }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ tintAmount: 12 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ clipBoldness: 70 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ loopStrength: 30 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ bpm: 140 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ trackHeight: 72 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ fadeBars: 1.5 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ clipGain: 3.5 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ masterGain: 2 }));

    for (const name of ["Snap ON", "Click OFF", "Loop ON", "Low latency OFF", "MIDI ON"]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ snap: false }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ metronome: true }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ loop: false }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ lowLatency: true }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ midiEnabled: false }));

    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ density: "compact" }));
    fireEvent.click(screen.getByRole("button", { name: "Comfortable" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ density: "comfortable" }));
  });

  it("keeps a saved device visible when the browser no longer lists it", async () => {
    stubMediaDevices([
      { kind: "audioinput", deviceId: "in1", label: "Microphone" },
      { kind: "videoinput", deviceId: "cam", label: "Camera" },
    ]);
    render(
      <SettingsPanel
        settings={settings({ audioIn: "gone", audioOut: "missing", midiIn: "OLD KEYS" })}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("option", { name: "Saved device (not listed)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "missing (saved)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /OLD KEYS \(saved/ })).toBeInTheDocument();
    expect(await screen.findByText("Names shown.")).toBeInTheDocument();
  });

  it("reports anonymous devices and enumeration failures", async () => {
    stubMediaDevices([{ kind: "audioinput", deviceId: "abcdef123456", label: "" }]);
    const { unmount } = render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);
    expect((await screen.findAllByText("audioinput abcdef")).length).toBeGreaterThan(0);
    expect(screen.getByText(/No names/)).toHaveTextContent(/grant microphone permission/);
    unmount();

    stubMediaDevices(new Error("blocked"));
    render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);
    expect(
      await screen.findByText("Device enumeration is not available in this WebView."),
    ).toBeInTheDocument();
  });

  it("lists native outputs and applies the chosen settings to the engine", async () => {
    bridge.embedded = true;
    bridge.applyAudioSettings.mockResolvedValue({
      ok: true,
      error: "",
      note: "",
      state: AUDIO_STATE,
    });
    const { rerender } = render(
      <SettingsPanel settings={settings({ driver: "wasapi" })} onChange={vi.fn()} />,
    );

    expect(await screen.findByRole("option", { name: "Headphones" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "128 samples · 2.7 ms" })).toBeInTheDocument();
    expect(screen.getByText(/Engine: open/)).toHaveTextContent(
      "Engine: open · Windows Audio · Speakers · 48000 Hz · 128 samples · 2 overrun(s)",
    );

    rerender(
      <SettingsPanel
        settings={settings({ driver: "wasapi", audioOut: "Speakers", lowLatency: true })}
        onChange={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Apply to engine" }));
    expect(
      await screen.findByText("Applied: Speakers · 48000 Hz · 128 samples"),
    ).toBeInTheDocument();
    expect(bridge.applyAudioSettings).toHaveBeenCalledWith("Windows Audio", "Speakers", 48000, 64);
  });

  it("reports a refused or failed apply", async () => {
    bridge.embedded = true;
    bridge.applyAudioSettings.mockResolvedValueOnce({
      ok: false,
      error: "Device busy",
      note: "",
      state: AUDIO_STATE,
    });
    render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);
    await screen.findByText(/Engine: open/);

    fireEvent.click(screen.getByRole("button", { name: "Apply to engine" }));
    expect(await screen.findByText("Device busy")).toBeInTheDocument();

    bridge.applyAudioSettings.mockRejectedValueOnce(new Error("Bridge offline"));
    fireEvent.click(screen.getByRole("button", { name: "Apply to engine" }));
    expect(await screen.findByText("Bridge offline")).toBeInTheDocument();
  });

  it("says native audio needs the desktop shell and refuses to apply", async () => {
    bridge.embedded = false;
    render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);
    expect(
      screen.getAllByText("Native audio is only available in the desktop app.").length,
    ).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Apply to engine" }));
    expect(
      screen.getAllByText("Native audio is only available in the desktop app.").length,
    ).toBeGreaterThan(0);
    expect(bridge.applyAudioSettings).not.toHaveBeenCalled();
  });

  it("refreshes devices and engine state on demand", async () => {
    bridge.embedded = true;
    const enumerateDevices = stubMediaDevices([]);
    render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);
    await screen.findByText(/Engine: open/);

    fireEvent.click(screen.getByRole("button", { name: "Refresh devices" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(enumerateDevices).toHaveBeenCalledTimes(2);
    expect(bridge.getAudioState).toHaveBeenCalled();
  });

  it("retries a closed device and reports an error only after the budget", async () => {
    vi.useFakeTimers();
    bridge.embedded = true;
    bridge.getAudioState.mockRejectedValue(new Error("No audio device"));
    render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(700 * 7);
    });
    expect(bridge.getAudioState).toHaveBeenCalledTimes(7);
    expect(screen.getByText("No audio device")).toBeInTheDocument();
  });

  it("keeps retrying a closed device and then stops", async () => {
    vi.useFakeTimers();
    bridge.embedded = true;
    bridge.getAudioState.mockResolvedValue({ ...AUDIO_STATE, open: false });
    render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(700 * 6);
    });
    expect(bridge.getAudioState).toHaveBeenCalledTimes(7);
    expect(screen.getByText(/Engine: closed/)).toBeInTheDocument();
  });

  it("lists MIDI controllers, disabled MIDI and permission failures", async () => {
    const requestMIDIAccess = vi.fn().mockResolvedValue({
      inputs: new Map([
        ["a", { name: "KeyStep", id: "a" }],
        ["b", { name: "", id: "b" }],
      ]),
    });
    Object.defineProperty(navigator, "requestMIDIAccess", {
      configurable: true,
      value: requestMIDIAccess,
    });
    const { rerender } = render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);
    expect(await screen.findByText("2 controller(s) found.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "KeyStep" })).toBeInTheDocument();

    rerender(<SettingsPanel settings={settings({ midiEnabled: false })} onChange={vi.fn()} />);
    expect(await screen.findByText("MIDI disabled.")).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "KeyStep" })).not.toBeInTheDocument();

    requestMIDIAccess.mockRejectedValue(new Error("denied"));
    rerender(<SettingsPanel settings={settings()} onChange={vi.fn()} />);
    expect(
      await screen.findByText(/Web MIDI needs permission|Web MIDI needs permission/),
    ).toBeInTheDocument();
  });

  it("reports an empty MIDI controller list", async () => {
    Object.defineProperty(navigator, "requestMIDIAccess", {
      configurable: true,
      value: vi.fn().mockResolvedValue({ inputs: new Map() }),
    });
    render(<SettingsPanel settings={settings()} onChange={vi.fn()} />);
    expect(await screen.findByText("No MIDI controllers found.")).toBeInTheDocument();
  });

  it("selects driver, device, rate, buffer and MIDI options", async () => {
    stubMediaDevices([
      { kind: "audioinput", deviceId: "mic", label: "Microphone" },
      { kind: "audiooutput", deviceId: "out", label: "Speakers" },
    ]);
    Object.defineProperty(navigator, "requestMIDIAccess", {
      configurable: true,
      value: vi.fn().mockResolvedValue({ inputs: new Map([["keys", { name: "keys" }]]) }),
    });
    const onChange = vi.fn();
    render(<SettingsPanel settings={settings()} onChange={onChange} />);
    expect((await screen.findAllByRole("option", { name: "Microphone" })).length).toBeGreaterThan(
      0,
    );
    expect((await screen.findAllByRole("option", { name: "keys" })).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("Audio driver"), { target: { value: "asio" } });
    fireEvent.change(screen.getByLabelText("Audio input"), { target: { value: "mic" } });
    fireEvent.change(screen.getByLabelText("Audio output"), { target: { value: "out" } });
    fireEvent.change(screen.getByLabelText("Sample rate"), { target: { value: "96000" } });
    fireEvent.change(screen.getByLabelText("Buffer size"), { target: { value: "512" } });
    fireEvent.change(screen.getByLabelText("MIDI controller"), { target: { value: "keys" } });

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ driver: "asio" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ audioIn: "mic" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ audioOut: "out" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ sampleRate: 96000 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ bufferSize: 512 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ midiIn: "keys" }));
  });

  it("prefers ASIO on Windows and reports a failed device refresh", async () => {
    Object.defineProperty(navigator, "platform", { configurable: true, value: "Win32" });
    bridge.embedded = true;
    bridge.getAudioState.mockResolvedValueOnce(AUDIO_STATE);
    render(<SettingsPanel settings={settings({ driver: "asio" })} onChange={vi.fn()} />);
    await screen.findByText(/Engine: open/);
    expect(screen.getByText(/ASIO is preferred/)).toBeInTheDocument();

    bridge.applyAudioSettings.mockResolvedValueOnce({
      ok: true,
      error: "",
      note: "",
      state: AUDIO_STATE,
    });
    bridge.getAudioState.mockRejectedValueOnce(new Error("refresh failed"));
    fireEvent.click(screen.getByRole("button", { name: "Apply to engine" }));
    expect(await screen.findByText("refresh failed")).toBeInTheDocument();
  });

  it("uses a host note, a clean device state and listed saved devices", async () => {
    stubMediaDevices([
      { kind: "audioinput", deviceId: "in1", label: "Microphone" },
      { kind: "audiooutput", deviceId: "out1", label: "Speakers" },
    ]);
    Object.defineProperty(navigator, "requestMIDIAccess", {
      configurable: true,
      value: vi.fn().mockResolvedValue({
        inputs: new Map([["midi-id", { name: null, id: "midi-id" }]]),
      }),
    });
    bridge.embedded = true;
    bridge.getAudioState.mockResolvedValue({ ...AUDIO_STATE, overruns: 0 });
    bridge.applyAudioSettings.mockResolvedValue({
      ok: true,
      error: "",
      note: "Restart the engine to open ASIO",
      state: { ...AUDIO_STATE, overruns: 0 },
    });

    render(
      <SettingsPanel
        settings={settings({ audioIn: "in1", midiIn: "midi-id" })}
        onChange={vi.fn()}
      />,
    );
    expect(await screen.findByText(/Engine: open/)).not.toHaveTextContent("overrun");
    expect(await screen.findByRole("option", { name: "midi-id" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Saved device (not listed)" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Apply to engine" }));
    expect(await screen.findByText("Restart the engine to open ASIO")).toBeInTheDocument();
  });

  it("describes ASIO honestly per platform", () => {
    const { rerender } = render(
      <SettingsPanel settings={settings({ driver: "asio" })} onChange={vi.fn()} />,
    );
    expect(screen.getByText(/ASIO is Windows-only/)).toBeInTheDocument();

    rerender(<SettingsPanel settings={settings({ driver: "default" })} onChange={vi.fn()} />);
    expect(screen.getByText(/ASIO available on Windows in the desktop app/)).toBeInTheDocument();
  });

  it("survives an unavailable localStorage", () => {
    const broken = new MemoryStorage();
    broken.setItem = () => {
      throw new Error("quota");
    };
    installStorage(broken as unknown as Storage);
    const onChange = vi.fn();
    render(<SettingsPanel settings={settings()} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Rose accent" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ accent: "#e0567a" }));
  });
});

describe("settings helpers", () => {
  it("loads defaults, merges saved values and survives corrupt JSON", () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);

    localStorage.setItem("ncsound-ui-settings", JSON.stringify({ accent: "#123456" }));
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, accent: "#123456" });

    localStorage.setItem("ncsound-ui-settings", "{not json");
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("brightens only the stock amber accent", () => {
    expect(accentHot("#ff8a00")).toBe("#ffc98a");
    expect(accentHot("#4dd0e1")).toBe("#4dd0e1");
  });
});
