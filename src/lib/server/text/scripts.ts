import type { FamilyLanguage } from "../../contracts";
import { roughRoman } from "./telugu";

/**
 * Telugu written in the letters of another Indian script, for relatives who read that script but not Telugu.
 * The Indic Unicode blocks run in parallel (Telugu క is U+0C15, Devanagari क U+0915, Kannada ಕ U+0C95), so most
 * letters move by a fixed offset. What does not carry over is handled here, script by script:
 * - Hindi, Marathi and Gujarati readers drop a final short a ("ఎక్కడ" would read "ekkad"), so it is written long;
 *   a final ం is an m sound, so it is written as m; a final virama is dropped, since they read the word that way anyway.
 * - Their scripts have no short e and o, so ఎ/ఒ take the long letters. Hindi and Gujarati readers say ऐ/औ as "ae"/"aw",
 *   so ఐ and ఔ become a + i and a + u ("సైకిల్" → "सइकिल", said "saikil"); Marathi readers say ऐ as "ai", so it stays.
 * - ఱ is r everywhere but Malayalam, which still has it. ళ stays where the reader's script has it (Marathi, Gujarati,
 *   Kannada, Malayalam, Tamil, Odia, Punjabi) and becomes ల elsewhere.
 * - Malayalam ends words in ణ న ర ల ళ with its own final letters (chillu).
 * - Tamil has one letter for k/g, t/d, p/b and no aspirates, so the sentence is not written in Tamil letters, only the
 *   family word; Tamil has no ం, so it becomes the nasal of the letter that follows.
 * - Bengali and Odia readers say the inherent vowel as "o", and Gurmukhi has no usual way to write most Telugu
 *   clusters, so their readers get English letters for a sentence; the family word is still written in their script.
 */

type Script = "deva" | "beng" | "guru" | "gujr" | "orya" | "taml" | "knda" | "mlym";

const SCRIPT: Record<Exclude<FamilyLanguage, "en-IN">, Script> = {
  "hi-IN": "deva", "mr-IN": "deva", "bn-IN": "beng", "pa-IN": "guru", "gu-IN": "gujr", "od-IN": "orya",
  "ta-IN": "taml", "kn-IN": "knda", "ml-IN": "mlym",
};

const BASE: Record<Script, number> = {
  deva: 0x0900, beng: 0x0980, guru: 0x0a00, gujr: 0x0a80, orya: 0x0b00, taml: 0x0b80, knda: 0x0c80, mlym: 0x0d00,
};

const SCRIPT_RE: Record<Script, RegExp> = {
  deva: /\p{Script=Devanagari}/u, beng: /\p{Script=Bengali}/u, guru: /\p{Script=Gurmukhi}/u, gujr: /\p{Script=Gujarati}/u,
  orya: /\p{Script=Oriya}/u, taml: /\p{Script=Tamil}/u, knda: /\p{Script=Kannada}/u, mlym: /\p{Script=Malayalam}/u,
};

/** Languages whose readers can say a Telugu sentence written in their own letters. The rest get English letters. */
const SAYABLE = new Set<FamilyLanguage>(["hi-IN", "mr-IN", "gu-IN", "kn-IN", "ml-IN"]);

export function canSayInScript(lang: FamilyLanguage): boolean {
  return SAYABLE.has(lang);
}

const VIRAMA = "\u0C4D";
const ANUSVARA = "\u0C02";
const CONSONANT = /[\u0C15-\u0C39\u0C58-\u0C5A]/u;
const SIGN = /[\u0C3E-\u0C4C\u0C62\u0C63]/u;
const TELUGU_WORD = /[\u0C00-\u0C7F]+/gu;

/** Readers who drop a final short a and say a final ం as m. */
const SCHWA_DROPPING = new Set<Script>(["deva", "gujr", "beng", "orya", "guru"]);
/** Scripts without short e and o. */
const NO_SHORT_EO = new Set<Script>(["deva", "gujr", "beng", "orya", "guru"]);
const KEEPS_LLA = new Set<Script>(["gujr", "knda", "mlym", "taml", "orya", "guru"]);

