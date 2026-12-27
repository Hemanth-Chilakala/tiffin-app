import { z } from "zod";
import { paidCall } from "./client";
import { charCost, PRICE } from "./pricing";

const Response = z.object({ audios: z.array(z.string()).min(1) });

export const SLOW_PACE = 0.75;

/** Bulbul v4 Flash. Returns WAV bytes. */
export async function speak(
  words: string, pace = SLOW_PACE, speaker = "pooja_te_conversation", timeoutMs = 20_000, language: "te-IN" | "en-IN" = "te-IN",
): Promise<Uint8Array> {
  const text = words.slice(0, 2500);
  const response = await paidCall({
    kind: "tts_bulbul_v4_flash",
    worstCase: charCost(text, PRICE.ttsFlashPerThousandChars),
    path: "/text-to-speech",
    contentType: "application/json",
    timeoutMs,
    body: () =>
      JSON.stringify({
        text,
        language_code: language,
        model: "bulbul:v4-flash",
        speaker,
        pace,
        speech_sample_rate: "24000",
        output_audio_codec: "wav",
      }),
    parse: (json) => Response.parse(json),
    cost: () => charCost(text, PRICE.ttsFlashPerThousandChars),
  });
  return new Uint8Array(Buffer.from(response.audios[0]!, "base64"));
}
