import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ListenResponse } from "../../src/lib/contracts";
import { ClipHold, type Recording } from "../../src/lib/client/clip-hold";
import { holdReducer, initialHold, type HoldEvent, type HoldState } from "../../src/lib/client/hold-machine";
import { forgetTold, rememberTold, TOLD_FOR_MS, TOLD_KEY, wasTold, type ToldStore } from "../../src/lib/client/told";
import { onSilence, silenceAll, Turns } from "../../src/lib/client/turns";

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type Track = { readyState: "live" | "ended"; stop: () => void };
function fakeStream() {
  const track: Track = { readyState: "live", stop: () => void (track.readyState = "ended") };
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
}

function fakeRecording(durationMs = 1500, peak = 0.2) {
  const finished = deferred<{ blob: Blob; durationMs: number }>();
  const rec: Recording & { disposed: number } = {
    disposed: 0,
    stop: () => finished.promise,
    peak: () => peak,
    level: () => 0.5,
    dispose: () => void rec.disposed++,
  };
  return { rec, finish: () => finished.resolve({ blob: new Blob(["clip"]), durationMs }) };
}

function setup(limitMs = 14_000) {
  const mic = deferred<MediaStream>();
  const { stream, track } = fakeStream();
  const { rec, finish } = fakeRecording();
  const clips: Blob[] = [];
  const problems: string[] = [];
  const phases: string[] = [];
  const silence = vi.fn();
  const hold = new ClipHold({ open: () => mic.promise, start: () => rec, silence }, limitMs, {
    phase: (p) => phases.push(p),
    clip: (c) => clips.push(c),
    problem: (p) => problems.push(p),
  });
  return { hold, mic, stream, track, rec, finish, clips, problems, phases, silence };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("turns", () => {
  it("lets only the newest one finish", () => {
    const t = new Turns();
    const a = t.claim();
    const b = t.claim();
    expect(t.isCurrent(a)).toBe(false);
    expect(t.isCurrent(b)).toBe(true);
    t.cancel();
    expect(t.isCurrent(b)).toBe(false);
  });

  it("silences every player on the page, and forgets one that has gone", () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = onSilence(a);
    const offB = onSilence(b);
    silenceAll();
    offA();
    silenceAll();
    offB();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });
});

describe("hold to record a clip", () => {
  it("records while held, silences the page first, and hands on the clip at release", async () => {
    const s = setup();
    const pressed = s.hold.press();
    s.mic.resolve(s.stream);
    await pressed;
    expect(s.silence).toHaveBeenCalledOnce();
    expect(s.phases).toEqual(["asking", "recording"]);
    s.hold.release();
    s.finish();
    await tick();
    expect(s.clips).toHaveLength(1);
    expect(s.track.readyState).toBe("ended");
  });

  it("cancelled while the browser asks for the microphone: the late stream is stopped and nothing records", async () => {
    const s = setup();
    const pressed = s.hold.press();
    s.hold.cancel();
    s.mic.resolve(s.stream);
    await pressed;
    expect(s.track.readyState).toBe("ended");
    expect(s.phases).toEqual(["asking", "idle"]);
    expect(s.clips).toHaveLength(0);
  });

  it("cancelled while recording (hang up with the lid held): the microphone stops and the clip is never sent", async () => {
    const s = setup();
    const pressed = s.hold.press();
    s.mic.resolve(s.stream);
    await pressed;
    s.hold.cancel();
    expect(s.track.readyState).toBe("ended");
    expect(s.rec.disposed).toBeGreaterThan(0);
    s.hold.release();
    s.finish();
    await tick();
    expect(s.clips).toHaveLength(0);
    expect(s.hold.active).toBe(false);
  });

  it("cancelled while the clip is being finished: the clip is thrown away", async () => {
    const s = setup();
    const pressed = s.hold.press();
    s.mic.resolve(s.stream);
    await pressed;
    s.hold.release();
    s.hold.cancel();
    s.finish();
    await tick();
    expect(s.clips).toHaveLength(0);
    expect(s.problems).toHaveLength(0);
  });

  describe("with the time limit", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("never stops and sends at the limit after a cancel", async () => {
      const s = setup(1000);
      const pressed = s.hold.press();
      s.mic.resolve(s.stream);
      await pressed;
      s.hold.cancel();
      s.finish();
      await vi.advanceTimersByTimeAsync(2000);
      expect(s.clips).toHaveLength(0);
    });

    it("stops itself at the limit when nobody cancels", async () => {
      const s = setup(1000);
      const pressed = s.hold.press();
      s.mic.resolve(s.stream);
      await pressed;
      s.finish();
      await vi.advanceTimersByTimeAsync(1000);
      expect(s.clips).toHaveLength(1);
    });
  });

  it("can be used again after a cancel", async () => {
    const s = setup();
    s.hold.cancel();
    const pressed = s.hold.press();
    s.mic.resolve(s.stream);
    await pressed;
    expect(s.phases.at(-1)).toBe("recording");
  });

  it("stops the stream when recording cannot start", async () => {
    const { stream, track } = fakeStream();
    const problems: string[] = [];
    const hold = new ClipHold(
      {
        open: async () => stream,
        start: () => {
          throw new Error("NotSupportedError");
        },
      },
      1000,
      { phase: () => {}, clip: () => {}, problem: (p) => problems.push(p) },
    );
    await hold.press();
    expect(track.readyState).toBe("ended");
    expect(problems).toEqual(["no_mic"]);
  });
});

