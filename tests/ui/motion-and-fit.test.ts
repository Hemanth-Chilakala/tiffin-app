import { describe, expect, it } from "vitest";
import { envelopeAt, envelopeUrl, isEnvelope } from "../../src/lib/client/envelope";
import { practiceReducer } from "../../src/lib/client/practice-machine";
import { captionSize, isGrandmother } from "../../src/lib/client/text-fit";
import { mouthPath, steamPaths } from "../../src/components/art/art";

describe("loudness envelope", () => {
  const env = { fps: 10, values: [0, 1, 0.5, 0] };

  it("reads loudness by audio time, blending between frames", () => {
    expect(envelopeAt(env, 0)).toBe(0);
    expect(envelopeAt(env, 100)).toBe(1);
    expect(envelopeAt(env, 150)).toBeCloseTo(0.75);
    expect(envelopeAt(env, 250)).toBeCloseTo(0.25);
  });

  it("keeps the mouth closed with no envelope, past the end, or at a bad time", () => {
    expect(envelopeAt(null, 500)).toBe(0);
    expect(envelopeAt(env, 10_000)).toBe(0);
    expect(envelopeAt(env, Number.NaN)).toBe(0);
    expect(envelopeAt({ fps: 30, values: [] }, 0)).toBe(0);
  });

  it("finds the envelope file next to each clip and rejects anything malformed", () => {
    expect(envelopeUrl("/demo/opening.mp3")).toBe("/demo/envelope/opening.json");
    expect(envelopeUrl("noextension")).toBeNull();
    expect(isEnvelope({ fps: 30, values: [0, 0.4] })).toBe(true);
    expect(isEnvelope({ fps: 30, values: [null] })).toBe(false);
    expect(isEnvelope({ values: [] })).toBe(false);
  });

  it("draws a closed mouth at 0 and an open one at 1, with steam taller when she is louder", () => {
    expect(mouthPath(0)).not.toBe(mouthPath(1));
    const quiet = steamPaths(0, 0)[0]!;
    const loud = steamPaths(0, 1)[0]!;
    const top = (d: string) => Number(d.trim().split(/[ML]/).filter(Boolean).at(-1)!.split(" ")[1]);
    expect(top(loud)).toBeLessThan(top(quiet));
  });
});

describe("caption size by length", () => {
  it("steps down as lines get longer, down to the longest plausible line", () => {
    expect(captionSize("All my books were soaked.")).toBe("l");
    expect(captionSize("The chain slipped off, and I pushed the bicycle all the way home.")).toBe("s");
    const long = "When the rain came down that evening we ran under the old tamarind tree near the school gate and waited there an hour";
    expect([...long].length).toBeGreaterThanOrEqual(110);
    expect(captionSize(long)).toBe("xs");
  });
});

describe("who gets Ammamma drawn", () => {
  it("draws her only for a grandmother, by either spelling", () => {
    expect(isGrandmother({ roman: "Ammamma", te: "అమ్మమ్మ" })).toBe(true);
    expect(isGrandmother({ roman: "Nanamma", te: "నానమ్మ" })).toBe(true);
    expect(isGrandmother({ roman: "Bamma", te: "x" })).toBe(true);
    expect(isGrandmother({ roman: "Granny", te: "x" })).toBe(true);
    expect(isGrandmother({ roman: "Thatayya", te: "తాతయ్య" })).toBe(false);
    expect(isGrandmother({ roman: "Amma", te: "అమ్మ" })).toBe(false);
    expect(isGrandmother(null)).toBe(false);
  });
});

describe("hold to practise", () => {
  it("records nothing when let go before the microphone is ready", () => {
    expect(practiceReducer({ phase: "asking" }, { type: "cancel" })).toEqual({ phase: "idle" });
    expect(practiceReducer({ phase: "checking" }, { type: "cancel" })).toEqual({ phase: "checking" });
  });
});
