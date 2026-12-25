import { z } from "zod";
import { paidCall } from "../src/lib/server/sarvam/client";
import { charCost, PRICE } from "../src/lib/server/sarvam/pricing";
import { readWav, trimSilence, type Pcm } from "./wav";

export interface Voice {
  speaker: string;
  pace: number;
  pitch: number;
}

/**
 * Chosen from the Telugu Bulbul v4 Flash voices on docs.sarvam.ai (voices page). The docs give no age for any voice,
 * so the grandmother voice was chosen from an audition of four (scripts/demo-audio.ts --audition), not from a description.
 */
export const VOICES = {
  ammamma: { speaker: process.env.AMMAMMA_VOICE || "mounika_te_narration", pace: 0.85, pitch: Number(process.env.AMMAMMA_PITCH ?? -0.15) },
  learner: { speaker: "kavitha_te_conversation", pace: 0.75, pitch: 0 },
} as const satisfies Record<string, Voice>;

const TtsResponse = z.object({ audios: z.array(z.string()).min(1) });

/** Bulbul v4 Flash through the app's paid-call client and ledger, with the voice chosen by the caller. Silence trimmed. */
export async function synthesise(text: string, voice: Voice, sampleRate: number): Promise<Pcm> {
  const response = await paidCall({
    kind: "tts_bulbul_v4_flash",
    worstCase: charCost(text, PRICE.ttsFlashPerThousandChars),
    path: "/text-to-speech",
    contentType: "application/json",
    timeoutMs: 30_000,
    body: () =>
      JSON.stringify({
        text,
        language_code: "te-IN",
        model: "bulbul:v4-flash",
        speaker: voice.speaker,
        pace: voice.pace,
        pitch: voice.pitch,
        speech_sample_rate: String(sampleRate),
        output_audio_codec: "wav",
      }),
    parse: (json) => TtsResponse.parse(json),
    cost: () => charCost(text, PRICE.ttsFlashPerThousandChars),
  });
  const pcm = readWav(new Uint8Array(Buffer.from(response.audios[0]!, "base64")));
  if (pcm.sampleRate !== sampleRate) throw new Error(`expected ${sampleRate} Hz, got ${pcm.sampleRate}`);
  return trimSilence(pcm);
}
