import type { Demo, Question } from "../contracts";

/**
 * The judge demo, one full screen per step:
 * open -> hear her (captions follow her voice) -> pick a question -> say it (or skip) -> her answer -> the next question.
 * Her answer plays to the end before the final screen, so the demo ends on her voice.
 */
export type DemoStep = "closed" | "opening" | "choose" | "say" | "answer" | "end";

export type DemoState = {
  step: DemoStep;
  questionId: string | null;
  /** Question ids already heard, so the end can offer the other one. */
  heard: string[];
};

export type DemoEvent =
  | { type: "open" }
  | { type: "opening_done" }
  | { type: "choose"; questionId: string }
  | { type: "hear_answer" }
  | { type: "answer_done" }
  | { type: "try_other"; questionId: string };

export const initialDemo: DemoState = { step: "closed", questionId: null, heard: [] };

/** The names the design uses for each screen, also used as the scene's data attribute. */
export const SCENE: Record<DemoStep, "open" | "hear" | "pick" | "say" | "ans" | "next"> = {
  closed: "open",
  opening: "hear",
  choose: "pick",
  say: "say",
  answer: "ans",
  end: "next",
};

export function demoReducer(state: DemoState, event: DemoEvent): DemoState {
  switch (event.type) {
    case "open":
      return state.step === "closed" ? { ...state, step: "opening" } : state;
    case "opening_done":
      return state.step === "opening" ? { ...state, step: "choose" } : state;
    case "choose":
      return state.step === "choose" ? { ...state, step: "say", questionId: event.questionId } : state;
    case "hear_answer":
      return state.step === "say" && state.questionId
        ? { ...state, step: "answer", heard: addOnce(state.heard, state.questionId) }
        : state;
    case "answer_done":
      return state.step === "answer" ? { ...state, step: "end" } : state;
    case "try_other":
      return state.step === "end" && event.questionId !== state.questionId ? { ...state, step: "say", questionId: event.questionId } : state;
  }
}

/** The next question worth asking after `questionId`: its own if the demo has one, otherwise the shared one. */
export function nextQuestionFor(demo: Demo, questionId: string | null): Question {
  return (questionId ? demo.nextAfter?.[questionId] : undefined) ?? demo.next;
}

function addOnce(list: string[], id: string): string[] {
  return list.includes(id) ? list : [...list, id];
}