const reply = (over: Partial<ListenResponse> = {}): ListenResponse => ({
  heardTe: "ఆ రోజు వాన ఆగలేదు",
  heardEn: "That day the rain would not stop",
  support: { status: "ok", reasons: [] },
  question: { te: "తర్వాత ఏమైంది?", roman: "Tarvaata emaindi?", en: "What happened next?" },
  timingsMs: { speech: 600, language: 700, checks: 300, total: 1600 },
  ...over,
});

describe("/listen after the microphone is released", () => {
  const hold = (events: HoldEvent[], start: HoldState = initialHold) => events.reduce(holdReducer, start);
  const sending = hold([{ type: "press" }, { type: "mic_ready" }, { type: "press" }, { type: "release", capped: false }]);

  it("still shows the answer to a clip sent before the page was hidden, with the button off", () => {
    const s = hold([{ type: "turn_off" }, { type: "reply", response: reply(), micOpen: false }], sending);
    expect(s.phase).toBe("off");
    expect(s.outcome?.kind).toBe("question");
  });

  it("retries from off, and shows the answer", () => {
    const failed = hold([{ type: "fail", message: "busy", retryable: true, micOpen: false }], sending);
    expect(failed.phase).toBe("off");
    const retried = holdReducer(failed, { type: "retry" });
    expect(retried.phase).toBe("sending");
    const answered = holdReducer(retried, { type: "reply", response: reply(), micOpen: false });
    expect(answered.outcome?.kind).toBe("question");
    expect(answered.phase).toBe("off");
  });

  it("does not retry a failure that cannot be retried, from off either", () => {
    const failed = hold([{ type: "fail", message: "budget", retryable: false, micOpen: false }], sending);
    expect(holdReducer(failed, { type: "retry" }).phase).toBe("off");
  });

  it("leaves sending when a clip being finished is dropped", () => {
    expect(holdReducer(sending, { type: "dropped" }).phase).toBe("off");
  });

  it("goes off when recording fails to start on an open microphone", () => {
    const ready = hold([{ type: "press" }, { type: "mic_ready" }]);
    expect(holdReducer(ready, { type: "mic_error", message: "no" })).toMatchObject({ phase: "off", outcome: { kind: "no_mic" } });
  });
});

describe('"I have told them"', () => {
  const store = (): ToldStore & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
  };
  const ammamma = { te: "అమ్మమ్మ", roman: "Ammamma" };
  const nanamma = { te: "నానమ్మ", roman: "Nanamma" };

  it("holds for the person it was said about", () => {
    const s = store();
    rememberTold(s, ammamma, 1000);
    expect(wasTold(s, ammamma, 2000)).toBe(true);
    expect(wasTold(s, nanamma, 2000)).toBe(false);
    expect(wasTold(s, null, 2000)).toBe(false);
  });

  it("runs out after one call's worth of time", () => {
    const s = store();
    rememberTold(s, ammamma, 0);
    expect(wasTold(s, ammamma, TOLD_FOR_MS - 1)).toBe(true);
    expect(wasTold(s, ammamma, TOLD_FOR_MS)).toBe(false);
  });

  it("never trusts the old tab-wide yes, or anything unreadable", () => {
    const s = store();
    s.setItem(TOLD_KEY, "yes");
    expect(wasTold(s, ammamma, 0)).toBe(false);
    s.setItem(TOLD_KEY, "{");
    expect(wasTold(s, ammamma, 0)).toBe(false);
  });

  it("is forgotten on request, and works without storage", () => {
    const s = store();
    rememberTold(s, ammamma, 0);
    forgetTold(s);
    expect(wasTold(s, ammamma, 1)).toBe(false);
    expect(wasTold(null, ammamma, 1)).toBe(false);
    expect(() => rememberTold(null, ammamma, 1)).not.toThrow();
  });
});
