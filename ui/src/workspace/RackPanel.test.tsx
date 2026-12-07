import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChannelParams, MasterParams } from "../types";
import { ChannelRackPanel, MasterRackPanel } from "./RackPanel";

const EMPTY_CHANNEL: ChannelParams = {
  stripOn: true,
  vocal: false,
  inputTrim: 0,
  phase: false,
  eqDynAttack: 10,
  eqDynRelease: 120,
  openMicOn: false,
  openMicUserSet: false,
  openMicDrive: 0,
  openMicMix: 0,
  openMicTrim: 0,
  eqOn: true,
  hpfOn: true,
  hpfFreq: 80,
  hpfSlope: 1 / 3,
  lpfOn: true,
  lpfFreq: 18000,
  lpfSlope: 1 / 3,
  lowFreq: 100,
  lowGain: 0,
  lowQ: 0.7,
  lmfFreq: 500,
  lmfGain: 0,
  lmfQ: 0.9,
  hmfFreq: 3000,
  hmfGain: 0,
  hmfQ: 0.8,
  highFreq: 10000,
  highGain: 0,
  highQ: 0.7,
  compOn: true,
  compType: 2,
  compThresh: -20,
  compRatio: 4,
  compAttack: 10,
  compRelease: 120,
  compKnee: 6,
  compMakeup: 0,
  compMix: 0.5,
  compDrive: 0,
  compOutput: 0,
  compColor: 0.25,
  compFeedback: 0.1,
  compLookahead: 2,
  compHold: 20,
  compRange: 20,
  compAmount: 0.4,
  compAutoRelease: true,
  compAutoGain: true,
  scHpf: 100,
  scEqFreq: 1000,
  scEqGain: 2,
  scEqQ: 1,
  satOn: true,
  satMode: 1,
  satDrive: 10,
  satMix: 0.5,
  satBias: 0,
  satTone: 0,
  satToneBass: 0,
  satToneMid: 0,
  satToneTreble: 0,
  satTonePresence: 0,
  satDynamics: 0,
  satFeedback: 0.1,
  satOversample: false,
  satOutput: 0,
  width: 1,
  mono: false,
  outputDb: 0,
};

// Canonical four bands the rack exposes, plus the eight master keys.
for (let n = 1; n <= 4; n += 1) {
  Object.assign(EMPTY_CHANNEL, {
    [`band${n}On`]: true,
    [`band${n}Type`]: (n % 8) / 7,
    [`band${n}Freq`]: 100 * n,
    [`band${n}Gain`]: 1,
    [`band${n}Q`]: 1,
    [`band${n}Slope`]: 1 / 3,
    [`band${n}Dyn`]: 0,
    [`band${n}DynThresh`]: -20,
    [`band${n}DynRange`]: 4,
  });
}

const MASTER: MasterParams = {
  eqOn: true,
  hpfOn: true,
  hpfFreq: 30,
  hpfSlope: 1 / 3,
  lpfOn: true,
  lpfFreq: 19000,
  lpfSlope: 1 / 3,
  lowFreq: 100,
  lowGain: 0,
  midFreq: 1000,
  midGain: 0,
  highFreq: 8000,
  highGain: 0,
  deqOn: true,
  satOn: true,
  satMode: 1,
  satDrive: 6,
  satMix: 0.3,
  satTone: 0,
  satToneBass: 0,
  satToneMid: 0,
  satToneTreble: 0,
  satTonePresence: 0,
  satDynamics: 0,
  satFeedback: 0.1,
  satFeedbackHz: 500,
  satOversample: false,
  satOutput: 0,
  dynOn: true,
  dynType: 1,
  dynBands: 2,
  dynX1: 120,
  dynX2: 900,
  dynX3: 5000,
  dynKnee: 6,
  dynDetect: true,
  dynMix: 0.5,
  excOn: true,
  excBands: 2,
  excX1: 120,
  excX2: 900,
  excX3: 5000,
  imgOn: true,
  imgBands: 2,
  imgX1: 120,
  imgX2: 900,
  imgX3: 5000,
  imgMono: 0,
  width: 1,
  maxOn: true,
  maxThresh: -6,
  ceiling: -1,
  maxRelease: 100,
  maxMode: 1,
  maxOversample: 2,
  maxTransient: 0.2,
  maxLink: 0.5,
  automixOn: false,
  targetLufs: -14,
  automixProfile: 0,
  compare: false,
  trimDb: 0,
};

