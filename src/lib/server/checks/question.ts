import { decide, IncompleteAnswers, probability, type PrismQuestion } from "../sarvam";
import { englishNumbers, missingNumbers } from "../text/numbers";
import { spokenNumbers } from "./meaning";
import { KIN_EN, KIN_READING, ownership, thing } from "./possessive";
import { letterReading, wordAgrees } from "../roman";
import { hasStrayScript } from "../text/one-script";
import { letters, roughRoman, skeleton, words } from "../text/telugu";
import { asksAgainAboutFood, type EatenSoFar } from "./eating";
import { kinOf, longAgoInWords, lossInWords, situationFromWords, type Situation } from "./situation";

const NOTHING_EATEN: EatenSoFar = { learnerAte: false, sheAte: false, foodTold: false, askedIfEaten: false, askedFood: false };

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
  "చెప్పు", "చూడు", "ఇవ్వు", "ఆపు", "ఆగు", "విను", "రా", "తిను", "వెళ్ళు", "వెళ్లు",
]);
/** Informal verb endings (2nd person singular), as in వెళ్ళావా, చేశావు. Respectful forms end in -ారా, -ారు, -ండి. */
const INFORMAL_ENDING = /[ాే]వ[ాు్]$/u;
const INFORMAL_ENDING_EXCEPTIONS = new Set(["కావు", "రావు", "లావు", "పావు", "లేవు"]);

/** Kinship and address words. If the question addresses the elder, it must be with the family's own word. */
const ADDRESS_WORDS = [
  "అమ్మమ్మ", "నానమ్మ", "నాయనమ్మ", "నాన్నమ్మ", "అమ్మ", "బామ్మ", "అవ్వ", "మామ్మ", "పెద్దమ్మ", "అత్తయ్య", "అత్త", "తాతయ్య",
  "తాత", "అమ్మగారు", "నాన్న", "మేడం", "ఆంటీ",
];
const VOCATIVE = /(ా|గారు|గారూ)$/u;

/** Praise and gushing, which earlier tests produced instead of questions. */
const PRAISE_TE = ["గొప్ప", "అద్భుత", "స్ఫూర్తి", "ధైర్యవంత", "ముచ్చట", "బాగుంది", "సూపర్", "ఆశ్చర్యం", "అభినందన", "గర్వ", "మెచ్చు"];
const PRAISE_EN = /\b(great|amazing|wonderful|inspir\w*|brave|proud|awesome|incredible|beautiful|impressive|admir\w*|lovely)\b/i;

export type GuardFailure =
  | "not_a_question" | "length" | "informal" | "address" | "praise" | "number" | "not_anchored" | "english" | "first_person"
  | "mirrored" | "broken" | "tense" | "gloss" | "disrespectful" | "who_told" | "which_known" | "script"
  | "blame" | "when_told" | "wrong_person";

/** Checks that need no paid call. Returns every rule the candidate breaks. */
export function guardQuestion(candidate: Candidate, heardTe: string, family: Elder, situation?: Situation): GuardFailure[] {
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
  const own = letters(oneWord).replace(/ా$/u, "");
  // "ఏం పని చేస్తాడమ్మ?" and "ఎప్పుడు జరుగుతుందమ్మమ్మ?": a word for her glued to the verb, which is another word
  // for her or cannot be read back in English letters. Seen in testing (26 Dec).
  if (own !== "అమ్మ" && tokens.some((t) => /(ార|ాడ|ింద|ంద|ేద|ాయ)మ్మ(మ్మ)?ా?$/u.test(t))) failures.push("address");
  if (saysSheForYou(tokens, words(heardTe), elder)) failures.push("broken");
  // "Does Ammamma know?", said to Ammamma.
  if (tokens.some((t) => letters(t).startsWith(own) && /(కి|కు|తో|ని|కే)$/u.test(t))) failures.push("address");
  if (PRAISE_TE.some((p) => c.te.includes(p)) || PRAISE_EN.test(c.en)) failures.push("praise");
  const qNumbers = spokenNumbers(c.te);
  if (missingNumbers(qNumbers, spokenNumbers(heardTe), heardTe).length > 0) failures.push("number");
  const enNumbers = englishNumbers(c.en);
  if (missingNumbers(qNumbers, enNumbers, c.en).length > 0 || missingNumbers(enNumbers, qNumbers, c.te).length > 0) failures.push("number");
  if (!isAnchored(c, heardTe)) failures.push("not_anchored");
  // The elder's "I fell" copied into the grandchild's mouth: "how did I fall?".
  // Plural too: her "మేమంతా ... ఉన్నాం" copied as "ఏం చేశాం?" ("what did we do?").
  // "టమాటాను" is the tomato she named, not a verb (26 Dec).
  const named = (t: string) => t.endsWith("ను") && words(heardTe).includes(t.slice(0, -"ను".length));
  if (tokens.some((t) => ["నేను", "మేము", "మేం", "మనం"].includes(t) || !named(t) && /(ాను|ాం|ాళ్ళం|ాళ్లం|ేదాన్ని|ేవాడిని|గ్గురం|లుగురం|ద్దరం)$/u.test(t))) failures.push("first_person");
  if (mirrorsPossessive(tokens, words(heardTe)) || ownership(c.te, c.en).mismatch) failures.push("mirrored");
  if (asksAboutLearnersTrip(tokens, c.en, heardTe)) failures.push("wrong_person");
  const now = isAboutNow(heardTe, situation);
  // లేదా is "or not", not a past habit.
  if (tokens.some((t) => /ే(ది|వి|దా|వారు)$/u.test(t) && t !== "లేదా") && now) failures.push("tense");
  if (asksWhichIsKnown(tokens, words(heardTe))) failures.push("which_known");
  if (asksWhoWasTold(tokens, words(heardTe))) failures.push("who_told");
  if (!sameQuestionWord(tokens, c.en)) failures.push("gloss");
  // "ఎలా ఉంది?" is "what is it like?". Given as "what was it like?", one of the two has the wrong time.
  // After something just finished ("I went to the film") "ఎలా ఉంది?" is exactly "how was it?".
  if (now && !hasPastVerb(heardTe) && tokens.some((t) => /^(ఉంది|ఉన్నాయి)$/u.test(t)) && /^\W*(\w+, )?(what|how|where) (was|were)\b/i.test(c.en)) failures.push("gloss");
  // About the old days, "మీ అమ్మగారు ఎలా ఉన్నారు?" asks how she is today. For what she was like it must be ఉండేవారు.
  const old = situation ? situation.is.past || situation.is.loss : longAgoInWords(heardTe);
  if (tokens.some((t) => t === "ఉన్నారు" || (old && /^(ఉంది|ఉన్నాయి)$/u.test(t))) && /^\W*(\w+, )?(what|how) (was|were)\b/i.test(c.en)) failures.push("gloss");
  // "ఆ పద్మ" ("that Padma") sounds dismissive about a person.
  if (pointsAtPerson(tokens, c.en, words(heardTe))) failures.push("disrespectful");
  if (!c.en.trim() || /[\u0C00-\u0C7F]/u.test(c.en)) failures.push("english");
  if (hasStrayScript(c.te, "te") || hasStrayScript(c.en, "latin")) failures.push("script");
  if (asksWhyMishap(tokens, c.te, c.en)) failures.push("blame");
  if (habitualForOnce(tokens, words(heardTe))) failures.push("tense");
  if (tokens.includes("ఎప్పుడు") && saysWhen(heardTe)) failures.push("when_told");
  if (namesAnotherRelative(tokens, words(heardTe), elder) || givesTheirDeedToYou(tokens, c.en, heardTe, elder)) failures.push("wrong_person");
  return [...new Set(failures)];
}

