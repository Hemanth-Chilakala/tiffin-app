import type { Phrase, Support } from "../../contracts";
import { spokenNumbers } from "../checks/meaning";
import { againQuestion } from "../checks/question";
import { kinOf } from "../checks/situation";
import { words } from "../text/telugu";
import { askMeaning, herWords, meaningSupport, respond, withoutExtra } from "../listen";
import type { CarryContext } from "./carry";
import { keepNamesRule } from "./carry-names";
import { unlessStopping, voiced } from "./carry-voice";
import type { Carried, Exchange } from "./ports";

/** Earlier turns in English, each with who said it, for context. */
export function recentLines(recent: Exchange[], n = 4): string[] {
  return recent.slice(-n).map((e) => `${e.from === "elder" ? "Elder" : "Grandchild"}: ${e.en}`);
}

/** What the young one said just before, so their own news stays theirs in her English. */
function youngJustSaid(recent: Exchange[]): string | undefined {
  const last = recent.at(-1);
  return last?.from === "young" ? last.en : undefined;
}

/**
 * Her Telugu into English as /listen does it: sentence by sentence, then Prism and code on the meaning. A doubtful
 * English is tried without a sentence of its own and as a fresh translation, side by side; when none passes, she is
 * asked to say it again and nothing is spoken. The English is spoken in her voice while it is being checked.
 */
export async function carryElderTelugu(te: string, c: CarryContext): Promise<Carried> {
  const { input, parts, sample, mark, trace } = c;
  const { elder } = input;
  const heard = c.words(te, "te-IN");
  const rules = keepNamesRule(te);
  const ask = () => askMeaning(te, recentLines(input.recent), youngJustSaid(input.recent), rules);
  // Now and then the reply runs on and breaks its JSON; one more try costs a second, a lost turn costs far more.
  const first = herWords(te, await ask().catch(ask), elder);
  mark("meaning");
  const speak = (en: string) => voiced(parts.speakAs, parts.transcribe, sample, en, "en-IN", trace?.voice).catch(unlessStopping(null));
  const early = speak(first);
  // Not awaited when a better English replaces it.
  early.catch(() => undefined);
  let en = first;
  let support: Support = await meaningSupport(te, first, elder);
  mark("checked");
  if (trace) trace.support = [support];
  if (support.status !== "ok") {
    const others = [...withoutExtra(te, first), askMeaning(te, [], undefined, rules).then((x) => herWords(te, x, elder))];
    const tried = await Promise.all(others.map(async (o) => {
      const other = await o;
      return other && other !== first ? { en: other, support: await meaningSupport(te, other, elder) } : null;
    }).map((p) => p.catch(unlessStopping(null))));
    const passed = tried.find((t) => t?.support.status === "ok") ?? (smallTalk(te, first, support) ? { en: first, support } : undefined);
    if (trace) Object.assign(trace, { meanings: [first, ...tried.map((t) => t?.en ?? "")], support: [support, ...tried.map((t) => t?.support ?? null)] });
    mark("second");
    if (!passed) return { kind: "again", reason: "not_sure", heard };
    ({ en, support } = passed);
  }
  if (trace) trace.said = en;
  // Her words passed their check. If the copied voice would not say them right ("I made" came out as "I met", 27 Dec), the
  // young one hears her own Telugu and reads the English, rather than an elder being asked to repeat herself.
  const spoken = (await (en === first ? early : speak(en))) ?? c.recording();
  mark("spoken");
  return {
    kind: "ready", heard, said: c.words(en, "en-IN"), own: false, backEn: null, spoken,
    question: Promise.resolve().then(() => questionFor(te, c)),
  };
}

const SMALL_OPENERS = new Set("i is isn't okay ok yes no good very that that's have did are oh so take sleep eat come go what how alright fine thank thanks bye well really sure".split(" "));

/**
 * "అవునా, మంచిది కన్నా." ("Is that so? Good, dear.") came back as "Is that so, that's good, dear." and Prism called it
 * added to, twice (unseen set, 27 Dec). A short line with no number, name or person in it, flagged only as "added", still
 * goes through: asking an elder to repeat "good, dear" is worse than a "that's" too many. Anything else stays refused.
 */
export function smallTalk(te: string, en: string, support: Support): boolean {
  // Telugu names cannot be told by their letters, so the English must hold no capitalised word but those that open small talk.
  const capitals = en.match(/\b[A-Z][a-z']*/g) ?? [];
  return words(te).length <= 4 && support.reasons.length === 1 && support.reasons[0] === "added" && capitals.every((w) => SMALL_OPENERS.has(w.toLowerCase()))
    && spokenNumbers(te).length === 0 && !words(te).some((w) => kinOf(w) && !/^(కన్నా|నాన్నా|అమ్మా|బంగారం|బుజ్జీ)$/u.test(w));
}

/** One question to ask her back, from /listen as it is, started only once the turn is done. Null when nothing passed. */
async function questionFor(te: string, c: CarryContext): Promise<Phrase | null> {
  const { elder, recent, asked } = c.input;
  const young = recent.filter((e) => e.from === "young").at(-1);
  try {
    const r = await respond(te, elder, recent.slice(-4).map((e) => e.en), { asked: young ? [...asked, young.te] : asked });
    if (r.support.status !== "ok" || !r.question || r.question.te === againQuestion(elder).te) return null;
    return r.question;
  } catch {
    return null;
  }
}
