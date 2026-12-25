import { describe, expect, it } from "vitest";
import { Demo } from "../../src/lib/contracts";
import demoJson from "../../src/content/demo.json";
import { demoReducer, initialDemo, isReached, nextRevealMs, type DemoEvent } from "../../src/lib/client/demo-flow";

const go = (events: DemoEvent[]) => events.reduce(demoReducer, initialDemo);

describe("demo flow", () => {
  it("opens on one button and walks through every tier in order", () => {
    const steps = [initialDemo.step];
    let s = initialDemo;
    for (const e of [
      { type: "open" },
      { type: "opening_done" },
      { type: "choose", questionId: "owner" },
      { type: "hear_answer" },
      { type: "answer_tail" },
      { type: "answer_done" },
    ] as DemoEvent[]) {
      s = demoReducer(s, e);
      steps.push(s.step);
    }
    expect(steps).toEqual(["closed", "opening", "choose", "say", "answer", "answer", "end"]);
    expect(s.nextShown).toBe(true);
    expect(s.heard).toEqual(["owner"]);
  });

  it("reaches her answer without the microphone: tap through from the say step", () => {
    const s = go([{ type: "open" }, { type: "opening_done" }, { type: "choose", questionId: "feeling" }, { type: "hear_answer" }]);
    expect(s.step).toBe("answer");
    expect(s.questionId).toBe("feeling");
  });

  it("shows the next question while her answer is still playing", () => {
    const s = go([{ type: "open" }, { type: "opening_done" }, { type: "choose", questionId: "owner" }, { type: "hear_answer" }, { type: "answer_tail" }]);
    expect(s.step).toBe("answer");
    expect(s.nextShown).toBe(true);
    expect(nextRevealMs(9400)).toBe(6900);
    expect(nextRevealMs(1000)).toBe(0);
  });

  it("ignores events that belong to another step", () => {
    expect(go([{ type: "hear_answer" }]).step).toBe("closed");
    expect(go([{ type: "open" }, { type: "choose", questionId: "owner" }]).step).toBe("opening");
  });

  it("offers the other question at the end, not the same one again", () => {
    const end = go([{ type: "open" }, { type: "opening_done" }, { type: "choose", questionId: "owner" }, { type: "hear_answer" }, { type: "answer_done" }]);
    expect(demoReducer(end, { type: "try_other", questionId: "owner" }).step).toBe("end");
    const other = demoReducer(end, { type: "try_other", questionId: "feeling" });
    expect(other.step).toBe("say");
    expect(other.nextShown).toBe(false);
  });

  it("tracks which tiers have been reached", () => {
    const s = go([{ type: "open" }, { type: "opening_done" }]);
    expect(isReached(s, "opening")).toBe(true);
    expect(isReached(s, "choose")).toBe(true);
    expect(isReached(s, "say")).toBe(false);
  });
});

describe("demo content", () => {
  const demo = Demo.parse(demoJson);

  it("matches the contract and offers exactly two questions, each with her recorded answer", () => {
    expect(demo.story.questions).toHaveLength(2);
    for (const q of demo.story.questions) expect(q.answer).not.toBeNull();
  });

  it("keeps every caption inside its clip and in order", () => {
    const clips = [demo.opening, ...demo.story.questions.map((q) => q.answer!)];
    for (const clip of clips) {
      let last = 0;
      for (const s of clip.segments) {
        expect(s.startMs).toBeGreaterThanOrEqual(last);
        expect(s.endMs).toBeGreaterThan(s.startMs);
        expect(s.endMs).toBeLessThanOrEqual(clip.durationMs);
        last = s.endMs;
      }
    }
  });

  it("points each question at a real line of the story that is not marked listen", () => {
    for (const q of [...demo.story.questions, demo.next]) {
      const seg = demo.story.segments.find((s) => s.id === q.segmentId);
      expect(seg).toBeDefined();
      expect(seg!.support.status).toBe("ok");
    }
  });

  it("fits the 30 second plan: opening about 10 s, each answer about 6 to 10 s", () => {
    expect(demo.opening.durationMs).toBeLessThanOrEqual(12_000);
    for (const q of demo.story.questions) expect(q.answer!.durationMs).toBeLessThanOrEqual(11_000);
  });
});
