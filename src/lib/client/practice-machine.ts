import type { PracticeResponse } from "../contracts";

/** Saying a question aloud: hold to speak, let go to check (it stops itself at 15 s). */
export type PracticeState =
  | { phase: "idle" }
  | { phase: "asking" }
  | { phase: "recording" }
  | { phase: "checking" }
  | { phase: "result"; verdict: PracticeResponse["verdict"]; heardTe: string }
  | { phase: "problem"; problem: "denied" | "no_mic" | "failed" | "unavailable"; message: string };

export type PracticeEvent =
  | { type: "start" }
  | { type: "mic_ready" }
  | { type: "mic_problem"; problem: "denied" | "no_mic"; message: string }
  | { type: "stop" }
  | { type: "checked"; response: PracticeResponse }
  | { type: "failed"; message: string; unavailable: boolean }
  | { type: "cancel" }
  | { type: "reset" };

export const PRACTICE_LIMIT_MS = 15_000;

export function practiceReducer(state: PracticeState, event: PracticeEvent): PracticeState {
  switch (event.type) {
    case "start":
      return state.phase === "idle" || state.phase === "result" || state.phase === "problem" ? { phase: "asking" } : state;
    case "mic_ready":
      return state.phase === "asking" ? { phase: "recording" } : state;
    case "mic_problem":
      return state.phase === "asking" || state.phase === "recording"
        ? { phase: "problem", problem: event.problem, message: event.message }
        : state;
    case "stop":
      return state.phase === "recording" ? { phase: "checking" } : state;
    case "checked":
      return state.phase === "checking"
        ? { phase: "result", verdict: event.response.verdict, heardTe: event.response.heardTe }
        : state;
    case "failed":
      return state.phase === "checking"
        ? { phase: "problem", problem: event.unavailable ? "unavailable" : "failed", message: event.message }
        : state;
    case "cancel":
      // Let go before the microphone was ready: nothing was recorded, nothing is sent.
      return state.phase === "asking" || state.phase === "recording" ? { phase: "idle" } : state;
    case "reset":
      return { phase: "idle" };
  }
}
