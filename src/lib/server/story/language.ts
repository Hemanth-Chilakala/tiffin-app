import { z } from "zod";
import type { Segment, Story, Support } from "../../contracts";
import { checkMeaning } from "../checks/meaning";
import { aboutThem, isKind, judgeCandidates, namesDetail, openQuestion, pickPlainer, questionRank, rejectionNotes, type Candidate, type CandidateVerdict } from "../checks/question";
import { situationFromWords, situationOf } from "../checks/situation";
import { speakerNamed } from "../checks/possessive";
import { sameQuestion } from "../listen";
import { chooseRoman, addressed, restoreAddressEn, transliterateOrNull } from "../roman";
import { BusyError, chatJson } from "../sarvam";
import { hasStrayScript } from "../text/one-script";
import { letters } from "../text/telugu";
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
Translate each line into faithful, plain English, in the first person as it was said. Keep every number, name, person, place and "not". Add nothing; leave nothing out; do not merge or move lines. Each line should read as something a person would say in English ("It was red, but half the paint was gone."), not word for word.
Telugu often leaves out who did it; the verb ending says so. -ాను and -ేదాన్ని are "I", -ాం and -ేవాళ్ళం are "we", -ారు and -ేవారు are "he", "she" or "they" with respect, -ాడు is "he", -ింది is "she" or "it". Never turn he, she or they into I. మీ before a relative is "your" (మీ తాతయ్య is "your grandfather"), and మా is "my" or "our". కన్నా, నాన్నా or బంగారం said to the grandchild is only "dear".
${elder.roman} is the one speaking, so a line never names ${elder.roman} unless the Telugu does. అమ్మ alone is the speaker's own mother: "my mother".
Write the English in English letters only.
Reply in JSON with one key per line id, holding that line's English, and "title": a short English title for the story (at most six words). It is ${elder.roman}'s story, told to the family, so the title names ${elder.roman} and never says "my", "I" or "our": "${elder.roman}'s red bicycle", "${elder.roman} and the rainy day".`,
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
  const told = new Map(segments.map((s) => [s.id, s.te]));
  // A line or title in another script is left out: an empty line is shown as one to compare with their voice.
  const english = Object.fromEntries(Object.entries(en).map(([id, line]) => [id, hasStrayScript(line, "latin") ? "" : speakerNamed(told.get(id) ?? "", line, elder).english]));
  return { en: english, title: storyTitle(title ?? "", elder) };
}

/**
 * The title is read by the family, about the elder: "My Old Bicycle Story" (seen 26 Dec on the sample) speaks as the
 * elder. A first-person opening becomes the elder's name; any other "I" or "my" drops the title rather than guess.
 */
export function storyTitle(title: string, elder: Elder): string {
  const t = title.trim().replace(/^["']|["']$/g, "");
  if (!t || hasStrayScript(t, "latin")) return "";
  const named = t.replace(/^(my|our)\s+/i, `${elder.roman}'s `);
  return /\b(I|me|my|our|we|us)\b/i.test(named) ? "" : named;
}

/** A segment whose check has run: it passed, or it says why not. A new segment has neither. */
export function isChecked(s: { support?: Support }): boolean {
  return !!s.support && (s.support.status === "ok" || s.support.reasons.length > 0);
}

/** Said when Sarvam stayed busy for too long: the line was never checked, so it is shown as one to compare with their voice. */
const NOT_CHECKED: Support = { status: "listen", reasons: ["changed"] };

export interface CheckOptions {
  /** Called as each segment's check finishes, so a later run does not pay for it again. */
  onChecked?: (segment: Segment) => Promise<void>;
  /** Sarvam has been busy for too long: lines it turns away are kept, marked as not checked, instead of waiting more. */
  makeDo?: boolean;
}

/**
 * Checks each segment on its own, a few at a time, skipping any already checked. After the first failure no new
 * check starts; the ones already running finish (and are passed to `onChecked`) before the failure is thrown.
 */
