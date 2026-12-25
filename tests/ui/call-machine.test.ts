import { describe, expect, it } from "vitest";
import { CALL_OPENING } from "../../src/content/call";
import { callReducer, initialCall, type CallEvent, type CallState } from "../../src/lib/client/call-machine";

const OK = { status: "ok" as const, reasons: [] };
const suggestion = { te: "ఎందుకు?", roman: "Enduku?", en: "Why?", ticket: "t" };
const run = (events: CallEvent[], from: CallState = initialCall) => events.reduce(callReducer, from);
const call: CallEvent = { type: "call", line: { te: "తిన్నావా?", roman: "Tinnaavaa?", en: "Eaten?", support: OK }, suggestion };
const reply = (te: string, closing = false): CallEvent => ({ type: "reply", heard: "x", reply: { te, roman: te, ticket: "t" }, closing });
const next = (te: string): CallEvent => ({ type: "next", for: te, en: "meaning", support: OK, suggestion });

describe("practice call steps", () => {
  it("gives you the turn once she has finished speaking", () => {
    expect(run([call]).phase).toBe("her");
    expect(run([call, { type: "spoken" }]).phase).toBe("you");
  });

  it("waits for both her voice and the next question, in either order", () => {
    const sent = run([call, { type: "spoken" }, { type: "record" }, { type: "send" }, reply("a")]);
    expect(sent).toMatchObject({ phase: "her", turns: 1 });
    expect(run([{ type: "spoken" }], sent).phase).toBe("her");
    expect(run([{ type: "spoken" }, next("a")], sent).phase).toBe("you");
    expect(run([next("a"), { type: "spoken" }], sent).phase).toBe("you");
  });

  it("ignores a late answer about an older line", () => {
    const s = run([call, { type: "spoken" }, { type: "send" }, reply("b"), next("a")]);
    expect(s.line.en).toBeNull();
    expect(s.settled).toBe(false);
  });

  it("does not count a turn she could not hear, and lets you try again", () => {
    const s = run([call, { type: "spoken" }, { type: "record" }, { type: "send" }, { type: "nothing_heard" }]);
    expect(s).toMatchObject({ phase: "you", turns: 0 });
    expect(s.problem).toBeTruthy();
  });

  it("keeps her meaning after the turn passes to you, however late it came", () => {
    const s = run([call, { type: "spoken" }, { type: "send" }, reply("a"), { type: "spoken" }, next("a")]);
    expect(s).toMatchObject({ phase: "you", line: { en: "meaning" } });
  });

  it("says so when the microphone was allowed after letting go", () => {
    expect(run([call, { type: "spoken" }, { type: "mic_allowed" }]).problem).toMatch(/ready/);
  });

  it("always leaves something to say", () => {
    const s = run([call, { type: "spoken" }, { type: "send" }, reply("a"), { type: "next", for: "a", en: null, support: OK, suggestion: null }]);
    expect(s.suggestion).toEqual(CALL_OPENING.more);
  });

  it("ends after her goodbye, or when you hang up", () => {
    expect(run([call, { type: "spoken" }, { type: "send" }, reply("bye", true), next("bye"), { type: "spoken" }]).phase).toBe("over");
    expect(run([call, { type: "hang_up" }]).phase).toBe("over");
  });
});
