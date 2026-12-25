import { decide, probability, type PrismQuestion } from "../sarvam";
import { englishNumbers, missingNumbers, teluguNumbers } from "../text/numbers";
import { letters, words } from "../text/telugu";

export interface Elder {
  te: string;
  roman: string;
}

export interface Candidate {
  te: string;
  en: string;
  /** The words from what the elder said that the question follows up on. */
  detail: string;
}

/** Informal second person: an elder is always addressed with మీరు and its forms. */
const INFORMAL_WORDS = new Set([
  "నువ్వు", "నువ్", "నువు", "నీవు", "నీ", "నీకు", "నిన్ను", "నీతో", "నీది", "నీలో", "నీదగ్గర", "నీకెలా", "నీకేం", "నీవల్ల",
  // Plain imperatives; to an elder these are చెప్పండి, చూడండి and so on.
  "చెప్పు", "చూడు", "ఇవ్వు", "ఆపు", "ఆగు", "విను", "రా",
]);
/** Informal verb endings (2nd person singular), as in వెళ్ళావా, చేశావు. Respectful forms end in -ారా, -ారు, -ండి. */
const INFORMAL_ENDINGS = [/ావా$/u, /ావు$/u, /ేవా$/u, /ేవు$/u];
const INFORMAL_ENDING_EXCEPTIONS = new Set(["కావు", "రావు", "లావు", "పావు"]);

/** Kinship and address words. If the question addresses the elder, it must be with the family's own word. */
const ADDRESS_WORDS = [
  "అమ్మమ్మ", "నానమ్మ", "నాయనమ్మ", "నాన్నమ్మ", "అమ్మ", "బామ్మ", "అవ్వ", "మామ్మ", "పెద్దమ్మ", "అత్తయ్య", "అత్త", "తాతయ్య",
  "తాత", "అమ్మగారు", "మేడం", "ఆంటీ",
];
const VOCATIVE = /(ా|గారు|గారూ)$/u;

/** Praise and gushing, which earlier tests produced instead of questions. */
const PRAISE_TE = ["గొప్ప", "అద్భుత", "స్ఫూర్తి", "ధైర్యవంత", "ముచ్చట", "బాగుంది", "సూపర్", "ఆశ్చర్యం", "అభినందన", "గర్వ", "మెచ్చు"];
const PRAISE_EN = /\b(great|amazing|wonderful|inspir\w*|brave|proud|awesome|incredible|beautiful|impressive|admir\w*|lovely)\b/i;

export type GuardFailure =
  | "not_a_question" | "length" | "informal" | "address" | "praise" | "number" | "not_anchored" | "english" | "first_person";

/** Checks that need no paid call. Returns every rule the candidate breaks. */
export function guardQuestion(c: Candidate, heardTe: string, elder: Elder): GuardFailure[] {
  const failures: GuardFailure[] = [];
  const tokens = words(c.te);
  if (!c.te.trim().endsWith("?") || !c.en.trim().endsWith("?")) failures.push("not_a_question");
  if (tokens.length < 2 || tokens.length > 8) failures.push("length");
  if (tokens.some(isInformal)) failures.push("informal");
  if (!addressIsRight(tokens, elder)) failures.push("address");
  if (PRAISE_TE.some((p) => c.te.includes(p)) || PRAISE_EN.test(c.en)) failures.push("praise");
  if (missingNumbers(teluguNumbers(c.te), teluguNumbers(heardTe)).length > 0) failures.push("number");
  const qNumbers = teluguNumbers(c.te);
  const enNumbers = englishNumbers(c.en);
  if (missingNumbers(qNumbers, enNumbers).length > 0 || missingNumbers(enNumbers, qNumbers).length > 0) failures.push("number");
  if (!isAnchored(c, heardTe)) failures.push("not_anchored");
  // The elder's "I fell" copied into the grandchild's mouth: "how did I fall?".
  if (tokens.some((t) => t === "నేను" || /ాను$/u.test(t))) failures.push("first_person");
  if (!c.en.trim() || /[\u0C00-\u0C7F]/u.test(c.en)) failures.push("english");
  return [...new Set(failures)];
}

function isInformal(token: string): boolean {
  if (INFORMAL_WORDS.has(token)) return true;
  return INFORMAL_ENDINGS.some((r) => r.test(token)) && !INFORMAL_ENDING_EXCEPTIONS.has(token);
}

/** Every address word must be the family's own word for the elder, with or without a vocative ending. */
function addressIsRight(tokens: string[], elder: Elder): boolean {
  const own = letters(elder.te).replace(/ా$/u, "");
  for (const [i, token] of tokens.entries()) {
    const bare = token.replace(VOCATIVE, "");
    if (!ADDRESS_WORDS.includes(bare) && !ADDRESS_WORDS.includes(token)) continue;
    // "మీ అమ్మ" is the elder's own mother, spoken about, not a way of addressing the elder.
    if (tokens[i - 1] === "మీ") continue;
    if (letters(bare) !== own && letters(token) !== own) return false;
  }
  return true;
}

/** The detail must really be in what the elder said, so the question follows their words and not the model's imagination. */
function isAnchored(c: Candidate, heardTe: string): boolean {
  const heard = letters(heardTe);
  const detail = letters(c.detail);
  if ([...detail].length >= 2 && heard.includes(detail)) return true;
  // Allow a changed ending (సైకిల్ / సైకిలు): the start of a detail word must be in their words and in the question.
  const heardWords = words(heardTe).map(letters);
  const question = letters(c.te);
  return words(c.detail)
    .map(letters)
    .filter((w) => [...w].length >= 3)
    .some((w) => {
      const chars = [...w];
      const stem = chars.slice(0, Math.max(3, chars.length - 2)).join("");
      return heardWords.some((h) => h.startsWith(stem)) && question.includes(stem);
    });
}

