import { englishNumbers, missingNumbers } from "../text/numbers";
import { spokenNumbers } from "../checks/meaning";
import { letters, roughRoman, similar, skeleton, words } from "../text/telugu";

/**
 * The copied voice heard back by speech recognition, compared with what it should say. Voice cloning now and then says a
 * short line twice ("Baagunnaaraa?" came out as two), drops an ending, or mumbles a word, and that must never reach
 * the listener in someone's own voice.
 */

export type Lang = "te-IN" | "en-IN";
export type EchoFailure = "number" | "not" | "name" | "repeat" | "added" | "start" | "end" | "words" | "length";

/** Good clips of the dev set ran 73 to 111 ms a sound; a line said twice runs about double. */
const MS_PER_LETTER: Record<Lang, [number, number]> = { "te-IN": [45, 155], "en-IN": [45, 155] };

/** Numbers are compared on their own, since "thirty" may be heard as "30". */
const EN_NUMBER_WORDS = /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|lakhs|crore|crores|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|twentieth|thirtieth|(\d+)(st|nd|rd|th))\b/gi;

/** Letters in the sense of sounds, without numbers: Telugu in its rough reading, so both languages count about the same. */
function sounds(text: string, lang: Lang): string {
  if (lang === "te-IN") return roughRoman(letters(text)).replace(/[^a-z]/g, "");
  return letters(text.replace(EN_NUMBER_WORDS, " ")).replace(/[^a-z]/g, "");
}

/** Far too long or too short a clip for its text: a line said twice, or a line cut off. */
export function lengthFits(ms: number, text: string, lang: Lang): boolean {
  const all = lang === "te-IN" ? roughRoman(letters(text)) : letters(text);
  // A digit is said as a word of a few sounds.
  const n = Math.max(1, all.replace(/[^a-z]/g, "").length + 4 * all.replace(/[^0-9]/g, "").length);
  const [low, high] = MS_PER_LETTER[lang];
  return ms >= n * low && ms <= Math.max(n * high, 900);
}

