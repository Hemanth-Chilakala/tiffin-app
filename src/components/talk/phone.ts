import type { RefObject } from "react";
import type { TalkInvite, TalkState } from "@/lib/contracts";

/** What the talk screens need to know about this phone. The real one comes from useTalk; tests and drafts can hand in any. */
export type Doing = "needs_voice" | "asking_mic" | "reading" | "checking_voice" | "waiting_for_them" | "ready" | "recording" | "sending" | "playing";
export type Trouble =
  | "denied" | "no_mic" | "too_short" | "no_speech" | "line_not_heard" | "not_clear" | "offline" | "busy" | "budget" | "failed";

/** The elder's phone before it belongs to the talk. */
export type JoinPhone = {
  status: "looking" | "ready" | "joining" | "joined" | "used" | "closed" | "broken" | "offline";
  names: TalkInvite | null;
  /** The tap that says yes, which also lets the phone play sound later. */
  join: () => void;
};

export type TalkPhone = {
  state: TalkState | null;
  /** "invalid": the link opens no talk. "ended": it was there, and is over. */
  connection: "ok" | "trying" | "ended" | "expired" | "invalid";
  /** This phone ended it, and the server has said that everything is removed. */
  endedHere?: boolean;
  doing: Doing;
  trouble: Trouble | null;
  /** The server's own words for a refusal, when it sent some. */
  message: string | null;
  /** The turn being heard right now. */
  playing: { turnId: string; kind: "voice" | "original" } | null;
  /** The browser refused to play by itself. */
  tapToHear: boolean;
  /** Counts down near the end of a recording. */
  secondsLeft: number | null;
  /** Loudness of the microphone, 0 to 1. */
  level: () => number;
  /** Loudness of what is playing, for her mouth. */
  voiceLevel: RefObject<number>;
  startReading: () => void;
  stopReading: () => void;
  playLine: () => void;
  press: () => void;
  release: () => void;
  cancel: () => void;
  resume: () => void;
  replay: (turnId: string, kind: "voice" | "original") => void;
  end: () => void;
  /** A recording that never got through can be sent again as it is. */
  canRetry?: boolean;
  retry?: () => void;
};
