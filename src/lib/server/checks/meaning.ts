import type { Support } from "../../contracts";
import { decide, IncompleteAnswers, probability, type PrismQuestion } from "../sarvam";
import { englishNumbers, missingNumbers, teluguNumbers } from "../text/numbers";
import { roughRoman, similar, skeleton, words } from "../text/telugu";
import { ownership } from "./possessive";

type Reason = Support["reasons"][number];

/** In speech the verb often joins the count of years: రెండేళ్లయింది = రెండేళ్లు అయింది. */
export function spokenNumbers(te: string): number[] {
  return teluguNumbers(te.replace(/(ేళ్[ళల])(?:య్)?యింది/gu, "$1ు అయింది"));
}

/** Every number in one text must be in the other. */
export function numbersMatch(te: string, en: string): boolean {
  const t = spokenNumbers(te);
  const e = englishNumbers(en);
  return missingNumbers(t, e, en).length === 0 && missingNumbers(e, t, te).length === 0;
}

/** Capitalised words that are not names, or that the reader already knows. */
const NOT_NAMES = new Set([
  "i", "i'm", "i've", "i'd", "i'll", "god", "mr", "mrs", "ms", "dr", "sir", "madam", "english", "telugu", "hindi", "tamil",
  "india", "indian", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "january", "february",
  "march", "april", "may", "june", "july", "august", "september", "october", "november", "december", "grandma",
  "grandmother", "granny", "grandpa", "grandfather", "amma", "nanna", "ammamma", "nanamma", "tatayya", "thatha", "ok", "okay", "tv",
]);

/** Names in the English that do not appear, even roughly spelt, in the Telugu: an invented or changed name. */
export function unmatchedNames(te: string, en: string, known: string[] = []): string[] {
  const teSkeletons = words(te).map((w) => skeleton(roughRoman(w))).filter((s) => s.length > 0);
  const knownSet = new Set(known.map((k) => k.toLowerCase()));
  const names: string[] = [];
  for (const sentence of en.split(/(?<=[.!?])\s+/)) {
    const tokens = sentence.split(/\s+/).map((t) => t.replace(/[^A-Za-z'-]/g, "")).filter(Boolean);
    tokens.forEach((token, i) => {
      if (i === 0 || !/^[A-Z][a-z]/.test(token)) return;
      const bare = token.replace(/'s$/, "");
      if (NOT_NAMES.has(bare.toLowerCase()) || knownSet.has(bare.toLowerCase())) return;
      names.push(bare);
    });
  }
  return names.filter((name) => {
    const s = skeleton(name);
    if (s.length < 2) return false;
    return !teSkeletons.some((t) => t.startsWith(s) || similar(t.slice(0, s.length), s) >= 0.66);
  });
}

const MEANING_QUESTIONS: Record<"added" | "changed" | "missing", PrismQuestion> = {
  added: {
    type: "noul",
    instructions: "Does the ENGLISH state any fact, person, event or detail that the TELUGU does not say?",
  },
  changed: {
    type: "noul",
    instructions:
      "Does the ENGLISH change any fact from the TELUGU, such as who did something, a relationship, a place, a time, a number, or yes into no?",
  },
  missing: {
    type: "noul",
    instructions: "Does the ENGLISH leave out any fact, person, event or detail that the TELUGU states?",
  },
};

const FLAG_AT = 0.5;

/** "సరే నాన్నా" to a grandchild is "okay, dear". Prism took it for a father left out of the English (26 Dec), so it reads కన్నా. */
export const dearInstead = (te: string) => te.replace(/(^|\s)నాన్నా(?=[\s!,.?]|$)/gu, "$1కన్నా");

/** The checks that need no paid call. */
export function codeReasons(te: string, en: string, knownNames: string[] = []): Reason[] {
  const reasons: Reason[] = [];
  if (!numbersMatch(te, en)) reasons.push("number");
  if (unmatchedNames(te, en, knownNames).length > 0) reasons.push("name");
  if (ownership(te, en).mismatch) reasons.push("changed");
  return reasons;
}

/**
 * Compares a Telugu transcript with its English meaning: numbers and names by code, then added,
 * changed and missing meaning as three separate Prism questions in one request.
 * This only compares text with text; it cannot see speech recognition errors.
 */
export async function checkMeaning(te: string, en: string, knownNames: string[] = [], before?: { te: string; en: string }): Promise<Support> {
  const reasons = codeReasons(te, en, knownNames);
  // A line of a story leaves out what the line before named: "ఎరుపు రంగు..." is "It was red...", "it" being the bicycle.
  // Judged alone, that "it" was called added (the sample story, 26 Dec), so the line before is given, for pronouns only.
  const context = before ? `CONTEXT (the line just before, only to tell what a word such as "it", "he" or "she" in the ENGLISH stands for; such a word is not added): ${before.te} / ${before.en}\n` : "";
  let answers;
  try {
    answers = await decide(`${context}TELUGU (what the elder said): ${dearInstead(te)}\nENGLISH (translation): ${en}`, MEANING_QUESTIONS);
  } catch (err) {
    // Only part of the check came back. The meaning is still worth showing, as one to compare with their voice.
    if (!(err instanceof IncompleteAnswers)) throw err;
    return { status: "listen", reasons: [...new Set<Reason>([...reasons, "changed"])] };
  }
  for (const key of ["added", "changed", "missing"] as const) {
    if (probability(answers, key) >= FLAG_AT && !reasons.includes(key)) reasons.push(key);
  }
  // The line before helps with "it", but it can also make a plain line look added to ("One day it rained heavily", 26 Dec).
  // A real addition is one with and without it, so only then is the line marked.
  if (before && reasons.length === 1 && reasons[0] === "added") return checkMeaning(te, en, knownNames);
  return { status: reasons.length ? "listen" : "ok", reasons };
}