const NOT_EN = /\b(not|no|never|nothing|nobody|none|neither|nor|without|cannot|can't|don't|doesn't|didn't|won't|wouldn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|couldn't|shouldn't)\b|n't\b/gi;
/** Telugu says "not" in a word or an ending. */
const NOT_TE = /(లేదు|లేదా|లేను|లేరు|లేవు|లేము|లేం|కాదు|కాను|కారు|కావు|వద్దు|ొద్దు|కూడదు|లేక|కుండా|లేని)/gu;

function negations(text: string, lang: Lang): number {
  return (text.match(lang === "te-IN" ? NOT_TE : NOT_EN) ?? []).length;
}

function numbersOf(text: string, lang: Lang): number[] {
  return lang === "te-IN" ? spokenNumbers(text) : englishNumbers(text);
}

/** Names in English: capitalised words past the first of a sentence. Each must be heard, spelt roughly alike. */
function namesHeard(expected: string, heard: string): boolean {
  const names = expected.split(/(?<=[.!?])\s+/).flatMap((s) => s.split(/\s+/).slice(1)).map((t) => t.replace(/[^A-Za-z]/g, ""))
    .filter((t) => /^[A-Z][a-z]{2,}/.test(t) && t !== "I");
  const heardSkeletons = heard.split(/\s+/).map((t) => skeleton(t)).filter(Boolean);
  return names.every((n) => {
    const s = skeleton(n);
    return heardSkeletons.some((h) => similar(h.slice(0, s.length), s) >= 0.66);
  });
}

/**
 * English only, where speech recognition splits words the way the text does: every longer word of the text is heard,
 * spelt roughly alike, a capitalised one more strictly ("Priya" heard as "Riya" is another person), and at most one
 * word more is heard than was written.
 */
function wordsHeard(expected: string, heard: string): { missing: boolean; added: boolean } {
  const list = (t: string) => t.replace(EN_NUMBER_WORDS, " ").replace(/\d+/g, " ").split(/[^A-Za-z']+/)
    .map((w) => w.replace(/'s$/, "").replace(/'/g, "")).filter(Boolean);
  const [want, got] = [list(expected), list(heard).map((w) => w.toLowerCase())];
  const alike = (h: string, w: string, strict: boolean) => {
    const [sh, sw] = [skeleton(h), skeleton(w)];
    if (strict) return similar(h, w) >= 0.85 || (sw.length > 1 && similar(sh, sw) >= 0.75);
    return similar(h, w) >= 0.75 || (sw.length > 1 && similar(sh, sw) >= 0.75);
  };
  const near = (word: string) => {
    const w = word.toLowerCase();
    const strict = /^[A-Z]/.test(word) && word !== "I";
    return got.some((g, i) => alike(g, w, strict) || alike(g + (got[i + 1] ?? ""), w, strict));
  };
  return { missing: want.filter((w) => w.length >= 4 || /^[A-Z][a-z]/.test(w)).some((w) => !near(w)), added: got.length > want.length + 1 };
}

/**
 * Telugu: every longer word heard, alike in its rough reading. Saaras joins and splits Telugu words its own way
 * (బ్యాంకుకెళ్ళి, బ్యాంకుకి వెళ్ళి), so a word may also be found in two heard words together, or inside a longer one.
 */
function teluguWordsHeard(expected: string, heard: string): boolean {
  const read = (t: string) => words(t).map((w) => roughRoman(letters(w)).replace(/[^a-z]/g, "")).filter(Boolean);
  const got = read(heard);
  const joined = got.join("");
  return read(expected).filter((w) => w.length >= 4).every((w) =>
    joined.includes(w) || got.some((g, i) => [g, g + (got[i + 1] ?? "")].some((h) => similar(h, w) >= 0.6 || (h.length > w.length && similar(h.slice(0, w.length), w) >= 0.75))));
}

/**
 * The words that open and close the line, heard at the very start and end of the clip: nothing added before or after
 * ("...save the rest. A rust." was heard once), and nothing cut off.
 */
function edgesHeard(expected: string, heard: string, lang: Lang): { start: boolean; end: boolean } {
  const [want, got] = [sounds(expected, lang), sounds(heard, lang)];
  const span = (t: string, from: "start" | "end") => sounds((from === "start" ? words(t).slice(0, 2) : words(t).slice(-2)).join(" "), lang).length;
  const edge = (from: "start" | "end") => {
    const n = Math.max(span(expected, from), 4);
    if (want.length < 8) return true;
    const [a, b] = from === "start" ? [want.slice(0, n), got.slice(0, n)] : [want.slice(-n), got.slice(-n)];
    return similar(a, b) >= 0.6;
  };
  return { start: edge("start"), end: edge("end") };
}

/** "₹5000", "80%" and "7:00" as they are said: for the voice, and so that what Saaras writes compares with the text. */
export function spokenForm(text: string, lang: Lang): string {
  const rupees = lang === "te-IN" ? "రూపాయలు" : "rupees";
  const percent = lang === "te-IN" ? "శాతం" : "percent";
  return text
    .replace(/(?:₹|\bRs\.?)\s?(\d[\d,]*)/g, (_, n: string) => `${n.replace(/,/g, "")} ${rupees}`)
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/(\d)\s?%/g, `$1 ${percent}`)
    .replace(/\b(\d{1,2}):00\b/g, "$1")
    // "rupees" said twice is the same as once: "₹5000 rupees".
    .replace(new RegExp(`(${rupees})\\s+${rupees}`, "gu"), "$1");
}

/** "mirchi bajji too" was heard as "Mirchi Baaji 2" (names check, 27 Dec): a lone digit the text has as a word that sounds the same. */
const SOUNDS_LIKE: [RegExp, RegExp, string][] = [[/\b2\b/g, /\b(too|to)\b/i, "too"], [/\b4\b/g, /\bfor\b/i, "for"], [/\b8\b/g, /\bate\b/i, "ate"]];

function homophones(heard: string, expected: string): string {
  const numbers = englishNumbers(expected);
  return SOUNDS_LIKE.reduce((h, [digit, word, as], i) => (word.test(expected) && !numbers.includes([2, 4, 8][i]!) ? h.replace(digit, as) : h), heard);
}

/** Saaras writes out what it hears; whatever text the clip was made from, the two should read alike. */
const SAME_AT: Record<Lang, number> = { "te-IN": 0.7, "en-IN": 0.75 };

export function echoFailures(expectedText: string, heardText: string, ms: number, lang: Lang): EchoFailure[] {
  const failures: EchoFailure[] = [];
  if (!lengthFits(ms, expectedText, lang)) failures.push("length");
  const expected = spokenForm(expectedText, lang);
  const heard = lang === "en-IN" ? homophones(spokenForm(heardText, lang), expected) : spokenForm(heardText, lang);
  const [want, got] = [sounds(expected, lang), sounds(heard, lang)];
  if (!got) return [...failures, "words"];
  const e = numbersOf(expected, lang);
  const h = numbersOf(heard, lang);
  if (missingNumbers(e, h, heard).length || missingNumbers(h, e, expected).length) failures.push("number");
  if (negations(expected, lang) !== negations(heard, lang)) failures.push("not");
  if (lang === "en-IN") {
    const w = wordsHeard(expected, heard);
    if (!namesHeard(expected, heard)) failures.push("name");
    if (w.missing) failures.push("words");
    if (w.added) failures.push("added");
  }
  if (lang === "te-IN" && !teluguWordsHeard(expected, heard)) failures.push("words");
  // A line said twice: much more heard than written, or the same run of sounds twice over.
  if (got.length > want.length * 1.35 || (/(.{6,})\1/.test(got) && !/(.{6,})\1/.test(want))) failures.push("repeat");
  const edges = edgesHeard(expected, heard, lang);
  if (!edges.start) failures.push("start");
  if (!edges.end) failures.push("end");
  if (similar(want, got) < SAME_AT[lang]) failures.push("words");
  return [...new Set(failures)];
}
