import { z } from "zod";
import { paidCall } from "./client";
import { charCost, charCount, PRICE } from "./pricing";

const Response = z.object({ audio_b64: z.string().min(1) });

export const CLONE_MAX_CHARS = 1000;

/**
 * Speaks `text` in the voice of `reference`, a WAV of 5 to 15 s from someone who agreed to it, in either language.
 * The sample goes along with each request instead of being saved as a voice at Sarvam, so once our copy of the sample is
 * deleted nobody can use the voice again. That costs under a second a line. Returns WAV bytes, 22,050 Hz.
 */
export async function speakAs(reference: Uint8Array, text: string, language: "te-IN" | "en-IN", timeoutMs = 20_000): Promise<Uint8Array> {
  if (charCount(text) > CLONE_MAX_CHARS) throw new RangeError(`voice cloning takes at most ${CLONE_MAX_CHARS} characters`);
  const cost = charCost(text, PRICE.voiceClonePerThousandChars);
  const response = await paidCall({
    kind: "voice_clone",
    worstCase: cost,
    path: "/voices/clone",
    timeoutMs,
    body: () => {
      const form = new FormData();
      form.set("ref_audio", new Blob([reference as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "voice.wav");
      form.set("text", text);
      form.set("language_code", language);
      form.set("output_audio_codec", "wav");
      return form;
    },
    parse: (json) => Response.parse(json),
    cost: () => cost,
  });
  return new Uint8Array(Buffer.from(response.audio_b64, "base64"));
}