export async function checkSegments(
  segments: (DraftSegment & { en: string; support?: Support })[], elder: Elder, options: CheckOptions = {},
): Promise<Segment[]> {
  const out: Segment[] = new Array(segments.length);
  let next = 0;
  let failure: { err: unknown } | null = null;
  async function worker() {
    while (next < segments.length && !failure) {
      const i = next++;
      const s = segments[i]!;
      const base = { id: s.id, startMs: s.startMs, endMs: s.endMs, te: s.te, en: s.en };
      if (s.support && isChecked(s)) {
        out[i] = { ...base, support: s.support };
        continue;
      }
      let support: Support;
      try {
        const before = segments[i - 1];
        support = s.en.trim() ? await checkMeaning(s.te, s.en, [elder.roman], before?.en.trim() ? { te: before.te, en: before.en } : undefined) : { status: "listen", reasons: ["missing"] };
        if (support.status === "ok" && speakerNamed(s.te, s.en, elder).mismatch) support = { status: "listen", reasons: ["name"] };
      } catch (err) {
        if (!(options.makeDo && err instanceof BusyError)) {
          failure ??= { err };
          return;
        }
        support = NOT_CHECKED;
      }
      out[i] = { ...base, support };
      try {
        await options.onChecked?.(out[i]!);
      } catch (err) {
        failure ??= { err };
        return;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, segments.length) }, worker));
  if (failure) throw (failure as { err: unknown }).err;
  return out;
}

const QUESTION_CANDIDATES = 8;

export interface StoryQuestionDraft {
  id: string;
  segmentId: string;
  te: string;
  roman: string;
  en: string;
  whyEn: string;
}

type Draft = { segmentId: string; te: string; roman: string; en: string; detail: string; why: string };

