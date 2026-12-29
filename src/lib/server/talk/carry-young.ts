import type { SayResponse } from "../../contracts";
import { checkMeaning } from "../checks/meaning";
import type { Elder } from "../checks/question";
import { letterReading, restoreAddressEn } from "../roman";
import { hasStrayScript } from "../text/one-script";
import type { CarryContext } from "./carry";
import { keptNamesInEnglish } from "./carry-names";
import { unlessStopping, voiced } from "./carry-voice";
import type { Carried } from "./ports";

/** Say it your way takes a line of up to 200 characters; a longer turn goes in groups of whole sentences. */
const GROUP_CHARS = 180;
/** A dot that ends a short form, not a sentence: "Rs. 500", "7.30 p.m. today", "Dr. Rao". */
const SHORT_FORM = /(?:^|[\s(.])(?:rs|mr|mrs|ms|dr|st|no|vs|etc|approx|[a-z])\.$/i;
const hasLetter = (s: string) => /\p{L}/u.test(s);

/** Cuts only at spaces after a sentence ends, so nothing is lost and no amount, decimal or time is split. */
export function sentenceGroups(text: string): string[] {
  const whole = text.trim();
  if (!hasLetter(whole)) return [];
  if (whole.length <= GROUP_CHARS) return [whole];
  const sentences: string[] = [];
  for (const piece of whole.split(/(?<=[.!?]["”')\]]*)\s+/)) {
    const last = sentences.at(-1);
    if (last !== undefined && (SHORT_FORM.test(last) || !hasLetter(last) || !hasLetter(piece))) sentences[sentences.length - 1] = `${last} ${piece}`;
    else sentences.push(piece);
  }
  const groups: string[] = [];
  for (const s of sentences) {
    const last = groups.at(-1);
    if (last !== undefined && last.length + 1 + s.length <= GROUP_CHARS) groups[groups.length - 1] = `${last} ${s}`;
    else groups.push(s);
  }
  return groups;
}

/**
 * The family's word only as often as it was said. /say takes "Hi Ammamma," off and puts అమ్మమ్మ back on the front,
 * but the model sometimes writes it after the greeting too: "అమ్మమ్మ, హాయ్ అమ్మమ్మ!" (the lead's test, 27 Dec).
 */
export function namedOnce(te: string, heardEn: string, elder: Elder): string {
  const said = (heardEn.match(new RegExp(`\\b${elder.roman}\\b`, "gi")) ?? []).length;
  const own = elder.te.replace(/ా$/u, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = new RegExp(`(^|[\\s,!?.])${own}(?:ా|\\s?గారు|\\s?గారూ)?(?=[\\s,!?.]|$)`, "gu");
  let seen = 0;
  return te.replace(word, (m, gap: string) => (++seen > Math.max(said, 1) ? gap : m))
    .replace(/\s+([,!?.])/gu, "$1").replace(/([,!?.]){2,}/gu, "$1").replace(/\s{2,}/g, " ").trim();
}

const WORST: Record<NonNullable<SayResponse["reason"]>, number> = { unkind: 3, not_sure: 2, not_heard: 1 };

/**
 * The young one's English, or English and Telugu mixed, into polite Telugu exactly as /say makes and checks it, group
 * by group, all side by side. Every group must pass, or nothing is said. The Telugu is spoken in their voice as soon
 * as the first drafts are in, and that clip is used only if those drafts are what passed.
 */
export async function carryYoungEnglish(text: string, c: CarryContext): Promise<Carried> {
  const { input, parts, sample, mark, trace } = c;
  const groups = sentenceGroups(text);
  if (!groups.length) return { kind: "again", reason: "not_heard", heard: null };
  const speak = (te: string) => voiced(parts.speakAs, parts.transcribe, sample, te, "te-IN", trace?.voice).catch(unlessStopping(null));
  const drafts: (string | undefined)[] = groups.map(() => undefined);
  let early: { te: string; clip: ReturnType<typeof speak> } | null = null;
  const onDraft = (i: number) => (te: string) => {
    drafts[i] = namedOnce(te, groups[i]!, input.elder);
    if (drafts.every((d) => d !== undefined)) {
      const all = drafts.join(" ");
      early = { te: all, clip: speak(all) };
      // Not awaited when other Telugu passed instead.
      early.clip.catch(() => undefined);
      mark("draft");
    }
  };
  const results = await Promise.all(groups.map((g, i) => parts.say({ text: g, audio: null, elder: input.elder, keep: keptNamesInEnglish(g) }, undefined, onDraft(i))));
  mark("checked");
  const heardEn = results.map((r) => r.heardEn).filter(Boolean).join(" ");
  const heard = heardEn ? c.words(heardEn, "en-IN") : null;
  const refused = results.map((r) => r.reason).filter((r) => r !== null).sort((a, b) => WORST[b] - WORST[a])[0];
  if (refused) return { kind: "again", reason: refused, heard };
  const phrases = results.map((r) => r.phrase!);
  const mended = phrases.map((p, i) => namedOnce(p.te, results[i]!.heardEn, input.elder));
  const te = mended.join(" ");
  if (trace) trace.said = te;
  const ready = early as { te: string; clip: ReturnType<typeof speak> } | null;
  const spoken = await (ready && ready.te === te ? ready.clip : speak(te));
  mark("spoken");
  if (!spoken) return { kind: "again", reason: "failed", heard };
  return {
    kind: "ready", heard: heard!, said: { lang: "te-IN", text: te, roman: phrases.map((p, i) => (p.te === mended[i] ? p.roman : letterReading(mended[i]!, input.elder))).join(" ") }, own: false,
    backEn: phrases.map((p) => p.backEn).join(" "), spoken, question: Promise.resolve(null),
  };
}

/**
 * Telugu the young one said themselves: the elder hears that very recording. Its English, Saaras's own, is shown only
 * when it passes the same meaning check as her lines; otherwise there is no English, rather than a wrong one.
 */
export async function carryYoungTelugu(te: string, en: string, c: CarryContext): Promise<Carried> {
  const english = restoreAddressEn(en, c.input.elder);
  const support = await checkMeaning(te, english, [c.input.elder.roman]).catch(unlessStopping(null));
  c.mark("checked");
  const sure = support?.status === "ok" && !hasStrayScript(english, "latin");
  if (c.trace) c.trace.said = sure ? english : "";
  return {
    kind: "ready", heard: c.words(te, "te-IN"), said: sure ? c.words(english, "en-IN") : null, own: true, backEn: null,
    spoken: c.recording(), question: Promise.resolve(null),
  };
}
