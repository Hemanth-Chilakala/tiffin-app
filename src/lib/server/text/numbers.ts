/**
 * Numbers mentioned in Telugu or English text, as values, so "15", "పదిహేనేళ్ళు" and "fifteen years" compare equal.
 * A Telugu word counts only when it is exactly a number word plus a known ending, so పదిలం or ఏడుపు stay words.
 */

const TELUGU_DIGITS = "౦౧౨౩౪౫౬౭౮౯";

/** Number words whose value adds up with what follows ("ఇరవై రెండు" = 22). */
const BASES: Record<string, number> = {
  సున్నా: 0, ఒకటి: 1, రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, అయిదు: 5, ఆరు: 6, ఏడు: 7, ఎనిమిది: 8, తొమ్మిది: 9,
  పది: 10, పదకొండు: 11, పన్నెండు: 12, పదమూడు: 13, పద్నాలుగు: 14, పదిహేను: 15, పదహారు: 16, పదిహేడు: 17,
  పద్దెనిమిది: 18, పందొమ్మిది: 19, పంతొమ్మిది: 19, ఇరవై: 20, ముప్పై: 30, ముప్ఫై: 30, నలభై: 40, నలబై: 40, యాభై: 50, యాబై: 50,
  అరవై: 60, డెబ్బై: 70, ఎనభై: 80, ఎనబై: 80, తొంభై: 90, తొంబై: 90, నూరు: 100, నూట: 100,
};
/** Words that multiply what came before ("రెండు వందలు" = 200), or stand alone for one of them. */
const SCALES: Record<string, number> = {
  వంద: 100, వందలు: 100, వందల: 100, వెయ్యి: 1000, వేయి: 1000, వేలు: 1000, వేల: 1000,
  లక్ష: 100000, లక్షలు: 100000, లక్షల: 100000, కోటి: 10000000, కోట్లు: 10000000, కోట్ల: 10000000,
  మిలియన్: 1e6, మిలియన్లు: 1e6, మిలియన్ల: 1e6, బిలియన్: 1e9, బిలియన్లు: 1e9, బిలియన్ల: 1e9,
};
/** Counts of people with their own forms. */
const PEOPLE: Record<string, number> = { ఇద్దరు: 2, ఇద్దరం: 2, ముగ్గురు: 3, ముగ్గురం: 3, నలుగురు: 4, నలుగురం: 4 };

/** Endings after the whole number word: people, times, and a half ("రెండున్నర"). */
const WHOLE_ENDINGS = /^(మంది|మందిలో|మందికి|మందితో|మందిని|గురు|గురం|సార్లు|న్నర|న్నరకి|న్నరకే)$/u;
/**
 * Endings after the word without its last vowel: ordinals (ఐదో, ఐదవ), years (పదిహేనేళ్ళు), o'clock
 * (నాలుగింటికే) and contracted hundreds (రెండొందలు). For ఇరవై-type words they follow "య్య" (ఇరవయ్యో).
 */
const STEM_ENDINGS = /^(ో|వ|వది|ేళ్[ళల](ు|కి|కే|ప్పుడు|లో)?|ింటి(కి|కే|కల్లా)?|ొంద(లు|ల))$/u;
const ORDINAL = /^(ో|వ|వది)$/u;
/** After an ordinal, these make it "the second one", a person rather than a number. */
const PERSON_AFTER_ORDINAL = new Set(["వాడు", "వాళ్ళు", "వాళ్లు", "వారు", "ది", "అతను", "ఆమె", "అమ్మాయి", "అబ్బాయి"]);

type Atom =
  | { kind: "value"; value: number; ends: boolean }
  | { kind: "scale"; value: number }
  | { kind: "skip" };

const BASE_WORDS = Object.keys(BASES).sort((a, b) => b.length - a.length);

function stemsOf(word: string): string[] {
  if (/[ుి]$/u.test(word)) return [word.slice(0, -1)];
  if (word.endsWith("ై")) return [`${word.slice(0, -1)}య్య`];
  return [word];
}

function atomOf(token: string, next: string | undefined): Atom | null {
  if (token in PEOPLE) return { kind: "value", value: PEOPLE[token]!, ends: true };
  if (token in SCALES) return { kind: "scale", value: SCALES[token]! };
  // A scale word with a case ending: "యాభై వేలకి" (for fifty thousand), "వందలో".
  const scaleWord = Object.keys(SCALES).find((w) => token.startsWith(w) && /^(కి|కే|లో|తో)$/u.test(token.slice(w.length)));
  if (scaleWord) return { kind: "scale", value: SCALES[scaleWord]! };
  if (token === "అర" || /^అరగంట/u.test(token)) return { kind: "value", value: 0.5, ends: true };
  for (const word of BASE_WORDS) {
    const value = BASES[word]!;
    if (token === word) return { kind: "value", value, ends: false };
    if (token.startsWith(word) && WHOLE_ENDINGS.test(token.slice(word.length))) {
      const half = token.slice(word.length).startsWith("న్నర");
      return { kind: "value", value: half ? value + 0.5 : value, ends: true };
    }
    for (const stem of stemsOf(word)) {
      if (!token.startsWith(stem)) continue;
      const ending = token.slice(stem.length);
      if (!STEM_ENDINGS.test(ending)) continue;
      if (ORDINAL.test(ending) && next && PERSON_AFTER_ORDINAL.has(next)) return { kind: "skip" };
      if (ending.startsWith("ొంద")) return { kind: "value", value: value * 100, ends: false };
      return { kind: "value", value, ends: true };
    }
  }
  return null;
}

/** Adds up a run of number atoms the way they are spoken: "రెండు వేల ఐదు వందల యాభై" = 2550. */
class Accumulator {
  readonly values: number[] = [];
  private total = 0;
  private current: number | null = null;

