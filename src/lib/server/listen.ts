import { z } from "zod";
import type { ListenResponse, Support } from "../contracts";
import { asksAgainAboutFood, eatenSoFar } from "./checks/eating";
import { checkMeaning } from "./checks/meaning";
import { ownership, plainKin, speakerNamed } from "./checks/possessive";
import {
  aboutThem, againQuestion, atMyAge, isKind, judgeByHand, judgeCandidates, kindly, moreQuestion, nameToEnd, newsQuestion, nounQuestion, ownRelative, personQuestion, pickPlainer, pickQuestion,
  rejectionNotes, weQuestion, type Candidate, type CandidateVerdict, type Elder, type Line, toldNews,
} from "./checks/question";
import { kinOf, situationOf, situationWithin, type Situation } from "./checks/situation";
import { chooseRoman, addressed, restoreAddressEn, transliterateOrNull } from "./roman";
import { chatJson, transcribeClip } from "./sarvam";
import { hasStrayScript } from "./text/one-script";
import { hasTelugu, letters, roughRoman, similar, words } from "./text/telugu";

const CANDIDATES = 3;
const UNSURE: Support = { status: "listen", reasons: ["missing"] };
const ROMAN_TIMEOUT_MS = 1500;
/** A second attempt starts only this early, and its model call may take only so long, so the turn stays inside 4 s. */
const RETRY_IF_BEFORE_MS = 1800;
const RETRY_CHAT_TIMEOUT_MS = 1400;
/** "How did you feel then?" needs something told; a greeting or a question to the grandchild gets no such reply. */
const OPEN_QUESTION_FROM_WORDS = 4;
/** The situation check runs beside the meaning and the questions; once they are back it may take only this much longer. */
const SITUATION_WAIT_MS = 250;

const keys = Array.from({ length: CANDIDATES }, (_, i) => [`q${i + 1}_te`, `q${i + 1}_en`, `q${i + 1}_roman`, `q${i + 1}_detail`]).flat();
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
- q1_te, q2_te, q3_te: three different questions the grandchild could ask ${name} next, in natural spoken Telugu script.
- q1_en, q2_en, q3_en: the English meaning of each question. What ${name} did is "you did", never "they". One respected person is "he" or "she". A dish keeps its Telugu name (junnu, garelu).
- q1_roman, q2_roman, q3_roman: each question in easy English letters, as it is pronounced.
- q1_detail, q2_detail, q3_detail: the words from what ${name} just said that each question follows up on, copied exactly in Telugu script.

