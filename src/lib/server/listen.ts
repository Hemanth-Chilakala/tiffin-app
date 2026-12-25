import { z } from "zod";
import type { ListenResponse, Support } from "../contracts";
import { checkMeaning } from "./checks/meaning";
import { guardQuestion, judgeCandidates, pickQuestion, type Candidate, type CandidateVerdict, type Elder } from "./checks/question";
import { chooseRoman, restoreAddressEn, transliterateOrNull } from "./roman";
import { chatJson, transcribeClip } from "./sarvam";
import { hasTelugu, words } from "./text/telugu";

const CANDIDATES = 3;
const ROMAN_TIMEOUT_MS = 1500;

const keys = ["english", ...Array.from({ length: CANDIDATES }, (_, i) => [`q${i + 1}_te`, `q${i + 1}_en`, `q${i + 1}_roman`, `q${i + 1}_detail`]).flat()];
/** Flat on purpose: nested arrays made structured output stall in testing. */
const JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: keys,
  properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])),
};
const Reply = z.record(z.string(), z.string()).refine((r) => keys.every((k) => typeof r[k] === "string"));

function systemPrompt(elder: Elder): string {
  const name = `"${elder.roman}"`;
  return `You help a grandchild who understands only a little Telugu talk on a phone call with an elder of their family.
The grandchild calls this elder ${name}, written ${elder.te}. Refer to the elder only by that word. You get what ${name} just said, from speech recognition, and sometimes a few earlier lines in English.

Reply in JSON with these keys:
- english: a faithful English translation of what ${name} just said, in the first person as it was said. Keep every number, name, person, place and "not". Add nothing and leave nothing out.
- q1_te, q2_te, q3_te: three different questions the grandchild could ask ${name} next, in natural spoken Telugu script.
- q1_en, q2_en, q3_en: the English meaning of each question.
- q1_roman, q2_roman, q3_roman: each question in easy English letters, as it is pronounced.
- q1_detail, q2_detail, q3_detail: the words from what ${name} just said that each question follows up on, copied exactly in Telugu script.

Rules for every question:
- Ask about one concrete detail ${name} just mentioned and left open: who, where, when, what it looked like, what happened next.
- Three to six words. Simple everyday Telugu, the way a grandchild speaks.
- Respectful: మీరు, మీ, మీకు and respectful verb forms such as -ారా and -ండి. Never నువ్వు, నీ, నీకు or informal verb endings.
- To address ${name}, use exactly ${elder.te}, or do not address them at all. Never any other word for them.
- Only a question. No praise, no admiration, no comment on them.
- Do not assume anything ${name} did not say. Never assume how something ended: if the outcome was not said, ask what happened, naming the event ("what happened after Ramu fell in?").
- Keep any number exactly as it was said.`;
}

export interface ListenInput {
  audio: Uint8Array;
  mime: string;
  durationMs: number | null;
  elder: Elder;
  recent: string[];
}

/** For the evaluation scripts: why each candidate passed or failed. Never sent to the browser or logged. */
export interface ListenTrace {
  verdicts: CandidateVerdict[];
}

/**
 * Hold-to-listen: one clip in, the meaning and at most one question out.
 * Saaras v4 (Telugu), then sarvam-105b-conversations, then the checks with the roman reading in parallel.
 */
export async function listen(input: ListenInput, trace?: ListenTrace): Promise<ListenResponse> {
  const start = performance.now();
  const transcript = await transcribeClip(input.audio, input.mime, input.durationMs);
  const speech = performance.now() - start;
  const heardTe = transcript.text;

  if (!hasTelugu(heardTe) || words(heardTe).length < 2) {
    return result(heardTe, null, { status: "listen", reasons: ["unclear_audio"] }, null, speech, 0, 0, start);
  }

  const languageStart = performance.now();
  const recent = input.recent.length ? `Earlier in the call, in English:\n${input.recent.join("\n")}\n\n` : "";
  const { value } = await chatJson({
    messages: [
      { role: "system", content: systemPrompt(input.elder) },
      { role: "user", content: `${recent}What ${input.elder.roman} just said:\n${heardTe}` },
    ],
    jsonSchema: JSON_SCHEMA,
    schemaName: "listen_reply",
    schema: Reply,
    maxTokens: 500,
    temperature: 0.3,
  });
  const language = performance.now() - languageStart;
  const heardEn = (value.english ?? "").trim();
  const candidates: (Candidate & { roman: string })[] = Array.from({ length: CANDIDATES }, (_, i) => ({
    te: (value[`q${i + 1}_te`] ?? "").trim(),
    en: (value[`q${i + 1}_en`] ?? "").trim(),
    roman: (value[`q${i + 1}_roman`] ?? "").trim(),
    detail: (value[`q${i + 1}_detail`] ?? "").trim(),
  })).filter((c) => c.te && c.en);

  const checksStart = performance.now();
  // The candidate most likely to win is transliterated while Prism runs; another winner is transliterated after.
  const likely = pickQuestion(candidates.map((c) => ({ candidate: c, failures: guardQuestion(c, heardTe, input.elder), scores: {} })));
  const likelyRoman = likely ? transliterateOrNull(likely.te, ROMAN_TIMEOUT_MS) : Promise.resolve(null);
  const [support, verdicts] = await Promise.all([
    checkMeaning(heardTe, heardEn, [input.elder.roman]),
    judgeCandidates(candidates, heardTe, heardEn, input.elder),
  ]);
  if (trace) trace.verdicts = verdicts;
  const chosen = pickQuestion(verdicts) as (typeof candidates)[number] | null;
  let question: ListenResponse["question"] = null;
  if (chosen) {
    const transliterated = chosen === likely ? await likelyRoman : await transliterateOrNull(chosen.te, ROMAN_TIMEOUT_MS);
    question = {
      te: chosen.te,
      roman: chooseRoman(chosen.te, input.elder, transliterated, chosen.roman),
      en: restoreAddressEn(chosen.en, input.elder),
    };
  }
  return result(heardTe, heardEn || null, support, question, speech, language, performance.now() - checksStart, start);
}

function result(
  heardTe: string, heardEn: string | null, support: Support, question: ListenResponse["question"],
  speech: number, language: number, checks: number, start: number,
): ListenResponse {
  return {
    heardTe,
    heardEn,
    support,
    question,
    timingsMs: { speech: Math.round(speech), language: Math.round(language), checks: Math.round(checks), total: Math.round(performance.now() - start) },
  };
}
