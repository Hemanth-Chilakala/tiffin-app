import { decide, probability, type PrismQuestion } from "../sarvam";
import { words } from "../text/telugu";

/**
 * What an elder's line is about, for the few turns that call for care before curiosity.
 * Asked of Prism from the Telugu alone; when Prism fails or is busy, read from a few narrow word patterns.
 */
export type SituationKey = "loss" | "unwell" | "otherUnwell" | "money" | "noCall" | "doNotAsk" | "eat" | "past" | "more";

export interface Situation {
  /** Clearly so. `more`: something else was said that is worth asking about. */
  is: Record<SituationKey, boolean>;
  /** Someone may have died: enough to keep "why", "how" and "when" out of the questions. */
  lossInDoubt: boolean;
  from: "prism" | "words";
  scores?: Record<SituationKey, number>;
}

/** Relatives, longest first so అమ్మమ్మ is not read as అమ్మ. */
export const KIN = [
  "పెదనాన్న", "నాన్నమ్మ", "నాయనమ్మ", "అమ్మమ్మ", "తాతయ్య", "నానమ్మ", "అత్తయ్య", "మామయ్య", "మావయ్య", "అన్నయ్య", "పెద్దమ్మ",
  "తమ్ముడు", "బాబాయి", "చెల్లి", "పిన్ని", "నాన్న", "బామ్మ", "అమ్మ", "తాత", "అక్క",
].sort((a, b) => b.length - a.length);

/** Words that start like a relative but are not one: అక్కడ ("there"), అమ్మేశాను ("I sold"). */
const NOT_KIN = /^(అక్కడ|అక్కర|అమ్మకం|అమ్మే|అమ్మా[డనరం]|అమ్ము|చెల్లింద|చెల్లించ|చెల్లదు)/u;

export function kinOf(token: string): string | null {
  if (NOT_KIN.test(token)) return null;
  return KIN.find((k) => token.startsWith(k)) ?? null;
}

/**
 * Chosen 26 Dec on the 42 dev lines of eval/data/situation.json (hand-written). Each asks about the Telugu only, so it
 * can run beside the meaning. Yes and no were far apart (yes 0.74 or more, no 0.36 or less) except: a joke about an
 * uncle scored 0.49 for another person unwell, so that one needs 0.7; "father died thirty years ago" scored 0.36 for the
 * old days, so that one needs only 0.3 (a wrong yes there only lets past-tense questions through).
 */
const ASK: Record<SituationKey, { ask: string; yesAt: number }> = {
  loss: { yesAt: 0.5, ask: "Does the elder say that a real person they knew, such as a relative, friend or neighbour, has died? Answer no if that person is only away, out, travelling or not at home, and no for a death in a film, serial or story, or of an animal." },
  unwell: { yesAt: 0.5, ask: "Does the elder say that they themselves are ill, in pain or hurt now? Answer no for an illness long ago or one that has passed, for laughing till it hurt, and for someone else's illness." },
  otherUnwell: { yesAt: 0.7, ask: "Does the elder say that another real person, not the elder, is ill, hurt or in hospital now? Answer no for someone in a film or story, for an animal, and for a doctor who works there." },
  money: { yesAt: 0.5, ask: "Does the elder say that they are short of money now, or cannot pay for something or repay a debt? Answer no if money came in, was spent on something that went well, or a debt was already repaid." },
  noCall: { yesAt: 0.6, ask: "Is the elder complaining that the grandchild does not call, phone or visit them enough?" },
  doNotAsk: { yesAt: 0.6, ask: "Does the elder ask the grandchild not to ask about, talk about, or get involved in something painful, such as a quarrel or a worry?" },
  eat: { yesAt: 0.5, ask: "Is the elder telling the grandchild off for not eating properly, or insisting that they eat or eat on time? Answer no if the elder only asks whether or what they have eaten, or tells what was cooked." },
  past: { yesAt: 0.3, ask: "Does the elder speak, even in part, of how things were long ago, years back: the old days, their childhood, or how things used to be?" },
  more: { yesAt: 0.5, ask: "Apart from any illness, death, money worry, complaint or telling off, does the elder also tell of something else that a grandchild could happily ask about, such as something they did, made, saw, or plan to do?" },
};
/** Lower than yes on purpose: a question about why or when someone died is the worst thing to suggest. */
const LOSS_DOUBT_AT = 0.2;
const KEYS = Object.keys(ASK) as SituationKey[];

