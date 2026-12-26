import { roughRoman, words } from "./telugu";

/**
 * English said into Telugu speech recognition comes back as English words in Telugu letters: "Hi grandma. Yes, I ate."
 * is హాయ్ గ్రాండ్మా. యెస్, ఐ ఎట్. These are the small English words that give it away, as roughRoman reads them.
 * Borrowed nouns (job, office, bus, phone) are left out on purpose: Telugu sentences use them every day.
 */
const ENGLISH_ROMAN = new Set(
  ("i ai yu yuu vi vii hii shii it ij is iij ijj aar aam yaam em vaaj vaas vaar did du duu dooj daj doont didnt kyaan ken kaant vil vont " +
    "vud kud shud haav hyaav haad hyaad hej haj vaat vaatt hau vai veer ven huu vich da di dha dhi tu tuu phar phor aph aaph aan in " +
    "vit vid phram phrom abaut aphtar biphor dis dhis dat dhat dees dhees dooj mai yuvar yor yuar aavar avar dheer deer dheir " +
    "yes yess es yaa no noo naat nat not verii riyalii jast aalso olso tuu soo so bat end aand aar ar oor or iph " +
    "gaat get gat goo gooing gooyin kam kaming meek meed tel see sed seyi spiik nau tudee tumaaroo yestardee " +
    "lav miss mis et eet eeten iitan haaving tenks thenks thyaank thaank pliij sorii lunch dinnar breekphaast " +
    "gud naais gret phaain nyuu ee").split(" "),
);

/**
 * Telugu grammar: a case ending, a verb ending or a common word. One of these and the line is Telugu, whatever else is in it.
 * Endings count only on longer words, so English "the" (ది) and "hello" (హలో) are not read as Telugu.
 */
const TELUGU_WORDS = new Set([
  "నేను", "నాకు", "నా", "నన్ను", "మేము", "మేం", "మాకు", "మా", "మీరు", "మీకు", "మిమ్మల్ని", "మీతో", "మనం", "ఏం", "ఏమి", "ఏంటి", "ఎలా",
  "ఎందుకు", "ఎక్కడ", "ఎవరు", "ఎప్పుడు", "ఎంత", "ఉంది", "ఉన్నారు", "ఉన్నాను", "లేదు", "లేరు", "కాదు", "అవును", "చాలా", "కొంచెం",
  "ఇంకా", "మళ్ళీ", "మళ్లీ", "ఇవాళ", "రేపు", "నిన్న", "ఇప్పుడు", "ఈ", "ఆ", "రోజు", "కూడా", "అంటే", "కానీ", "బాగా", "బాగుంది", "సరే",
  "అండి", "గారు", "వచ్చు", "రాదు", "తెలుసు", "తెలీదు", "కి", "కు", "లో", "ని", "తో", "నుంచి",
]);
const TELUGU_ENDING = /(ాను|ాము|ాం|ారు|ారా|ావా|ింది|ందా|ంది|ాయి|ాలి|ండి|తున్న\S*|తాను|తారు|స్తా\S*|ానా|లో|కి|కు|తో|ని|ను|గా|డు|ది|దే)$/u;

/** Has a word or an ending that only Telugu has. */
export function teluguInWords(heardTe: string): boolean {
  return words(heardTe).some((t) => TELUGU_WORDS.has(t) || ([...t].length >= 4 && TELUGU_ENDING.test(t)));
}

/**
 * Mainly English, read from the words alone: at least two of the small English words, at least two in five words
 * of the line, and nothing that only Telugu has. A learner's broken or accented Telugu keeps its verb endings, and
 * "నాకు కొత్త జాబ్ వచ్చింది" keeps its grammar, so both stay Telugu. When in doubt, Telugu.
 */
export function englishInWords(heardTe: string): boolean {
  const tokens = words(heardTe);
  if (tokens.length === 0 || teluguInWords(heardTe)) return false;
  const english = tokens.filter((t) => ENGLISH_ROMAN.has(roughRoman(t).replace(/[^a-z]/g, ""))).length;
  return english >= 2 && english / tokens.length >= 0.4;
}
