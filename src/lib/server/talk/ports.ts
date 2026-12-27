import type { Phrase, TalkMode, TalkSide, TalkTurn, TalkWords } from "../../contracts";
import type { Elder } from "../checks/question";

/** How the parts of Talk together fit: the service keeps the talk, these do the language work and keep nothing. */

export interface Clip {
  bytes: Uint8Array;
  durationMs: number;
}

export interface SpokenClip extends Clip {
  envelope: { fps: number; values: number[] };
}

/** A finished turn, in both languages, for context. */
export interface Exchange {
  from: TalkSide;
  te: string;
  en: string;
}

export interface CarryInput {
  from: TalkSide;
  audio: Clip;
  /** The speaker's voice sample. */
  voice: Uint8Array;
  elder: Elder;
  /** At most the last six, oldest first. */
  recent: Exchange[];
  /** Questions already offered in this talk, in Telugu. */
  asked: string[];
}

export type Carried =
  | { kind: "again"; reason: NonNullable<TalkTurn["reason"]>; heard: TalkWords | null }
  | {
      kind: "ready";
      heard: TalkWords;
      /** Null only for an `own` turn whose meaning is not certain. */
      said: TalkWords | null;
      own: boolean;
      backEn: string | null;
      /** In the speaker's voice. For `own` turns, the recording itself. */
      spoken: SpokenClip;
      /** Elder turns only, and never a reason to keep the listener waiting. Resolves to null when nothing passed; never rejects. */
      question: Promise<Phrase | null>;
    };

/** src/lib/server/talk/carry.ts */
export type Carry = (input: CarryInput) => Promise<Carried>;

/** src/lib/server/talk/enrol.ts. The two words differ each time, so an old recording of someone cannot be used. */
export interface ConsentLine {
  words: TalkWords;
  /** What must be heard, in the script of the line. */
  mustHear: [string, string];
}
export type MakeLine = (side: TalkSide, names: { young: string; elder: Elder }, mode: TalkMode) => ConsentLine;
export type CheckVoice = (audio: Clip, line: ConsentLine) => Promise<{ ok: true } | { ok: false; reason: "too_short" | "line_not_heard" | "not_clear" }>;
export type ReadLine = (line: ConsentLine) => Promise<Uint8Array>;

/** src/lib/server/talk/partner.ts: the made-up Ammamma answers in Telugu, and is heard in English in the same made-up voice. */
export type AnswerAlone = (recent: Exchange[], asked: string[], day: number) => Promise<{
  heard: TalkWords;
  said: TalkWords;
  spoken: SpokenClip;
  /** Her Telugu, for the "her own words" button. */
  original: Uint8Array;
  question: Promise<Phrase | null>;
} | null>;