/** "When you go on Monday" and "you are coming in January" describe the grandchild's plans. */
function asksAboutLearnersTrip(tokens: string[], en: string, heard: string): boolean {
  if (!/\byou\b/i.test(en)) return false;
  const said = words(heard);
  for (const verb of [/^వె[ళల]/u, /^(వస్త|వచ్చ)/u]) {
    if (!tokens.some((t) => verb.test(t) && /ార[ుా]$/u.test(t))) continue;
    const actions = said.filter((w) => verb.test(w));
    if (actions.some((w) => /(ాను|ాం|ాము)$/u.test(w))) continue;
    if (actions.some((w) => /ావ[ుా్]$/u.test(w))) return true;
    if (heard.split(/[.!?।]/u).some((s) => s.includes("నువ్వు") && words(s).some((w) => verb.test(w)))) return true;
  }
  return false;
}

/**
 * "Why did you forget the spices?" put to an elder is blame, however it is meant. Seen live (26 Dec), and "why did you
 * add the tamarind twice?". About someone else ("why did the milkman forget?") it is only curious.
 */
const MISHAP_TE = /(మర్చిపో|మరిచిపో|మరచిపో|ఒలక|ఒలికి|పగలగొట్ట|పగలకొట్ట|పగలగొట్|విరగ్గొట్ట|పోగొట్ట|పడేశ|పడేస|పడగొట్ట|మాడ్చ|మాడ్చే|కాల్చేశ|తప్పుగా|ఆలస్యంగా)/u;
const MISHAP_EN = /\bwhy\b[^?]*\b(did|do|have|had|would) you\b[^?]*\b(forget|forgot|spill|spilt|spilled|break|broke|drop|dropped|burn|burnt|burned|lose|lost|miss|missed|mess|ruin|ruined|waste|wasted|twice|again|late)\b/i;
/** "Why didn't you put enough oil?": what she did not do, put back to her. Seen in testing (26 Dec). */
const NOT_DONE_EN = /\bwhy\b[^?]*\b((didn't|don't|haven't|couldn't|weren't|wasn't) you|(did|do|have|could|were) you not)\b|\bwhy\b[^?]*\byou\b[^?]*\b(properly|enough|right|correctly)\b/i;
function asksWhyMishap(tokens: string[], te: string, en: string): boolean {
  if (!tokens.includes("ఎందుకు")) return false;
  if (MISHAP_EN.test(en) || NOT_DONE_EN.test(en)) return true;
  if (tokens.includes("మీరు") && (/(సరిగా|సరిగ్గా)/u.test(te) || /లేదు$/u.test(tokens.at(-1) ?? ""))) return true;
  // -ారు is "you" to her (or a respected other); "మర్చిపోయాడు" is someone else.
  return MISHAP_TE.test(te) && /(ారు|ారా|ేవారు)$/u.test(tokens.at(-1) ?? "") && !tokens.some((t) => kinOf(t)) && !/\b(he|she|they)\b/i.test(en);
}

/** Her own one-time "పులిహోర చేశాను" asked back as a habit, "ఎప్పుడు చేసేవారు?" ("when did you use to make it?"). Seen live (26 Dec). */
const HABIT = /(ేదాన్ని|ేవాళ్ళం|ేవాళ్లం|ేవాడిని|ేవారు|ేది)$|^(రోజూ|ప్రతి|ఎప్పుడూ|అప్పట్లో|చిన్నప్పుడు)$/u;
function habitualForOnce(tokens: string[], heard: string[]): boolean {
  if (heard.some((t) => HABIT.test(t))) return false;
  const plain = (t: string) => t.replace(/శ/gu, "స");
  const once = new Set(heard.flatMap((t) => (/(ాను|ాం|ాము)$/u.test(t) ? [plain(t).replace(/(ాను|ాం|ాము)$/u, "")] : [])));
  return tokens.some((t) => {
    const stem = plain(t).replace(/ేవారు$/u, "");
    return stem !== plain(t) && [...stem].length >= 2 && once.has(stem);
  });
}

/** She already said when: "జనవరిలో వస్తావా... అప్పుడు చేస్తాను", "ఈరోజు చేశాను", "నువ్వు వస్తే చేస్తాను". Seen live (26 Dec). */
const WHEN_TOLD = /(రేపు|ఎల్లుండి|నిన్న|మొన్న|ఇవాళ|ఈరోజు|ఈ రోజు|పొద్దున|ఉదయం|సాయంత్రం|రాత్రి|వారం|నెల|పండగ|పండుగ|సంక్రాంతి|ఉగాది|దసరా|దీపావళి|జనవరి|ఫిబ్రవరి|మార్చి|ఏప్రిల్|జూన్|జూలై|ఆగస్టు|సెప్టెంబర్|అక్టోబర్|నవంబర్|డిసెంబర్|ప్పుడు|ఏళ్ళకి|ఏళ్లకి)/u;
function saysWhen(heardTe: string): boolean {
  return WHEN_TOLD.test(heardTe) || words(heardTe).some((t) => /(స్తే|చ్చాక|చ్చినప్పుడు|గానే)$/u.test(t));
}

/** A relative she never named: "నాన్న ఏమన్నారు?" after she spoke of her brother. The family's word for her is not one. */
function namesAnotherRelative(tokens: string[], heard: string[], elder: Elder): boolean {
  const own = letters(elder.te);
  const named = new Set(heard.map(kinOf).filter(Boolean));
  return tokens.some((t) => {
    const kin = kinOf(t);
    return !!kin && letters(kin) !== own && !letters(t).startsWith(own) && !named.has(kin);
  });
}

/**
 * Someone else did it, and the question gives it to her: "అమ్మ వేడి పాలు ఇచ్చింది" ("my mother gave me hot milk") asked
 * back as "ఆ పాలు ఎక్కడి నుంచి తెచ్చారు?" ("where did you bring the milk from?"). Seen on the sample story (26 Dec).
 * A question about that sentence that names nobody must say who, in Telugu or in its English.
 */
function givesTheirDeedToYou(tokens: string[], en: string, heardTe: string, elder: Elder): boolean {
  if (tokens.some((t) => kinOf(t) && !letters(t).startsWith(letters(elder.te)))) return false;
  if (!/(ారు|ారా)$/u.test(tokens.at(-1) ?? "")) return false;
  const stems = tokens.filter((t) => [...t].length >= 3).map((t) => [...t].slice(0, 3).join(""));
  const kinIn = (ws: string[]) => ws.find((t) => kinOf(t) && !letters(t).startsWith(letters(elder.te)));
  const sentences = (heardTe.match(/[^.?!।]+/gu) ?? []).map(words);
  return sentences.some((ws, n) => {
    if (ws.some((t) => /(ాను|ాం|ాము|ేదాన్ని)$/u.test(t)) || !ws.some((v) => /(ింది|ాడు|ారు|ేది|ేవారు|ేవాడు)$/u.test(v))) return false;
    // "అమ్మ ఏమీ అనలేదు. వేడివేడి పాలు ఇచ్చింది.": the one who did it may be named in the sentence before.
    const doer = kinIn(ws) ?? kinIn(sentences[n - 1] ?? []);
    if (!doer) return false;
    const [, kinEn] = KIN_READING[kinOf(doer)!] ?? ["", ""];
    // "Which city did he go to?" keeps the doer; "where did those hot milk come from?" with తెచ్చారు reads as "you".
    const named = (kinEn && new RegExp(`\\b(${KIN_EN[kinEn] ?? kinEn})\\b`, "i").test(en)) || (/\b(he|she|they|him|her|them)\b/i.test(en) && !/\byou\b/i.test(en));
    return !named && ws.some((t) => [...t].length >= 3 && stems.includes([...t].slice(0, 3).join("")) && !kinOf(t));
  });
}

