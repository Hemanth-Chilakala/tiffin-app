import type { ListenResponse } from "../contracts";

/** States of the hold-to-listen button on /listen. Pure, so it can be tested without a browser. */
export type HoldPhase = "off" | "asking" | "ready" | "recording" | "sending";

export type HoldOutcome =
  | { kind: "question"; response: ListenResponse }
  | { kind: "no_question"; response: ListenResponse }
  | { kind: "no_speech" }
  | { kind: "too_short" }
  | { kind: "denied" }
  | { kind: "no_mic"; message: string }
  | { kind: "failed"; message: string; retryable: boolean };

export type HoldState = {
  phase: HoldPhase;
  outcome: HoldOutcome | null;
  /** True when the last turn was stopped by the 30 second limit. */
  capped: boolean;
};

export type HoldEvent =
  | { type: "press" }
  | { type: "mic_ready" }
  | { type: "mic_denied" }
  | { type: "mic_error"; message: string }
  | { type: "release"; capped: boolean }
  /** `micOpen: false`: the microphone was released while the clip was on its way, so the answer leaves the button off. */
  | { type: "discard"; reason: "no_speech" | "too_short"; micOpen?: boolean }
  | { type: "reply"; response: ListenResponse; micOpen?: boolean }
  | { type: "fail"; message: string; retryable: boolean; micOpen?: boolean }
  | { type: "retry" }
  | { type: "turn_off" }
  /** The microphone was released while a clip was being finished: the clip is thrown away, not sent. */
  | { type: "dropped" }
  /** Another person is being called: nothing from the last call may stay. */
  | { type: "new_call" };

/** One second under the 30 s the speech service accepts, because a recorder always stops slightly late. */
export const LISTEN_LIMIT_MS = 29_000;
export const LISTEN_WARN_MS = 25_000;
export const MIN_TURN_MS = 600;

export const initialHold: HoldState = { phase: "off", outcome: null, capped: false };

/** After a turn: ready for the next hold, or off when the microphone was released meanwhile. */
const after = (micOpen: boolean | undefined): HoldPhase => (micOpen === false ? "off" : "ready");

export function holdReducer(state: HoldState, event: HoldEvent): HoldState {
  switch (event.type) {
    case "press":
      if (state.phase === "off") return { ...state, phase: "asking" };
      if (state.phase === "ready") return { ...state, phase: "recording", capped: false };
      return state;
    case "mic_ready":
      return state.phase === "asking" ? { ...state, phase: "ready", outcome: null } : state;
    case "mic_denied":
      return state.phase === "asking" ? { ...state, phase: "off", outcome: { kind: "denied" } } : state;
    case "mic_error":
      return state.phase === "asking" || state.phase === "ready" || state.phase === "recording"
        ? { ...state, phase: "off", outcome: { kind: "no_mic", message: event.message } }
        : state;
    case "release":
      return state.phase === "recording" ? { ...state, phase: "sending", capped: event.capped } : state;
    case "discard":
      return state.phase === "sending" ? { ...state, phase: after(event.micOpen), outcome: { kind: event.reason } } : state;
    case "reply": {
      if (state.phase !== "sending") return state;
      const response = event.response;
      const phase = after(event.micOpen);
      if (!response.heardTe.trim()) return { ...state, phase, outcome: { kind: "no_speech" } };
      const outcome: HoldOutcome = response.question ? { kind: "question", response } : { kind: "no_question", response };
      return { ...state, phase, outcome };
    }
    case "fail":
      return state.phase === "sending"
        ? { ...state, phase: after(event.micOpen), outcome: { kind: "failed", message: event.message, retryable: event.retryable } }
        : state;
    case "retry":
      // Also from off: the clip is kept after the microphone is turned off, and its answer still comes back.
      return (state.phase === "ready" || state.phase === "off") && state.outcome?.kind === "failed" && state.outcome.retryable
        ? { ...state, phase: "sending" }
        : state;
    case "new_call":
      return initialHold;
    case "dropped":
      return state.phase === "sending" ? { ...state, phase: "off" } : state;
    case "turn_off":
      return state.phase === "sending" ? state : { ...state, phase: "off" };
  }
}
