import { roughRoman, words } from "../text/telugu";

/**
 * "Tinnava?" opens every call, and a call that keeps coming back to it is the failure Tiffin is meant to fix.
 * Seen in testing: the grandchild said "Yes, I ate" in English, she said she had eaten rice that morning, and the next
 * suggestion was "Tinnaanu. Meeru tinnaaraa?" all the same. These read what has been said so far in the call.
 */

/** "Have you eaten?" in any wording. */
export const ASKS_IF_EATEN = /(తిన్నారా|తిన్నావా|తిన్నావ్|భోజనం\s*(చేశారా|చేసారా|అయిందా|అయ్యిందా)|టిఫిన్\s*(చేశారా|చేసారా|అయిందా|అయ్యిందా)|అన్నం\s*తిన్నారా)/u;
/** "What did you cook / eat?" in any wording. */
export const ASKS_WHAT_FOOD = /((ఏం|ఏమి|ఏమేం|ఏమేమి)\s+(వండారు|తిన్నారు|వండుకున్నారు|చేసుకున్నారు|కూర|టిఫిన్)|వంట\s+(ఏం|ఏమి)|ఏం\s+చేశారు\s+వంట)/u;

/** "I ate", from the grandchild: in Telugu, or English heard in Telugu letters ("ఐ ఎట్", "ఐ హాడ్ లంచ్"). */
const ATE_TE = /(తిన్నాను|తిన్నాం|భోజనం\s*(చేశాను|చేసాను|అయింది|అయ్యింది)|టిఫిన్\s*(చేశాను|చేసాను|అయింది))/u;
const ATE_EN_WORDS = new Set(["et", "eet", "eeten", "iitan", "iiten", "eaten", "lunch", "lanch", "dinnar", "breekphaast", "brekphaast"]);

export function saysAte(line: string): boolean {
  if (/\b(?:I|we) (?:already |just )?(?:ate|have eaten)\b/i.test(line)) return true;
  if (ATE_TE.test(line) || words(line).includes("తిన్నా")) return true;
  return words(line).some((t) => ATE_EN_WORDS.has(roughRoman(t).replace(/[^a-z]/g, "")));
}

/** Her own line says she has eaten, or what she ate or cooked. */
const SHE_ATE_TE = /(తిన్నాను|తిన్నాం|భోజనం\s*(చేశాను|చేసాను|అయింది|అయ్యింది))/u;
const FOOD = /(పులిహోర|పప్పు|అన్నం|కూర|చారు|సాంబారు|ఉప్మా|ఇడ్లీ|ఇడ్లి|దోశ|దోసె|పెసరట్టు|బిర్యానీ|పాయసం|అరిసెలు|బొబ్బట్లు|లడ్డు|లడ్డూ|వంకాయ|సొరకాయ|పచ్చడి|రసం|పెరుగు|టిఫిన్|వంట|భోజనం|పులుసు|వేపుడు|పొంగలి|చపాతీ|రొట్టె|పూరీ|గారెలు|బజ్జీ|కేక్)/u;
const COOKED_TE = /(వండాను|వండుకున్నాను|చేశాను|చేసాను|చేసుకున్నాను|తిన్నాను|తిన్నాం|పెట్టాను)/u;
const SHE_ATE_EN = /\b(I|we)\s+(also\s+|just\s+|already\s+)?(have\s+|had\s+)?(ate|eaten|cooked|made|had (rice|lunch|dinner|breakfast|food|tiffin))\b/i;

export function sheToldFood(herTe: string, herEn: string[] = []): boolean {
  if (FOOD.test(herTe) && COOKED_TE.test(herTe)) return true;
  return herEn.some((l) => SHE_ATE_EN.test(l) && !/\?\s*$/.test(l));
}

export function sheAte(herTe: string, herEn: string[] = []): boolean {
  return SHE_ATE_TE.test(herTe) || herEn.some((l) => /\b(I|we)\s+(also\s+|just\s+|already\s+)?(have\s+)?(ate|eaten|had (rice|lunch|dinner|breakfast|food))\b/i.test(l));
}

export interface EatenSoFar {
  /** The grandchild has said they ate. */
  learnerAte: boolean;
  /** She has said she ate. */
  sheAte: boolean;
  /** She has said what she ate or cooked. */
  foodTold: boolean;
  /** "Have you eaten?" or "what did you cook?" has already been asked of her. */
  askedIfEaten: boolean;
  askedFood: boolean;
}

/**
 * `asked`: what the grandchild has said in this call (the practice call sends their lines), and the questions
 * already suggested. `recent`: her earlier lines in English.
 */
export function eatenSoFar(herTe: string, recent: string[], asked: string[]): EatenSoFar {
  return {
    learnerAte: asked.some(saysAte),
    sheAte: sheAte(herTe, recent),
    foodTold: sheToldFood(herTe, recent),
    askedIfEaten: asked.some((a) => ASKS_IF_EATEN.test(a)),
    askedFood: asked.some((a) => ASKS_WHAT_FOOD.test(a)),
  };
}

/** A question that would go back over eating: "have you eaten?" once anyone has said so, or "what did you cook?" once she has told. */
export function asksAgainAboutFood(te: string, so: EatenSoFar): boolean {
  if (ASKS_IF_EATEN.test(te) && (so.learnerAte || so.sheAte || so.foodTold || so.askedIfEaten)) return true;
  return ASKS_WHAT_FOOD.test(te) && (so.foodTold || so.askedFood);
}
