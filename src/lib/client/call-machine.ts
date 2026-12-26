import { CALL_OPENING } from "../../content/call";
import type { Phrase, Support, Ticketed } from "../contracts";

/** The practice call, one step at a time. Pure, so it can be tested without a browser. */
export const MAX_TURNS = 8;
export const SAY_LIMIT_MS = 14_000;

export type Suggestion = Phrase & { ticket: string };
export type HerLine = { te: string; roman: string; en: string | null; support: Support };
export type CallPhase =
  /** Before the call. */
  | "ready"
  /** She is talking. */
  | "her"
  /** Your turn: a suggestion to say, or anything else. */
  | "you"
  | "recording"
  /** Your words are on their way to her. */
  | "sending"
  | "over";

export type CallState = {
  phase: CallPhase;
  /** Times you kept the call going after "Tinnava?" */
  turns: number;
  line: HerLine;
  suggestion: Suggestion | null;
  /** The next suggestion is ready, or has failed: either way it is no longer awaited. */
  settled: boolean;
  /** Her voice has finished, or could not play. */
  spoken: boolean;
  /** The last thing you said, as it was heard, in English letters. */
  heard: string | null;
  /** What you said was mostly English: the screen says so instead of showing English spelt out by a Telugu recogniser. */
  english: boolean;
  problem: string | null;
  /** This is her goodbye. */
  closing: boolean;
};

export type CallEvent =
  | { type: "call"; line: HerLine; suggestion: Suggestion }
  | { type: "spoken" }
  | { type: "record" }
  | { type: "send" }
  | { type: "nothing_heard" }
  /** The microphone was allowed only after the button was let go, so nothing was recorded yet. */
  | { type: "mic_allowed" }
  | { type: "failed"; message: string }
  | { type: "reply"; heard: string; english?: boolean; reply: Ticketed & { roman: string }; closing: boolean }
  | { type: "next"; for: string; en: string | null; support: Support; suggestion: Suggestion | null }
  /** They would rather say something of their own. */
  | { type: "own"; suggestion: Suggestion }
  | { type: "hang_up" };

const OK: Support = { status: "ok", reasons: [] };

export const initialCall: CallState = {
  phase: "ready", turns: 0, line: { te: "", roman: "", en: null, support: OK }, suggestion: null, settled: false, spoken: false, heard: null, english: false, problem: null, closing: false,
};

/** Your turn comes once she has finished and the next suggestion has arrived. After her goodbye, the call is over. */
function advance(s: CallState): CallState {
  if (s.phase !== "her" || !s.spoken || !s.settled) return s;
  return { ...s, phase: s.closing ? "over" : "you" };
}

export function callReducer(s: CallState, e: CallEvent): CallState {
  switch (e.type) {
    case "call":
      return { ...initialCall, phase: "her", line: e.line, suggestion: e.suggestion, settled: true };
    case "spoken":
      return s.phase === "her" ? advance({ ...s, spoken: true }) : s;
    case "record":
      return s.phase === "you" ? { ...s, phase: "recording", problem: null } : s;
    case "send":
      return s.phase === "you" || s.phase === "recording" ? { ...s, phase: "sending", problem: null } : s;
    case "nothing_heard":
      return s.phase === "sending" || s.phase === "recording" ? { ...s, phase: "you", problem: "She could not hear that. Hold the lid and try again." } : s;
    case "mic_allowed":
      return s.phase === "you" ? { ...s, problem: "The microphone is ready. Hold the lid again and speak." } : s;
    case "failed":
      return s.phase === "sending" || s.phase === "recording" ? { ...s, phase: "you", problem: e.message } : s;
    case "reply":
      return s.phase === "sending"
        ? { ...s, phase: "her", turns: s.turns + 1, heard: e.heard, english: e.english ?? false, line: { te: e.reply.te, roman: e.reply.roman, en: null, support: OK }, settled: false, spoken: false, closing: e.closing }
        : s;
    case "next":
      // A late answer about an older line is ignored.
      if (s.line.te !== e.for || s.settled) return s;
      return advance({ ...s, settled: true, line: { ...s.line, en: e.en, support: e.support }, suggestion: e.suggestion ?? CALL_OPENING.more });
    case "own":
      return s.phase === "you" ? { ...s, suggestion: e.suggestion, problem: null } : s;
    case "hang_up":
      return s.phase === "ready" ? s : { ...s, phase: "over" };
  }
}