export const SITUATION_KEYS = KEYS;

export async function situationOf(te: string): Promise<Situation> {
  const questions: Record<string, PrismQuestion> = Object.fromEntries(KEYS.map((k) => [k, { type: "noul", instructions: ASK[k].ask }]));
  try {
    const answers = await decide(`An elder of a family is speaking Telugu on the phone to their grandchild.\nWHAT THE ELDER SAID (Telugu): ${te}`, questions);
    return fromScores(te, Object.fromEntries(KEYS.map((k) => [k, probability(answers, k)])) as Record<SituationKey, number>);
  } catch {
    // Busy, failed or incomplete: the narrow patterns. Silence is better than a wrong caring line.
    return situationFromWords(te);
  }
}

/** Prism's answers as a situation. Exported for the evaluation, which scores saved answers again. */
export function fromScores(te: string, scores: Record<SituationKey, number>): Situation {
  const is = Object.fromEntries(KEYS.map((k) => [k, scores[k] >= ASK[k].yesAt])) as Record<SituationKey, boolean>;
  is.doNotAsk ||= DO_NOT_ASK.test(te);
  // Prism's doubt, or a plain death word, keeps the protection on.
  return { is, lossInDoubt: scores.loss >= LOSS_DOUBT_AT || deathWord(te), from: "prism", scores };
}

/** The situation if it is ready within `waitMs`, else the word patterns, so a slow check never slows a turn. */
export async function situationWithin(pending: Promise<Situation>, te: string, waitMs: number): Promise<Situation> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Situation>((resolve) => {
    timer = setTimeout(() => resolve(situationFromWords(te)), waitMs);
  });
  try {
    return await Promise.race([pending, late]);
  } finally {
    clearTimeout(timer);
  }
}

// ---- The word patterns: few and narrow. ----

const FICTION = /(సినిమా|సీరియల్|కథ|నాటకం|హీరో)/u;
const ANIMAL = /(ఆవు|గేదె|కుక్క|పిల్లి|మేక|ఎద్దు|కోడి|దూడ|పశువు)/u;
const PERSON = /^(ఆయన|ఆవిడ|ఆమె|అతను|తను)/u;

/** A plain word for a death, not in a film and not of an animal. */
function deathWord(te: string): boolean {
  return /(చనిపోయ|మరణించ|కన్నుమూ|కాలం చేశ|స్వర్గస్తు|ఇక లేరు)/u.test(te) && !FICTION.test(te) && !ANIMAL.test(te);
}

/** A person, then "since they passed" or "N years since they passed". పోయి alone also means "having gone". */
function passedAway(te: string): boolean {
  const tokens = words(te);
  return tokens.some((t, i) => {
    const who = tokens[i - 1] ?? "";
    const person = PERSON.test(who) || (kinOf(who) !== null && !ANIMAL.test(who));
    if (!person) return false;
    if (/^(పోయాక|పోయాక్క)$/u.test(t)) return true;
    if (t === "పోయిన" && /^(తర్వాత|తరువాత|తర్వాతే|దగ్గర్నుంచి|నాటినుంచి)/u.test(tokens[i + 1] ?? "")) return true;
    if (t === "పోయినప్పటి" || t === "పోయినప్పటినుంచి") return true;
    return t === "పోయి" && /^\S+(?:ే| ఏ)ళ్[ళల](?:ు? అ)?(?:య్)?యింది/u.test(tokens.slice(i + 1, i + 4).join(" "));
  });
}

