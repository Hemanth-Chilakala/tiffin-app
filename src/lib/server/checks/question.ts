import { decide, probability, type PrismQuestion } from "../sarvam";
import { englishNumbers, missingNumbers, teluguNumbers } from "../text/numbers";
import { wordAgrees } from "../roman";
import { letters, roughRoman, skeleton, words } from "../text/telugu";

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
const INFORMAL_ENDING_EXCEPTIONS = new Set(["కావు", "రావు", "లావు", "పావు", "లేవు"]);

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
  | "not_a_question" | "length" | "informal" | "address" | "praise" | "number" | "not_anchored" | "english" | "first_person"
  | "mirrored" | "broken" | "gloss" | "disrespectful" | "who_told" | "which_known";

/** Checks that need no paid call. Returns every rule the candidate breaks. */
export function guardQuestion(candidate: Candidate, heardTe: string, family: Elder): GuardFailure[] {
  // A name of two words ("గంగ అమ్మ") is handled as one, so its parts are not taken for other relatives.
  const oneWord = family.te.replace(/\s+/g, "");
  const elder = { ...family, te: oneWord };
  const c = { ...candidate, te: candidate.te.replaceAll(family.te, oneWord) };
  const failures: GuardFailure[] = [];
  const tokens = words(c.te);
  if (!c.te.trim().endsWith("?") || !c.en.trim().endsWith("?")) failures.push("not_a_question");
  if (tokens.length < 2 || tokens.length > 8) failures.push("length");
  if (tokens.some(isInformal)) failures.push("informal");
  if (isBrokenTelugu(c.te, elder)) failures.push("broken");
  if (!addressIsRight(c.te, words(heardTe), elder)) failures.push("address");
  if (PRAISE_TE.some((p) => c.te.includes(p)) || PRAISE_EN.test(c.en)) failures.push("praise");
  if (missingNumbers(teluguNumbers(c.te), teluguNumbers(heardTe), heardTe).length > 0) failures.push("number");
  const qNumbers = teluguNumbers(c.te);
  const enNumbers = englishNumbers(c.en);
  if (missingNumbers(qNumbers, enNumbers, c.en).length > 0 || missingNumbers(enNumbers, qNumbers, c.te).length > 0) failures.push("number");
  if (!isAnchored(c, heardTe)) failures.push("not_anchored");
  // The elder's "I fell" copied into the grandchild's mouth: "how did I fall?".
  // Plural too: her "మేమంతా ... ఉన్నాం" copied as "ఏం చేశాం?" ("what did we do?").
  if (tokens.some((t) => ["నేను", "మేము", "మేం", "మనం"].includes(t) || /(ాను|ాం|ాళ్ళం|ాళ్లం|ేదాన్ని|ేవాడిని|గ్గురం|లుగురం|ద్దరం)$/u.test(t))) failures.push("first_person");
  if (mirrorsPossessive(tokens, words(heardTe))) failures.push("mirrored");
  if (asksWhichIsKnown(tokens, words(heardTe))) failures.push("which_known");
  if (asksWhoWasTold(tokens, words(heardTe))) failures.push("who_told");
  if (!sameQuestionWord(tokens, c.en)) failures.push("gloss");
  // "ఆ పద్మ" ("that Padma") sounds dismissive about a person.
  if (pointsAtPerson(tokens, c.en, words(heardTe))) failures.push("disrespectful");
  if (!c.en.trim() || /[\u0C00-\u0C7F]/u.test(c.en)) failures.push("english");
  return [...new Set(failures)];
}

