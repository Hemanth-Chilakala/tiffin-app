import { z } from "zod";
import type { Segment, Story } from "../../contracts";
import { checkMeaning } from "../checks/meaning";
import { judgeCandidates, pickPlainer, type Candidate } from "../checks/question";
import { chooseRoman, addressed, restoreAddressEn, transliterateOrNull } from "../roman";
import { chatJson } from "../sarvam";
import type { DraftSegment } from "./segments";

type Elder = Story["elder"];

function flatSchema(keys: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: keys,
    properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])),
  };
}

const Strings = z.record(z.string(), z.string());

/** Translates every segment by its id in one structured reply, plus a short English title. */
export async function translateSegments(segments: DraftSegment[], elder: Elder): Promise<{ en: Record<string, string>; title: string }> {
  const keys = [...segments.map((s) => s.id), "title"];
  const lines = segments.map((s) => `${s.id}: ${s.te}`).join("\n");
  const { value } = await chatJson({
    messages: [
      {
        role: "system",
        content: `An elder of a family, whom the grandchild calls "${elder.roman}" (${elder.te}), told a story in Telugu. It was transcribed by speech recognition and split into numbered lines.
Translate each line into faithful, plain English, in the first person as it was said. Keep every number, name, person, place and "not". Add nothing; leave nothing out; do not merge or move lines.
Telugu often leaves out who did it; the verb ending says so. -ాను and -ేదాన్ని are "I", -ాం and -ేవాళ్ళం are "we", -ారు and -ేవారు are "he", "she" or "they" with respect, -ాడు is "he", -ింది is "she" or "it". Never turn he, she or they into I. కన్నా, నాన్నా or బంగారం said to the grandchild is only "dear".
Write the English in English letters only.
Reply in JSON with one key per line id, holding that line's English, and "title": a short neutral English title for the story (at most six words).`,
      },
      { role: "user", content: lines },
    ],
    jsonSchema: flatSchema(keys),
    schemaName: "story_translation",
    schema: Strings.refine((r) => keys.every((k) => typeof r[k] === "string")),
    maxTokens: 300 + 80 * segments.length,
    temperature: 0.2,
    timeoutMs: 60_000,
  });
  const { title, ...en } = value;
  return { en, title: (title ?? "").trim() };
}

/** Checks each segment on its own, a few at a time. */
export async function checkSegments(segments: (DraftSegment & { en: string })[], elder: Elder): Promise<Segment[]> {
  const out: Segment[] = new Array(segments.length);
  let next = 0;
  async function worker() {
    while (next < segments.length) {
      const i = next++;
      const s = segments[i]!;
      const support = s.en.trim()
        ? await checkMeaning(s.te, s.en, [elder.roman])
        : { status: "listen" as const, reasons: ["missing" as const] };
      out[i] = { id: s.id, startMs: s.startMs, endMs: s.endMs, te: s.te, en: s.en, support };
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, segments.length) }, worker));
  return out;
}

const QUESTION_CANDIDATES = 4;

export interface StoryQuestionDraft {
  id: string;
  segmentId: string;
  te: string;
  roman: string;
  en: string;
  whyEn: string;
}

/**
 * Two questions, each from a segment that passed its checks, preferably from different segments.
 * Candidates go through the same guards and Prism checks as live questions.
 */