const ASKING = /^(ఎలా|ఏం|ఏమి|ఏమిటి|ఎవరు|ఎవరిని|ఎవరికి|ఎవరితో|ఎవరి|ఎక్కడ|ఎక్కడికి|ఎక్కడి|ఎప్పుడు|ఎందుకు|ఎంత|ఎంతమంది|ఎన్ని|ఏ)$/u;
/** A verb that already asks yes or no: ఉందా, చేశారా, ఉన్నాయా, ఉండేదా. */
const YES_NO_VERB = /(ారా|ేరా|ందా|ాయా|ేదా|ాడా|లేదా|ాళ్ళా|ాళ్లా)$/u;
/** A verb left hanging, as in "ఏం జరిగి?". */
const UNFINISHED_VERB = /^(జరిగి|వెళ్ళి|వెళ్లి|వచ్చి|చేసి|చూసి|తిని|తీసి|ఇచ్చి|ఉండి|అని)$|(ుకుని|ుకొని)$/u;

/**
 * "ఆ పులిహోర ఎలా చేసింది?" after "పులిహోర చేశాను": she did it herself, so it is చేశారు, not "she did". Seen live (26 Dec).
 * Someone else doing the same thing is possible only when the question names them.
 */
function saysSheForYou(tokens: string[], heard: string[], elder: Elder): boolean {
  const own = letters(elder.te).replace(/ా$/u, "");
  if (tokens.some((t) => kinOf(t) && !letters(t).startsWith(own))) return false;
  const plain = (t: string) => t.replace(/శ/gu, "స");
  const hers = heard.map(plain).flatMap((t) => (/^(.{2,})ాను$/u.exec(t)?.[1] ? [`${t.slice(0, -3)}ింది`] : []));
  const said = heard.map(plain);
  return tokens.map(plain).some((t) => hers.includes(t) && !said.includes(t));
}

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
  // Not the place ending -లో: "ఆ పెరట్లో ఎక్కడ ఆరేశారా?" is still broken. Seen in testing (26 Dec).
  const holdsClause = tokens.slice(0, -1).some((t) => t.endsWith("ో") && !t.endsWith("లో"));
  if (YES_NO_VERB.test(last) && !holdsClause && tokens.some((t) => ASKING.test(t))) return true;
  if (tokens.some((t, i) => t === "ఏ" && (i === tokens.length - 1 || /(ుకుని|ుకొని|ేవారు|ేవాళ్ళు|ేవాళ్లు|ారు|ింది)$/u.test(tokens[i + 1]!)))) return true;
  // "ఆ గంజి ఎలా రుచి ఉండేది?": the thing comes before ఎలా ("రుచి ఎలా ఉండేది?").
  if (tokens.some((t, i) => t === "ఎలా" && /^(రుచి|రంగు|వాసన|శబ్దం)$/u.test(tokens[i + 1] ?? ""))) return true;
  if (UNFINISHED_VERB.test(last)) return true;
  // "ఎందుకు చేస్తార?" stops before its last vowel. Seen in testing (26 Dec).
  if (/ార$/u.test(last)) return true;
  if (tokens.some((t) => /^నాన్?నయ్య/u.test(t))) return true; // no such relative
  // "What were those ten rupees like?" asks nothing. What the money bought would be a question.
  if (tokens.includes("ఎలా") && /^(ఉండే|ఉంది|ఉన్నాయి)/u.test(last) && tokens.some((t) => /^(రూపాయ|డబ్బు|జీతం)/u.test(t))) return true;
  // "ఆ సైకిల్ ఏ ఊరు తెచ్చారు?": brought from a town is ఏ ఊరి నుంచి.
  if (tokens.some((t, i) => t === "ఊరు" && tokens[i - 1] === "ఏ" && /^(తెచ్|కొన్)/u.test(tokens[i + 1] ?? ""))) return true;
  // "పెళ్ళప్పుడు ఎక్కడ జరిగింది?": "at the time of the wedding" cannot be what took place.
  if (last === "జరిగింది" && tokens.length <= 3 && /ళప్పుడు$/u.test(tokens[0]!)) return true;
  // Many of something take ఉండేవి or గడిచాయి: "ఆ 15 ఏళ్ళు ఎలా ఉండేది?".
  if (last === "ఉండేది" && tokens.some((t) => /^(రోజులు|ఏళ్ళు|ఏళ్లు|సంవత్సరాలు|పిల్లలు|నీళ్ళు|నీళ్లు)$/u.test(t))) return true;
  // "మీ నానమ్మ ఎప్పుడు చేసేవారు?" never says what she did.
  if (/^(చేసేవారు|చేశారు|చేసేది|చేసింది)$/u.test(last) && /^(ఎప్పుడు|ఎక్కడ)$/u.test(tokens.at(-2) ?? "") &&
    tokens.slice(0, -2).every((t) => t === "మీ" || t === "మీరు" || kinOf(t))) return true;
  if (/(ారో|ిందో|ేదో|ేవో|ాడో|ాయో)$/u.test(last)) return true; // "ఎక్కడ పనిచేశారో?" stops half way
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

/** Capitalised in English but not people: "ఆ గోదావరి" and "ఆ సంక్రాంతి" are fine. */
const PLACE_OR_FESTIVAL =
  /\b(Godavari|Ganga river|Krishna river|Penna|Tungabhadra|Sankranti|Sankranthi|Ugadi|Dasara|Dussehra|Deepavali|Diwali|Vinayaka Chavithi|Holi|Bathukamma|Tirupati|Tirumala|Hyderabad|Vijayawada|Vizag|Visakhapatnam|Guntur|Rajahmundry|Kakinada|Nellore|Warangal|Kurnool|Madras|Chennai|Bombay|Mumbai|Delhi|Bangalore|Kashi|America|Telugu|English|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)\b/g;

/** "ఆ పద్మ" ("that Padma") is dismissive, and "మీ రమణమ్మ" makes a neighbour family unless the elder said "మా". */
function pointsAtPerson(tokens: string[], given: string, heard: string[]): boolean {
  const en = given.replace(PLACE_OR_FESTIVAL, "place");
  if (/\bthat (?!Ammamma)[A-Z][a-z]+/.test(en) && tokens.includes("ఆ")) return true;
  // A capital inside the sentence marks a name; the Telugu word after ఆ is that name when the two sound alike.
  const names = en.split(/\s+/).slice(1).map((w) => w.replace(/[^A-Za-z]/g, "")).filter((w) => /^[A-Z][a-z]{2,}/.test(w));
  const pointer = (t: string | undefined) => t === "ఆ" || (t === "మీ" && !heard.includes("మా"));
  const bare = (t: string) => t.replace(/(గారికి|గారు|కి|కు|తో|ని|ను)$/u, "");
  return tokens.some((t, i) => pointer(tokens[i - 1]) && names.some((n) => wordAgrees(n, t) || wordAgrees(n, bare(t))));
}

/** Words with which an elder gives a reason. Without one, "why" is still open, whatever Prism says about it. */
// "మాట్లాడుతూ ... వేసేశాను" ("I added it while talking") says why too. Seen in testing: "why did you add it twice?" right after.
// "బేరమాడితే రెండు ఎక్కువ ఇచ్చాడు" ("when I bargained he gave two more") says why as well (26 Dec).
const REASON = /(ఎందుకంటే|అందుకే|అందుకని|కాబట్టి|కనుక|వల్ల|వలన|కోసం|ందని|ారని|లేదని|లేక|తూ|ితే|స్తే|ుంటే)$/u;
function asksOpenWhy(c: Candidate, heardTe: string): boolean {
  return words(c.te).includes("ఎందుకు") && !words(heardTe).some((t) => REASON.test(t));
}

/**
 * The elder's "మీ తాతయ్య" means the grandchild's grandfather. Said back by the grandchild, "మీ తాతయ్య" means the
 * elder's own grandfather: a different person. Seen in testing as "మీ తాతయ్య ఎలా ఉండేవారు?".
 */
