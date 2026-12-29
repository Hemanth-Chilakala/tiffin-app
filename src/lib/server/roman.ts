import type { Elder } from "./checks/question";
import { romanise } from "./sarvam";
import { hasStrayScript } from "./text/one-script";
import { roughRoman, similar, skeleton, words } from "./text/telugu";

/**
 * The roman reading of a question. The language model's own reading comes first: on 60 questions (25 Dec) it
 * passed the check 53 times against 25 for Sarvam transliteration, which also often wrote Hindi, Kannada or
 * Gujarati words instead of the Telugu ones, took over 1.5 s on 11 calls, and cost more than the rest of a turn.
 * Transliteration is asked only when the model's reading fails; a letter-by-letter reading is the last resort.
 * Whatever is shown has passed the check against the Telugu, with the family's own word for the elder put back.
 */
const ACCENTS: Record<string, string> = {
  ā: "aa", ī: "ii", ū: "uu", ē: "ee", ō: "oo", ṛ: "ru", ṝ: "ruu", ḍ: "d", ṭ: "t", ṇ: "n", ṅ: "n", ñ: "n", ṃ: "m", ṁ: "m",
  ḥ: "h", ś: "sh", ṣ: "sh", ḷ: "l", ḻ: "l", ṟ: "r", "\u2019": "'",
};

/** Scholarly accents (ā, ḍ, ś) are hard to read aloud for a learner; they become plain letters. */
export function plainLetters(roman: string): string {
  // Capitals inside a word ("neeLLu", "ekkaDi") mark sounds for scholars; a learner reads them as shouting.
  return roman.replace(/([a-z])\1{2,}/gi, "$1$1").replace(/\b([A-Za-z])([A-Za-z]+)\b/g, (_, first: string, rest: string) => first + rest.toLowerCase()).normalize("NFC").replace(/[āīūēōṛṝḍṭṇṅñṃṁḥśṣḷḻṟ\u2019]/gu, (ch) => ACCENTS[ch] ?? ch)
    .replace(/[ĀĪŪĒŌḌṬṆŚṢḶ]/gu, (ch) => {
      const lower = ACCENTS[ch.toLowerCase()] ?? ch;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    });
}

/** `elder`, when given: wherever the Telugu addresses them, the family's own spelling is accepted as it is. */
export function isSaneRoman(roman: string, te: string, elder?: Elder): boolean {
  const text = roman.trim();
  if (!text || /[^\x20-\x7E]/.test(text)) return false;
  if (/(.{3,}?)\1{3,}/i.test(text)) return false;
  const expected = roughRoman(te).length;
  const ratio = text.length / Math.max(expected, 1);
  if (ratio < 0.5 || ratio > 1.8) return false;
  const digits = (s: string) => (s.match(/\d+/g) ?? []).join(",");
  if (digits(text) !== digits(te)) return false;
  // Word by word, the consonants must roughly match a letter-by-letter reading of the Telugu.
  const romanWords = words(text);
  const teWords = words(te);
  const own = elder ? elder.te.replace(/ా$/u, "") : null;
  const agrees = (w: string, teWord: string) =>
    (!!elder && !!own && teWord.replace(/(ా|గారు|గారూ)$/u, "") === own && w.toLowerCase() === elder.roman.toLowerCase()) ||
    wordAgrees(w, teWord);
  // Each Telugu word is read by one roman word, or by two or three written apart ("inka emaina" for ఇంకేమైనా).
  const reachable = new Set<number>([0]);
  for (const teWord of teWords) {
    const next = new Set<number>();
    for (const j of reachable) {
      for (let n = 1; n <= 3 && j + n <= romanWords.length; n++) {
        const parts = romanWords.slice(j, j + n);
        // "kaala va" for కాలవ leaves a scrap that is not a word.
        if (n > 1 && parts.some((p) => p.length < 3)) continue;
        if (agrees(parts.join(""), teWord)) next.add(j + n);
      }
    }
    if (next.size === 0) return false;
    reachable.clear();
    for (const j of next) reachable.add(j);
  }
  return reachable.has(romanWords.length);
}

/**
 * One roman word against its Telugu word. The consonant outline must be close, and must start and end with
 * the same consonant: Telugu endings carry tense and person, and "tadiyaasina" for తడిశాయి differed only there.
 */