export async function writeQuestions(segments: Segment[], elder: Elder): Promise<StoryQuestionDraft[]> {
  const usable = segments.filter((s) => s.support.status === "ok");
  if (usable.length === 0) return [];
  const keys = Array.from({ length: QUESTION_CANDIDATES }, (_, i) =>
    ["segment", "te", "en", "roman", "detail", "why"].map((f) => `q${i + 1}_${f}`),
  ).flat();
  const { value } = await chatJson({
    messages: [
      {
        role: "system",
        content: `A grandchild who understands only a little Telugu wants to ask an elder of their family, whom they call "${elder.roman}" (${elder.te}), about a story the elder told.
You get the story as numbered lines in Telugu with English. Suggest ${QUESTION_CANDIDATES} questions the grandchild could ask next time they call, each about a concrete detail the elder left open in one line.
Reply in JSON with, for each question n from 1 to ${QUESTION_CANDIDATES}:
- qn_segment: the id of the line it comes from
- qn_te: the question in natural spoken Telugu script, three to six words
- qn_en: its English meaning
- qn_roman: the question in easy English letters
- qn_detail: the words of that line it follows up on, copied exactly in Telugu script
- qn_why: one short English sentence on what was left open, for the grandchild
Rules: correct spoken grammar, with one question word and a plain verb ("ఎలా ఉండేది?", "ఏం చేశారు?"), or for a yes or no question no question word at all ("నచ్చిందా?"); "what" is ఏం or ఏమి, and ఏ comes only right before a noun ("ఏ ఊరు?"). For the old days use past forms such as ఉండేది, not ఉంది. Respectful Telugu with మీరు, మీ, మీకు and respectful verb forms; never నువ్వు, నీ, నీకు or informal endings. To address the elder use exactly ${elder.te}, or do not address them. Only a question, never praise. Do not assume anything the elder did not say. When asking about something another person did, name that person (మీ నానమ్మ, మీ అమ్మగారు) instead of saying మీరు. Never assume how something ended: if the outcome was not said, ask what happened, naming the event. Use lines from different parts of the story.`,
      },
      { role: "user", content: usable.map((s) => `${s.id}: ${s.te}\n${s.id} English: ${s.en}`).join("\n") },
    ],
    jsonSchema: flatSchema(keys),
    schemaName: "story_questions",
    schema: Strings.refine((r) => keys.every((k) => typeof r[k] === "string")),
    maxTokens: 900,
    temperature: 0.4,
    timeoutMs: 60_000,
  });

  const byId = new Map(usable.map((s) => [s.id, s]));
  const drafts = Array.from({ length: QUESTION_CANDIDATES }, (_, i) => {
    const get = (f: string) => (value[`q${i + 1}_${f}`] ?? "").trim();
    const en = restoreAddressEn(get("en"), elder);
    return { segmentId: get("segment"), ...addressed(get("te"), get("roman"), elder), en, detail: get("detail"), why: get("why") };
  }).filter((d) => byId.has(d.segmentId) && d.te && d.en && d.why);

  // Each candidate is judged against its own line.
  const judged = await Promise.all(
    drafts.map(async (d) => {
      const segment = byId.get(d.segmentId)!;
      const candidate: Candidate = { te: d.te, en: d.en, detail: d.detail };
      const [verdict] = await judgeCandidates([candidate], segment.te, segment.en, elder);
      return { d, verdict: verdict! };
    }),
  );
  const passing = judged.filter((j) => j.verdict.failures.length === 0).map((j) => j.d);
  // Plainer questions (only "generic") make up the two when too few pass; never anything else that failed.
  const plainer = judged
    .filter((j) => pickPlainer([j.verdict]) !== null)
    .sort((a, b) => (a.verdict.scores.generic ?? 1) - (b.verdict.scores.generic ?? 1))
    .map((j) => j.d);
  const chosen: typeof passing = [];
  for (const d of passing) if (chosen.length < 2 && !chosen.some((c) => c.segmentId === d.segmentId)) chosen.push(d);
  for (const d of [...passing, ...plainer]) if (chosen.length < 2 && !chosen.includes(d)) chosen.push(d);

  return Promise.all(
    chosen.map(async (d, i) => ({
      id: `q${i + 1}`,
      segmentId: d.segmentId,
      te: d.te,
      roman: (await chooseRoman(d.te, elder, d.roman, () => transliterateOrNull(d.te, 10_000))).roman,
      en: d.en,
      whyEn: d.why,
    })),
  );
}
