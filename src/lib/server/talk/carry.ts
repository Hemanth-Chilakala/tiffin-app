import type { Support, TalkWords } from "../../contracts";
import { log } from "../log";
import { letterReading } from "../roman";
import { sayYourWay } from "../say";
import { speakAs, transcribeClip } from "../sarvam";
import { carryElderTelugu } from "./carry-elder";
import { hear, type Hearing, type Transcribe } from "./carry-hear";
import { asSpoken, stopsTalk, type SpeakAs, type VoiceTry } from "./carry-voice";
import { fitSample } from "./carry-wav";
import { carryYoungEnglish, carryYoungTelugu } from "./carry-young";
import type { Carried, Carry, CarryInput, SpokenClip } from "./ports";

/**
 * Talk together, one turn: the recording goes in, what the other person hears comes out. Elder turns are carried as
 * /listen reads her Telugu, young turns as /say makes polite Telugu; each is spoken in the speaker's own voice and heard
 * back before it is released. A turn that fails any check is not carried, and nothing is spoken for it.
 */

export interface CarryParts {
  transcribe: Transcribe;
  speakAs: SpeakAs;
  say: typeof sayYourWay;
}

const REAL: CarryParts = { transcribe: transcribeClip, speakAs, say: sayYourWay };

/** For the evaluation scripts: what happened and where the time went. Never sent or logged. */
export interface CarryTrace {
  hearing?: Hearing;
  /** Milliseconds from the start, by stage. */
  timings: Record<string, number>;
  meanings?: string[];
  support?: (Support | null)[];
  said?: string;
  voice?: VoiceTry[];
}

export interface CarryContext {
  input: CarryInput;
  parts: CarryParts;
  /** The voice sample, fitted to what voice cloning takes. */
  sample: Uint8Array;
  mark: (stage: string) => void;
  trace?: CarryTrace;
  words: (text: string, lang: TalkWords["lang"]) => TalkWords;
  /** The speaker's own recording, for a turn said in the listener's language. */
  recording: () => SpokenClip;
}

export function makeCarry(parts: CarryParts = REAL) {
  return async (input: CarryInput, trace?: CarryTrace): Promise<Carried> => {
    const started = performance.now();
    const timings: Record<string, number> = trace?.timings ?? {};
    const mark = (stage: string) => (timings[stage] = Math.round(performance.now() - started));
    if (trace) trace.voice ??= [];
    const sample = fitSample(input.voice);
    const c: CarryContext = {
      input, parts, sample: sample ?? input.voice, mark, trace,
      words: (text, lang) => ({ lang, text, roman: lang === "te-IN" ? letterReading(text, input.elder) : null }),
      recording: () => asSpoken(input.audio.bytes),
    };
    let result: Carried;
    let hearing: Hearing | null = null;
    try {
      hearing = await hear(parts.transcribe, input.audio.bytes, input.audio.durationMs, input.from, input.elder);
      mark("heard");
      if (trace) trace.hearing = hearing;
      result = await carryHeard(hearing, c, sample !== null);
    } catch (err) {
      if (stopsTalk(err)) {
        log("talk_turn", { from: input.from, kind: "stopped", error: err instanceof Error ? err.name : "unknown" });
        throw err;
      }
      result = { kind: "again", reason: "failed", heard: null };
    }
    mark("total");
    log("talk_turn", {
      from: input.from, lang: hearing?.lang ?? null, kind: result.kind, reason: result.kind === "again" ? result.reason : null,
      own: result.kind === "ready" && result.own, ...Object.fromEntries(Object.entries(timings).map(([k, v]) => [`ms_${k}`, v])),
    });
    return result;
  };
}

async function carryHeard(h: Hearing, c: CarryContext, canSpeak: boolean): Promise<Carried> {
  switch (h.lang) {
    case "none":
      return { kind: "again", reason: "not_heard", heard: null };
    case "own":
      return carryYoungTelugu(h.te, h.en, c);
    case "en":
      // The elder said it in English herself: the young one hears her recording. Her words are already in their language.
      return { kind: "ready", heard: c.words(h.en, "en-IN"), said: null, own: true, backEn: null, spoken: c.recording(), question: Promise.resolve(null) };
    case "te":
      return canSpeak ? carryElderTelugu(h.te, c) : { kind: "again", reason: "failed", heard: c.words(h.te, "te-IN") };
    case "mix":
      return canSpeak ? carryYoungEnglish(h.text, c) : { kind: "again", reason: "failed", heard: c.words(h.text, "en-IN") };
  }
}

export const carry = makeCarry() satisfies Carry;
