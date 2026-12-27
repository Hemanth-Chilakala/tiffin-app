/**
 * Speaks every turn of eval/talk/turns.ts with its Bulbul v4 Flash voice, once, into .data/eval-talk/clips/ (git-ignored),
 * and makes the two made-up voice samples. No real person's voice is used.
 *   STORE=local SPEND_ACTOR=eval node --env-file=.env scripts/run-ts.mjs eval/talk/make-clips.ts
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { paidCall } from "../../src/lib/server/sarvam/client";
import { charCost, PRICE } from "../../src/lib/server/sarvam/pricing";
import { DEV, UNSEEN } from "./turns";

export const CLIPS = ".data/eval-talk/clips";
export const ELDER_SAMPLE = ".data/eval-talk/elder-sample.wav";
export const YOUNG_SAMPLE = ".data/eval-talk/young-sample.wav";
const SAMPLE_TE = "నమస్కారం, నేను మీ అమ్మమ్మని. ఈరోజు పొద్దున్నే లేచి గుడికి వెళ్ళి వచ్చాను. తర్వాత కూరగాయలు తెచ్చుకుని వంట చేశాను. మధ్యాహ్నం కాసేపు పడుకున్నాను, సాయంత్రం పక్కింటి వాళ్ళతో మాట్లాడాను.";
const SAMPLE_EN = "Hi, this is a test voice for Tiffin. I had a long day at work today, but I am happy to be home now. It rained the whole evening, so I made some tea and sat by the window. Tell me, what did you cook today, and how is everyone at home?";

const Tts = z.object({ audios: z.array(z.string()).min(1) });

async function bulbul(text: string, lang: "te-IN" | "en-IN", speaker: string, rate: number): Promise<Uint8Array> {
  const cost = charCost(text, PRICE.ttsFlashPerThousandChars);
  const r = await paidCall({
    kind: "tts_bulbul_v4_flash", worstCase: cost, path: "/text-to-speech", contentType: "application/json", timeoutMs: 30_000,
    body: () => JSON.stringify({ text, language_code: lang, model: "bulbul:v4-flash", speaker, pace: 1, speech_sample_rate: String(rate), output_audio_codec: "wav" }),
    parse: (json) => Tts.parse(json),
    cost: () => cost,
  });
  return new Uint8Array(Buffer.from(r.audios[0]!, "base64"));
}

mkdirSync(CLIPS, { recursive: true });
const todo = [...DEV, ...UNSEEN].filter((c) => !existsSync(`${CLIPS}/${c.id}.wav`));
for (let i = 0; i < todo.length; i += 3) {
  await Promise.all(todo.slice(i, i + 3).map(async (c) => {
    writeFileSync(`${CLIPS}/${c.id}.wav`, await bulbul(c.text, c.lang, c.speaker, 16000));
    console.log("made", c.id);
  }));
}
if (!existsSync(ELDER_SAMPLE)) {
  writeFileSync(ELDER_SAMPLE, await bulbul(SAMPLE_TE, "te-IN", "kavitha_te_narration", 22050));
  console.log("made elder sample");
}
if (!existsSync(YOUNG_SAMPLE)) {
  writeFileSync(YOUNG_SAMPLE, await bulbul(SAMPLE_EN, "en-IN", "pooja_te_conversation", 24000));
  console.log("made young sample");
}