for (let n = 1; n <= 8; n += 1) {
  Object.assign(MASTER, {
    [`band${n}On`]: true,
    [`band${n}Type`]: 0,
    [`band${n}Freq`]: 100 * n,
    [`band${n}Gain`]: 0,
    [`band${n}Q`]: 1,
    [`band${n}Slope`]: 0,
    [`band${n}Ch`]: 1,
  });
}
for (let n = 1; n <= 4; n += 1) {
  Object.assign(MASTER, {
    [`deq${n}On`]: true,
    [`deq${n}Type`]: 0,
    [`deq${n}Freq`]: 100 * n,
    [`deq${n}Q`]: 1,
    [`deq${n}Thresh`]: -20,
    [`deq${n}Range`]: 4,
    [`deq${n}Atk`]: 10,
    [`deq${n}Rel`]: 120,
    [`deq${n}Ch`]: 1,
    [`dyn${n}On`]: true,
    [`dyn${n}Thresh`]: -20,
    [`dyn${n}Ratio`]: 4,
    [`dyn${n}Atk`]: 10,
    [`dyn${n}Rel`]: 120,
    [`dyn${n}Gain`]: 0,
    [`exc${n}Drive`]: 6,
    [`exc${n}Mix`]: 0.3,
    [`exc${n}Mode`]: 1,
    [`exc${n}Dyn`]: 0,
    [`exc${n}Feedback`]: 0.1,
    [`exc${n}ToneBass`]: 0,
    [`exc${n}ToneMid`]: 0,
    [`exc${n}ToneTreble`]: 0,
    [`exc${n}TonePresence`]: 0,
    [`exc${n}Level`]: 0,
    [`img${n}Width`]: 1,
  });
}

/** Every knob in the current deck: keyboard writes run the denormaliser. */
function nudgeEverySlider() {
  for (const slider of screen.getAllByRole("slider")) {
    fireEvent.keyDown(slider, { key: "ArrowUp" });
    fireEvent.keyDown(slider, { key: "ArrowDown" });
  }
}