const ASKING = /^(ఎలా|ఏం|ఏమి|ఏమిటి|ఎవరు|ఎవరిని|ఎవరికి|ఎవరితో|ఎవరి|ఎక్కడ|ఎక్కడికి|ఎక్కడి|ఎప్పుడు|ఎందుకు|ఎంత|ఎంతమంది|ఎన్ని|ఏ)$/u;
/** A verb that already asks yes or no: ఉందా, చేశారా, ఉన్నాయా, ఉండేదా. */
const YES_NO_VERB = /(ారా|ేరా|ందా|ాయా|ేదా|ాడా|లేదా|ాళ్ళా|ాళ్లా)$/u;
/** A verb left hanging, as in "ఏం జరిగి?". */
const UNFINISHED_VERB = /^(జరిగి|వెళ్ళి|వెళ్లి|వచ్చి|చేసి|చూసి|తిని|తీసి|ఇచ్చి|ఉండి|అని)$|(ుకుని|ుకొని)$/u;

/**
 * Telugu that no one would say, whatever it is about. Seen in testing and called wrong by a Telugu listener:
 * "ఆ లాంతరు ఎలా ఉందా?" (a question word with a yes/no verb) and "బడికి ఏ వేసుకుని వెళ్ళేవారు?" (ఏ with no noun).
 */
export function isBrokenTelugu(te: string, elder: Elder): boolean {
  const own = letters(elder.te).replace(/ా$/u, "");
  const isAddress = (t: string) => letters(t).replace(/ా$/u, "") === own;
  const all = words(te);
  const tokens = all.filter((t) => !isAddress(t));
  if (all.length - tokens.length > 1) return true; // called by name twice
  // The name comes first (or after one word, "మరి అమ్మమ్మ, ...") or last, never inside: "ఆ రోజుల్లో అమ్మమ్మ సినిమా టికెట్ ఎంత?".
  const at = all.findIndex(isAddress);
  if (at > 0 && at < all.length - 1 && (at > 1 || ASKING.test(all[0]!))) return true;
  const last = tokens.at(-1) ?? "";
  // "ఎలా ఉండేవారో గుర్తుందా?" is right: the -ో clause sits inside a yes/no question.
  const holdsClause = tokens.slice(0, -1).some((t) => t.endsWith("ో"));
  if (YES_NO_VERB.test(last) && !holdsClause && tokens.some((t) => ASKING.test(t))) return true;
  if (tokens.some((t, i) => t === "ఏ" && (i === tokens.length - 1 || /(ుకుని|ుకొని|ేవారు|ేవాళ్ళు|ేవాళ్లు|ారు|ింది)$/u.test(tokens[i + 1]!)))) return true;
  // "ఆ గంజి ఎలా రుచి ఉండేది?": the thing comes before ఎలా ("రుచి ఎలా ఉండేది?").
  if (tokens.some((t, i) => t === "ఎలా" && /^(రుచి|రంగు|వాసన|శబ్దం)$/u.test(tokens[i + 1] ?? ""))) return true;
  if (UNFINISHED_VERB.test(last)) return true;
  // "పెళ్ళప్పుడు ఎక్కడ జరిగింది?": "at the time of the wedding" cannot be what took place.
  if (last === "జరిగింది" && tokens.length <= 3 && /ళప్పుడు$/u.test(tokens[0]!)) return true;
  // Many of something take ఉండేవి or గడిచాయి: "ఆ 15 ఏళ్ళు ఎలా ఉండేది?".
  if (last === "ఉండేది" && tokens.some((t) => /^(రోజులు|ఏళ్ళు|ఏళ్లు|సంవత్సరాలు|పిల్లలు|నీళ్ళు|నీళ్లు)$/u.test(t))) return true;
  // "మీ నానమ్మ ఎప్పుడు చేసేవారు?" never says what she did.
  if (/^(చేసేవారు|చేశారు|చేసేది|చేసింది)$/u.test(last) && /^(ఎప్పుడు|ఎక్కడ)$/u.test(tokens.at(-2) ?? "") &&
    tokens.slice(0, -2).every((t) => t === "మీ" || t === "మీరు" || kinOf(t))) return true;
  if (/(ారో|ిందో|ేదో|ాడో|ాయో)$/u.test(last)) return true; // "ఎక్కడ పనిచేశారో?" stops half way
  // "ఏమైనా గుర్తుంది?" needs గుర్తుందా.
  return tokens.some((t) => /ైనా$/u.test(t)) && !tokens.some((t) => ASKING.test(t)) && /(ంది|ారు|ాయి)$/u.test(last);
}