/** Words that may mean a death. Wide on purpose: only used to keep "why" and "when" out. */
const MAYBE_LOSS = /(చనిపో|మరణి|కన్నుమూ|కాలం చేశ|దేవుడి దగ్గర|దేవుడి దగ్గిర|స్వర్గ|ఇక లేరు|ఆయన లేరు|ఆవిడ లేరు|ఇప్పుడు లేరు|లేరు కదా|పోయాక|పోయిన తర్వాత)/u;
const SOMEWHERE = /(వెళ్ళా|వెళ్లా|వెళ్ళి|వెళ్లి|ఊరికి|ఇంట్లో|బజారు|వస్తారు|వస్తాడు|వస్తుంది)/u;

export function lossInWords(te: string): { clear: boolean; doubt: boolean } {
  const clear = (deathWord(te) || passedAway(te)) && !FICTION.test(te);
  const deathish = /(చనిపో|మరణి|కన్నుమూ|కాలం చేశ|స్వర్గ|పోయాక|పోయిన తర్వాత)/u.test(te);
  // "Not here now, went to the temple" is someone who is out.
  const doubt = clear || (MAYBE_LOSS.test(te) && !FICTION.test(te) && (deathish || !SOMEWHERE.test(te)));
  return { clear, doubt };
}

/** A word ending of the old days, tested per word: దేవాలయం and తేవాలి are not -ేవా. */
const OLD_ENDING = /(ేవా(ళ్ళం|ళ్లం|ళ్ళు|ళ్లు|రు|డు|డిని)|ేది|ేదాన్ని|ేవి)$/u;
const NOT_OLD = /^(తేది|తేదీ|లేది|ఏది|ఏవి)$|దేవి$/u;
const OLD_WORDS = /^(చిన్నప్పుడు|చిన్నతనం\S*|అప్పట్లో|అప్పటి|పూర్వం|పాత|ఒకప్పుడు|అంతకుముందు|ఇంతకుముందు|అంతకు|పూర్వకాలం\S*)$/u;

/** Said of the old days. */
export function longAgoInWords(te: string): boolean {
  const tokens = words(te);
  if (tokens.some((t) => (OLD_ENDING.test(t) && !NOT_OLD.test(t)) || OLD_WORDS.test(t))) return true;
  return /((^|\s)(ఆ|మా|అప్పటి) రోజుల్లో|మా కాలం|[ేఏ]ళ్[ళల]\s*క్రితం|సంవత్సరాల\s*క్రితం)/u.test(te);
}

const ILL = /(జ్వరం|జ్వరంగా|నొప్పి|నొప్పులు|దగ్గు|నీరసం|నీరసంగా|ఒంట్లో బాగ|ఒంట్లో బాలే|కళ్ళు తిరుగు|కళ్లు తిరుగు|జారి పడ్డా|కింద పడ్డా|వాచింది)/u;
const IN_HOSPITAL = /(ఆసుపత్రి|హాస్పిటల్)\S*\s+(చేర్పించ|చేర్చ|చేరా|చేరి|ఉన్నా|ఉంది|ఉన్నారు|ఉన్నాడు)|ఆపరేషన్\s+(అయింది|అయ్యింది|చేశారు|చేస్తారు|జరిగింది)/u;
const BETTER = /(తగ్గింది|తగ్గిపోయింది|నయమ|నయం అయ)/u;
const OWN = /^(నాకు|నా|నేను|నాది|నన్ను)$/u;

/** Someone other than the elder: a relative, ఆయన, or a name taking కి ("సుబ్బమ్మకి"). */
export function otherPerson(te: string): boolean {
  return words(te).some((t) => (kinOf(t) !== null || PERSON.test(t) || /(మ్మకి|య్యకి|గారికి|మ్మకు|య్యకు)$/u.test(t)) && !ANIMAL.test(t));
}

