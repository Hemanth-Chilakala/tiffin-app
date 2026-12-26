import { z } from "zod";
import { paidCall } from "./client";
import { charCost, charCount, PRICE } from "./pricing";

const Response = z.object({ translated_text: z.string() });

/**
 * Mayura knows everyday and formal speech in 11 languages; Sarvam Translate knows 22 languages, formal only.
 * Both change facts now and then, so nothing from here reaches a page before `checkMeaning` or the like has passed it.
 */
const MODELS = { "mayura:v1": 1000, "sarvam-translate:v1": 2000 } as const;

export interface TranslateInput {
  text: string;
  from: string;
  to: string;
  model: keyof typeof MODELS;
  /** Only Mayura takes a mode other than formal. */
  mode?: "formal" | "modern-colloquial" | "classic-colloquial" | "code-mixed";
  /** Who is speaking. Several languages say "I went" differently for a woman and a man, and the models guess a woman. */
  speakerGender?: "Male" | "Female";
  timeoutMs?: number;
}

export async function translate({ text, from, to, model, mode = "formal", speakerGender, timeoutMs = 10_000 }: TranslateInput): Promise<string> {
  if (charCount(text) > MODELS[model]) throw new RangeError(`${model} takes at most ${MODELS[model]} characters`);
  const cost = charCost(text, PRICE.translatePerThousandChars);
  const response = await paidCall({
    kind: "translate",
    worstCase: cost,
    path: "/translate",
    contentType: "application/json",
    timeoutMs,
    body: () => JSON.stringify({ input: text, source_language_code: from, target_language_code: to, model, mode, speaker_gender: speakerGender }),
    parse: (json) => Response.parse(json),
    cost: () => cost,
  });
  return response.translated_text.trim();
}
