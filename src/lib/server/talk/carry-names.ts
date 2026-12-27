import { words } from "../text/telugu";

/**
 * Dishes, festivals and relations stay as people say them, in English letters, both ways: "పప్పు చారు చేశాను" reached
 * the listener as "I made dal water" (the lead's test, 27 Dec). Everyday words (rice, curry, tea) are translated as usual.
 * [Telugu as it starts a word, so case endings still match (సంక్రాంతికి); the English letters.]
 */
export const KEPT_NAMES: [te: string, roman: string][] = [
  ["పప్పు చారు", "pappu charu"], ["పప్పుచారు", "pappu charu"], ["పులిహోర", "pulihora"], ["పెసరట్టు", "pesarattu"],
  ["గోంగూర పచ్చడి", "gongura pachadi"], ["గోంగూర", "gongura"], ["ఆవకాయ", "avakaya"], ["అరిసె", "ariselu"],
  ["బొబ్బట్లు", "bobbatlu"], ["బొబ్బట్టు", "bobbattu"], ["పాయసం", "payasam"], ["ఉప్మా", "upma"], ["పెరుగన్నం", "perugannam"],
  ["పెరుగు అన్నం", "perugu annam"], ["సాంబారు", "sambar"], ["సాంబార్", "sambar"], ["రసం", "rasam"], ["జున్ను", "junnu"],
  ["గారెలు", "garelu"], ["పూతరేకులు", "pootharekulu"], ["చక్కిలాలు", "chakkilalu"], ["పొంగలి", "pongali"], ["దద్దోజనం", "daddojanam"],
  ["పునుగులు", "punugulu"], ["మిర్చి బజ్జీ", "mirchi bajji"], ["బజ్జీ", "bajji"], ["ఇడ్లీ", "idli"], ["దోశ", "dosa"], ["బిర్యానీ", "biryani"],
  ["సంక్రాంతి", "Sankranti"], ["ఉగాది", "Ugadi"], ["దసరా", "Dasara"], ["దీపావళి", "Deepavali"], ["వినాయక చవితి", "Vinayaka Chavithi"],
  ["బతుకమ్మ", "Bathukamma"], ["శ్రీరామనవమి", "Sri Rama Navami"], ["బోనాలు", "Bonalu"], ["కనుమ", "Kanuma"],
  ["పిన్ని", "pinni"], ["బాబాయి", "babai"], ["బాబాయ్", "babai"], ["పెదనాన్న", "pedananna"], ["పెద్దమ్మ", "peddamma"],
  ["మావయ్య", "mavayya"], ["వదిన", "vadina"], ["మరదలు", "maradalu"],
];
// Not అత్తయ్య: "your attayya" in the copied English voice was heard as "your attire" and "your retirement" (unseen set and
// names check, 27 Dec), so the turn was refused. It stays "aunt".

/** The kept names in a line of Telugu, each once. */
export function keptNamesIn(te: string): [string, string][] {
  const joined = ` ${words(te).join(" ")}`;
  const found = KEPT_NAMES.filter(([t]) => joined.includes(` ${t}`));
  // "గోంగూర పచ్చడి" already covers "గోంగూర".
  return found.filter(([t], i) => !found.some(([o], j) => j !== i && o !== t && o.includes(t))).filter(([, r], i, all) => all.findIndex(([, o]) => o === r) === i);
}

/** For the English of her line: one rule, only when she names one. */
export function keepNamesRule(te: string): string[] {
  const kept = keptNamesIn(te);
  if (!kept.length) return [];
  return [`- Keep these as people say them, in English letters, never translated: ${kept.map(([t, r]) => `${t} is "${r}"`).join(", ")}.`];
}

/** The kept names in English letters in what the young one said, for the back translation to keep too. */
export function keptNamesInEnglish(en: string): string[] {
  const said = en.toLowerCase();
  return [...new Set(KEPT_NAMES.map(([, r]) => r).filter((r) => new RegExp(`\\b${r.toLowerCase()}\\b`).test(said)))];
}