Rules for every question:
- In the elder's words నీ, మీ and నువ్వు refer to the grandchild. Ask about the elder's part in that news. In the question నీ చదువు becomes నా చదువు (my studies). Never ask the elder to explain the grandchild's plans as if they were the elder's.
- Ask about one concrete detail ${name} just mentioned and left open: why it was so, who else was there, how they knew or managed, where, when, what they did with it, what happened next. "Why" is good only when the reason is a real mystery. After "the calf got loose and my brother ran after it", "why did he run?" is pointless; "ఆ దూడ దొరికిందా?" (was that calf found?) is what everyone wants to know. Never ask what they have already told you.
- First find what makes this line worth telling, most often the last thing said, and make q1 about it: a person ${name} names (what that person said or did: "మీ నాన్న ఏమన్నారు?"), the funny, surprising or odd bit (why it happened), or, when ${name} says "we", who was with them ("ఎవరితో కలిసి వెళ్ళేవారు?").
- The three questions ask three different kinds of thing. None is a question that would fit after almost anything, such as "ఎలా ఉంది?", "ఎలా ఉండేది?", "వేడిగా ఉందా?", "తర్వాత ఏం జరిగింది?" or "మీకు ఎలా అనిపించింది?". Ask how ${name} felt only when what they said is itself about a feeling. Ask what ${name} would enjoy answering: after a first salary, "ఆ మొదటి జీతంతో ఏం కొన్నారు?"; after a letter kept secret, "ఆ ఉత్తరంలో ఏం రాశారు?".
- Three to six words. Simple everyday Telugu, the way a grandchild speaks. Name the thing you ask about: "ఆ సైకిల్ ఎక్కడ కొన్నారు?", never just "ఎక్కడ కొన్నారు?".
- Correct spoken grammar. Use one question word with a plain verb: "ఎలా ఉండేది?", "ఏం చేశారు?", "ఎక్కడ జరిగింది?". For a yes or no question use no question word: "నచ్చిందా?", "గుర్తుందా?". Never mix the two, as in "ఎలా ఉందా?". "What" is ఏం or ఏమి ("ఏం వేసుకుని వెళ్ళేవారు?"); use ఏ only right before a noun ("ఏ ఊరు?"). For the old days use past forms such as ఉండేది and చేసేవారు, not ఉంది; for anything still there or going on now use ఉంది or ఉంటుంది ("ఆ చెరువు ఎలా ఉంటుంది?"), and for a plan use చేస్తారు ("ఆ అరిసెలు ఎప్పుడు చేస్తారు?"). Always say what was done ("ఆ పులిహోర ఎక్కడ చేసేవారు?"), and never put ఆ before a person's name.
- Respectful: మీరు, మీ, మీకు and respectful verb forms such as -ారా and -ండి. Never నువ్వు, నీ, నీకు or informal verb endings.
- The grandchild was not there: say మీరు or name the people, never "we" (మనం, ముగ్గురం, -ాళ్ళం).
- To address ${name}, use exactly ${elder.te}, or do not address them at all. Never any other word for them.
- Only a question. No praise, no admiration, no comment on them.
- Do not assume anything ${name} did not say. When asking about something another person did, name that person (మీ నానమ్మ, మీ అమ్మగారు) instead of saying మీరు. Never assume how something ended: if the outcome was not said, ask what happened, naming the event ("what happened after Ramu fell in?").
- If ${name} speaks of someone who has died, or of illness or loss, be gentle: ask what that person was like or a happy memory of them. Never ask why, how or when they died, or why they are not here.
- Keep any number exactly as it was said.`;
}

export type ListenCandidate = Candidate & { roman: string };

const MEANING_PROMPT = `You translate one thing a Telugu elder just said on the phone into English, for a grandchild who understands only a little Telugu.
- Faithful and complete, in natural everyday English, in the first person as it was said. Keep every number, name, person and place, and keep what did not happen as not happening. Add nothing and leave nothing out.
- Translate the sentences in order. After the last Telugu sentence, stop: never write a sentence of your own at the end.
- Telugu often leaves out who did it; the verb ending says so. -ాను, -ేదాన్ని and -ేవాడిని are "I". -ాం and -ేవాళ్ళం are "we". -ారు and -ేవారు are "he", "she" or "they" with respect, or "you". -ాడు is "he". -ింది and -ేది are "she" or "it". Never turn he, she or they into I. -తున్నాను is going on now: "I am" or "I have been", never "I was".
- మీ and నీ before relatives or belongings mean "your": మీ నాన్నగారు is "your father". మా and నా mean "my" or "our": మా నాన్న is "my father".
- కన్నా, నాన్నా, బంగారం or బుజ్జీ said to the grandchild is only "dear". బంగారం is gold only when it is bought, sold or worn.
- A dish, sweet or custom with no exact English word keeps its Telugu name in English letters: జున్ను is junnu, not cheese; ముగ్గు is muggu.
- It comes from speech recognition: if a word makes no sense, translate what was most likely said. Write in English letters only.`;
/**
 * Rules for one word are given only when she says it. With the rule for లేరు always there, the model ended other lines
 * with "They aren't here." (seen live, three turns running, 26 Dec).
 */
const WORD_RULES: [RegExp, string][] = [
  [/(^|\s)లేరు/u, "- లేరు about a person can mean they have passed away."],
  // "నాన్నతో కలిసి బజారుకి వెళ్ళి" came back as "with your father" (seen live, 26 Dec).
  [/(?<!(^|\s)(మీ|నీ|మా|నా)\s+)(?<=^|\s)(నాన్న(?!మ్మ|ా(\s|[!,.?]|$))|అమ్మ(?!మ్మ|ా(\s|[!,.?]|$)))/u,
    `- నాన్న or అమ్మ with no మీ or నీ before it, in something from the elder's own life, is "my father", "my mother". Only when asking how they are now is it "your".`],
  [/(మా|నా)\s+అమ్మ(?!మ్మ)/u, `- మా అమ్మ is the elder's own mother: "my mother".`],
  [/ఈ మధ్య/u, `- ఈ మధ్య means "lately".`],
];
const meaningPrompt = (heardTe: string) => [MEANING_PROMPT, ...WORD_RULES.filter(([said]) => said.test(heardTe)).map(([, rule]) => rule)].join("\n");
const sentences = (text: string) => text.match(/[^.!?।]+[.!?।]*["”'}\])]*/gu)?.map((s) => s.trim()).filter((s) => /\p{L}/u.test(s)) ?? [];

/** The English meaning, as its own small call: asked for together with the questions, it mixed up who did what. */
export async function askMeaning(heardTe: string, recentLines: string[], said?: string, rules: string[] = []): Promise<string> {
  const recent = recentLines.length ? `Earlier in the call, in English, for context only:\n${recentLines.join("\n")}\n\n` : "";
  // One place for each of her sentences: with a single free field, one turn in five ended with a sentence she never said.
  const hers = sentences(heardTe);
  const keys = hers.map((_, i) => `s${i + 1}`);
  const { value } = await chatJson({
    messages: [
      { role: "system", content: meaningPrompt(heardTe) + (said ? "\n- What the grandchild just told is about the grandchild: when the elder is glad about it, it happened to \"you\", not to \"I\"." : "") + rules.map((r) => `\n${r}`).join("") },
      { role: "user", content: `${recent}${said ? `The grandchild just said, for context only: ${said}\n\n` : ""}Translate only this, which was said to the grandchild ("you"), each sentence under its own key:\n${hers.map((s, i) => `${keys[i]}: ${s}`).join("\n")}` },
    ],
    jsonSchema: { type: "object", additionalProperties: false, required: keys, properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])) },
    schemaName: "listen_meaning",
    schema: z.record(z.string(), z.string()),
    maxTokens: 260,
    temperature: 0.1,
  });
  // Now and then the model adds a lone "Not." or "[END]" after a finished sentence.
  const english = keys.map((k) => (value[k] ?? "").trim()).filter(Boolean).join(" ");
  return english.replace(/([.!?])\s*(Not\.|\[[A-Z]+\])$/, "$1");
}

