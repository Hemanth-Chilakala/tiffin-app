import type { Elder } from "./checks/question";
import { romanise } from "./sarvam";
import { roughRoman, similar, skeleton, words } from "./text/telugu";

/**
 * The roman reading of a question. Sarvam transliteration comes first; in testing it sometimes looped
 * ("kaiththirundhirundhir...") or turned అమ్మమ్మ into "Amma", so every reading is checked, the family's
 * own word for the elder is put back, and a checked fallback is used when the transliteration is not sane.
 */
export function isSaneRoman(roman: string, te: string): boolean {
  const text = roman.trim();
  if (!text || /[^\x20-\x7E\u2019]/.test(text)) return false;
  if (/(.{3,}?)\1{3,}/i.test(text)) return false;
  const expected = roughRoman(te).length;
  const ratio = text.length / Math.max(expected, 1);
  if (ratio < 0.5 || ratio > 1.8) return false;
  const digits = (s: string) => (s.match(/\d+/g) ?? []).join(",");
  if (digits(text) !== digits(te)) return false;
  // Word by word, the consonants must roughly match a letter-by-letter reading of the Telugu.
  const romanWords = words(text);
  const teWords = words(te);
  if (romanWords.length !== teWords.length) return false;
  return romanWords.every((w, i) => {
    const a = skeleton(w);
    const b = skeleton(roughRoman(teWords[i]!));
    return a === b || similar(a, b) >= 0.67;
  });
}

/** Wherever the Telugu addresses the elder by the family's word, the reading uses the family's own roman spelling. */
export function restoreAddress(roman: string, te: string, elder: Elder): string {
  const teWords = words(te);
  const ownIndexes = teWords.flatMap((w, i) => (w.replace(/(ా|గారు|గారూ)$/u, "") === elder.te.replace(/ా$/u, "") ? [i] : []));
  if (ownIndexes.length === 0) return roman;
  const romanTokens = roman.trim().split(/\s+/);
  const romanWords = romanTokens.filter((t) => /[A-Za-z0-9]/.test(t));
  if (romanWords.length !== teWords.length) return roughReading(te, elder);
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
    return roughRoman(bare) + trailing;
  });
  const text = parts.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Picks the first sane reading: Sarvam transliteration, then the language model's, then the rough one. */
export function chooseRoman(te: string, elder: Elder, transliterated: string | null, fromModel: string | null): string {
  for (const option of [transliterated, fromModel]) {
    if (!option) continue;
    const fixed = restoreAddress(option, te, elder);
    if (isSaneRoman(fixed, te)) return fixed;
  }
  return roughReading(te, elder);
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
  /^(grandma|granny|grandmother|grandmom|nana|amma|ammamma|ammammaa|nanamma|nannamma|nayanamma|bamma|avva|mom|mother|ma|grandpa|grandfather|granddad|grandad|tatayya|thatha|tata|tatha|tathayya|thathayya)$/i;

/** The English gloss uses the family's own word for the elder too, never "Grandma" or "Amma" in its place. */
export function restoreAddressEn(en: string, elder: Elder): string {
  const tokens = en.split(/(\s+)/);
  return tokens
    .map((token, i) => {
      const bare = token.replace(/[^A-Za-z]/g, "");
      if (!EN_ADDRESS.test(bare)) return token;
      // "your mother" is someone the elder talks about, not how the elder is addressed.
      const before = tokens[i - 2]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
      if (["your", "my", "her", "his", "their", "our"].includes(before)) return token;
      return token.replace(bare, elder.roman);
    })
    .join("");
}