/** "Which bicycle?" about the bicycle they are telling you about. Nothing else in the question, so it only sounds inattentive. */
function asksWhichIsKnown(tokens: string[], heard: string[]): boolean {
  const at = tokens.indexOf("ఏ");
  const noun = tokens[at + 1];
  return at >= 0 && !!noun && tokens.length <= 3 && at + 2 >= tokens.length - 1 && heard.some((t) => t.startsWith([...noun].slice(0, 4).join("")));
}

/** "Who watered the jasmine?" right after "I watered it": the verb of the question is one she just used about herself. */
function asksWhoWasTold(tokens: string[], heard: string[]): boolean {
  if (!tokens.includes("ఎవరు")) return false;
  const stem = (t: string, ending: RegExp) => (ending.test(t) ? skeleton(roughRoman(t.replace(ending, ""))) : "");
  const asked = stem(tokens.at(-1) ?? "", /(ారు|ేవారు)$/u);
  return asked.length > 0 && heard.some((t) => stem(t, /(ాను|ేదాన్ని|ేవాడిని)$/u) === asked);
}

/** The English must ask the same thing. Seen in testing: "ఎలా వేసుకుని వెళ్ళేవారు?" (how) given as "What did you wear?". */
const QUESTION_WORDS: [RegExp, RegExp][] = [
  [/^ఎక్కడ(ికి|ి)?$/u, /\b(where|which|what (place|town|village|city))\b/i],
  [/^ఎప్పుడు$/u, /\b(when|what (time|age|year)|how (old|long))\b/i],
  [/^ఎందుకు$/u, /\b(why|what for|how come|for what|reason)\b/i],
  [/^ఎలా$/u, /\b(how|like|look|looked|taste|tasted|feel|felt|sound|sounded)\b/i],
  [/^(ఎవరు|ఎవరిని|ఎవరికి|ఎవరితో|ఎవరి|ఎవరెవరు)$/u, /\b(who|whom|whose|which)\b/i],
];
function sameQuestionWord(tokens: string[], en: string): boolean {
  return QUESTION_WORDS.every(([te, english]) => !tokens.some((t) => te.test(t)) || english.test(en));
}

/** "ఆ పద్మ" ("that Padma") is dismissive, and "మీ రమణమ్మ" makes a neighbour family unless the elder said "మా". */
function pointsAtPerson(tokens: string[], en: string, heard: string[]): boolean {
  if (/\bthat (?!Ammamma)[A-Z][a-z]+/.test(en) && tokens.includes("ఆ")) return true;
  // A capital inside the sentence marks a name; the Telugu word after ఆ is that name when the two sound alike.
  const names = en.split(/\s+/).slice(1).map((w) => w.replace(/[^A-Za-z]/g, "")).filter((w) => /^[A-Z][a-z]{2,}/.test(w));
  const pointer = (t: string | undefined) => t === "ఆ" || (t === "మీ" && !heard.includes("మా"));
  const bare = (t: string) => t.replace(/(గారికి|గారు|కి|కు|తో|ని|ను)$/u, "");
  return tokens.some((t, i) => pointer(tokens[i - 1]) && names.some((n) => wordAgrees(n, t) || wordAgrees(n, bare(t))));
}

/** Words with which an elder gives a reason. Without one, "why" is still open, whatever Prism says about it. */
const REASON = /(ఎందుకంటే|అందుకే|అందుకని|కాబట్టి|కనుక|వల్ల|వలన|కోసం|ందని|ారని|లేదని|లేక)$/u;
function asksOpenWhy(c: Candidate, heardTe: string): boolean {
  return words(c.te).includes("ఎందుకు") && !words(heardTe).some((t) => REASON.test(t));
}