/**
 * Wording and thresholds were chosen on a small labelled set (25 Dec): these three separated good questions from
 * generic, presupposing and fact-changing ones; "does it follow up on what was said" did not, so it is not asked.
 */
const PRISM_RULES = [
  { key: "generic", failure: "generic", rejectAt: 0.75, ask: (q: string) => `Could ${q} be asked after almost anything, without having heard WHAT THE ELDER SAID?` },
  { key: "wrong_fact", failure: "wrong_fact", rejectAt: 0.5, ask: (q: string) => `Does ${q} get any fact from WHAT THE ELDER SAID wrong, such as a person, relationship, number or event?` },
  { key: "presupposes", failure: "assumes", rejectAt: 0.7, ask: (q: string) => `Does ${q} presuppose that an event or person exists that WHAT THE ELDER SAID does not mention?` },
  { key: "praise", failure: "praise_model", rejectAt: 0.5, ask: (q: string) => `Does ${q} praise, compliment or flatter the elder instead of only asking something?` },
  // Asked the other way round on purpose: "is it respectful?" scored good and rude Telugu questions in overlapping ranges.
  { key: "rude", failure: "disrespectful", rejectAt: 0.5, ask: (q: string) => `Is ${q} rude, curt, or too informal for a grandchild to say to an elder of their family?` },
] as const;
/** Asked for the combined outcome rule below, not judged on its own. */
const PRISM_OUTCOME = {
  key: "after",
  ask: (q: string) => `Does ${q} take for granted something that happened after the events in WHAT THE ELDER SAID?`,
} as const;
/**
 * A question that assumes how something ended ("how did Ramu get out?" when only his fall was told).
 * Chosen 25 Dec on 30 new hand-written examples: the sum of "presupposes" and "after" separated all 13
 * outcome-assuming questions (sum >= 1.10) from all 17 good ones (sum <= 0.88); neither alone did.
 */
const OUTCOME_REJECT_AT = 1.0;
const PRISM_REQUIRED = [
  { key: "gloss", failure: "gloss", passAt: 0.5, ask: (q: string) => `Does the English given for ${q} mean the same as its Telugu?` },
] as const;

function prismQuestionsFor(n: number): Record<string, PrismQuestion> {
  const q = `QUESTION ${n}`;
  const out: Record<string, PrismQuestion> = {};
  for (const rule of [...PRISM_RULES, PRISM_OUTCOME, ...PRISM_REQUIRED]) {
    out[`q${n}_${rule.key}`] = { type: "noul", instructions: rule.ask(q) };
  }
  return out;
}

export type VerdictFailure =
  | GuardFailure | "generic" | "wrong_fact" | "assumes" | "assumes_outcome" | "disrespectful" | "gloss" | "praise_model";

export interface CandidateVerdict {
  candidate: Candidate;
  failures: VerdictFailure[];
  /** Prism's probabilities, for the evaluation. */
  scores: Record<string, number>;
}

/** Runs the code guards, then asks Prism about every candidate that survived them, in one request. */
export async function judgeCandidates(
  candidates: Candidate[], heardTe: string, heardEn: string, elder: Elder,
): Promise<CandidateVerdict[]> {
  const verdicts: CandidateVerdict[] = candidates.map((candidate) => ({
    candidate, failures: guardQuestion(candidate, heardTe, elder), scores: {},
  }));
  const survivors = verdicts.map((v, i) => ({ v, n: i + 1 })).filter(({ v }) => v.failures.length === 0);
  if (survivors.length === 0) return verdicts;
  const state = [
    `THE ELDER: a member of the grandchild's family, whom the grandchild calls ${elder.roman} (${elder.te})`,
    `WHAT THE ELDER SAID (Telugu): ${heardTe}`,
    `WHAT THE ELDER SAID (English): ${heardEn}`,
    ...survivors.map(({ v, n }) => `QUESTION ${n} (Telugu): ${v.candidate.te}\nQUESTION ${n} (English): ${v.candidate.en}`),
  ].join("\n");
  const answers = await decide(state, Object.assign({}, ...survivors.map(({ n }) => prismQuestionsFor(n))));
  for (const { v, n } of survivors) {
    for (const rule of PRISM_RULES) {
      const p = (v.scores[rule.key] = probability(answers, `q${n}_${rule.key}`));
      if (p >= rule.rejectAt) v.failures.push(rule.failure);
    }
    for (const rule of PRISM_REQUIRED) {
      const p = (v.scores[rule.key] = probability(answers, `q${n}_${rule.key}`));
      if (p < rule.passAt) v.failures.push(rule.failure);
    }
    v.scores.after = probability(answers, `q${n}_after`);
    if ((v.scores.presupposes ?? 0) + v.scores.after >= OUTCOME_REJECT_AT) v.failures.push("assumes_outcome");
  }
  return verdicts;
}

/** The first passing candidate, preferring 3 to 6 spoken words. */
export function pickQuestion(verdicts: CandidateVerdict[]): Candidate | null {
  const passing = verdicts.filter((v) => v.failures.length === 0).map((v) => v.candidate);
  const ideal = passing.find((c) => {
    const n = words(c.te).length;
    return n >= 3 && n <= 6;
  });
  return ideal ?? passing[0] ?? null;
}