export function wordAgrees(romanWord: string, teWord: string): boolean {
  const rough = roughRoman(teWord);
  // A Telugu word that ends in a vowel must end in the same vowel in the reading (ఎక్కడ / ఎక్కడి, తాతయ్య / "thatayy").
  if (/[aeiou]$/.test(rough) && !finalVowels(romanWord).includes(rough.at(-1)!)) return false;
  // Likewise at the start: "ayyundi" is not a reading of ఉండేది, though their consonants match.
  if (/^[aeiou]/.test(rough) && !initialVowels(romanWord).includes(rough[0]!)) return false;
  // And the whole spelling, vowels included, must be roughly the same word.
  if (similar(spoken(romanWord), spoken(rough)) < 0.5) return false;
  // An extra syllable makes another name: "Ramanammamma" for రమణమ్మ. A silent final e ("office") is not one.
  if (syllables(rough.endsWith("e") ? romanWord : romanWord.replace(/([^aeiou])e$/i, "$1")) > syllables(rough)) return false;
  const a = skeleton(romanWord);
  const b = skeleton(rough);
  if (a === b) return true;
  if (!a || !b) return false;
  return a[0] === b[0] && a.at(-1) === b.at(-1) && similar(a, b) >= 0.67;
}

/** Wherever the Telugu addresses the elder by the family's word, the reading uses the family's own roman spelling. */
export function restoreAddress(roman: string, te: string, elder: Elder): string {
  const teWords = words(te);
  const ownIndexes = teWords.flatMap((w, i) => (w.replace(/(ా|గారు|గారూ)$/u, "") === elder.te.replace(/ా$/u, "") ? [i] : []));
  if (ownIndexes.length === 0) return roman;
  const romanTokens = roman.trim().split(/\s+/);
  const romanWords = romanTokens.filter((t) => /[A-Za-z0-9]/.test(t));
  // Left as it is: the check then fails it, rather than this quietly swapping in another reading.
  if (romanWords.length !== teWords.length) return roman;
  let wordIndex = -1;
  return romanTokens
    .map((token) => {
      if (!/[A-Za-z0-9]/.test(token)) return token;
      wordIndex++;
      if (!ownIndexes.includes(wordIndex)) return token;
      const trailing = /[^A-Za-z]*$/.exec(token)?.[0] ?? "";
      return elder.roman + trailing;
    })
    .join(" ");
}