  add(value: number): void {
    if (this.current !== null && value < lowestPlace(this.current)) this.current += value;
    else {
      this.flush();
      this.current = value;
    }
  }

  scale(by: number): void {
    const base = this.current === null || this.current === 0 ? 1 : this.current;
    if (by >= 1000) {
      this.total += base * by;
      this.current = 0;
    } else this.current = base * by;
  }

  flush(): void {
    if (this.current !== null) this.values.push(this.total + this.current);
    this.total = 0;
    this.current = null;
  }
}

/** The smallest place a following number may fill: 20 takes units, 200 takes tens and units, 0 takes anything. */
function lowestPlace(n: number): number {
  if (n === 0) return Infinity;
  let place = 1;
  while (n % (place * 10) === 0) place *= 10;
  return place;
}

export function teluguNumbers(text: string): number[] {
  const normalised = [...text].map((ch) => (TELUGU_DIGITS.includes(ch) ? String(TELUGU_DIGITS.indexOf(ch)) : ch)).join("");
  const tokens = normalised.split(/[\s.,!?;"'()\u0964\u0965-]+/u).filter(Boolean);
  const acc = new Accumulator();
  tokens.forEach((token, i) => {
    const digits = digitValue(token);
    if (digits) return addDigits(acc, digits);
    // సగం is "half", which the English side reads as 0.5: unread, "half the paint was gone" failed its check (26 Dec).
    if (/^సగ(ం|ాని|ాన|ంలో|ం?\u200C?దాకా)/u.test(token)) {
      acc.flush();
      acc.add(0.5);
      return acc.flush();
    }
    const atom = atomOf(token, tokens[i + 1]);
    if (!atom || atom.kind === "skip") return acc.flush();
    if (atom.kind === "scale") return acc.scale(atom.value);
    acc.add(atom.value);
    if (atom.ends) acc.flush();
  });
  acc.flush();
  return acc.values.filter((v) => !IGNORED.has(v));
}

const EN_UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const EN_ORDINALS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, sixtieth: 60,
  seventieth: 70, eightieth: 80, ninetieth: 90, hundredth: 100, thousandth: 1000, twice: 2, thrice: 3,
};
const EN_SCALES: Record<string, number> = {
  hundred: 100, hundreds: 100, thousand: 1000, thousands: 1000, lakh: 100000, lakhs: 100000, crore: 10000000, crores: 10000000,
  million: 1e6, millions: 1e6, billion: 1e9, billions: 1e9,
};

export function englishNumbers(text: string): number[] {
  const acc = new Accumulator();
  const tokens = text.toLowerCase().replace(/(\d)-(?=[a-z])/g, "$1 ").split(/[\s;!?()"]+|-(?=[a-z])/).filter(Boolean);
  tokens.forEach((raw, i) => {
    const digits = digitValue(raw);
    if (digits) return addDigits(acc, digits);
    const token = raw.replace(/[^a-z']/g, "");
    if (token in EN_UNITS) return acc.add(EN_UNITS[token]!);
    if (token in EN_ORDINALS) {
      acc.flush();
      // "my second son" is a person, as రెండో వాడు is on the Telugu side.
      if (/^(son|sons|daughter|daughters|child|children|one|brother|sister)$/.test(tokens[i + 1]?.replace(/[^a-z]/g, "") ?? "")) return;
      acc.add(EN_ORDINALS[token]!);
      return acc.flush();
    }
    if (token in EN_SCALES) return acc.scale(EN_SCALES[token]!);
    if (token === "half" || token === "halfway") {
      // "two and a half" adds to the number before; "half an hour" stands alone.
      const before = tokens.slice(Math.max(0, i - 2), i).join(" ");
      if (/^and an?$/.test(before)) acc.add(0.5);
      else {
        acc.flush();
        acc.add(0.5);
      }
      return acc.flush();
    }
    // "and" joins "two hundred and fifty", and "and a" leads into "and a half".
    if (token === "and" || (token === "a" && tokens[i - 1] === "and" && tokens[i + 1] === "half")) return;
    acc.flush();
  });
  acc.flush();
  return acc.values.filter((v) => !IGNORED.has(v));
}

/** "One" and "a" double as articles in both languages, so 1 on its own is never compared. */
const IGNORED = new Set([1]);

/** Digits at the start of a token, with any ending: "15ఏళ్ళు", "1,250", "5th", and "4:00" as 4 o'clock. */
function digitValue(token: string): number[] | null {
  const m = /^(\d[\d,]*(?:\.\d+)?)(?::(\d{2}))?/.exec(token);
  if (!m) return null;
  const value = Number(m[1]!.replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  const minutes = m[2] ? Number(m[2]) : 0;
  if (minutes === 30) return [value + 0.5];
  return minutes ? [value, minutes] : [value];
}

/** Digits start a new number that a scale word may still multiply ("2 వేలు", "2 lakh"); minutes stand alone. */
function addDigits(acc: Accumulator, digits: number[]): void {
  acc.flush();
  acc.add(digits[0]!);
  if (digits.length > 1) {
    acc.flush();
    acc.values.push(digits[1]!);
  }
}

/** "Both" can stand for a two on the other side ("ఇద్దరం" as "both of us"), but never asks for one itself. */
const BOTH = /\bboth\b|ఇద్దరూ|ఇద్దరమూ|రెండూ/iu;

/** Values present in `from` but absent from `to`. `toText` is the wording `to` was read from. */
export function missingNumbers(from: number[], to: number[], toText = ""): number[] {
  const pool = new Set(to);
  if (BOTH.test(toText)) pool.add(2);
  return [...new Set(from)].filter((v) => !pool.has(v));
}