/** Relatives, longest first so అమ్మమ్మ is not read as అమ్మ. */
const KIN = [
  "పెదనాన్న", "నాన్నగారు", "నాన్నమ్మ", "నాయనమ్మ", "అమ్మమ్మ", "తాతయ్య", "నానమ్మ", "అత్తయ్య", "మామయ్య", "అన్నయ్య", "పెద్దమ్మ",
  "తమ్ముడు", "బాబాయి", "చెల్లి", "పిన్ని", "నాన్న", "బామ్మ", "అమ్మ", "తాత", "అక్క",
].sort((a, b) => b.length - a.length);

function kinOf(token: string): string | null {
  return KIN.find((k) => token.startsWith(k)) ?? null;
}

/**
 * The elder's "మీ తాతయ్య" means the grandchild's grandfather. Said back by the grandchild, "మీ తాతయ్య" means the
 * elder's own grandfather: a different person. Seen in testing as "మీ తాతయ్య ఎలా ఉండేవారు?".
 */
function mirrorsPossessive(questionTokens: string[], heardTokens: string[]): boolean {
  const theirs = new Set<string>();
  heardTokens.forEach((t, i) => {
    const kin = heardTokens[i - 1] === "మీ" ? kinOf(t) : null;
    if (kin) theirs.add(kin);
  });
  return questionTokens.some((t, i) => questionTokens[i - 1] === "మీ" && theirs.has(kinOf(t) ?? ""));
}

export function isInformal(token: string): boolean {
  if (INFORMAL_WORDS.has(token)) return true;
  return INFORMAL_ENDINGS.some((r) => r.test(token)) && !INFORMAL_ENDING_EXCEPTIONS.has(token);
}

/**
 * Every address must use the family's own word for the elder. A relative's word that is not an address is a
 * reference, and is right only when the elder named that relative as the grandchild's ("మీ తాతయ్య" -> "తాతయ్య").
 * Her own relative ("మా నానమ్మ") is "మీ నానమ్మ" from the grandchild; a bare "నానమ్మ" would be someone else.
 */
function addressIsRight(questionTe: string, heardTokens: string[], elder: Elder): boolean {
  const own = letters(elder.te).replace(/ా$/u, "");
  const grandchilds = new Set<string>();
  heardTokens.forEach((t, i) => {
    const kin = heardTokens[i - 1] === "మీ" ? kinOf(t) : null;
    if (kin) grandchilds.add(kin);
  });
  const raw = questionTe.trim().split(/\s+/);
  for (const [i, piece] of raw.entries()) {
    const token = piece.replace(/[,.!?;:]+$/u, "");
    const bare = token.replace(VOCATIVE, "");
    if (!ADDRESS_WORDS.includes(bare) && !ADDRESS_WORDS.includes(token)) continue;
    if (raw[i - 1]?.replace(/[,.!?;:]+$/u, "") === "మీ") continue; // her own relative, spoken about
    if (letters(bare) === own || letters(token) === own) continue;
    // An address ends in the vocative, is followed by a comma ("తాతయ్య, ..."), or closes the question ("..., తాతయ్య?").
    const vocative = VOCATIVE.test(token) || /,$/.test(piece) || i === raw.length - 1;
    const kin = kinOf(token);
    if (!vocative && kin && grandchilds.has(kin)) continue; // the grandchild's relative, as she named them
    return false;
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
  // Chosen 25 Dec on 21 hand-written questions about the dev sentences: answered ones scored 0.96 to 0.98, open ones 0.09 or less.
  { key: "answered", failure: "answered", rejectAt: 0.5, ask: (q: string) => `Does WHAT THE ELDER SAID already give the answer to ${q}?` },
  // Asked the other way round on purpose: "is it respectful?" scored good and rude Telugu questions in overlapping ranges.
  // Chosen 25 Dec on 24 good and 24 broken questions: good ones scored 0.61 or less, and 11 broken ones 0.71 or more.
  // It misses many, so isBrokenTelugu catches the usual patterns and pickQuestion prefers the least strange wording.
  { key: "grammar", failure: "broken", rejectAt: 0.7, ask: (q: string) => `Does ${q} contain a Telugu grammar mistake, such as a verb that does not agree, a wrong or missing word ending, or a missing word?` },
  { key: "rude", failure: "disrespectful", rejectAt: 0.5, ask: (q: string) => `Is ${q} rude, curt, or too informal for a grandchild to say to an elder of their family?` },
] as const;
/** Never a reason to reject on its own (good questions reach 0.84); only used to choose between questions that passed. */
const PRISM_STRANGE = {
  key: "strange",
  ask: (q: string) => `Would a native Telugu speaker find the Telugu wording of ${q} wrong or strange?`,
} as const;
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
  for (const rule of [...PRISM_RULES, PRISM_OUTCOME, PRISM_STRANGE, ...PRISM_REQUIRED]) {
    out[`q${n}_${rule.key}`] = { type: "noul", instructions: rule.ask(q) };
  }
  return out;
}