/** A deterministic reading built word by word, used when neither transliteration nor the model's reading passes. */
export function roughReading(te: string, elder: Elder): string {
  const own = elder.te.replace(/ా$/u, "");
  const parts = te.trim().split(/\s+/).map((token) => {
    const bare = token.replace(/[,.!?;:]+$/u, "");
    const trailing = token.slice(bare.length);
    if (bare.replace(/(ా|గారు|గారూ)$/u, "") === own) return elder.roman + trailing;
    // For a reader ఓ is "o" (rojulu) and ఊ is "oo" (ooru), as in every other reading here.
    return roughRoman(bare).replace(/oo/g, "o").replace(/uu/g, "oo") + trailing;
  });
  const text = parts.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The vowels a reading's last letters may stand for: learners write ī as "ee" (మీ "mee") and ū as "oo" (రోజూ "rojoo"). */
function finalVowels(romanWord: string): string[] {
  const run = /[aeiou]+$/.exec(romanWord.toLowerCase().replace(/[^a-z]+$/, ""))?.[0] ?? "";
  if (!run) return [];
  if (run.endsWith("ee")) return ["e", "i"];
  if (run.endsWith("oo")) return ["o", "u"];
  return [run.at(-1)!];
}

function initialVowels(romanWord: string): string[] {
  const run = /^[aeiou]+/.exec(romanWord.toLowerCase().replace(/^[^a-z]+/, ""))?.[0] ?? "";
  if (!run) return [];
  if (run.startsWith("ee")) return ["e", "i"];
  if (run.startsWith("oo")) return ["o", "u"];
  return [run[0]!];
}

const syllables = (w: string) => (w.match(/[aeiou]+/gi) ?? []).length;

/** A spelling reduced to how it sounds: long vowels short, doubled letters single, no h. */
function spoken(w: string): string {
  return w.toLowerCase().replace(/[^a-z]/g, "").replace(/h/g, "").replace(/ee/g, "i").replace(/oo/g, "u").replace(/(.)\1+/g, "$1");
}

/** A reading prepared for the check and for display: plain letters, and the family's word for the elder. */
function prepared(option: string, te: string, elder: Elder): string {
  return restoreAddress(joinAddress(plainLetters(option.trim()), elder), te, elder);
}

/** The model sometimes writes the elder's name apart ("amma amma"), which reads as someone else. */
function joinAddress(roman: string, elder: Elder): string {
  return roman.replace(/([A-Za-z]+)[\s-]+(?=([A-Za-z]+))/g, (pair, first: string, second: string) =>
    spoken(first) === spoken(second) && spoken(first + second) === spoken(elder.roman) ? first : pair);
}

/** True when this reading, once prepared, may be shown. */
export function readingPasses(option: string | null, te: string, elder: Elder): boolean {
  return !!option && !hasStrayScript(option, "latin") && isSaneRoman(prepared(option, te, elder), te, elder);
}

/** "పంపించారమ్మమ్మ?" runs the verb and the name together, which a learner cannot read: both forms come apart. */
export function partAddress(te: string, roman: string, elder: Elder): { te: string; roman: string } {
  const joined = new RegExp(`ార${elder.te.slice(1)}ా?\\s*\\?$`, "u");
  if (!elder.te.startsWith("అ") || !joined.test(te)) return { te, roman };
  return {
    te: te.replace(joined, `ారు, ${elder.te}?`),
    roman: roman.replace(new RegExp(`([a-z])${elder.roman}a?\\s*\\?$`, "i"), `$1u, ${elder.roman}?`),
  };
}

/** Without its comma, "అమ్మమ్మ ఏం వేసుకుని వెళ్ళేవారు?" asks someone else about her. */
export function setOffAddress(text: string, name: string): string {
  let out = text.trim();
  if (out.toLowerCase().startsWith(`${name.toLowerCase()} `)) out = `${out.slice(0, name.length)},${out.slice(name.length)}`;
  const end = new RegExp(`([^\\s,])\\s+(${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\u0C3E|a)?\\s*[?.!]?)$`, "iu");
  return out.replace(end, "$1, $2");
}

/** A question and its reading with the name of the elder clearly apart from the rest. */
export function addressed(te: string, roman: string, elder: Elder): { te: string; roman: string } {
  const parted = partAddress(te.trim(), roman.trim(), elder);
  return { te: setOffAddress(parted.te, elder.te), roman: setOffAddress(parted.roman, elder.roman) };
}

const NUMBER_WORDS: Record<number, string> = {
  2: "rendu", 3: "moodu", 4: "naalugu", 5: "aidu", 6: "aaru", 7: "edu", 8: "enimidi", 9: "tommidi", 10: "padi", 11: "padakondu",
  12: "pannendu", 13: "padamoodu", 14: "padnaalugu", 15: "padihenu", 16: "padahaaru", 17: "padihedu", 18: "paddenimidi",
  19: "pandommidi", 20: "iravai", 30: "muppai", 40: "nalabhai", 50: "yaabhai", 60: "aravai", 70: "debbai", 80: "enabhai",
  90: "tombhai", 100: "vanda", 1000: "veyyi",
};

/** "ee" is read as in "mee" (మీ), so it stays only where the Telugu has that sound: లేదు is "ledu", not "leedu". */
function easyVowels(roman: string, te: string): string {
  const teWords = words(te);
  const tokens = roman.replace(/ii/g, "ee").replace(/Ii/g, "Ee").split(/\s+/);
  if (tokens.length !== teWords.length) return tokens.join(" ");
  return tokens.map((t, i) => (/[ఈీ]/u.test(teWords[i]!) || !/[ఏే]/u.test(teWords[i]!) ? t : t.replace(/ee/g, "e"))).join(" ");
}

/** The vowel of each syllable in a Telugu word: "aa", "ee" and "oo" where it is long in a way English letters can show. */
function vowelsOf(teWord: string): string[] {
  const out: string[] = [];
  const chars = [...teWord];
  chars.forEach((ch, i) => {
    if (/[\u0C05-\u0C14]/u.test(ch)) out.push(LONG[ch] ?? (ch === "అ" ? "a" : ""));
    else if (/[\u0C15-\u0C39\u0C58-\u0C5A]/u.test(ch)) {
      const sign = chars[i + 1] ?? "";
      if (sign === "\u0C4D") return;
      out.push(/[\u0C3E-\u0C4C]/u.test(sign) ? (LONG[sign] ?? "") : "a");
    }
  });
  return out;
}
const LONG: Record<string, string> = { "\u0C06": "aa", "\u0C3E": "aa", "\u0C08": "ee", "\u0C40": "ee", "\u0C0A": "oo", "\u0C42": "oo" };
const SHORT_FOR: Record<string, string> = { a: "aa", i: "ee", u: "oo" };

/**
 * The model writes long vowels only now and then ("mokalu", "cheppevaru"), and a learner then says another word.
 * Where its syllables line up with the Telugu ones, the length is taken from the Telugu: "mokaalu", "cheppevaaru".
 */
export function lengthenVowels(roman: string, te: string, keep?: string): string {
  const teWords = words(te);
  const tokens = roman.split(/\s+/);
  if (tokens.length !== teWords.length) return roman;
  return tokens
    .map((token, i) => {
      if (keep && token.replace(/[^A-Za-z]/g, "").toLowerCase() === keep.toLowerCase()) return token;
      const vowels = vowelsOf(teWords[i]!);
      if ((token.match(/[aeiou]+/gi) ?? []).length !== vowels.length) return token;
      let n = 0;
      return token.replace(/[aeiou]+/gi, (run) => {
        const want = vowels[n++]!;
        const low = run.toLowerCase();
        const out = SHORT_FOR[low] === want ? want : (low === "aa" || low === "ae") && want === "a" ? "a" : low;
        return /^[A-Z]/.test(run) ? out[0]!.toUpperCase() + out.slice(1) : out;
      });
    })
    .join(" ");
}

/** For saying aloud, after the reading has passed its check: numbers as words, and ఏ ("which") as "ye", since "ee" is ఈ ("this"). */
function forSaying(reading: string, te: string, elder: Elder): string {
  // "₹50" is said "yaabhai roopaayalu"; left as it was it came out "Aa ₹yaabhai" (the /listen demo, 26 Dec).
  const roman = lengthenVowels(reading, te, elder.roman).replace(/₹\s?(\d+(?:,\d+)*(?:\.\d+)?)([a-z]*)/gi, (_, d: string, end: string) => `${d.replace(/,/g, "")} roopaayal${end ? `a${end}` : "u"}`);
  const spelled = roman.replace(/(?<!\d\.)\b\d+\b(?!\.\d)/g, (d) => {
    const n = Number(d);
    return NUMBER_WORDS[n] ?? (n > 20 && n < 100 ? `${NUMBER_WORDS[n - (n % 10)]} ${n % 10 === 1 ? "okati" : NUMBER_WORDS[n % 10]}` : d);
  });
  const eased = easyVowels(spelled, te);
  return borrowedWords(sayWhich(tellOldFromSong(eased, te), te), te);
}

/** పాత ("old") and పాట ("song") both come out as "paata"; the first is written "paatha". */
function tellOldFromSong(roman: string, te: string): string {
  const teWords = words(te);
  const tokens = roman.split(/\s+/);
  if (tokens.length !== teWords.length) return roman;
  return tokens.map((t, i) => (teWords[i]!.startsWith("పాత") ? t.replace(/^(p)a+t(?!h)/i, "$1aath") : t)).join(" ");
}

/** English words people use in Telugu, without the last sign: "స్కూల" for స్కూల్ and స్కూలు. */
const BORROWED: Record<string, string> = {
  జాబ: "job", జాయిన: "join", లైసెన్స: "licence", మీటింగ: "meeting", డ్రైవింగ: "driving", టెస్ట: "test", ఎగ్జామ్స: "exams", స్టార్ట: "start", ఆఫీస: "office", స్కూల: "school", కాలేజ: "college", బస్స: "bus", బస: "bus", ట్రైన: "train", కార: "car", బైక: "bike",
  ఫ్లైట: "flight", టికెట: "ticket", ఫోన: "phone", కాల: "call", మెసేజ: "message", ల్యాప్‌టాప: "laptop", ల్యాప్టాప: "laptop", కంప్యూటర: "computer", టీచర: "teacher",
  డాక్టర: "doctor", హాస్పిటల: "hospital", ఆపరేషన: "operation", ఇంటర్వ్యూ: "interview", ప్రమోషన: "promotion", ప్రాజెక్ట: "project", ఎగ్జామ: "exam", క్లాస: "class",
  లేట: "late", హలో: "hello", హాయ: "hi", ఇంగ్లీష: "English", సండే: "Sunday", మండే: "Monday", హ్యాపీ: "happy", బర్త్‌డే: "birthday", పార్టీ: "party", ఫ్రెండ: "friend", హోటల: "hotel", రూమ: "room", టీమ: "team",
  మేనేజర: "manager", కంపెనీ: "company", ఇంజనీర: "engineer", వీసా: "visa", పాస: "pass", ఫీజ: "fees", కేక: "cake", వీడియో: "video", రేడియో: "radio", టీవీ: "TV",
};
/** కాల and కార start Telugu words too (కాలం, కారం), so those need the English ending ్. */
const NEEDS_VIRAMA = new Set(["కాల", "కార", "బస", "పాస", "కేక", "రూమ"]);
const TAKES = "(లో|లోకి|కి|కు|ని|తో|గా|లు|లకి|లకు|లో?నే|లోనూ|లోంచి)?";

/** "Naaku kotta jaab": an English word is easier to read, and to say, in its own spelling: "job", "school-lo". */
export function borrowedWords(roman: string, te: string): string {
  const teWords = words(te);
  const tokens = roman.split(/(\s+)/);
  const spots = tokens.flatMap((t, i) => (/[A-Za-z0-9]/.test(t) ? [i] : []));
  if (spots.length !== teWords.length) return roman;
  spots.forEach((at, n) => {
    const word = teWords[n]!.replace(/[\u200B-\u200D]/gu, "");
    for (const [stem, english] of Object.entries(BORROWED)) {
      const bare = stem.replace(/[\u200B-\u200D]/gu, "");
      const sign = /[\u0C15-\u0C39]$/u.test(bare) ? (NEEDS_VIRAMA.has(stem) ? "్" : "[్ుి]?") : "";
      const found = new RegExp(`^${bare}${sign}${TAKES}$`, "u").exec(word);
      if (!found) continue;
      const token = tokens[at]!;
      const lead = /^[^A-Za-z0-9]*/.exec(token)![0];
      const tail = /[^A-Za-z0-9]*$/.exec(token)![0];
      const said = /^[A-Z]/.test(token.slice(lead.length)) ? english.charAt(0).toUpperCase() + english.slice(1) : english;
      tokens[at] = lead + said + (found[1] ? `-${roughRoman(found[1]).replace(/oo/g, "o")}` : "") + tail;
      return;
    }
  });
  return tokens.join("");
}

function sayWhich(eased: string, te: string): string {
  if (!words(te).includes("ఏ")) return eased;
  return eased.replace(/(^|\s)(e|ee|ae|ay)(?=\s)/i, (_, gap: string, w: string) => gap + (w[0] === w[0]!.toUpperCase() ? "Ye" : "ye"));
}

/** A whole line read letter by letter, for following along. It needs no model, so it is never late and never invents a word. */
export function letterReading(te: string, elder: Elder): string {
  return forSaying(roughReading(te, elder), te, elder).replace(/([.!?]\s+)([a-z])/g, (_, gap: string, ch: string) => gap + ch.toUpperCase());
}

/**
 * The model's reading if it passes; otherwise Sarvam transliteration, asked only now; otherwise the
 * letter-by-letter reading, which is built from the Telugu itself.
 */
export async function chooseRoman(
  te: string, elder: Elder, fromModel: string | null, transliterate: () => Promise<string | null>,
): Promise<{ roman: string; source: "model" | "transliteration" | "letters" }> {
  if (fromModel && readingPasses(fromModel, te, elder)) return { roman: forSaying(prepared(fromModel, te, elder), te, elder), source: "model" };
  const transliterated = await transliterate();
  if (transliterated && readingPasses(transliterated, te, elder)) {
    return { roman: forSaying(prepared(transliterated, te, elder), te, elder), source: "transliteration" };
  }
  return { roman: forSaying(roughReading(te, elder), te, elder), source: "letters" };
}

/** Transliteration that gives up quietly: a failed reading falls back, it never fails the request. */
export async function transliterateOrNull(te: string, timeoutMs: number): Promise<string | null> {
  try {
    return await romanise(te, timeoutMs);
  } catch {
    return null;
  }
}

const EN_ADDRESS =
  /^(grandma|granny|grandmother|grandmom|nana|amma|ammamma|ammammaa|nanamma|nannamma|nayanamma|bamma|avva|mom|mother|ma|dad|daddy|father|na{1,2}nna(?:a|ga{1,2}ru{1,2})?|grandpa|grandfather|granddad|grandad|tatayya|thatha|tata|tatha|tathayya|thathayya)$/i;

/**
 * The English gloss uses the family's own word for the elder too, never "Grandma" or "Amma" in its place. Only an
 * address is changed ("Grandma, ..." or "..., Grandma?"); "your mother" or "Grandma's sister" is someone spoken about.
 */
export function restoreAddressEn(en: string, elder: Elder): string {
  const word = "([A-Za-z]+)";
  return en
    // The respectful Telugu plural sometimes comes over: "What were your mother like?".
    .replace(/\bwere ((?:your|my|her|his) (?:grand)?(?:mother|father|mom|dad|uncle|aunt|brother|sister)\b(?! and\b))/gi, "was $1")
    .replace(new RegExp(`^(\\s*)${word}(\\s*,)`), (m, lead: string, w: string, comma: string) =>
      EN_ADDRESS.test(w) ? `${lead}${elder.roman}${comma}` : m)
    .replace(new RegExp(`(,\\s*)${word}(\\s*[?.!]?\\s*)$`), (m, comma: string, w: string, end: string) =>
      EN_ADDRESS.test(w) ? `${comma}${elder.roman}${end}` : m);
}