/** The English without its extra sentences, when it has more of them than her Telugu: from the end, then from the start. */
export function withoutExtra(te: string, en: string): string[] {
  const [hers, ours] = [sentences(te).length, sentences(en)];
  return hers > 0 && ours.length > hers ? [ours.slice(0, hers).join(" "), ours.slice(-hers).join(" ")] : [];
}

/** sarvam-105b-conversations: three candidate questions, each with the model's own roman reading. */
export async function askLanguage(
  heardTe: string, elder: Elder, recentLines: string[], asked: string[] = [], rejected: string[] = [], timeoutMs?: number,
): Promise<{ candidates: ListenCandidate[] }> {
  const recent = recentLines.length ? `Earlier in the call, in English:\n${recentLines.join("\n")}\n\n` : "";
  // In the practice call these are also the grandchild's own news ("I passed my driving test"). Called questions, they
  // drew questions about the grandchild's news instead of her line (seen 26 Dec).
  const before = asked.length
    ? `\n\nWhat the grandchild has already said or asked in this call. Never ask any of it again, and ask only about what ${elder.roman} just said about her or his own life, never about the grandchild's own news (their job, trip or exam):\n${asked.join("\n")}`
    : "";
  const retry = rejected.length
    ? `\n\nThese questions were already rejected:\n${rejected.join("\n")}\nWrite three new questions that avoid these problems.`
    : "";
  const { value } = await chatJson({
    messages: [
      { role: "system", content: systemPrompt(elder) },
      { role: "user", content: `${recent}What ${elder.roman} just said:\n${heardTe}${before}${retry}` },
    ],
    jsonSchema: JSON_SCHEMA,
    schemaName: "listen_reply",
    schema: Reply,
    maxTokens: 500,
    temperature: 0.3,
    timeoutMs,
  });
  const candidates = Array.from({ length: CANDIDATES }, (_, i) => ({
    ...ownRelative(nameAsSaid({
      ...nameToEnd(addressed(value[`q${i + 1}_te`] ?? "", value[`q${i + 1}_roman`] ?? "", elder), elder),
      // The family's word goes into the English before judging, so a gloss is not failed for saying "Amma".
      en: plainKin(`${heardTe} ${value[`q${i + 1}_te`] ?? ""}`, restoreAddressEn((value[`q${i + 1}_en`] ?? "").trim(), elder)),
    }, heardTe), heardTe),
    detail: (value[`q${i + 1}_detail`] ?? "").trim(),
  })).filter((c) => c.te && c.en && !asked.some((q) => sameQuestion(q, c.te)));
  return { candidates };
}

