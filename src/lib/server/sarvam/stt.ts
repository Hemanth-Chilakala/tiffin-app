import { z } from "zod";
import { paidCall } from "./client";
import { sttCost } from "./pricing";

export const REST_MAX_SECONDS = 30;

export const Word = z.object({ text: z.string(), start: z.number().nullable(), end: z.number().nullable() });
export type Word = z.infer<typeof Word>;

const RestResponse = z.object({
  transcript: z.string(),
  language_code: z.string().nullable().optional(),
  language_probability: z.number().nullable().optional(),
  words: z.array(Word).optional(),
});

export interface Transcript {
  text: string;
  words: Word[];
  /** The language Saaras heard, when it was asked to detect it, and how sure it was (0 to 1). */
  language: string | null;
  languageProbability: number | null;
}

export interface ClipOptions {
  /** "translate" gives English and no word times. */
  mode?: "transcribe" | "translate" | "codemix";
  /** "unknown" lets Saaras detect the language. */
  language?: "te-IN" | "en-IN" | "unknown";
}

/**
 * Saaras v4 over REST, for clips of 30 s or less. Pass the duration read from the file when known;
 * otherwise the clip is reserved and settled at the 30 s maximum.
 */
export async function transcribeClip(
  audio: Uint8Array, mime: string, durationMs: number | null, { mode = "transcribe", language = "te-IN" }: ClipOptions = {},
): Promise<Transcript> {
  const seconds = durationMs === null ? REST_MAX_SECONDS : Math.min(durationMs / 1000, REST_MAX_SECONDS);
  const result = await paidCall({
    kind: "stt_rest",
    worstCase: sttCost(seconds),
    path: "/speech-to-text",
    timeoutMs: 15_000,
    body: () => {
      const form = new FormData();
      form.set("file", new Blob([audio as Uint8Array<ArrayBuffer>], { type: mime }), `clip.${extension(mime)}`);
      form.set("model", "saaras:v4");
      form.set("mode", mode);
      form.set("language_code", language);
      // Word times are refused in translate mode.
      if (mode !== "translate") form.set("timestamp_granularity", "word");
      return form;
    },
    parse: (json) => RestResponse.parse(json),
    cost: () => sttCost(seconds),
  });
  return {
    text: result.transcript.trim(), words: result.words ?? [], language: result.language_code ?? null, languageProbability: result.language_probability ?? null,
  };
}

export function extension(mime: string): string {
  if (mime.includes("wav")) return "wav";
  if (mime.includes("webm")) return "webm";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("mpeg")) return "mp3";
  return "bin";
}