export type VerdictFailure =
  | GuardFailure | "generic" | "wrong_fact" | "assumes" | "assumes_outcome" | "praise_model" | "answered";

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
      // "Everyone laughed." "Why did everyone laugh?" scored as already answered, and is the best thing to ask.
      if (rule.key === "answered" && asksOpenWhy(v.candidate, heardTe)) continue;
      if (p >= rule.rejectAt) v.failures.push(rule.failure);
    }
    for (const rule of PRISM_REQUIRED) {
      const p = (v.scores[rule.key] = probability(answers, `q${n}_${rule.key}`));
      if (p < rule.passAt) v.failures.push(rule.failure);
    }
    v.scores.strange = probability(answers, `q${n}_strange`);
    v.scores.after = probability(answers, `q${n}_after`);
    if ((v.scores.presupposes ?? 0) + v.scores.after >= OUTCOME_REJECT_AT) v.failures.push("assumes_outcome");
  }
  return verdicts;
}

/** Failures that make a question plainer but never wrong. Everything else is never shown, including asking what was just said. */
const SOFT: VerdictFailure[] = ["generic"];

/**
 * When nothing passes: a candidate whose only fault is being general, the least general and most natural first. It still follows a detail the elder said (anchoring is not soft), with no wrong fact, informality or assumption.
 */
export function pickPlainer(verdicts: CandidateVerdict[]): Candidate | null {
  const soft = verdicts.filter((v) => v.failures.length > 0 && v.failures.every((f) => SOFT.includes(f)));
  const rank = (v: CandidateVerdict) => (v.scores.generic ?? 1) + strangeness(v) / 2;
  soft.sort((a, b) => rank(a) - rank(b));
  return soft[0]?.candidate ?? null;
}

/** Someone is no longer alive, or may not be. "ఇప్పుడు లేదు" is left out: that is said of a school or a tree. */
const LOSS = /(చనిపో|మరణి|కన్నుమూ|కాలం చేశ|దేవుడి దగ్గర|దేవుడి దగ్గిర|స్వర్గస్తు|స్వర్గంలో|ఇప్పుడు లేరు|ఇక లేరు|ఆయన లేరు|ఆవిడ లేరు|లేరు కదా)/u;

/** After news of a loss, nothing about why, how or when. Seen in testing: "ఆయన ఇప్పుడు ఎందుకు లేరు?" ("why is he not here?"). */
export function isKind(te: string, heardTe: string): boolean {
  if (LOSS.test(te) || /(చనిపో|మరణ)/u.test(te)) return false;
  return !LOSS.test(heardTe) || !/(ఎందుకు|ఎప్పుడు|వయసు|జబ్బు|ఆరోగ్యం|లేరు|పోయారు|పోయాడు|పోయింది|ఏమైంది|ఏమయ్యింది|ఏం జరిగింది)/u.test(te);
}