/** One round of candidates from the model, each naming the line it follows up on. */
async function proposeQuestions(all: Segment[], usable: Segment[], elder: Elder, rejected: string[]): Promise<Draft[]> {
  const keys = Array.from({ length: QUESTION_CANDIDATES }, (_, i) =>
    ["segment", "te", "en", "roman", "detail", "why"].map((f) => `q${i + 1}_${f}`),
  ).flat();
  const retry = rejected.length ? `\n\nThese questions were already rejected:\n${rejected.join("\n")}\nWrite new questions that avoid these problems.` : "";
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
- qn_why: one short, friendly English sentence to the grandchild on what ${elder.roman} left open, such as "${elder.roman} said the lamp was special, but not why."; never "the elder". In it ${elder.roman} is "she" or "he" or ${elder.roman}, never "you", and whoever did something in the line did it here too (when the line says the mother gave the milk, so does this sentence)
Ask what a curious grandchild would want to know next: why it was so, how far it was (ఎంత దూరం), how long it lasted (ఎంత సేపు), where a thing is now (ఇప్పుడు ఎక్కడ ఉంది), who gave it that name, what somebody liked to do. Each question is about a different line and a different thing, in the words of that line, and at most one of them is "what was it like?" or "how did it feel?" (ఎలా ఉండేది, ఎలా అనిపించింది). They will be asked days later, so each question names the thing it asks about ("ఆ రేడియో ఎక్కడ ఉంది?", never only "ఎక్కడ ఉంది?"). Never ask which one or what kind about something they just described ("ఏ సైకిల్?"), and never ask what any line of the story already answers.
Rules: correct spoken grammar, with one question word and a plain verb ("ఎలా ఉండేది?", "ఏం చేశారు?"), or for a yes or no question no question word at all ("నచ్చిందా?"); "what" is ఏం or ఏమి, and ఏ comes only right before a noun ("ఏ ఊరు?"). For the old days use past forms: ఉండేది for a thing and ఉండేవారు for a person, not ఉంది or ఉన్నారు. Respectful Telugu with మీరు, మీ, మీకు and respectful verb forms; never నువ్వు, నీ, నీకు or informal endings. To address the elder use exactly ${elder.te}, or do not address them. Only a question, never praise. Do not assume anything the elder did not say. When asking about something another person did, name that person (మీ నానమ్మ, మీ అమ్మగారు) instead of saying మీరు. Never assume how something ended: if the outcome was not said, ask what happened, naming the event. If someone has died, never ask why, when or how; ask what they were like. Use lines from different parts of the story. Ask different kinds of thing: at most two of the questions may be "ఎలా ఉండేది?" or "ఎలా ఉండేవారు?".`,
      },
      // A line whose English is in doubt is never asked about, but what it says has still been said.
      {
        role: "user",
        content: `${all.map((s) => `${s.id}: ${s.te}\n${s.id} English: ${s.en}`).join("\n")}${usable.length < all.length ? `\n\nAsk only about these lines: ${usable.map((s) => s.id).join(", ")}. The other lines are part of the story too, so never ask what they already say.` : ""}${retry}`,
      },
    ],
    jsonSchema: flatSchema(keys),
    schemaName: "story_questions",
    schema: Strings.refine((r) => keys.every((k) => typeof r[k] === "string")),
    maxTokens: 1500,
    temperature: 0.4,
    timeoutMs: 60_000,
  });

  return Array.from({ length: QUESTION_CANDIDATES }, (_, i) => {
    const get = (f: string) => (value[`q${i + 1}_${f}`] ?? "").trim();
    const en = restoreAddressEn(get("en"), elder);
    return { segmentId: get("segment"), ...addressed(get("te"), get("roman"), elder), en, detail: get("detail"), why: get("why") };
  }).filter((d) => usable.some((s) => s.id === d.segmentId) && d.te && d.en && d.why);
}

/**
 * Two questions, each from a segment that passed its checks, preferably from different segments.
 * Candidates go through the same guards and Prism checks as live questions. When too few pass, the model gets one
 * more try with the reasons; after that, a question written by hand fills the gap.
 */
export async function writeQuestions(segments: Segment[], elder: Elder, makeDo = false): Promise<StoryQuestionDraft[]> {
  const usable = segments.filter((s) => s.support.status === "ok");
  if (usable.length === 0) return [];
  const story = segments.map((s) => s.te).join(" ");
  const storyEn = segments.map((s) => s.en).join(" ");
  // One check of what the story is about, beside the first questions. Never stored.
  const known = makeDo ? Promise.resolve(situationFromWords(story)) : situationOf(story);
  const judged: { d: Draft; verdict: CandidateVerdict }[] = [];
  const passing = () => judged.filter((j) => j.verdict.failures.length === 0 && namesDetail(j.d)).sort((a, b) => questionRank(a.verdict) - questionRank(b.verdict)).map((j) => j.d);

  // `makeDo`: Sarvam has been busy for too long, so only questions written by hand are used.
  for (let round = 0; round < 2 && !makeDo && passing().length < 2; round++) {
    let drafts: Draft[];
    try {
      drafts = await proposeQuestions(segments, usable, elder, [
        ...rejectionNotes(judged.map((j) => j.verdict)),
        ...judged.filter((j) => j.verdict.failures.length === 0 && !namesDetail(j.d)).map((j) => `${j.d.te}: it does not name the thing it asks about`),
      ]);
    } catch (err) {
      // Busy: the story waits and tries again, so it does not end up with only the questions written by hand.
      if (err instanceof BusyError) throw err;
      // Their words and the meaning are already here. A failed question step must not take the story away.
      break;
    }
    const situation = await known;
    if (situation.is.doNotAsk) return [];
    // A story is over when it is told, however recent, so "what was it like?" is right unless its line says "now".
    const told = { ...situation, from: "words" as const };
    const fresh = drafts.filter((d) => isKind(d.te, story, situation) && !judged.some((j) => sameQuestion(j.d.te, d.te)));
    // The words it follows up on must be in its own line; whether it is already answered depends on the whole story.
    judged.push(
      ...(await Promise.all(
        fresh.map(async (d) => {
          const segment = usable.find((s) => s.id === d.segmentId)!;
          const candidate: Candidate = { te: d.te, en: d.en, detail: d.detail };
          const [verdict] = await judgeCandidates([candidate], segment.te, storyEn, elder, told);
          return { d, verdict: verdict! };
        }),
      )),
    );
  }

  if ((await known).is.doNotAsk) return [];
  const last = usable.at(-1)!;
  // Plainer questions (only "generic") make up the two when too few pass; never anything else that failed.
  const plainer = judged
    .filter((j) => pickPlainer([j.verdict]) !== null && namesDetail(j.d))
    .sort((a, b) => (a.verdict.scores.generic ?? 1) - (b.verdict.scores.generic ?? 1))
    .map((j) => j.d);
  const byHand: Draft[] = [aboutThem(story, elder, await known), openQuestion(elder, 1)]
    .filter((q) => q !== null)
    .map((q) => ({ ...q, segmentId: last.id, detail: "", why: "It gives them room to tell you more." }));
  const chosen: Draft[] = [];
  const add = (d: Draft) => chosen.length < 2 && !chosen.some((c) => sameQuestion(c.te, d.te)) && chosen.push(d);
  for (const d of passing()) if (!chosen.some((c) => c.segmentId === d.segmentId)) add(d);
  // A second one about the same line must follow up on something else in it: "how long did it rain?" came twice (26 Dec).
  const again = (d: Draft) => chosen.some((c) => c.segmentId === d.segmentId && (letters(c.detail).includes(letters(d.detail)) || letters(d.detail).includes(letters(c.detail))));
  for (const d of [...passing(), ...plainer]) if (!again(d)) add(d);
  for (const d of byHand) add(d);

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