/**
 * She said సుశీల; the model asked about "ఆ సుశీలమ్మ" ("that Susheela"), and the guards against another "అమ్మ" and against
 * pointing at a person refused all six questions (26 Dec). The name goes back to the way she said it, without "that".
 * A changed question loses its reading, which is written afresh.
 */
export function nameAsSaid<T extends { te: string; roman: string; en: string }>(q: T, heardTe: string): T {
  const heard = words(heardTe).filter((w) => [...w].length >= 3 && !kinOf(w));
  const written = q.te.split(/\s+/);
  const te = written.map((t) => {
    const name = kinOf(t) ? undefined : heard.find((h) => t.startsWith(`${h}మ్మ`) && !heard.some((w) => w.startsWith(`${h}మ్మ`)));
    return name ? name + t.slice(name.length + "మ్మ".length) : t;
  });
  const named = /\bthat ([A-Z][a-z]{2,})/.exec(q.en)?.[1]!.toLowerCase();
  const isName = (t: string | undefined) => !!named && !!t && similar(roughRoman(t).slice(0, named.length), named) >= 0.6;
  const plain = te.filter((t, i) => t !== "ఆ" || !isName(te[i + 1])).join(" ");
  const en = te.some(isName) ? q.en.replace(/\bthat (?=[A-Z][a-z]{2,})/, "") : q.en;
  return { ...q, te: plain, en, roman: plain === written.join(" ") ? q.roman : "" };
}

/** The same words again, in any order, whatever name or small ending is added. */
export function sameQuestion(a: string, b: string): boolean {
  const sorted = (q: string) => words(q).sort().join("");
  return similar(letters(a), letters(b)) >= 0.72 || similar(sorted(a), sorted(b)) >= 0.72;
}

export interface ListenInput {
  audio: Uint8Array;
  mime: string;
  durationMs: number | null;
  elder: Elder;
  recent: string[];
  /** Questions already asked in this call, in Telugu. */
  asked?: string[];
}

/** For the evaluation scripts: why each candidate passed or failed. Never sent to the browser or logged. */
export interface ListenTrace {
  verdicts: CandidateVerdict[];
  situation?: Situation;
  /** How long the turn waited for the situation after the meaning and questions were back. */
  situationWaitMs?: number;
}

/**
 * Hold-to-listen: one clip in, the meaning and at most one question out.
 * Saaras v4 (Telugu), then sarvam-105b-conversations for the meaning and the questions side by side, then the checks with the roman reading in parallel.
 */
export async function listen(input: ListenInput, trace?: ListenTrace): Promise<ListenResponse> {
  const start = performance.now();
  const transcript = await transcribeClip(input.audio, input.mime, input.durationMs);
  return respond(transcript.text, input.elder, input.recent, { asked: input.asked, start, speech: performance.now() - start, trace });
}