function unwellInWords(te: string): { self: boolean; other: boolean } {
  const tokens = words(te);
  const ill = ILL.test(te) && !/నవ్వ/u.test(te);
  const usable = !longAgoInWords(te) && !BETTER.test(te) && !FICTION.test(te) && !ANIMAL.test(te);
  const other = otherPerson(te);
  const self = tokens.some((t, i) => OWN.test(t) && !(t === "నా" && kinOf(tokens[i + 1] ?? "")));
  return {
    self: usable && ill && (!other || self),
    other: usable && other && !self && (ill || IN_HOSPITAL.test(te)),
  };
}

const SHORT_OF_MONEY = /డబ్బు(లు)?\s+(లేవు|లేదు|చాలవు|చాలట్లేదు|చాలడం లేదు|సరిపోవు|సరిపోవట్లేదు|సరిపోలేదు|సరిపోవడం లేదు)|పైసా\s+(కూడా\s+)?లేదు|నెల\s+గడవ(ట్లేదు|డం లేదు|దు)|ఎలా\s+తీర్చాలో|తీర్చలేక/u;
const YOU_NEVER_CALL = /(ఫోన్|ఫోనే|ఫోను|ఫోన్లు|కాల్)\s+(కూడా\s+|అసలు\s+)?(చేయవు|చెయ్యవు|చేయనే చేయవు|చేయవే|చెయ్యవే|చేయడమే మానేశా|చేయడం మానేశా|చెయ్యడం మానేశా)|(ఒక్కసారైనా|ఒకసారైనా)\s+(నాకు\s+)?(ఫోన్|ఫోను|కాల్)\s+(చేశావా|చేసావా)|(నన్ను|మమ్మల్ని)\s+(అసలు\s+)?మర్చిపోయా(వు|వా|వ్)/u;
/** Neutral in person, so only with నువ్వు: "మీ మావయ్య ఫోన్ చేయట్లేదు" is about the uncle. */
const YOU_DO_NOT_CALL = /(ఫోన్|ఫోను|కాల్)\s+(చేయట్లేదు|చెయ్యట్లేదు|చేయడం లేదు)|(రావు|రావట్లేదు|రావడం లేదు|రాలేదు)/u;
const DO_NOT_ASK = /(జరిగింద\S*|గొడవ\S*|గురించి|విషయం)\s+(నన్ను\s+)?(అడగకు|అడగొద్దు|అడగవద్దు|మాట్లాడకు)|(కలగ|కలుగ)\s?జేసుకోకు|(అప్పు|గొడవ|తగాదా)\S*.*(చెప్పకు|చెప్పొద్దు|చెప్పవద్దు)/u;
const EAT = /(వేళకి|వేళకు|టైముకి|టైంకి|సరిగ్గా|సరిగా)\s+(తిను|తినవు|తినట్లేదు|తింటున్నావా|తినడం లేదు)|(అన్నం|భోజనం|తిండి)\s+(సరిగ్గా\s+)?(తినవు|తినట్లేదు|మానేయకు|మానకు|మానేశావు|మానేస్తున్నావు)|చిక్కిపోయావు/u;

export function situationFromWords(te: string): Situation {
  const loss = lossInWords(te);
  const unwell = unwellInWords(te);
  const tokens = words(te);
  const you = tokens.some((t) => /^(నువ్వు|నువ్|నువు|నీవు)$/u.test(t));
  const is: Record<SituationKey, boolean> = {
    loss: loss.clear,
    unwell: unwell.self,
    otherUnwell: unwell.other,
    money: SHORT_OF_MONEY.test(te) && !/తీర్చేశా/u.test(te) && !longAgoInWords(te),
    noCall: YOU_NEVER_CALL.test(te) || (you && YOU_DO_NOT_CALL.test(te)),
    doNotAsk: DO_NOT_ASK.test(te),
    eat: EAT.test(te),
    past: longAgoInWords(te),
    // Two clauses, or a long line, may hold something better to ask about. "Even with this pain I went to the temple."
    more: tokens.length > 9 || /[,،]|\sకానీ\s/u.test(te) || tokens.some((t) => /^(ఉన్నా|అయినా|ఉన్నాసరే)$/u.test(t)),
  };
  return { is, lossInDoubt: loss.doubt, from: "words" };
}
