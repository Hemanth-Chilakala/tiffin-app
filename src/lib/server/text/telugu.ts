/** Small, deterministic Telugu text tools for the checks. None of them calls a paid service. */

export function words(text: string): string[] {
  return text.split(/[\s,.!?;:"'()\u0964\u0965-]+/u).filter(Boolean);
}

/** Letters only, for comparing two transcripts of the same sentence. */
export function letters(text: string): string {
  return text.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu, "").toLowerCase();
}

export function hasTelugu(text: string): boolean {
  return /[\u0C00-\u0C7F]/u.test(text);
}

const VOWELS: Record<string, string> = {
  అ: "a", ఆ: "aa", ఇ: "i", ఈ: "ii", ఉ: "u", ఊ: "uu", ఋ: "ru", ఎ: "e", ఏ: "ee", ఐ: "ai", ఒ: "o", ఓ: "oo", ఔ: "au",
};
const CONSONANTS: Record<string, string> = {
  క: "k", ఖ: "kh", గ: "g", ఘ: "gh", ఙ: "n", చ: "ch", ఛ: "ch", జ: "j", ఝ: "jh", ఞ: "n", ట: "t", ఠ: "th", డ: "d", ఢ: "dh",
  ణ: "n", త: "t", థ: "th", ద: "d", ధ: "dh", న: "n", ప: "p", ఫ: "ph", బ: "b", భ: "bh", మ: "m", య: "y", ర: "r", ఱ: "r",
  ల: "l", వ: "v", శ: "sh", ష: "sh", స: "s", హ: "h", ళ: "l",
};
const SIGNS: Record<string, string> = {
  "ా": "aa", "ి": "i", "ీ": "ii", "ు": "u", "ూ": "uu", "ృ": "ru", "ె": "e", "ే": "ee", "ై": "ai", "ొ": "o", "ో": "oo", "ౌ": "au",
  "ం": "m", "ః": "h", "ఁ": "n",
};
const VIRAMA = "్";

/** A rough reading in English letters, good enough to tell whether two spellings are the same name. */
export function roughRoman(te: string): string {
  let out = "";
  // Joiners only shape the script; left in, they hide inside English letters ("teechar\u200Cgaa").
  const chars = [...te.replace(/[\u200B-\u200D]/g, "")];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    const next = chars[i + 1];
    if (CONSONANTS[ch]) {
      out += CONSONANTS[ch];
      if (next === VIRAMA) i++;
      else if (!(next && SIGNS[next] && next !== "ం" && next !== "ః" && next !== "ఁ")) out += "a";
    } else if (ch === "ం") {
      // The nasal sounds like the stop after it: n in "inti" and "konda"; m before p, b and m, at the end, and
      // before any sound that is not a stop: "kaagitamlo", "samvatsaram", "maamsam".
      out += next && /[క-న]/u.test(next) ? "n" : "m";
    } else out += VOWELS[ch] ?? SIGNS[ch] ?? ch;
  }
  return out;
}

/** Consonant outline of a name in English letters: spelling differences between scripts mostly vanish. */
export function skeleton(latin: string): string {
  return latin
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/ch/g, "C")
    // English spelling of a loanword: the c in "cycle" or "cinema" sounds like s.
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/C/g, "c")
    .replace(/sh/g, "s")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/f/g, "p")
    .replace(/q/g, "k")
    .replace(/x/g, "ks")
    .replace(/[aeiouhy]/g, "")
    .replace(/(.)\1+/g, "$1");
}

export function similar(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  const dist = levenshtein(a, b);
  return 1 - dist / Math.max(a.length, b.length);
}

export function levenshtein(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const row = [i];
    for (let j = 1; j <= y.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[y.length]!;
}