/** Tamil has one stop for each place: voiced and aspirated letters fall back to the plain one. */
const TAMIL_STOPS: Record<string, string> = {
  ఖ: "క", గ: "క", ఘ: "క", ఛ: "చ", ఝ: "జ", ఠ: "ట", డ: "ట", ఢ: "ట", థ: "త", ద: "త", ధ: "త", ఫ: "ప", బ: "ప", భ: "ప",
};
/** The nasal Tamil and Malayalam write before a letter where Telugu writes ం; Malayalam ം is always an m. */
const NASAL_BEFORE: [RegExp, string][] = [
  [/[కఖగఘ]/u, "ఙ"], [/[చఛజఝ]/u, "ఞ"], [/[టఠడఢ]/u, "ణ"], [/[తథదధ]/u, "న"],
];
const MALAYALAM_CHILLU: Record<string, string> = { ణ: "\u0D7A", న: "\u0D7B", ర: "\u0D7C", ల: "\u0D7D", ళ: "\u0D7E" };

/** Telugu text in the letters of the reader's script. Anything that is not Telugu (digits, punctuation, spaces) is kept. */
export function writeTelugu(te: string, lang: Exclude<FamilyLanguage, "en-IN">): string {
  const script = SCRIPT[lang];
  const clean = te.normalize("NFC").replace(/[\u200B-\u200D\u0C01\u0C3D\u0C55\u0C56]/gu, "");
  return clean.replace(TELUGU_WORD, (word) => shift(teluguRules(word, script, lang), script));
}

function teluguRules(word: string, script: Script, lang: FamilyLanguage): string {
  let w = word.replace(/[ౘ]/gu, "చ").replace(/[ౙ]/gu, "జ").replace(/[ౚ]/gu, "ర");
  if (script !== "mlym") w = w.replace(/ఱ/gu, "ర");
  if (!KEEPS_LLA.has(script) && !(script === "deva" && lang === "mr-IN")) w = w.replace(/ళ/gu, "ల");
  if (NO_SHORT_EO.has(script)) w = w.replace(/ఎ/gu, "ఏ").replace(/ఒ/gu, "ఓ").replace(/\u0C46/gu, "\u0C47").replace(/\u0C4A/gu, "\u0C4B");
  if ((script === "deva" && lang === "hi-IN") || script === "gujr") {
    w = w.replace(/\u0C48/gu, "ఇ").replace(/\u0C4C/gu, "ఉ").replace(/ఐ/gu, "అఇ").replace(/ఔ/gu, "అఉ");
  }
  if (script === "taml" || script === "mlym") {
    w = w.replace(/ం(?=(.))/gu, (_, next: string) => (NASAL_BEFORE.find(([re]) => re.test(next))?.[1] ?? "మ") + VIRAMA);
  }
  if (script === "taml") {
    w = w.replace(/[ఖగఘఛఝఠడఢథదధఫబభ]/gu, (c) => TAMIL_STOPS[c]!).replace(/ఋ/gu, "రు").replace(/\u0C43/gu, "\u0C41ర\u0C41");
  }
  if (script === "beng") w = w.replace(/వ/gu, "బ");
  if (script === "beng" || script === "orya") {
    // Their readers say the inherent vowel as "o", so every a is written long, as their own spellings of these words do.
    w = w.replace(/అ/gu, "ఆ").replace(/([\u0C15-\u0C39])(?![\u0C3E-\u0C4D\u0C02\u0C03])/gu, "$1\u0C3E");
    // Their y letter is য় / ୟ; the plain one says j, except as the second letter of a cluster.
    w = w.replace(/(^|[^్])య/gu, "$1\uE002");
  }
  if (script === "guru") {
    // Gurmukhi doubles a letter with a mark before it (ੱ), and a doubled nasal with ੰ.
    w = w.replace(/([మనణ])్\1/gu, "\uE001$1").replace(/(.)్\1/gu, "\uE000$1").replace(/ం/gu, "\uE001");
  }

  const chars = [...w];
  const last = chars.at(-1) ?? "";
  if (SCHWA_DROPPING.has(script)) {
    if (CONSONANT.test(last)) chars.push("\u0C3E");
    else if (last === VIRAMA && script !== "orya" && script !== "beng") chars.pop();
    if (chars.at(-1) === ANUSVARA) {
      chars.pop();
      chars.push("మ");
      if (script === "orya") chars.push(VIRAMA);
    }
  } else if (script === "taml" && last === ANUSVARA) {
    chars.splice(-1, 1, "మ", VIRAMA);
  } else if (script === "mlym" && last === VIRAMA && MALAYALAM_CHILLU[chars.at(-2) ?? ""]) {
    chars.splice(-2, 2, MALAYALAM_CHILLU[chars.at(-2)!]!);
  }
  return chars.join("");
}

