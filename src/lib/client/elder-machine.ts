/** States of the elder's recording page. Pure, so it can be tested without a browser. */
export type ElderPhase = "intro" | "asking" | "recording" | "review" | "sending" | "sent";

export type ElderState = {
  phase: ElderPhase;
  /** True when the recording stopped itself at the time limit. */
  capped: boolean;
  problem: null | "denied" | "no_mic" | "send_failed" | "link_used" | "too_short";
};

export type ElderEvent =
  | { type: "start" }
  | { type: "mic_ready" }
  | { type: "mic_denied" }
  | { type: "mic_error" }
  | { type: "stop"; capped: boolean; tooShort: boolean }
  | { type: "record_again" }
  | { type: "send" }
  | { type: "sent" }
  | { type: "send_failed"; linkUsed: boolean };

export const ELDER_LIMIT_MS = 180_000;
export const ELDER_WARN_MS = 165_000;
export const ELDER_MIN_MS = 3_000;

export const initialElder: ElderState = { phase: "intro", capped: false, problem: null };

export function elderReducer(state: ElderState, event: ElderEvent): ElderState {
  switch (event.type) {
    case "start":
      return state.phase === "intro" || state.phase === "review"
        ? { phase: "asking", capped: false, problem: null }
        : state;
    case "mic_ready":
      return state.phase === "asking" ? { ...state, phase: "recording" } : state;
    case "mic_denied":
      return state.phase === "asking" ? { ...state, phase: "intro", problem: "denied" } : state;
    case "mic_error":
      return state.phase === "asking" || state.phase === "recording" ? { ...state, phase: "intro", problem: "no_mic" } : state;
    case "stop":
      if (state.phase !== "recording") return state;
      if (event.tooShort) return { phase: "intro", capped: false, problem: "too_short" };
      return { phase: "review", capped: event.capped, problem: null };
    case "record_again":
      return state.phase === "review" ? { phase: "asking", capped: false, problem: null } : state;
    case "send":
      return state.phase === "review" ? { ...state, phase: "sending", problem: null } : state;
    case "sent":
      return state.phase === "sending" ? { ...state, phase: "sent" } : state;
    case "send_failed":
      return state.phase === "sending"
        ? { ...state, phase: "review", problem: event.linkUsed ? "link_used" : "send_failed" }
        : state;
  }
}