/** Everything after speech recognition. Exported so the evaluation can replay saved transcripts. */
export async function respond(
  heardTe: string, elder: Elder, recent: string[],
  { asked = [], start = performance.now(), speech = 0, trace }: { asked?: string[]; start?: number; speech?: number; trace?: ListenTrace } = {},
): Promise<ListenResponse> {
  if (!hasTelugu(heardTe) || words(heardTe).length < 2) {
    return result(heardTe, null, { status: "listen", reasons: ["unclear_audio"] }, null, { speech, language: 0, checks: 0 }, start);
  }
  const timings = { speech, language: 0, checks: 0 };
  const timed = async <T>(stage: "language" | "checks", work: Promise<T>): Promise<T> => {
    const t = performance.now();
    try {
      return await work;
    } finally {
      timings[stage] += performance.now() - t;
    }
  };

  // Never rejects: when Prism fails it reads the words instead.
  const situated = situationOf(heardTe);
  /** What the grandchild said last: their own news is theirs, in the meaning and in the question. */
  const said = asked.at(-1);
  // In a rush Sarvam may refuse one of the two. The turn is still worth having with the other.
  const [meant, wondered] = await timed("language", Promise.allSettled([askMeaning(heardTe, recent, said), askLanguage(heardTe, elder, recent, asked)]));
  if (meant.status === "rejected" && wondered.status === "rejected") throw meant.reason;
  const waitFrom = performance.now();
  const situation = await timed("language", situationWithin(situated, heardTe, SITUATION_WAIT_MS));
  const situationWaitMs = performance.now() - waitFrom;
  const eaten = eatenSoFar(heardTe, recent, asked);
  const care = kindly(heardTe, elder, situation, eaten);
  const caring = care && !asked.some((a) => sameQuestion(a, care.question.te)) ? care : null;
  const inHerWords = (en: string) => herWords(heardTe, en, elder);
  let heardEn = meant.status === "fulfilled" ? inHerWords(meant.value) : "";
  // Bad news with nothing else in it: the caring line is the question, so the model's need no checks.
  const first = heardEn && wondered.status === "fulfilled" && !caring?.first ? wondered.value : { candidates: [] };
  const kind = (c: ListenCandidate) => isKind(c.te, heardTe, situation) && !asksAgainAboutFood(c.te, eaten);
  const check = async (en: string): Promise<{ support: Support; verdicts: CandidateVerdict[] }> => {
    const [support, verdicts] = await timed("checks", Promise.all([
      meaningSupport(heardTe, en, elder),
      judgeCandidates(first.candidates.filter(kind), heardTe, en, elder, situation, said),
    ]));
    return { support, verdicts };
  };
  let { support, verdicts } = await check(heardEn);
  // A translation that fails its check is tried without a sentence of its own, then once more on her words alone. Before
  // this one turn in five was lost to "say that once more" over a last "They aren't there." nobody said (26 Dec).
  // Whatever is tried passes the same check, and the first one stays, marked, if nothing does.
  const doubtful = () => support.status !== "ok";
  const instead = async (en: string) => {
    if (!doubtful() || !en || en === heardEn) return;
    const other = await check(en);
    if (other.support.status !== "ok") return;
    heardEn = en;
    ({ support, verdicts } = other);
  };
  if (doubtful() && heardEn && performance.now() - start < RETRY_IF_BEFORE_MS) {
    try {
      for (const en of withoutExtra(heardTe, heardEn)) await instead(en);
      if (doubtful() && performance.now() - start < RETRY_IF_BEFORE_MS) {
        await instead(inHerWords(await timed("language", askMeaning(heardTe, []))));
      }
    } catch {
      // Slow or refused: the first translation stays, marked as it was.
    }
  }
  let all: CandidateVerdict[] = verdicts;
  let chosen = pickQuestion(verdicts, heardTe, asked.at(-1));
  // Nothing of the model's passed: the questions written by hand are judged now, beside its second attempt, so a turn
  // that ends up needing one hardly waits, and a turn that does not never pays for it in time.
  const byHand = chosen || caring?.first || support.status !== "ok" ? Promise.resolve(null) : handWritten(heardTe, heardEn, elder, recent, asked, situation, verdicts);
  byHand.catch(() => undefined);
  // Nothing passed everything: one second attempt with the reasons, if it can finish in time.
  if (!chosen && support.status === "ok" && verdicts.length > 0 && performance.now() - start < RETRY_IF_BEFORE_MS) {
    try {
      const second = await timed("language", askLanguage(heardTe, elder, recent, asked, rejectionNotes(verdicts), RETRY_CHAT_TIMEOUT_MS));
      const more = await timed("checks", judgeCandidates(second.candidates.filter(kind), heardTe, heardEn, elder, situation, said));
      all = [...verdicts, ...more];
      chosen = pickQuestion(more, heardTe, asked.at(-1));
    } catch {
      // A slow or failed second attempt only means falling back to the first one's candidates.
    }
  }
  // A plainer question beats none; it is never one with a wrong fact, informality or an assumption.
  // After a death, "what were they like?" beats a general question.
  chosen ??= situation.is.loss ? null : pickPlainer(all);
  if (trace) Object.assign(trace, { verdicts: all, situation, situationWaitMs });

  let question: ListenResponse["question"] = null;
  if (support.status !== "ok") {
    // The English of her line failed its check, so every question judged against it is in doubt too: only asking again.
    question = againQuestion(elder);
  } else if (caring?.first) {
    question = caring.question;
  } else if (chosen) {
    const pick = chosen as ListenCandidate;
    const { roman } = await timed("checks", chooseRoman(pick.te, elder, pick.roman, () => transliterateOrNull(pick.te, ROMAN_TIMEOUT_MS)));
    question = { te: pick.te, roman, en: pick.en };
  } else if (caring) {
    question = caring.question;
  } else {
    question = await timed("checks", byHand);
  }
  return result(heardTe, heardEn || null, support, question, timings, start);
}

