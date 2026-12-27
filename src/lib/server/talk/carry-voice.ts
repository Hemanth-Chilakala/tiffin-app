import { AppError } from "../errors";
import { BusyError, SarvamError } from "../sarvam/client";
import { readWavLevels } from "../wav-levels";
import { echoFailures, spokenForm, lengthFits, type EchoFailure, type Lang } from "./carry-echo";
import type { Transcribe } from "./carry-hear";
import { durationMs, readPcm, trimSilence } from "./carry-wav";
import type { SpokenClip } from "./ports";

export type SpeakAs = (reference: Uint8Array, text: string, language: Lang, timeoutMs?: number) => Promise<Uint8Array>;

export interface VoiceTry {
  text: string;
  ms: number;
  heard: string;
  failures: EchoFailure[];
}

/**
 * Out of budget, paused, out of credit at Sarvam, or busy: saying it again cannot help, so the turn throws and the phone
 * says why, instead of asking an elder to repeat herself for nothing.
 */
export function stopsTalk(err: unknown): boolean {
  return err instanceof BusyError || (err instanceof AppError && (err.code === "budget" || err.code === "paused")) || (err instanceof SarvamError && err.status === 402);
}

/** A failed attempt is only a failed attempt, unless it is one of those. */
export function unlessStopping<T>(fallback: T): (err: unknown) => T {
  return (err) => {
    if (stopsTalk(err)) throw err;
    return fallback;
  };
}

const CLONE_TIMEOUT_MS = 8000;
/** An elder whose copied voice fails twice is heard in her own recording instead; the young one has no such way out. */
const TRIES: Record<Lang, number> = { "en-IN": 2, "te-IN": 3 };

/** The clip as the listener gets it: silence trimmed, with its length and loudness. */
export function asSpoken(wav: Uint8Array): SpokenClip {
  const trimmed = trimSilence(wav);
  return { bytes: trimmed, ...readWavLevels(trimmed) };
}

/**
 * `text` in the speaker's own voice, released only once speech recognition hears it saying the same: numbers, "not",
 * names, nothing twice and nothing cut off. Tried again once or twice, then null, and nothing is spoken in a copied voice.
 */
export async function voiced(
  speakAs: SpeakAs, transcribe: Transcribe, sample: Uint8Array, text: string, lang: Lang, tries: VoiceTry[] = [],
): Promise<SpokenClip | null> {
  // "₹5000" and "80%" go to the voice in words, in the language of the line.
  const said = spokenForm(text, lang);
  for (let i = 0; i < TRIES[lang]; i++) {
    const wav = trimSilence(await speakAs(sample, said, lang, CLONE_TIMEOUT_MS));
    const pcm = readPcm(wav);
    const ms = pcm ? durationMs(pcm) : 0;
    // A clip far too long or short for its words is tried again at once, without waiting to hear it.
    if (!pcm || !lengthFits(ms, text, lang)) {
      tries.push({ text, ms, heard: "", failures: ["length"] });
      continue;
    }
    const heard = (await transcribe(wav, "audio/wav", ms, { language: lang })).text;
    const failures = echoFailures(text, heard, ms, lang);
    tries.push({ text, ms, heard, failures });
    if (!failures.length) return { bytes: wav, ...readWavLevels(wav) };
  }
  return null;
}
