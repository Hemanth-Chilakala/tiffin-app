/** States of the elder's recording page. Pure, so it can be tested without a browser. */
export type ElderPhase = "intro" | "asking" | "recording" | "review" | "sending" | "sent";

export type ElderState = {
  phase: ElderPhase;
  /** True when the recording stopped itself at the time limit. */
  capped: boolean;
  /**
   * `approve_failed`: the recording reached Tiffin but sending it on did not work. Her choice is kept and only the
   * sending is tried again, with `retry_send`.
   */
  problem: null | "denied" | "no_mic" | "send_failed" | "approve_failed" | "link_used" | "too_short";
  /** The recording on review has reached Tiffin, so a retry only needs to send it on. */
  uploaded: boolean;
  /** What she said about the rest of the family, once she has pressed send. Kept for the retry. */
  family: boolean | null;
};

export type ElderEvent =
  | { type: "start" }
  | { type: "mic_ready" }
  | { type: "cancel" }
  | { type: "mic_denied" }
  | { type: "mic_error" }
  | { type: "stop"; capped: boolean; tooShort: boolean }
  | { type: "record_again" }
  | { type: "send"; family?: boolean }
  /** The upload worked; the approval comes next. */
  | { type: "uploaded" }
  | { type: "sent" }
  | { type: "send_failed"; linkUsed: boolean }
  /** Send the uploaded recording on again, with the choice she already made. */
  | { type: "retry_send" };

export const ELDER_LIMIT_MS = 180_000;
export const ELDER_WARN_MS = 165_000;
export const ELDER_MIN_MS = 3_000;

export const initialElder: ElderState = { phase: "intro", capped: false, problem: null, uploaded: false, family: null };

const fresh = { capped: false, problem: null, uploaded: false, family: null } as const;

export function elderReducer(state: ElderState, event: ElderEvent): ElderState {
  switch (event.type) {
    case "start":
      return state.phase === "intro" || state.phase === "review" ? { ...state, ...fresh, phase: "asking" } : state;
    case "mic_ready":
      return state.phase === "asking" ? { ...state, phase: "recording" } : state;
    case "cancel":
      return state.phase === "asking" || state.phase === "recording" ? initialElder : state;
    case "mic_denied":
      return state.phase === "asking" ? { ...state, phase: "intro", problem: "denied" } : state;
    case "mic_error":
      return state.phase === "asking" || state.phase === "recording" ? { ...state, phase: "intro", problem: "no_mic" } : state;
    case "stop":
      if (state.phase !== "recording") return state;
      if (event.tooShort) return { ...state, ...fresh, phase: "intro", problem: "too_short" };
      return { ...state, ...fresh, phase: "review", capped: event.capped };
    case "record_again":
      return state.phase === "review" ? { ...state, ...fresh, phase: "asking" } : state;
    case "send":
      return state.phase === "review" ? { ...state, phase: "sending", problem: null, family: event.family ?? null } : state;
    case "uploaded":
      return state.phase === "sending" ? { ...state, uploaded: true } : state;
    case "sent":
      return state.phase === "sending" ? { ...state, phase: "sent" } : state;
    case "send_failed":
      if (state.phase !== "sending") return state;
      return { ...state, phase: "review", problem: event.linkUsed ? "link_used" : state.uploaded ? "approve_failed" : "send_failed" };
    case "retry_send":
      return state.phase === "review" && state.problem === "approve_failed" && state.uploaded ? { ...state, phase: "sending", problem: null } : state;
  }
}
