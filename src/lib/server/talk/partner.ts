import type { CallLine, Phrase } from "../../contracts";
import { AMMAMMA, HER_PACE, HER_VOICE, reply } from "../call";
import { checkMeaning } from "../checks/meaning";
import { ownership, speakerNamed } from "../checks/possessive";
import { askMeaning, respond, withoutExtra } from "../listen";
import { letterReading } from "../roman";
import { hasStrayScript } from "../text/one-script";
import { readWavLevels } from "../wav-levels";
import { stockVoice, type SpeakIn } from "./enrol";
import type { AnswerAlone, Exchange } from "./ports";

/**
 * The practice talk: the made-up Ammamma of the practice call answers the young one in Telugu, with her days, facts and
 * checks from call.ts, and is heard in English in her same made-up stock voice. Her English comes from the same checked
 * path as /api/call/next; when it does not pass, she answers once more, and else nothing is said for her.
 */
export interface PartnerDeps {
  /** Her Telugu answer, or null when there is none. */
  answer: (heardTe: string, history: CallLine[], english: string | null, day: number) => Promise<string | null>;
  /** Her line in English, only if it passed the meaning checks. */
  english: (te: string, recentEn: string[], said: string | null) => Promise<string | null>;
  question: (te: string, recentEn: string[], asked: string[]) => Promise<Phrase | null>;
  speak: SpeakIn;
  now: () => number;
}

/** The caller gives up at 25 s. Nothing paid starts after 18 s, and a second answer only if the first was quick. */
const NO_NEW_WORK_MS = 18_000;
const GIVE_UP_MS = 22_000;
const SECOND_ANSWER_BEFORE_MS = 9_000;
const QUESTION_MS = 12_000;

const herAnswer: PartnerDeps["answer"] = async (heardTe, history, english, day) =>
  (await reply(heardTe, { say: null, history, suggested: null, last: false, day }, english)).reply?.te ?? null;

/** What respond() in listen.ts does for her English, without the questions, which come later and never hold it up. */
export async function checkedEnglish(te: string, recentEn: string[], said: string | null): Promise<string | null> {
  const inHerWords = (en: string) => ownership(te, speakerNamed(te, en, AMMAMMA).english).english;
  const passes = async (en: string) =>
    !!en && !hasStrayScript(en, "latin") && !speakerNamed(te, en, AMMAMMA).mismatch && (await checkMeaning(te, en, [AMMAMMA.roman])).status === "ok";
  const first = inHerWords(await askMeaning(te, recentEn, said ?? undefined));
  if (await passes(first)) return first;
  for (const en of withoutExtra(te, first)) if (await passes(en)) return en;
  const again = inHerWords(await askMeaning(te, []));
  return again !== first && (await passes(again)) ? again : null;
}

const herQuestion: PartnerDeps["question"] = async (te, recentEn, asked) => {
  const r = await respond(te, AMMAMMA, recentEn, { asked });
  return r.support.status === "ok" ? r.question : null;
};

export function makeAnswerAlone(deps: PartnerDeps): AnswerAlone {
  return async (recent: Exchange[], asked: string[], day: number) => {
    const start = deps.now();
    const late = (ms: number) => deps.now() - start > ms;
    const last = recent.at(-1);
    if (!last || last.from !== "young") return null;
    const history: CallLine[] = recent.slice(0, -1).map((e) => ({ who: e.from === "elder" ? "her" : "you", te: e.te }));
    const recentEn = recent.filter((e) => e.from === "elder").map((e) => e.en);

    const once = async (): Promise<{ te: string; en: string } | null> => {
      const said = await deps.answer(last.te, history, last.en || null, day);
      const te = said && shortAnswer(said);
      if (!te || late(NO_NEW_WORK_MS)) return null;
      const en = await deps.english(te, recentEn, last.en || null);
      return en ? { te, en } : null;
    };
    const work = async () => {
      let got = await once().catch(() => null);
      if (!got && !late(SECOND_ANSWER_BEFORE_MS)) got = await once().catch(() => null);
      if (!got || late(NO_NEW_WORK_MS)) return null;
      // Her Telugu and her English are spoken side by side; the English is what the listener waits for.
      const [voice, original] = await Promise.all([deps.speak(got.en, "en-IN", HER_PACE, HER_VOICE), deps.speak(got.te, "te-IN", HER_PACE, HER_VOICE)]);
      return { ...got, voice, original };
    };
    const done = await within(work().catch(() => null), Math.max(0, GIVE_UP_MS - (deps.now() - start)));
    if (!done) return null;

    // The young one's own lines count as asked, so she is never handed back what they just said; theirs comes last.
    const theirs = recent.filter((e) => e.from === "young").map((e) => e.te);
    const toAsk = [...asked.filter((q) => !theirs.includes(q)), ...theirs];
    const question = within(deps.question(done.te, recentEn, toAsk).catch(() => null), QUESTION_MS);
    const levels = readWavLevels(done.voice);
    return {
      heard: { lang: "te-IN", text: done.te, roman: letterReading(done.te, AMMAMMA) },
      said: { lang: "en-IN", text: done.en, roman: null },
      spoken: { bytes: done.voice, durationMs: levels.durationMs, envelope: levels.envelope },
      original: done.original,
      question,
    };
  };
}

/**
 * One or two sentences, never ending on a question while there is something else to say. In 48 practice turns (27 Dec)
 * the worst jumps to another subject were a third sentence (snow answered with the sour pulihora), and the one answer
 * that ended on a question kept it after both tries.
 */
export function shortAnswer(te: string): string {
  const kept = (te.match(/[^.!?।]+[.!?।]*/gu) ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 2);
  while (kept.length > 1 && kept.at(-1)!.endsWith("?")) kept.pop();
  return kept.join(" ");
}

function within<T>(work: Promise<T | null>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ms); })]).finally(() => clearTimeout(timer));
}

export const answerAlone: AnswerAlone = makeAnswerAlone({
  answer: herAnswer, english: checkedEnglish, question: herQuestion, speak: stockVoice, now: () => performance.now(),
});