function mirrorsPossessive(questionTokens: string[], heardTokens: string[]): boolean {
  const theirs = new Set<string>();
  heardTokens.forEach((t, i) => {
    const kin = /^(మీ|నీ)$/u.test(heardTokens[i - 1] ?? "") ? kinOf(t) : null;
    if (kin) theirs.add(kin);
  });
  return questionTokens.some((t, i) => questionTokens[i - 1] === "మీ" && theirs.has(kinOf(t) ?? ""));
}

/**
 * "మీ మావయ్య ఎలా ఉండేవారు?" about the grandchild's own uncle only needs మీ taken out: "మావయ్య ఎలా ఉండేవారు?" ("my uncle").
 * The English changes only the "your" of that relative; if that cannot be told, the English is dropped and the question with it.
 */
export function ownRelative<T extends { te: string; roman: string; en: string }>(q: T, heardTe: string): T {
  const heard = words(heardTe);
  const te = q.te.trim().split(/\s+/);
  const roman = q.roman.trim().split(/\s+/);
  const mine = heard.filter((_, i) => /^(మీ|నీ)$/u.test(heard[i - 1] ?? "")).map(thing).filter(Boolean);
  const hers = heard.filter((_, i) => /^(మా|నా)$/u.test(heard[i - 1] ?? "")).map(thing);
  const change = te.flatMap((t, i) => {
    const noun = thing(te[i + 1] ?? "");
    return t === "మీ" && noun && mine.includes(noun) && !hers.includes(noun) ? [i] : [];
  });
  if (change.length) {
    for (const i of change) {
      te[i] = "నా";
      roman[i] = i === 0 ? "Naa" : "naa";
    }
    const fixed = te.join(" ");
    q = { ...q, te: fixed, roman: roman.length === te.length ? roman.join(" ") : "", en: ownership(fixed, q.en).english };
  }
  const at = te.flatMap((t, i) => (t === "మీ" && mirrorsPossessive([t, te[i + 1] ?? ""], heard) ? [i] : []));
  // The grandchild's relatives as she named them ("మీ మావయ్య"); in the grandchild's English they are "my".
  const theirs = new Set(heard.flatMap((t, i) => (/^(మీ|నీ)$/u.test(heard[i - 1] ?? "") && kinOf(t) ? [kinOf(t)!] : [])));
  if (theirs.size === 0) return q;
  const capital = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
  const without = (list: string[]) => list.filter((_, i) => !at.includes(i)).join(" ");
  let en: string = q.en;
  for (const kin of theirs) {
    const [kinRoman, kinEn] = KIN_READING[kin] ?? [kin, ""];
    const names = [kinEn && KIN_EN[kinEn], kinRoman].filter(Boolean).join("|");
    const yours = new RegExp(`\\byour (?=(?:${names})\\b)`, "gi");
    const found = en.match(yours)?.length ?? 0;
    en = found > 1 ? "" : en.replace(yours, "my ");
  }
  if (at.length === 0) return en === q.en ? q : { ...q, en: en && capital(en) };
  return {
    ...q,
    te: without(te),
    roman: roman.length === te.length && at.every((i) => /^m(ee|ii?|e)$/i.test(roman[i]!)) ? capital(without(roman)) : "",
    en: en && capital(en),
  };
}

/** Going on now or just ahead. */
const RIGHT_NOW = /(తున్నా|తోంది|తుంది|ఇప్పుడు|ఈ మధ్య|ఈసారి|ఈ పూట|ఇవాళ|ఈరోజు|ఈ రోజు|నిన్న|మొన్న|రేపు|(సోమ|మంగళ|బుధ|గురు|శుక్ర|శని|ఆది)వారం|(స్తా|ళ్తా)(ను|ం|రు|డు|నంది|మంది|నన్నా))/u;
/** "What was that pond like?" about the pond she walks to every morning. */
function isAboutNow(heardTe: string, situation?: Situation): boolean {
  const past = situation ? situation.is.past : longAgoInWords(heardTe);
  const loss = situation ? situation.lossInDoubt : lossInWords(heardTe).doubt;
  // "What was that dog like?" is right once it has died.
  // When Prism says it is not about the old days, it is not, whatever words were used.
  // A finished event with no word for when ("ఇద్దరం పాటలు పాడుకుంటూ వచ్చాం") may be long ago, whatever Prism says:
  // "ఏం పాటలు పాడేవారు?" is right there. Seen on the /listen demo (26 Dec).
  const prismNow = situation?.from === "prism" && !hasPastVerb(heardTe);
  return (prismNow || RIGHT_NOW.test(heardTe)) && !past && !loss && !/(చనిపోయ|పోయింది)/u.test(heardTe);
}

/** A finished event: వెళ్ళాను, చూశారు, వచ్చింది. Not ఉన్నాను, వస్తారు or చేస్తున్నాను. */
function hasPastVerb(heardTe: string): boolean {
  return words(heardTe).some((t) => /(ాను|ాం|ాము|ారు|ాడు|ింది|ాయి)$/u.test(t) && !/(తున్న|తోం|స్తా|ంటా|తా(ను|రు|డు|ం)$|^ఉన్నా|^ఉన్నారు|^ఉన్నాయి|^లేరు)/u.test(t));
}

export function isInformal(token: string): boolean {
  if (INFORMAL_WORDS.has(token)) return true;
  return INFORMAL_ENDING.test(token) && !INFORMAL_ENDING_EXCEPTIONS.has(token);
}

/**
 * Every address must use the family's own word for the elder. A relative's word that is not an address is a
 * reference, and is right only when the elder named that relative as the grandchild's ("మీ తాతయ్య" -> "తాతయ్య").
 * Her own relative ("మా నానమ్మ") is "మీ నానమ్మ" from the grandchild; a bare "నానమ్మ" would be someone else.
 */
