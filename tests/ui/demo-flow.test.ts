import { describe, expect, it } from "vitest";
import { Demo } from "../../src/lib/contracts";
import demoJson from "../../src/content/demo.json";
import { demoReducer, initialDemo, nextQuestionFor, SCENE, type DemoEvent } from "../../src/lib/client/demo-flow";

const go = (events: DemoEvent[]) => events.reduce(demoReducer, initialDemo);
const demo = Demo.parse(demoJson);

describe("demo flow", () => {
  it("walks through every screen in order", () => {
    const steps = [initialDemo.step];
    let s = initialDemo;
    for (const e of [
      { type: "open" },
      { type: "opening_done" },
      { type: "choose", questionId: "owner" },
      { type: "hear_answer" },
      { type: "answer_done" },
    ] as DemoEvent[]) {
      s = demoReducer(s, e);
      steps.push(s.step);
    }
    expect(steps).toEqual(["closed", "opening", "choose", "say", "answer", "end"]);
    expect(steps.map((x) => SCENE[x])).toEqual(["open", "hear", "pick", "say", "ans", "next"]);
    expect(s.heard).toEqual(["owner"]);
  });

  it("reaches her answer without the microphone: skip from the say screen", () => {
    const s = go([{ type: "open" }, { type: "opening_done" }, { type: "choose", questionId: "feeling" }, { type: "hear_answer" }]);
    expect(s.step).toBe("answer");
    expect(s.questionId).toBe("feeling");
  });

  it("stays on her answer until her voice has finished", () => {
    const s = go([{ type: "open" }, { type: "opening_done" }, { type: "choose", questionId: "owner" }, { type: "hear_answer" }]);
    expect(s.step).toBe("answer");
    expect(demoReducer(s, { type: "answer_done" }).step).toBe("end");
  });

  it("ignores events that belong to another step", () => {
    expect(go([{ type: "hear_answer" }]).step).toBe("closed");
    expect(go([{ type: "open" }, { type: "choose", questionId: "owner" }]).step).toBe("opening");
    expect(go([{ type: "open" }, { type: "answer_done" }]).step).toBe("opening");
  });

  it("offers the other question at the end, not the same one again", () => {
    const end = go([{ type: "open" }, { type: "opening_done" }, { type: "choose", questionId: "owner" }, { type: "hear_answer" }, { type: "answer_done" }]);
    expect(demoReducer(end, { type: "try_other", questionId: "owner" }).step).toBe("end");
    const other = demoReducer(end, { type: "try_other", questionId: "feeling" });
    expect(other.step).toBe("say");
    expect(demoReducer(demoReducer(other, { type: "hear_answer" }), { type: "answer_done" }).heard).toEqual(["owner", "feeling"]);
  });

  it("picks the next question by the question asked, falling back to the shared one", () => {
    expect(nextQuestionFor(demo, "owner").id).toBe("next-owner");
    expect(nextQuestionFor(demo, "feeling").id).toBe("next-feeling");
    expect(nextQuestionFor(demo, "unknown").id).toBe(demo.next.id);
    expect(nextQuestionFor({ ...demo, nextAfter: undefined }, "owner").id).toBe(demo.next.id);
  });
});

describe("demo content", () => {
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
    const all = [...demo.story.questions, demo.next, ...Object.values(demo.nextAfter ?? {})];
    for (const q of all) {
      const seg = demo.story.segments.find((s) => s.id === q.segmentId);
      expect(seg).toBeDefined();
      expect(seg!.support.status).toBe("ok");
    }
  });

  it("fits the 30 second plan with the real clips: opening about 12 s, each answer under 10 s", () => {
    expect(demo.opening.durationMs).toBeLessThanOrEqual(13_000);
    for (const q of demo.story.questions) expect(q.answer!.durationMs).toBeLessThanOrEqual(10_000);
  });
});
