import { describe, expect, it } from "vitest";
import type { ListenResponse } from "../../src/lib/contracts";
import { holdReducer, initialHold, type HoldEvent, type HoldState } from "../../src/lib/client/hold-machine";
import { elderReducer, initialElder, type ElderEvent, type ElderState } from "../../src/lib/client/elder-machine";
import { practiceReducer, type PracticeEvent, type PracticeState } from "../../src/lib/client/practice-machine";

const run = <S, E>(reducer: (s: S, e: E) => S, start: S, events: E[]) => events.reduce(reducer, start);
const hold = (events: HoldEvent[], start: HoldState = initialHold) => run(holdReducer, start, events);

const reply = (over: Partial<ListenResponse> = {}): ListenResponse => ({
  heardTe: "ఆ రోజు వాన ఆగలేదు",
  heardEn: "That day the rain would not stop",
  support: { status: "ok", reasons: [] },
  question: { te: "తర్వాత ఏమైంది?", roman: "Tarvaata emaindi?", en: "What happened next?" },
  timingsMs: { speech: 600, language: 700, checks: 300, total: 1600 },
  ...over,
});

describe("hold-to-listen", () => {
  it("asks for the microphone on the first press, then waits for a real hold", () => {
    const s = hold([{ type: "press" }, { type: "mic_ready" }]);
    expect(s.phase).toBe("ready");
  });

  it("records while held and sends on release", () => {
    const s = hold([{ type: "press" }, { type: "mic_ready" }, { type: "press" }, { type: "release", capped: false }]);
    expect(s.phase).toBe("sending");
    expect(s.capped).toBe(false);
  });

  it("shows one question when the reply has one", () => {
    const s = hold([{ type: "press" }, { type: "mic_ready" }, { type: "press" }, { type: "release", capped: false }, { type: "reply", response: reply() }]);
    expect(s.phase).toBe("ready");
    expect(s.outcome?.kind).toBe("question");
  });

  it("shows no question when nothing passed the checks", () => {
    const s = hold([{ type: "press" }, { type: "mic_ready" }, { type: "press" }, { type: "release", capped: false }, { type: "reply", response: reply({ question: null }) }]);
    expect(s.outcome?.kind).toBe("no_question");
  });

  it("treats an empty transcript as no speech", () => {
    const s = hold([{ type: "press" }, { type: "mic_ready" }, { type: "press" }, { type: "release", capped: false }, { type: "reply", response: reply({ heardTe: "  " }) }]);
    expect(s.outcome?.kind).toBe("no_speech");
  });

  it("remembers that the 30 second limit stopped the turn", () => {
    const s = hold([{ type: "press" }, { type: "mic_ready" }, { type: "press" }, { type: "release", capped: true }]);
    expect(s.capped).toBe(true);
    const next = holdReducer(holdReducer(s, { type: "reply", response: reply() }), { type: "press" });
    expect(next.capped).toBe(false);
  });

  it("goes back to off when the microphone is denied", () => {
    const s = hold([{ type: "press" }, { type: "mic_denied" }]);
    expect(s.phase).toBe("off");
    expect(s.outcome?.kind).toBe("denied");
  });

  it("drops silent or very short clips without sending", () => {
    const base = hold([{ type: "press" }, { type: "mic_ready" }, { type: "press" }, { type: "release", capped: false }]);
    expect(holdReducer(base, { type: "discard", reason: "no_speech" }).outcome?.kind).toBe("no_speech");
    expect(holdReducer(base, { type: "discard", reason: "too_short" }).phase).toBe("ready");
  });

  it("offers a retry only for failures worth retrying", () => {
    const base = hold([{ type: "press" }, { type: "mic_ready" }, { type: "press" }, { type: "release", capped: false }]);
    const retryable = holdReducer(base, { type: "fail", message: "network", retryable: true });
    expect(holdReducer(retryable, { type: "retry" }).phase).toBe("sending");
    const final = holdReducer(base, { type: "fail", message: "budget", retryable: false });
    expect(holdReducer(final, { type: "retry" }).phase).toBe("ready");
  });

  it("ignores a release that arrives while the permission prompt is open", () => {
    const s = hold([{ type: "press" }, { type: "release", capped: false }]);
    expect(s.phase).toBe("asking");
  });

  it("does not drop a request in flight when asked to turn off", () => {
    const s = hold([{ type: "press" }, { type: "mic_ready" }, { type: "press" }, { type: "release", capped: false }, { type: "turn_off" }]);
    expect(s.phase).toBe("sending");
  });
});

describe("elder recording", () => {
  const elder = (events: ElderEvent[], start: ElderState = initialElder) => run(elderReducer, start, events);

  it("ignores late permission on a hidden page and stops when a link has expired", () => {
    expect(elder([{ type: "start" }, { type: "cancel" }, { type: "mic_ready" }])).toEqual(initialElder);
    expect(elder([{ type: "start" }, { type: "mic_ready" }, { type: "cancel" }])).toEqual(initialElder);
  });

  it("records, stops, and waits for her to choose", () => {
    const s = elder([{ type: "start" }, { type: "mic_ready" }, { type: "stop", capped: false, tooShort: false }]);
    expect(s.phase).toBe("review");
  });

  it("can record again from the review", () => {
    const s = elder([{ type: "start" }, { type: "mic_ready" }, { type: "stop", capped: false, tooShort: false }, { type: "record_again" }]);
    expect(s.phase).toBe("asking");
  });

  it("sends only from the review, and comes back to it if sending fails", () => {
    const review = elder([{ type: "start" }, { type: "mic_ready" }, { type: "stop", capped: true, tooShort: false }]);
    expect(review.capped).toBe(true);
    const failed = elder([{ type: "send" }, { type: "send_failed", linkUsed: false }], review);
    expect(failed.phase).toBe("review");
    expect(failed.problem).toBe("send_failed");
    expect(elder([{ type: "send" }, { type: "sent" }], review).phase).toBe("sent");
  });

  it("explains a blocked microphone and a recording that was too short", () => {
    expect(elder([{ type: "start" }, { type: "mic_denied" }]).problem).toBe("denied");
    expect(elder([{ type: "start" }, { type: "mic_ready" }, { type: "stop", capped: false, tooShort: true }]).problem).toBe("too_short");
  });

  it("says when the link has already been used", () => {
    const review = elder([{ type: "start" }, { type: "mic_ready" }, { type: "stop", capped: false, tooShort: false }]);
    expect(elder([{ type: "send" }, { type: "send_failed", linkUsed: true }], review).problem).toBe("link_used");
  });
});

describe("practice", () => {
  const practice = (events: PracticeEvent[], start: PracticeState = { phase: "idle" }) => run(practiceReducer, start, events);

  it("records, checks and shows the verdict", () => {
    const s = practice([{ type: "start" }, { type: "mic_ready" }, { type: "stop" }, { type: "checked", response: { heardTe: "x", verdict: "match" } }]);
    expect(s).toEqual({ phase: "result", verdict: "match", heardTe: "x" });
  });

  it("marks the service as unavailable so the page can offer the way through", () => {
    const s = practice([{ type: "start" }, { type: "mic_ready" }, { type: "stop" }, { type: "failed", message: "budget", unavailable: true }]);
    expect(s.phase === "problem" && s.problem).toBe("unavailable");
  });

  it("can try again after a result", () => {
    const s = practice([{ type: "start" }], { phase: "result", verdict: "try_again", heardTe: "" });
    expect(s.phase).toBe("asking");
  });
});