describe("ChannelRackPanel", () => {
  it("renders the live strip and writes converted parameter values", () => {
    const onParam = vi.fn();
    render(<ChannelRackPanel channel={EMPTY_CHANNEL} onParam={onParam} onClose={vi.fn()} />);

    expect(screen.getByRole("dialog", { name: "Overlay Channel Strip" })).toBeInTheDocument();
    expect(screen.getByText("LIVE · MIXRACK")).toBeInTheDocument();

    nudgeEverySlider();
    const ids = new Set(onParam.mock.calls.map(([id]) => id as string));
    for (const id of [
      "inputTrim",
      "compThresh",
      "compRatio",
      "compMix",
      "compColor",
      "compFeedback",
      "satMix",
      "satFeedback",
      "width",
      "outputDb",
      "band3Freq",
      "band3Gain",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("fits the panel scale, closes, and handles Escape and a backdrop click", () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <ChannelRackPanel channel={EMPTY_CHANNEL} onParam={vi.fn()} onClose={onClose} />,
    );
    const bar = document.querySelectorAll<HTMLButtonElement>(".ws-rack-bar .ws-mini-btn");
    fireEvent.click(bar[0]);
    fireEvent.click(bar[1]);
    fireEvent.click(screen.getByRole("button", { name: "CLOSE" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.pointerDown(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(3);
    unmount();
  });

  it("survives a host with no channel parameters yet", () => {
    render(<ChannelRackPanel onParam={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Overlay Channel Strip" })).toBeInTheDocument();
  });

  it("publishes a later host snapshot to the same store", () => {
    const onParam = vi.fn();
    const { rerender } = render(
      <ChannelRackPanel channel={EMPTY_CHANNEL} onParam={onParam} onClose={vi.fn()} />,
    );
    rerender(
      <ChannelRackPanel
        channel={{ ...EMPTY_CHANNEL, outputDb: -6 }}
        onParam={onParam}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Overlay Channel Strip" })).toBeInTheDocument();
  });
});

describe("MasterRackPanel", () => {
  it("renders every module and writes master parameter values", () => {
    const onParam = vi.fn();
    render(<MasterRackPanel master={MASTER} onParam={onParam} onClose={vi.fn()} />);

    expect(screen.getByRole("dialog", { name: "Overlay Master" })).toBeInTheDocument();
    expect(screen.getByText("LIVE · MASTER")).toBeInTheDocument();

    nudgeEverySlider();
    fireEvent.click(screen.getByRole("tab", { name: /^Dynamic EQ/ }));
    nudgeEverySlider();
    fireEvent.click(screen.getByRole("tab", { name: /^Dynamics/ }));
    nudgeEverySlider();
    fireEvent.click(screen.getByRole("tab", { name: /^Exciter/ }));
    nudgeEverySlider();
    fireEvent.click(screen.getByRole("tab", { name: /^Imager/ }));
    nudgeEverySlider();
    fireEvent.click(screen.getByRole("tab", { name: /^Maximizer and output/ }));
    nudgeEverySlider();

    const ids = new Set(onParam.mock.calls.map(([id]) => id as string));
    for (const id of ["trimDb", "maxThresh", "ceiling", "maxTransient", "maxLink"]) {
      expect(ids).toContain(id);
    }
    expect(ids.size).toBeGreaterThan(8);
  });

  it("writes the target, oversampling, character and band counts", () => {
    const onParam = vi.fn();
    render(<MasterRackPanel master={MASTER} onParam={onParam} onClose={vi.fn()} />);

    const target = screen.getByRole("button", { name: /^Target:/ });
    fireEvent.click(target);
    expect(onParam).toHaveBeenCalledWith("targetLufs", expect.any(Number));

    fireEvent.click(screen.getByRole("tab", { name: /^Maximizer and output/ }));
    fireEvent.click(
      within(screen.getByRole("group", { name: "True-peak detection" })).getAllByRole("button")[1],
    );
    expect(onParam).toHaveBeenCalledWith("maxOversample", expect.any(Number));
    fireEvent.click(
      within(screen.getByRole("group", { name: "Character" })).getAllByRole("button")[2],
    );
    expect(onParam).toHaveBeenCalledWith("maxMode", expect.any(Number));

    for (const module of ["Dynamics", "Exciter", "Imager"]) {
      fireEvent.click(screen.getByRole("tab", { name: new RegExp(`^${module}`) }));
      const bands = screen.getByRole("group", { name: "Bands" });
      fireEvent.click(within(bands).getAllByRole("button")[1]);
    }
    expect(onParam.mock.calls.map(([id]) => id)).toEqual(
      expect.arrayContaining(["dynBands", "excBands", "imgBands"]),
    );
  });

  it("closes from the bar, Escape and the backdrop", () => {
    const onClose = vi.fn();
    render(<MasterRackPanel master={MASTER} onParam={vi.fn()} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "CLOSE" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.pointerDown(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("survives a host with no master parameters yet and adopts later ones", () => {
    const { rerender } = render(<MasterRackPanel onParam={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Overlay Master" })).toBeInTheDocument();
    rerender(<MasterRackPanel master={MASTER} onParam={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Overlay Master" })).toBeInTheDocument();
  });
});
