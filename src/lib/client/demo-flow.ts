/**
 * The judge demo, one tier of the tiffin per step:
 * hear her -> choose a question -> say it (or tap through) -> her answer -> the next question, ending on her voice.
 */
export type DemoStep = "closed" | "opening" | "choose" | "say" | "answer" | "end";

export type DemoState = {
  step: DemoStep;
  questionId: string | null;
  /** The next question appears while her answer is still finishing, so the demo ends on her voice. */
  nextShown: boolean;
  /** Question ids already heard, so the end can offer the other one. */
  heard: string[];
};

export type DemoEvent =
  | { type: "open" }
  | { type: "opening_done" }
  | { type: "choose"; questionId: string }
  | { type: "hear_answer" }
  | { type: "answer_tail" }
  | { type: "answer_done" }
  | { type: "try_other"; questionId: string };

export const initialDemo: DemoState = { step: "closed", questionId: null, nextShown: false, heard: [] };

/** The next question shows this long before her answer ends. */
export const NEXT_LEAD_MS = 2500;

export const STEP_ORDER: readonly DemoStep[] = ["closed", "opening", "choose", "say", "answer", "end"];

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
        ? { ...state, step: "answer", nextShown: false, heard: addOnce(state.heard, state.questionId) }
        : state;
    case "answer_tail":
      return state.step === "answer" ? { ...state, nextShown: true } : state;
    case "answer_done":
      return state.step === "answer" ? { ...state, step: "end", nextShown: true } : state;
    case "try_other":
      return state.step === "end" && event.questionId !== state.questionId
        ? { ...state, step: "say", questionId: event.questionId, nextShown: false }
        : state;
  }
}

/** Whether a tier has been reached, for drawing the carrier open up to the current step. */
export function isReached(state: DemoState, step: DemoStep): boolean {
  return STEP_ORDER.indexOf(state.step) >= STEP_ORDER.indexOf(step);
}

/** When to reveal the next question during an answer of `durationMs`. */
export function nextRevealMs(durationMs: number): number {
  return Math.max(0, durationMs - NEXT_LEAD_MS);
}

function addOnce(list: string[], id: string): string[] {
  return list.includes(id) ? list : [...list, id];
}