/** Her English with the family's word for her and with "my" and "your" as she said them. */
export function herWords(heardTe: string, en: string, elder: Elder): string {
  return ownership(heardTe, speakerNamed(heardTe, en, elder).english).english;
}

/** The meaning check of her line: Prism and code, plus English letters only and the right person named. */
export async function meaningSupport(heardTe: string, en: string, elder: Elder): Promise<Support> {
  const meaning = en ? await checkMeaning(heardTe, en, [elder.roman]) : UNSURE;
  const wrong = hasStrayScript(en, "latin") || speakerNamed(heardTe, en, elder).mismatch;
  return wrong && meaning.status === "ok" ? { status: "listen", reasons: ["changed"] } : meaning;
}

/**
 * For a turn where nothing the model wrote passed: a relative she named, who was with her, a thing she named, then the
 * open questions, each only if Prism agrees it is not already answered. "What else is new?" is the very last resort.
 */
async function handWritten(
  heardTe: string, heardEn: string, elder: Elder, recent: string[], asked: string[], situation: Situation, verdicts: CandidateVerdict[],
): Promise<Line | null> {
  if (words(heardTe).length < OPEN_QUESTION_FROM_WORDS || heardTe.trim().endsWith("?")) return null;
  const last = newsQuestion(elder);
  const open = [0, 1, 2].map((n) => moreQuestion(heardTe, elder, recent.length + n, situation));
  const lines = [aboutThem(heardTe, elder, situation), personQuestion(heardTe, elder, situation), weQuestion(heardTe, elder, situation), toldNews(asked.at(-1) ?? "") ? atMyAge(elder) : null, nounQuestion(verdicts, heardTe, elder), ...open]
    .filter((q): q is Line => q !== null && q.te !== last.te && isKind(q.te, heardTe, situation) && !asked.some((a) => sameQuestion(a, q.te)))
    .filter((q, i, all) => all.findIndex((o) => o.te === q.te) === i);
  const passed = await judgeByHand(lines, heardTe, heardEn, elder, asked.at(-1)).catch(() => lines.map(() => false));
  return lines.find((_, i) => passed[i]) ?? (asked.some((a) => sameQuestion(a, last.te)) ? null : last);
}

function result(
  heardTe: string, heardEn: string | null, support: Support, question: ListenResponse["question"],
  t: { speech: number; language: number; checks: number }, start: number,
): ListenResponse {
  return {
    heardTe,
    heardEn,
    support,
    question,
    timingsMs: {
      speech: Math.round(t.speech), language: Math.round(t.language), checks: Math.round(t.checks), total: Math.round(performance.now() - start),
    },
  };
}