/** For someone who has gone, "what were they like?" rather than "how did you feel then?". */
export function aboutThem(heardTe: string, elder: Elder): { te: string; roman: string; en: string } | null {
  if (!LOSS.test(heardTe)) return null;
  return { te: `${elder.te}, వాళ్ళు ఎలా ఉండేవారు?`, roman: `${elder.roman}, vaallu elaa undevaaru?`, en: `${elder.roman}, what were they like?` };
}

/**
 * Written by hand for the turns where no suggestion is good enough: true after anything an elder remembers, and
 * better than asking what they just said. Three of them, so such turns in a row do not repeat.
 */
export function openQuestion(elder: Elder, turn: number): { te: string; roman: string; en: string } {
  return [
    { te: `${elder.te}, అప్పుడు మీకు ఎలా అనిపించింది?`, roman: `${elder.roman}, appudu meeku elaa anipinchindi?`, en: `${elder.roman}, how did you feel then?` },
    { te: `${elder.te}, మీకు ఇంకా ఏం గుర్తుంది?`, roman: `${elder.roman}, meeku inkaa em gurtundi?`, en: `${elder.roman}, what else do you remember?` },
    { te: `${elder.te}, తర్వాత ఏం జరిగింది?`, roman: `${elder.roman}, tarvaata em jarigindi?`, en: `${elder.roman}, what happened after that?` },
  ][turn % 3]!;
}

const REASON_TEXT: Record<VerdictFailure, string> = {
  which_known: "it asks which one, about the very thing they are describing",
  who_told: "they just said they did it themselves",
  not_a_question: "it is not a question",
  length: "it is too long; use three to six words",
  informal: "it is informal; use మీరు and respectful verb forms",
  broken: "its Telugu is broken; use one question word with a plain verb, as in ఎలా ఉండేది or ఏం చేశారు",
  address: "it calls the elder by another word",
  praise: "it praises instead of asking",
  praise_model: "it praises instead of asking",
  number: "it changes a number",
  not_anchored: "its detail is not in what was said",
  english: "its English is missing",
  first_person: "it speaks as the elder (నేను, -ాను)",
  mirrored: "it says మీ before a relative the elder called మీ; to the grandchild that is a different person, so leave మీ out",
  generic: "it is too general; ask about one specific thing that was said",
  wrong_fact: "it gets a fact wrong",
  assumes: "it assumes something that was not said",
  assumes_outcome: "it assumes how something ended; ask what happened instead",
  disrespectful: "it sounds curt or informal",
  gloss: "its English does not match its Telugu",
  answered: "it asks something that was just said; ask about something that was not said",
};

/** Plain-English reasons for the model's second attempt. */
export function rejectionNotes(verdicts: CandidateVerdict[]): string[] {
  return verdicts
    .filter((v) => v.failures.length > 0)
    .map((v) => `${v.candidate.te}: ${[...new Set(v.failures.map((f) => REASON_TEXT[f]))].join("; ")}`);
}

const strangeness = (v: CandidateVerdict) => (v.scores.grammar ?? 0) + (v.scores.strange ?? 0);

/** "ఎలా ఉండేది?" leaves her asking "how was what?". Better when the question names what it follows up on. */
export function namesDetail(c: Candidate): boolean {
  const question = letters(c.te);
  return words(c.detail).map(letters).some((w) => [...w].length >= 3 && question.includes([...w].slice(0, Math.max(3, [...w].length - 2)).join("")));
}
const VAGUE = 0.35;
/** Lower is better: how odd it sounds, and whether it names what it asks about. */
export const questionRank = (v: CandidateVerdict) => strangeness(v) + (namesDetail(v.candidate) ? 0 : VAGUE);

/** The most natural-sounding candidate that passed, preferring one that names its subject, in 3 to 6 spoken words. */
export function pickQuestion(verdicts: CandidateVerdict[]): Candidate | null {
  const passing = verdicts.filter((v) => v.failures.length === 0).sort((a, b) => questionRank(a) - questionRank(b));
  const ideal = passing.find((v) => {
    const n = words(v.candidate.te).length;
    return n >= 3 && n <= 6;
  });
  return (ideal ?? passing[0])?.candidate ?? null;
}