function shift(word: string, script: Script): string {
  let out = "";
  for (const ch of word) {
    if (ch === "\uE002") out += script === "beng" ? "\u09AF\u09BC" : "\u0B5F";
    else if (ch === "\uE000") out += "\u0A71";
    else if (ch === "\uE001") out += "\u0A70";
    else if (/[\u0C66-\u0C6F]/u.test(ch)) out += String(ch.codePointAt(0)! - 0x0c66);
    else if (/[\u0C00-\u0C7F]/u.test(ch)) {
      const moved = String.fromCodePoint(ch.codePointAt(0)! - 0x0c00 + BASE[script]);
      if (SCRIPT_RE[script].test(moved)) out += moved;
      else if (MISSING[ch]) out += shift(MISSING[ch]!, script);
    } else out += ch;
  }
  return out;
}

/** Letters a script lacks, written with ones it has. */
const MISSING: Record<string, string> = {
  "ఋ": "రి", "ౠ": "రీ", "\u0C43": "్రి", "\u0C44": "్రీ", "ఌ": "లి", "ష": "శ", "ఙ": "న", "ఞ": "న", "ఴ": "ళ",
};

/** Letters with no Telugu letter at the same place in their block. */
const REVERSE_EXTRA: Record<string, string> = { "\u0BA9": "న", "\u0B5F": "య", "\u0B71": "వ" };

/** Any Indic script moved back onto the Telugu letters, so the rough readings in `telugu.ts` can compare names. */
export function asTeluguLetters(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0)!;
    if (code >= 0x0d7a && code <= 0x0d7e) {
      out += "ణనరలళ"[code - 0x0d7a] + VIRAMA;
      continue;
    }
    if (code === 0x0a71 || code === 0x093c || code === 0x09bc || code === 0x0a3c || code === 0x0abc || code === 0x0b3c || code === 0x0cbc) continue;
    if (code === 0x0a70) {
      out += ANUSVARA;
      continue;
    }
    if (REVERSE_EXTRA[ch]) {
      out += REVERSE_EXTRA[ch];
      continue;
    }
    const block = Object.values(BASE).find((b) => code >= b && code < b + 0x80);
    if (block === undefined || block === 0x0c00) {
      out += ch;
      continue;
    }
    const moved = String.fromCodePoint(code - block + 0x0c00);
    // Nukta and other marks Telugu does not use carry no sound of their own here.
    out += /\p{Script=Telugu}/u.test(moved) ? moved : "";
  }
  return out;
}

/** How much of the letters in `text` are in the reader's script: an untranslated or wrongly scripted reply scores low. */
export function shareInScript(text: string, lang: Exclude<FamilyLanguage, "en-IN">): number {
  const letters = [...text].filter((c) => /\p{L}|\p{M}/u.test(c));
  if (letters.length === 0) return 0;
  return letters.filter((c) => SCRIPT_RE[SCRIPT[lang]].test(c)).length / letters.length;
}

/** A spelling reduced to its sound: long vowels short, doubled letters single, no h. */
export function sound(roman: string): string {
  return roman.toLowerCase().replace(/[^a-z]/g, "").replace(/h/g, "").replace(/aa/g, "a").replace(/ii|ee/g, "i").replace(/uu|oo/g, "u").replace(/(.)\1+/g, "$1");
}

/** A rough reading in English letters of a word in any Indic script. */
export function roughReading(word: string): string {
  return roughRoman(asTeluguLetters(word));
}