function addressIsRight(questionTe: string, heardTokens: string[], elder: Elder): boolean {
  const own = letters(elder.te).replace(/గారూ$/u, "గారు").replace(/ా$/u, "");
  const grandchilds = new Set<string>();
  heardTokens.forEach((t, i) => {
    const kin = /^(మీ|నీ)$/u.test(heardTokens[i - 1] ?? "") ? kinOf(t) : null;
    if (kin) grandchilds.add(kin);
  });
  const raw = questionTe.trim().split(/\s+|(?<=,)(?=\S)/u);
  for (const [i, piece] of raw.entries()) {
    const token = piece.replace(/[,.!?;:]+$/u, "");
    const bare = token.replace(VOCATIVE, "");
    if (!ADDRESS_WORDS.includes(bare) && !ADDRESS_WORDS.includes(token)) continue;
    if (raw[i - 1]?.replace(/[,.!?;:]+$/u, "") === "మీ") continue; // her own relative, spoken about
    if (letters(bare) === own || letters(token).replace(/గారూ$/u, "గారు") === own) continue;
    // An address ends in the vocative, is followed by a comma ("తాతయ్య, ..."), or closes the question ("..., తాతయ్య?").
    // గారు also honours someone being spoken about. గారూ calls them directly.
    const vocative = /(ా|గారూ)$/u.test(token) || /,$/.test(piece) || i === raw.length - 1;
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
/**
 * Asked only when the grandchild has just said something. After "I got a new job" the model asked her "What will you do in
 * that new job?" (26 Dec). On 16 hand-written questions those about the grandchild's news scored 0.92 or more, the rest 0.25 or less.
 */
const PRISM_THEIRS = {
  key: "theirs", rejectAt: 0.6,
  ask: (q: string) => `Is ${q} about the GRANDCHILD's own news rather than about the elder's life?`,
} as const;
const saidLine = (said: string | undefined) => (said?.trim() ? [`WHAT THE GRANDCHILD SAID just before: ${said.trim()}`] : []);

/** "What did you buy with that salary?" takes nothing for granted; "what did you do after getting out?" does. */
const asksWhatTheyDid = (te: string) => /ఏం\s+(చేశారు|కొన్నారు)/u.test(te) && !/(ాక|తర్వాత|తరువాత)(\s|$)/u.test(te);

/**
 * "Raju grabbed a stick and ran after the monkey." "Why did Raju hold a stick?" (26 Dec). Asked of "why" questions in place of
 * "answered", which also threw away the best ones ("Everyone laughed." "Why did everyone laugh?"). On 20 hand-written
 * questions the pointless ones scored 0.62 or more, the open ones 0.19 or less.
 */
const PRISM_PLAIN = {
  key: "plain", rejectAt: 0.4,
  ask: (q: string) => `Would a listener who heard WHAT THE ELDER SAID already know the answer to ${q}, because one event told there plainly caused the other?`,
} as const;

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

function prismQuestionsFor(n: number, theirs: boolean): Record<string, PrismQuestion> {
  const q = `QUESTION ${n}`;
  const out: Record<string, PrismQuestion> = {};
  for (const rule of [...PRISM_RULES, PRISM_PLAIN, PRISM_OUTCOME, PRISM_STRANGE, ...PRISM_REQUIRED]) {
    out[`q${n}_${rule.key}`] = { type: "noul", instructions: rule.ask(q) };
  }
  if (theirs) out[`q${n}_${PRISM_THEIRS.key}`] = { type: "noul", instructions: PRISM_THEIRS.ask(q) };
  return out;
}

export type VerdictFailure =
  | GuardFailure | "generic" | "wrong_fact" | "assumes" | "assumes_outcome" | "praise_model" | "answered" | "unchecked";

export interface CandidateVerdict {
  candidate: Candidate;
  failures: VerdictFailure[];
  /** Prism's probabilities, for the evaluation. */
  scores: Record<string, number>;
}

/** Runs the code guards, then asks Prism about every candidate that survived them, in one request. */
export async function judgeCandidates(
  candidates: Candidate[], heardTe: string, heardEn: string, elder: Elder, situation?: Situation, said?: string,
): Promise<CandidateVerdict[]> {
  const verdicts: CandidateVerdict[] = candidates.map((candidate) => ({
    candidate, failures: guardQuestion(candidate, heardTe, elder, situation), scores: {},
  }));
  const survivors = verdicts.map((v, i) => ({ v, n: i + 1 })).filter(({ v }) => v.failures.length === 0);
  if (survivors.length === 0) return verdicts;
  const state = [
    `THE ELDER: a member of the grandchild's family, whom the grandchild calls ${elder.roman} (${elder.te})`,
    ...saidLine(said),
    `WHAT THE ELDER SAID (Telugu): ${heardTe}`,
    `WHAT THE ELDER SAID (English): ${heardEn}`,
    ...survivors.map(({ v, n }) => `QUESTION ${n} (Telugu): ${v.candidate.te}\nQUESTION ${n} (English): ${v.candidate.en}`),
  ].join("\n");
  let answers;
  try {
    answers = await decide(state, Object.assign({}, ...survivors.map(({ n }) => prismQuestionsFor(n, !!said?.trim()))));
  } catch (err) {
    // Not checked in full, so not shown. The turn keeps its meaning and gets a question written by hand.
    if (!(err instanceof IncompleteAnswers)) throw err;
    for (const { v } of survivors) v.failures.push("unchecked");
    return verdicts;
  }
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
    v.scores.plain = probability(answers, `q${n}_plain`);
    if (words(v.candidate.te).includes("ఎందుకు") && v.scores.plain >= PRISM_PLAIN.rejectAt && !v.failures.includes("answered")) v.failures.push("answered");
    if (said?.trim() && (v.scores.theirs = probability(answers, `q${n}_theirs`)) >= PRISM_THEIRS.rejectAt) v.failures.push("wrong_person");
    if ((v.scores.presupposes ?? 0) + v.scores.after >= OUTCOME_REJECT_AT && !asksWhatTheyDid(v.candidate.te)) v.failures.push("assumes_outcome");
  }
  return verdicts;
}

/** The checks a question written by hand must pass too: never what she has just said, never a fact she did not say. */
const BY_HAND_RULES = PRISM_RULES.filter((r) => r.key === "answered" || r.key === "wrong_fact");

/**
 * Hand-written questions fit many lines, so whether one fits this line is asked like the model's: "who all were with
 * you?" right after "Lakshmi walked with me" (the /listen demo, 26 Dec) is already answered. One Prism request for all.
 * A check that does not come back passes none of them.
 */
export async function judgeByHand(lines: Line[], heardTe: string, heardEn: string, elder: Elder, said?: string): Promise<boolean[]> {
  if (lines.length === 0) return [];
  if (!heardEn) return lines.map(() => false);
  const state = [
    `THE ELDER: a member of the grandchild's family, whom the grandchild calls ${elder.roman} (${elder.te})`,
    ...saidLine(said),
    `WHAT THE ELDER SAID (Telugu): ${heardTe}`,
    `WHAT THE ELDER SAID (English): ${heardEn}`,
    ...lines.map((l, i) => `QUESTION ${i + 1} (Telugu): ${l.te}\nQUESTION ${i + 1} (English): ${l.en}`),
  ].join("\n");
  const questions: Record<string, PrismQuestion> = {};
  const rules = [...BY_HAND_RULES, ...(said?.trim() ? [PRISM_THEIRS] : [])];
  lines.forEach((_, i) => rules.forEach((r) => (questions[`q${i + 1}_${r.key}`] = { type: "noul", instructions: r.ask(`QUESTION ${i + 1}`) })));
  try {
    const answers = await decide(state, questions);
    return lines.map((_, i) => rules.every((r) => probability(answers, `q${i + 1}_${r.key}`) < r.rejectAt));
  } catch (err) {
    if (err instanceof IncompleteAnswers) return lines.map(() => false);
    throw err;
  }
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

export type Line = { te: string; roman: string; en: string };
/** `first`: shown instead of the model's question, because nothing else was said that is worth asking about. */
export interface Care { question: Line; first: boolean }

const RECENT = /(ఇవాళ|ఈరోజు|ఈ రోజు|నిన్న|మొన్న|పోయిన వారం|కిందటి వారం|పోయిన నెల|కిందటి నెల|ఈ మధ్య)/u;

/**
 * Bad news calls for care, not curiosity. Seen in testing: "why did that fever come?", and "how did you feel then?" to
 * someone who cannot buy medicine. These are written by hand.
 */
export function kindly(heardTe: string, elder: Elder, s: Situation = situationFromWords(heardTe), eaten: EatenSoFar = NOTHING_EATEN): Care | null {
  const line = (te: string, roman: string, en: string): Line => ({ te: `${elder.te}, ${te}`, roman: `${elder.roman}, ${roman}`, en: `${elder.roman}, ${en}` });
  const care = (question: Line): Care => ({ question, first: !s.is.more });
  if (s.is.doNotAsk) {
    return { first: true, question: { te: `సరే ${elder.te}, మీరు ఎలా ఉన్నారు?`, roman: `Sare ${elder.roman}, meeru elaa unnaaru?`, en: `Okay ${elder.roman}, how are you?` } };
  }
  // A death comes before anything else in the line: "since he passed I live alone" is not a complaint about calls.
  if (s.is.loss) return RECENT.test(heardTe) ? care(line("మీరు ఎలా ఉన్నారు?", "meeru elaa unnaaru?", "how are you?")) : null;
  // "You never call": asking "why don't you call?" back would blame her. Seen in testing.
  if (s.is.noCall) return care(line("నేను మళ్ళీ ఎప్పుడు ఫోన్ చేయాలి?", "nenu mallee eppudu phone cheyaali?", "when should I call you next?"));
  // "Tinnava?" is where every call starts, and the natural answer asks it back, once. Never again after anyone has
  // said they ate, and never "what did you cook?" once she has told.
  const askFood = !eaten.foodTold && !eaten.askedFood;
  if (/(తిన్నావా|తిన్నారా|భోజనం (చేశావా|చేసావా|అయిందా|అయ్యిందా))/u.test(heardTe)) {
    if (!eaten.learnerAte && !eaten.sheAte && !eaten.foodTold && !eaten.askedIfEaten) {
      return care({ te: `తిన్నాను ${elder.te}. మీరు తిన్నారా?`, roman: `Tinnaanu ${elder.roman}. Meeru tinnaaraa?`, en: `I have eaten, ${elder.roman}. Have you?` });
    }
    if (!eaten.learnerAte && askFood) {
      return care({ te: `తిన్నాను ${elder.te}. మీరు ఏం వండారు?`, roman: `Tinnaanu ${elder.roman}. Meeru em vandaaru?`, en: `I have eaten, ${elder.roman}. What did you cook?` });
    }
    if (!eaten.learnerAte) return care({ te: `తిన్నాను ${elder.te}.`, roman: `Tinnaanu ${elder.roman}.`, en: `I have eaten, ${elder.roman}.` });
    if (askFood) return care(line("మీరు ఏం వండారు?", "meeru em vandaaru?", "what did you cook?"));
  }
  if (s.is.eat) {
    if (!asksAgainAboutFood("మీరు తిన్నారా?", eaten)) {
      return care({ te: `సరే ${elder.te}, తప్పకుండా తింటాను. మీరు తిన్నారా?`, roman: `Sare ${elder.roman}, tappakundaa tintaanu. meeru tinnaaraa?`, en: `Okay ${elder.roman}, I will eat for sure. Have you eaten?` });
    }
    return askFood
      ? care({ te: `సరే ${elder.te}, తప్పకుండా తింటాను. మీరు ఏం వండారు?`, roman: `Sare ${elder.roman}, tappakundaa tintaanu. meeru em vandaaru?`, en: `Okay ${elder.roman}, I will eat for sure. What did you cook?` })
      : care({ te: `సరే ${elder.te}, తప్పకుండా తింటాను.`, roman: `Sare ${elder.roman}, tappakundaa tintaanu.`, en: `Okay ${elder.roman}, I will eat for sure.` });
  }
  // "How many times must I tell you!" wants a yes, not "how many times did you?".
  if (/ఎన్ని\s*సార్లు చెప్పాలి/u.test(heardTe)) {
    return care({ te: `సరే ${elder.te}, ఇంకా ఏంటి విశేషాలు?`, roman: `Sare ${elder.roman}, inkaa enti viseshaalu?`, en: `Okay ${elder.roman}, what else is new?` });
  }
  if (s.is.money) return care(line("నేను ఏమైనా సాయం చేయనా?", "nenu emainaa saayam cheyanaa?", "can I help in some way?"));
  if (s.is.unwell) {
    return care(/(డాక్టర్|ఆసుపత్రి|హాస్పిటల్|ఆపరేషన్|మందు|మాత్ర)/u.test(heardTe)
      ? line("ఇప్పుడు ఎలా ఉంది?", "ippudu elaa undi?", "how is it now?")
      : line("డాక్టర్‌కి చూపించారా?", "doctor-ki choopinchaaraa?", "has a doctor seen it?"));
  }
  if (s.is.otherUnwell) return care(theirHealth(heardTe, elder, line));
  return null;
}

/** "How is he now?", about the one who is ill: the relative taking కి ("తాతయ్యకి జ్వరం"), or the only one named. */
function theirHealth(heardTe: string, elder: Elder, line: (te: string, roman: string, en: string) => Line): Line {
  const heard = words(heardTe);
  const named = heard
    .map((t, i) => ({ t, kin: kinOf(t), whose: heard[i - 1] }))
    .filter((k) => k.kin && KIN_READING[k.kin] && letters(k.kin) !== letters(elder.te));
  const one = named.find((k) => /(కి|కు)$/u.test(k.t)) ?? (named.length === 1 ? named[0] : undefined);
  if (one) {
    const [roman, en] = KIN_READING[one.kin!]!;
    const hers = one.whose === "మా" || one.whose === "నా";
    return line(`${hers ? "మీ " : ""}${one.kin} ఇప్పుడు ఎలా ఉన్నారు?`, `${hers ? "mee " : ""}${roman} ippudu elaa unnaaru?`, `how is ${hers ? "your" : "my"} ${en} now?`);
  }
  if (heard.some((t) => /^ఆయన/u.test(t))) return line("ఆయన ఇప్పుడు ఎలా ఉన్నారు?", "aayana ippudu elaa unnaaru?", "how is he now?");
  if (heard.some((t) => /^ఆవిడ/u.test(t))) return line("ఆవిడ ఇప్పుడు ఎలా ఉన్నారు?", "aavida ippudu elaa unnaaru?", "how is she now?");
  return line("వాళ్ళు ఇప్పుడు ఎలా ఉన్నారు?", "vaallu ippudu elaa unnaaru?", "how are they now?");
}

const ABOUT_A_DEATH = /(ఎందుకు|ఎప్పుడు|వయసు|జబ్బు|ఆరోగ్యం|లేరు|పోయారు|పోయాడు|పోయింది|ఏమైంది|ఏమయ్యింది|(?:ఏం|ఏమి|ఎలా)\s*జరిగి)/u;

/** After news of a loss, nothing about why, how or when. Seen in testing: "ఆయన ఇప్పుడు ఎందుకు లేరు?" ("why is he not here?"). */
export function isKind(te: string, heardTe: string, s: Situation = situationFromWords(heardTe)): boolean {
  if (s.is.doNotAsk) return false;
  if (lossInWords(te).doubt || /(చనిపో|మరణ)/u.test(te)) return false;
  if ((s.is.unwell || s.is.otherUnwell) && /(ఎందుకు|ఎలా వచ్చింది|ఎలా పడ్డారు)/u.test(te)) return false;
  // "Why don't I call?" turned back on her.
  if (s.is.noCall && /(ఫోన్|ఫోను|కాల్)/u.test(te) && /(ఎందుకు|ఏంటి)/u.test(te)) return false;
  return !s.lossInDoubt || !ABOUT_A_DEATH.test(te);
}

/** For someone who has gone, "what were they like?" rather than "how did you feel then?". */
export function aboutThem(heardTe: string, elder: Elder, s: Situation = situationFromWords(heardTe)): Line | null {
  if (!s.is.loss) return null;
  // One relative was named, so name them: hers ("మా నాన్న") is "మీ నాన్న" back, the grandchild's own ("మీ తాతయ్య") is just "తాతయ్య".
  const heard = words(heardTe);
  const named = heard.map((t, i) => ({ kin: kinOf(t), whose: heard[i - 1] })).filter((k) => k.kin && KIN_READING[k.kin]);
  const [one] = named;
  if (one && named.length === 1 && ["మీ", "నీ", "మా", "నా"].includes(one.whose ?? "") && letters(one.kin!) !== letters(elder.te)) {
    const [roman, en] = KIN_READING[one.kin!]!;
    const hers = one.whose === "మా" || one.whose === "నా";
    return {
      te: `${elder.te}, ${hers ? "మీ " : ""}${one.kin} ఎలా ఉండేవారు?`,
      roman: `${elder.roman}, ${hers ? "mee " : ""}${roman} elaa undevaaru?`,
      en: `${elder.roman}, what was ${hers ? "your" : "my"} ${en} like?`,
    };
  }
  return { te: `${elder.te}, వాళ్ళు ఎలా ఉండేవారు?`, roman: `${elder.roman}, vaallu elaa undevaaru?`, en: `${elder.roman}, what were they like?` };
}

/**
 * "What did your brother say?", for a turn where no suggestion was good enough and she named one relative of hers or
 * of the grandchild. It picks up her own line, where "will you tell me more?" fits anything. Never after illness or a death.
 */
export function personQuestion(heardTe: string, elder: Elder, s: Situation = situationFromWords(heardTe)): Line | null {
  if (s.is.loss || s.lossInDoubt || s.is.unwell || s.is.otherUnwell) return null;
  const heard = words(heardTe);
  const named = heard
    .map((t, i) => ({ kin: kinOf(t), whose: heard[i - 1] }))
    .filter((k) => k.kin && KIN_READING[k.kin] && letters(k.kin) !== letters(elder.te));
  const kinds = new Set(named.map((k) => k.kin));
  const one = named[0];
  if (kinds.size !== 1 || !one || !["మీ", "నీ", "మా", "నా"].includes(one.whose ?? "")) return null;
  const [roman, en] = KIN_READING[one.kin!]!;
  const hers = one.whose === "మా" || one.whose === "నా";
  return {
    te: `${elder.te}, ${hers ? "మీ " : ""}${one.kin} ఏమన్నారు?`,
    roman: `${elder.roman}, ${hers ? "mee " : ""}${roman} emannaaru?`,
    en: `${elder.roman}, what did ${hers ? "your" : "my"} ${en} say?`,
  };
}

/** "Who all were with you then?", when she said "we" and nothing better passed: the people of her story, not her feelings. */
export function weQuestion(heardTe: string, elder: Elder, s: Situation = situationFromWords(heardTe)): Line | null {
  if (s.is.loss || s.lossInDoubt || s.is.unwell || s.is.otherUnwell) return null;
  const heard = words(heardTe);
  if (heard.some((t) => /(ేవాళ్ళం|ేవాళ్లం)$/u.test(t))) {
    return { te: `${elder.te}, అప్పుడు మీతో ఎవరెవరు ఉండేవారు?`, roman: `${elder.roman}, appudu meetho evarevaru undevaaru?`, en: `${elder.roman}, who all used to be with you then?` };
  }
  // Not "let's" (మాట్లాడుకుందాం, వెళ్దాం): nobody was anywhere yet. Seen in testing after a goodbye (26 Dec).
  if (heard.some((t) => /(ాం|ాము)$/u.test(t) && !/దాం$/u.test(t) && !/^(మేం|మనం|కాం|ఉన్నాం)$/u.test(t))) {
    return { te: `${elder.te}, అప్పుడు మీతో ఎవరెవరు ఉన్నారు?`, roman: `${elder.roman}, appudu meetho evarevaru unnaaru?`, en: `${elder.roman}, who all were with you then?` };
  }
  return null;
}

/**
 * Written by hand for the turns where no suggestion is good enough: true after anything an elder remembers, and
 * better than asking what they just said. Three of them, so such turns in a row do not repeat.
 */
export function openQuestion(elder: Elder, turn: number): Line {
  return [
    { te: `${elder.te}, అప్పుడు మీకు ఎలా అనిపించింది?`, roman: `${elder.roman}, appudu meeku elaa anipinchindi?`, en: `${elder.roman}, how did you feel then?` },
    { te: `${elder.te}, మీకు ఇంకా ఏం గుర్తుంది?`, roman: `${elder.roman}, meeku inkaa em gurtundi?`, en: `${elder.roman}, what else do you remember?` },
    { te: `${elder.te}, తర్వాత ఏం జరిగింది?`, roman: `${elder.roman}, tarvaata em jarigindi?`, en: `${elder.roman}, what happened after that?` },
  ][turn % 3]!;
}

/** "What else is new?": true after anything, so it is the very last resort. */
export function newsQuestion(elder: Elder): Line {
  return { te: `${elder.te}, ఇంకా ఏంటి విశేషాలు?`, roman: `${elder.roman}, inkaa enti viseshaalu?`, en: `${elder.roman}, what else is new?` };
}

/** The grandchild told news of their own ("I got a new job!") and she was happy for them: what was it like for her? */
export function atMyAge(elder: Elder): Line {
  return { te: `${elder.te}, మీరు నా వయసులో ఏం చేసేవారు?`, roman: `${elder.roman}, meeru naa vayasulo em chesevaaru?`, en: `${elder.roman}, what did you do at my age?` };
}
export function toldNews(said: string): boolean {
  const spoken = words(said);
  return spoken.length >= 3 && !/[?]\s*$/.test(said) && !/^(తిన్నా|బాగున్నా)/u.test(spoken[0]!) && spoken.some((w) => /^(నేను|నాకు|నా|మేము|మేం|మాకు)$/u.test(w) || /(ాను|ాం)$/u.test(w));
}

/** The same for something going on now or still to come, where "how did you feel then?" makes no sense. */
export function moreQuestion(heardTe: string, elder: Elder, turn: number, s?: Situation): Line {
  if (s ? s.is.past : longAgoInWords(heardTe)) return openQuestion(elder, turn);
  const lines = [
    { te: `${elder.te}, దాని గురించి ఇంకా చెప్తారా?`, roman: `${elder.roman}, daani gurinchi inkaa cheptaaraa?`, en: `${elder.roman}, will you tell me more about that?` },
    newsQuestion(elder),
    { te: `${elder.te}, ఈ రోజు ఇంకా ఏం చేశారు?`, roman: `${elder.roman}, ee roju inkaa em chesaaru?`, en: `${elder.roman}, what else did you do today?` },
  ];
  // "I am so happy you called": there is no "that" to tell more about.
  const fit = s && !s.is.more ? lines.slice(1) : lines;
  return fit[turn % fit.length]!;
}

/** Not a bare noun: a verb, or a noun with a case ending, which cannot take గురించి. */
const NOT_A_NOUN = /(ాను|ాం|ాము|ారు|ింది|ంది|ాయి|ాలి|ాడు|తాను|తారు|తుంది|ేది|ేవి|ేవారు|తూ|ంటే|తే|కి|కు|లో|తో|ని|ను|గా|ది|దే)$/u;

/**
 * When nothing better passed: a question about a thing she named, in her word, with its English from a question the
 * model wrote about it ("Ammamma, appadaala gurinchi inkaa cheptaaraa?"). Tied to her line, where "what else is new?"
 * fits anything. Only a thing whose Telugu word the English keeps, so the English names it right.
 */
export function nounQuestion(verdicts: CandidateVerdict[], heardTe: string, elder: Elder): Line | null {
  const heard = words(heardTe);
  for (const v of verdicts) {
    if (v.failures.includes("not_anchored") || v.failures.includes("script")) continue;
    const nouns = words(v.candidate.detail).filter((w) => heard.includes(w) && [...w].length >= 3 && !NOT_A_NOUN.test(w) && !kinOf(w)).reverse();
    for (const noun of nouns) {
      const en = v.candidate.en.split(/\s+/).slice(1).map((w) => w.replace(/[^A-Za-z]/g, "")).find((w) => w.length >= 3 && wordAgrees(w, noun));
      if (!en) continue;
      const te = `${elder.te}, ${noun.replace(/లు$/u, "ల")} గురించి ఇంకా చెప్తారా?`;
      // A capital inside the sentence is a name: "about Lakshmi", not "about the lakshmi".
      const thing = /^[A-Z]/.test(en) ? en : `the ${en.toLowerCase()}`;
      return { te, roman: letterReading(te, elder), en: `${elder.roman}, will you tell me more about ${thing}?` };
    }
  }
  return null;
}

/** When the meaning of her line failed its check: nothing that takes the doubtful part for granted, only asking again. */
export function againQuestion(elder: Elder): Line {
  return { te: `${elder.te}, మళ్ళీ ఒకసారి చెప్తారా?`, roman: `${elder.roman}, malli okasaari cheptaaraa?`, en: `${elder.roman}, will you say that once more?` };
}

/**
 * "ఆ అప్పడాలు అమ్మమ్మ ఎప్పుడు చేస్తారు?": the model often puts her name inside the question, which isBrokenTelugu
 * rightly refuses. Moved to the end ("..., అమ్మమ్మ?") the question is fine, so it is mended before it is judged.
 */
export function nameToEnd<T extends { te: string; roman: string }>(q: T, elder: Elder): T {
  if (/\s/u.test(elder.te.trim())) return q;
  const own = letters(elder.te).replace(/ా$/u, "");
  const isName = (t: string) => letters(t).replace(/ా$/u, "") === own;
  const all = q.te.trim().split(/\s+/);
  const at = all.findIndex(isName);
  if (at <= 0 || at >= all.length - 1 || all.filter(isName).length > 1 || !(at > 1 || ASKING.test(all[0]!))) return q;
  const te = `${[...all.slice(0, at), ...all.slice(at + 1)].join(" ").replace(/[\s?]+$/u, "")}, ${elder.te}?`;
  const plainRoman = (t: string) => t.replace(/[^A-Za-z]/g, "").toLowerCase().replace(/a+$/, "");
  const r = q.roman.trim().split(/\s+/);
  const rAt = r.findIndex((t) => plainRoman(t) === plainRoman(elder.roman));
  const roman = rAt > 0 ? `${[...r.slice(0, rAt), ...r.slice(rAt + 1)].join(" ").replace(/[\s?]+$/u, "")}, ${elder.roman}?` : "";
  return { ...q, te, roman };
}

const REASON_TEXT: Record<VerdictFailure, string> = {
  script: "it has letters of another script in it; write the Telugu only in Telugu letters and the English only in English letters",
  blame: "it asks an elder why they made a mistake, which sounds like blame; ask what happened next instead",
  when_told: "it asks when, but they already said when",
  wrong_person: "it gets wrong who did it, or names someone they did not mention, or asks her about the grandchild's own news as if it were hers",
  which_known: "it asks which one, about the very thing they are describing",
  who_told: "they just said they did it themselves",
  not_a_question: "it is not a question",
  length: "it is too long; use three to six words",
  informal: "it is informal; use మీరు and respectful verb forms",
  broken: "its Telugu is broken; use one question word with a plain verb, as in ఎలా ఉండేది or ఏం చేశారు",
  unchecked: "it could not be checked",
  tense: "it uses an old-days form (ఉండేది, చేసేవారు), but this is now or still to come; use ఉంది or చేస్తారు",
  address: "it calls the elder by another word",
  praise: "it praises instead of asking",
  praise_model: "it praises instead of asking",
  number: "it changes a number",
  not_anchored: "its detail is not in what was said",
  english: "its English is missing",
  first_person: "it speaks as the elder (నేను, -ాను)",
  mirrored: "keep the owner the same in both languages when the speaker changes: the elder's నీ చదువు is నా చదువు (my studies) in the question",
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

/** Questions that fit after almost anything: "how was it?", "is it hot?", "how did you feel?", "what happened?". */
const FLAT = /(ఎలా ఉంది|ఎలా ఉండేది|ఎలా ఉండేవి|ఎలా ఉన్నాయి|ఎలా జరిగింది|ఏం జరిగింది|వేడిగా ఉందా|బాగుందా|బాగుండేదా|నచ్చిందా|ఎలా అనిపించింది|ఎలా అనిపించేది)\s*[,]?\s*(అమ్మమ్మ|నానమ్మ|తాతయ్య)?\s*\?*$/u;
/** A line about a feeling, where asking about that feeling is the specific question. */
const FEELING = /(భయ|ఏడ్చ|ఏడుపు|సంతోష|బాధ|బోర్|ఒంటరి|దిగులు|బెంగ|గర్వ|ఆనంద|కోపం|సిగ్గు)/u;
/** "We" in what she said, so "who was with you?" asks after real people. */
const WE = /(ాం|ాము|ేవాళ్ళం|ేవాళ్లం|ద్దరం|గ్గురం)$/u;
const WHO = /^(ఎవరు|ఎవరితో|ఎవరికి|ఎవరిని|ఎవరెవరు)$/u;
const SAID = /^(ఏమన్నారు|ఏమంది|ఏమన్నాడు|ఏమన్నారో)$/u;

/**
 * Picks up what makes her line hers: a person she named ("మావయ్య ఏమన్నారు?"), who was with her when she said
 * "we", or why the odd thing happened. Seen in testing: "is the pulihora still hot?" chosen over the uncle's face.
 */
export function hooksLine(c: Candidate, heardTe: string): boolean {
  const q = words(c.te);
  const heard = words(heardTe);
  const kin = new Set(heard.map(kinOf).filter(Boolean));
  if (q.some((t) => kin.has(kinOf(t)))) return true;
  if (q.some((t) => SAID.test(t))) return true;
  return q.some((t) => WHO.test(t)) && heard.some((t) => WE.test(t));
}

export function isFlat(c: Candidate, heardTe: string): boolean {
  return FLAT.test(c.te.trim()) && !FEELING.test(heardTe);
}

/**
 * She saves the point of a story for the end: after "I made tomato dal. A monkey stole the biggest tomato." the question
 * was "Was the dal tasty?" (26 Dec). True when the question names something only her last sentence has.
 */
export function followsTheEnd(c: Candidate, heardTe: string): boolean {
  const parts = heardTe.split(/[.!?।]+/u).map((s) => words(s)).filter((s) => s.length > 0);
  if (parts.length < 2) return false;
  const stem = (t: string) => [...t].slice(0, 4).join("");
  const before = new Set(parts.slice(0, -1).flat().map(stem));
  const last = parts.at(-1)!.filter((t) => [...t].length >= 4).map(stem).filter((t) => !before.has(t));
  return words(c.te).some((t) => [...t].length >= 4 && last.includes(stem(t)));
}

/**
 * Lower is better: how odd it sounds, whether it names what it asks about, how general Prism thinks it is, and
 * whether it picks up her line or would fit any line. Chosen 26 Dec on 16 dev lines; passing questions only.
 */
export const questionRank = (v: CandidateVerdict, heardTe?: string) =>
  strangeness(v) + (namesDetail(v.candidate) ? 0 : VAGUE) + 0.8 * (v.scores.generic ?? 0) +
  (heardTe === undefined ? 0 : (isFlat(v.candidate, heardTe) ? 0.4 : 0) - (hooksLine(v.candidate, heardTe) ? 0.3 : 0) - (followsTheEnd(v.candidate, heardTe) ? 0.25 : 0) - (words(v.candidate.te).includes("ఎందుకు") ? 0.15 : 0));

/** The most natural-sounding candidate that passed, preferring one that names its subject, in 3 to 6 spoken words (2 if they name it). */
export function pickQuestion(verdicts: CandidateVerdict[], heardTe?: string, last = ""): Candidate | null {
  const afterWhy = words(last).includes("ఎందుకు");
  const rank = (v: CandidateVerdict) => questionRank(v, heardTe) + (afterWhy && words(v.candidate.te).includes("ఎందుకు") ? 0.3 : 0);
  const passing = verdicts.filter((v) => v.failures.length === 0).sort((a, b) => rank(a) - rank(b));
  // Two words are enough when they name what she said: "మావయ్య ఏమన్నారు?".
  const ideal = passing.find((v) => {
    const n = words(v.candidate.te).length;
    return (n >= 3 || namesDetail(v.candidate)) && n <= 6;
  });
  return (ideal ?? passing[0])?.candidate ?? null;
}
