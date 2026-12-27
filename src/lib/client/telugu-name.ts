/**
 * The Telugu spelling of a name typed in English letters, for grandchildren who speak Telugu but never learned to write it.
 * Family words come from a list. Anything else is spelled by sound, which is a best guess the reader may correct.
 */

const FAMILY: Record<string, string> = {
  అమ్మ: "amma",
  నాన్న: "nanna naanna",
  నాన్నగారు: "nannagaru naannagaaru",
  అమ్మమ్మ: "ammamma",
  నానమ్మ: "nanamma naanamma",
  నాన్నమ్మ: "nannamma naannamma",
  నాయనమ్మ: "nainamma nayanamma naayanamma",
  బామ్మ: "bamma baamma",
  అవ్వ: "avva awwa",
  జేజమ్మ: "jejamma",
  తాతయ్య: "thatayya tatayya thathayya tathayya thaathayya taatayya thatayyaa",
  తాత: "thatha tata thata tatha thaatha taata",
  పెద్దమ్మ: "peddamma",
  పెద్దనాన్న: "peddananna peddanaanna pedananna",
  చిన్నమ్మ: "chinnamma",
  పిన్ని: "pinni",
  బాబాయ్: "babai baabai babayi baabaayi babay",
  అత్త: "atta attha atha",
  అత్తమ్మ: "attamma atthamma athamma",
  అత్తయ్య: "attayya atthayya athayya",
  మామ: "mama maama",
  మామయ్య: "mamayya maamayya",
  మావయ్య: "mavayya maavayya",
  అక్క: "akka",
  అన్న: "anna",
  అన్నయ్య: "annayya",
  వదిన: "vadina vadhina",
  బావ: "bava baava",
};
const BY_SPELLING = new Map(Object.entries(FAMILY).flatMap(([te, all]) => all.split(" ").map((roman) => [roman, te] as const)));

/** Longest first, so "chh" is not read as "ch" and "h". */
const CONSONANTS: [string, string][] = [
  ["chh", "ఛ"], ["kh", "ఖ"], ["gh", "ఘ"], ["ch", "చ"], ["jh", "ఝ"], ["th", "త"], ["dh", "ద"], ["ph", "ఫ"], ["bh", "భ"], ["sh", "ష"],
  ["k", "క"], ["c", "క"], ["q", "క"], ["g", "గ"], ["j", "జ"], ["z", "జ"], ["t", "ట"], ["d", "డ"], ["n", "న"], ["p", "ప"], ["f", "ఫ"],
  ["b", "బ"], ["m", "మ"], ["y", "య"], ["r", "ర"], ["l", "ల"], ["v", "వ"], ["w", "వ"], ["s", "స"], ["h", "హ"],
];
/** Sound, letter on its own, sign after a consonant. */
const VOWELS: [string, string, string][] = [
  ["aa", "ఆ", "ా"], ["ai", "ఐ", "ై"], ["au", "ఔ", "ౌ"], ["ou", "ఔ", "ౌ"], ["ee", "ఈ", "ీ"], ["ii", "ఈ", "ీ"], ["oo", "ఊ", "ూ"], ["uu", "ఊ", "ూ"],
  ["a", "అ", ""], ["i", "ఇ", "ి"], ["u", "ఉ", "ు"], ["e", "ఎ", "ె"], ["o", "ఒ", "ొ"],
];
/** In names, "e" and "o" are long before a single consonant (Hema, Gopi, Ramesh) and short before two (Reddy, Venkat). */
const LONG: Record<string, [string, string]> = { e: ["ఏ", "ే"], o: ["ఓ", "ో"] };
function beforeOneConsonant(rest: string): boolean {
  const c = CONSONANTS.find(([s]) => rest.startsWith(s));
  return !!c && /^([aeiou]|$)/.test(rest.slice(c[0].length));
}
const VIRAMA = "్";

function bySound(word: string): string {
  let out = "";
  let open = false; // the last letter is a consonant still waiting for its vowel
  for (let i = 0; i < word.length; ) {
    const vowel = VOWELS.find(([s]) => word.startsWith(s, i));
    if (vowel) {
      const long = LONG[vowel[0]];
      out += long && beforeOneConsonant(word.slice(i + 1)) ? long[open ? 1 : 0] : open ? vowel[2] : vowel[1];
      open = false;
      i += vowel[0].length;
      continue;
    }
    if (!open && out && ((word[i] === "n" && /^n[kgcjtd]/.test(word.slice(i))) || (word[i] === "m" && /^m[pb]/.test(word.slice(i))))) {
      out += "ం";
      i += 1;
      continue;
    }
    const consonant = CONSONANTS.find(([s]) => word.startsWith(s, i));
    if (consonant) {
      // "tth" and "ddh" are one doubled sound: అత్త, పెద్ద.
      const doubled = /^(tth|ddh)/.test(word.slice(i)) ? word.slice(i + 1, i + 3) : null;
      const letter = doubled ? CONSONANTS.find(([s]) => s === doubled)![1] : consonant[1];
      out += (open ? VIRAMA : "") + letter;
      open = true;
      i += doubled ? 1 : consonant[0].length;
      continue;
    }
    i += 1;
  }
  return open ? out + VIRAMA : out;
}

/** Empty when nothing in the text can be spelled, for example only digits. */
export function teluguName(roman: string): string {
  const words = roman.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const whole = BY_SPELLING.get(words.join(""));
  return whole ?? words.map((w) => BY_SPELLING.get(w) ?? bySound(w)).join(" ");
}
