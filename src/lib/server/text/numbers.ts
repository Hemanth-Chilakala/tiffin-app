/** Numbers mentioned in Telugu or English text, as values, so "40", "నలభై" and "forty" compare equal. */

const TELUGU_DIGITS = "౦౧౨౩౪౫౬౭౮౯";

const TELUGU_WORDS: Record<string, number> = {
  రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, అయిదు: 5, ఆరు: 6, ఏడు: 7, ఎనిమిది: 8, తొమ్మిది: 9, పది: 10,
  ఇరవై: 20, ముప్పై: 30, నలభై: 40, యాభై: 50, అరవై: 60, డెబ్బై: 70, ఎనభై: 80, తొంభై: 90, వంద: 100, వెయ్యి: 1000,
};

const EN_UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const EN_SCALES: Record<string, number> = { hundred: 100, thousand: 1000, lakh: 100000, lakhs: 100000, crore: 10000000 };

/** "One" and "a" double as articles in both languages, so 1 is never compared. */
const IGNORED = new Set([1]);

export function teluguNumbers(text: string): number[] {
  const normalised = [...text]
    .map((ch) => {
      const i = TELUGU_DIGITS.indexOf(ch);
      return i >= 0 ? String(i) : ch;
    })
    .join("");
  const values = digitValues(normalised);
  for (const token of normalised.split(/[\s.,!?;:"'()-]+/)) {
    const v = TELUGU_WORDS[token];
    if (v !== undefined) values.push(v);
  }
  return values.filter((v) => !IGNORED.has(v));
}

export function englishNumbers(text: string): number[] {
  const values = digitValues(text);
  const tokens = text.toLowerCase().replace(/-/g, " ").split(/[^a-z]+/).filter(Boolean);
  let current: number | null = null;
  let total = 0;
  const flush = () => {
    if (current !== null) values.push(total + current);
    current = null;
    total = 0;
  };
  for (const token of tokens) {
    const unit = EN_UNITS[token];
    const scale = EN_SCALES[token];
    if (unit !== undefined) {
      current = (current ?? 0) + unit;
    } else if (scale !== undefined) {
      const base: number = current ?? 1;
      if (scale >= 1000) {
        total += base * scale;
        current = 0;
      } else current = base * scale;
    } else if (!(token === "and" && current !== null)) {
      flush();
    }
  }
  flush();
  return values.filter((v) => !IGNORED.has(v));
}

function digitValues(text: string): number[] {
  return [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ""))).filter(Number.isFinite);
}

/** Values present in `from` but absent from `to`. */
export function missingNumbers(from: number[], to: number[]): number[] {
  const pool = new Set(to);
  return [...new Set(from)].filter((v) => !pool.has(v));
}
