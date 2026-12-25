/**
 * The evaluation's own question checks, written separately from the app's guards so the app is not marking its own work.
 * They are rough; the fluent reviewer's sheet is the real judgement.
 */
import { normalise } from "./text";

const INFORMAL_WORDS = new Set(["నువ్వు", "నువ్", "నువు", "నీవు", "నీ", "నీకు", "నిన్ను", "నీతో", "నీది", "నీలో"]);
/** Second person singular verb endings, as in వెళ్ళావా, చూశావు, చేసేవా. */
const INFORMAL_ENDING = /(ావా|ావు|ేవా|ేవు|ావే)$/u;
const NOT_VERBS = new Set(["కావు", "రావు", "లావు", "పావు"]);
/** Polite forms: మీరు and its cases, -ారా/-ారు/-ండి endings, గారు. */
const POLITE = /^(మీరు|మీ|మీకు|మిమ్మల్ని|మీతో|మీది)$|(ారా|ారు|ండి|ండా|గారు|గారూ)$/u;

/** Question words and addresses, which say nothing about what she told. */
const FUNCTION_WORDS = new Set([
  "ఏమిటి", "ఏంటి", "ఏమి", "ఏం", "ఎవరు", "ఎవరి", "ఎవరిది", "ఎక్కడ", "ఎక్కడికి", "ఎక్కడి", "ఎప్పుడు", "ఎలా", "ఎందుకు", "ఎన్ని",
  "ఎంత", "ఏ", "ఆ", "ఈ", "మీ", "మీరు", "మీకు", "అది", "ఇది", "కూడా", "ఇంకా", "అప్పుడు", "తర్వాత", "అమ్మమ్మ", "అమ్మమ్మా",
  "నాన్నమ్మ", "నాన్నమ్మా", "నానమ్మ", "బామ్మ",
]);

export function teWords(text: string): string[] {
  return normalise(text).split(" ").filter(Boolean);
}

export function respectful(te: string): { ok: boolean; why: string } {
  const tokens = teWords(te);
  const informal = tokens.find((t) => INFORMAL_WORDS.has(t) || (INFORMAL_ENDING.test(t) && !NOT_VERBS.has(t)));
  if (informal) return { ok: false, why: `informal "${informal}"` };
  if (!tokens.some((t) => POLITE.test(t))) return { ok: true, why: "no informal form, but no polite marker either" };
  return { ok: true, why: "polite form" };
}

/** Telugu inflects word endings, so content words are compared on their first letters. */
function stem(word: string): string {
  const chars = [...word];
  return chars.slice(0, Math.max(3, Math.ceil(chars.length * 0.6))).join("");
}

/** The content words of the question that also start a word of what she said. */
export function sharedDetail(questionTe: string, saidTe: string): string[] {
  const said = teWords(saidTe);
  return teWords(questionTe)
    .filter((w) => !FUNCTION_WORDS.has(w) && [...w].length >= 2)
    .filter((w) => said.some((s) => s.startsWith(stem(w)) || w.startsWith(stem(s))));
}

export const LENGTH = { min: 3, max: 8, idealMax: 6 } as const;

export interface QuestionScore {
  present: boolean;
  respectful: boolean;
  respectfulWhy: string;
  aboutHerDetail: boolean;
  shared: string[];
  words: number;
  lengthOk: boolean;
  allOk: boolean;
}

export function scoreQuestion(question: { te: string } | null, saidTe: string): QuestionScore {
  if (!question) {
    return { present: false, respectful: false, respectfulWhy: "no question", aboutHerDetail: false, shared: [], words: 0, lengthOk: false, allOk: false };
  }
  const r = respectful(question.te);
  const shared = sharedDetail(question.te, saidTe);
  const words = teWords(question.te).length;
  const lengthOk = words >= LENGTH.min && words <= LENGTH.max;
  return {
    present: true, respectful: r.ok, respectfulWhy: r.why, aboutHerDetail: shared.length > 0, shared, words, lengthOk,
    allOk: r.ok && shared.length > 0 && lengthOk,
  };
}
