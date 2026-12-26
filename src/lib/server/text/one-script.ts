/**
 * One script per field. Seen live (26 Dec): Tamil letters inside a Telugu word of her reply ("జிலேబీ"), shown in large
 * type and read aloud. A Telugu field holds Telugu letters, digits, punctuation and joiners; an English field (the meaning,
 * or Telugu in English letters) holds Latin letters, accents included, digits and punctuation. Punctuation and symbols
 * are never the problem, so only letters, vowel signs and digits are looked at.
 */
export type Field = "te" | "latin";

const TELUGU = /[\u0C00-\u0C7F]/u;
const LATIN = /[\p{Script=Latin}\u0300-\u036F]/u;
const LETTER_OR_DIGIT = /[\p{L}\p{M}\p{N}]/gu;

/** The letters or digits of `text` that do not belong in this field. */
export function strayLetters(text: string, field: Field): string[] {
  return (text.normalize("NFC").match(LETTER_OR_DIGIT) ?? []).filter((ch) => {
    if (/[0-9]/.test(ch)) return false;
    return field === "te" ? !TELUGU.test(ch) : !LATIN.test(ch);
  });
}

export function hasStrayScript(text: string, field: Field): boolean {
  return strayLetters(text, field).length > 0;
}

/** The Indic blocks run in parallel with Telugu (U+0C00): Tamil ி is U+0BBF, Telugu ి is U+0C3F. */
const INDIC = /[\u0900-\u0BFF\u0C80-\u0DFF]/u;

/**
 * A Telugu word with a few letters of another Indian script in it, moved into Telugu by the block offset: "జிலేబీ" is
 * "జిలేబీ". Only inside a word that is already partly Telugu, which is how the slip happens; a whole word in another
 * script is another language, and is left for the caller to refuse.
 */
export function mendTelugu(te: string): string {
  return te.replace(/[\p{L}\p{M}]+/gu, (word) => {
    if (!TELUGU.test(word) || !INDIC.test(word)) return word;
    const moved = [...word].map((ch) => {
      if (!INDIC.test(ch)) return ch;
      const code = ch.codePointAt(0)!;
      const block = code - (code % 0x80);
      const telugu = String.fromCodePoint(0x0c00 + (code - block));
      return /[\p{L}\p{M}]/u.test(telugu) ? telugu : ch;
    });
    return moved.join("");
  });
}

/** Sentences of a Telugu line that hold another script dropped; empty when none is left. */
export function withoutStraySentences(te: string): string {
  const sentences = te.match(/[^.?!।]+[.?!।]?/gu) ?? [];
  return sentences.filter((s) => !hasStrayScript(s, "te")).join("").trim();
}
