import type { Story } from "../../contracts";
import { letters, words } from "../text/telugu";
import { kinOf } from "./situation";

export const KIN_READING: Record<string, [roman: string, en: string]> = {
  తాతయ్య: ["taatayya", "grandfather"], తాత: ["taata", "grandfather"], నానమ్మ: ["naanamma", "grandmother"], అమ్మమ్మ: ["ammamma", "grandmother"],
  నాన్నమ్మ: ["naannamma", "grandmother"], నాయనమ్మ: ["naayanamma", "grandmother"], బామ్మ: ["baamma", "grandmother"],
  నాన్న: ["naanna", "father"], అమ్మ: ["amma", "mother"], మామయ్య: ["maamayya", "uncle"], మావయ్య: ["maavayya", "uncle"], బాబాయి: ["baabaayi", "uncle"],
  పెదనాన్న: ["pedanaanna", "uncle"], అత్తయ్య: ["attayya", "aunt"], పిన్ని: ["pinni", "aunt"], పెద్దమ్మ: ["peddamma", "aunt"], అన్నయ్య: ["annayya", "elder brother"], అక్క: ["akka", "elder sister"],
  తమ్ముడు: ["tammudu", "younger brother"], చెల్లి: ["chelli", "younger sister"],
};

/** English words for a relative, by KIN_READING's English. */
export const KIN_EN: Record<string, string> = {
  grandfather: "grandfather|grandpa|granddad|grandad", grandmother: "grandmother|grandma|granny", father: "father|dad", mother: "mother|mom|mum",
  uncle: "uncle", aunt: "aunt|aunty|auntie", "elder brother": "(?:elder |older |big )?brother", "elder sister": "(?:elder |older |big )?sister",
  "younger brother": "(?:younger |little )?brother", "younger sister": "(?:younger |little )?sister",
};

const THINGS: [RegExp, string][] = [
  [/^చదువు/u, "studies|education|schoolwork"], [/^(ఉద్యోగ|జాబ్)/u, "job|work"],
  [/^సైకిల/u, "bicycle|bike|cycle"], [/^(ఫోన్|ఫోను|మొబైల్)/u, "phone|mobile"],
  [/^(ఇల్లు|ఇంట)/u, "house|home"], [/^పుస్తక/u, "books?"], [/^పెళ్ళి|^పెళ్లి/u, "wedding|marriage"],
  [/^పేరు/u, "name"], [/^మోకాల/u, "knees?"], [/^జీత/u, "salary|pay"],
  [/^బడి|^స్కూల/u, "school"], [/^కారు/u, "car"], [/^బ్యాగ/u, "bag"],
  [/^కొడుకు/u, "son"], [/^కూతుర/u, "daughter"], [/^పిల్లల/u, "children|kids"],
  [/^భర్త/u, "husband"], [/^భార్య/u, "wife"],
];

export function thing(token: string): string | undefined {
  return THINGS.find(([pattern]) => pattern.test(token))?.[1];
}

/**
 * "మావయ్య" is an uncle. "uncle-in-law" is no English relative, and "your brother-in-law" (26 Dec) is another person,
 * right only when she also names one. "An red saree" is put right on the way.
 */
export function plainKin(te: string, en: string): string {
  const english = en.replace(/\b(uncle|aunt)-in-law\b/gi, "$1").replace(/\ban (?=[bcdfgjklmnpqrstvwyz][a-z]+)/g, "a ");
  const mine = /(మా|నా)\s+అమ్మ(?!మ్మ)/u.test(te) && !/అమ్మమ్మ|నానమ్మ|నాన్నమ్మ|నాయనమ్మ|బామ్మ/u.test(te);
  // "మా అమ్మ" is the elder's own mother. To the grandchild "your grandmother" is the elder herself.
  return uncle(mine ? english.replace(/\b(your|my|our) (great-)?grandmother\b/g, "my mother").replace(/\b(Your|My|Our) (great-)?grandmother\b/g, "My mother") : english, te);
}
const uncle = (english: string, te: string) =>
  /మా[మవ]య్య/u.test(te) && !/బావ|మరిది/u.test(te) ? english.replace(/\bbrother-in-law\b/gi, "uncle") : english;

/**
 * The elder is the one speaking, so the English never says their own name for somebody else. Seen live on the sample
 * story (26 Dec): "అమ్మ ఏమీ అనలేదు" (Mother said nothing) came back as "Ammamma did not say anything" and passed.
 * One plain "అమ్మ" in the line says who was meant; anything else is a mismatch to flag.
 */
export function speakerNamed(te: string, en: string, elder: Story["elder"]): { english: string; mismatch: boolean } {
  const english = plainKin(te, en);
  const name = new RegExp(`\\b${elder.roman.replace(/[^A-Za-z ]/g, "")}\\b`, "gi");
  const found = english.match(name) ?? [];
  const spoken = words(te).map(letters);
  if (!elder.roman.trim() || !found.length || spoken.some((w) => w.startsWith(letters(elder.te)))) return { english, mismatch: false };
  const mothers = words(te).filter((w) => KIN_READING[kinOf(w) ?? ""]?.[1] === "mother").length;
  if (found.length !== 1 || mothers !== 1 || /\bmother\b/i.test(english)) return { english, mismatch: true };
  return { english: english.replace(name, (_, at: number) => (at === 0 || /[.!?]\s+$/.test(english.slice(0, at)) ? "My mother" : "my mother")), mismatch: false };
}

/** Change only an explicit possessive with a unique matching noun on both sides. */
export function ownership(te: string, en: string): { english: string; mismatch: boolean } {
  const tokens = words(te);
  const owners = new Map<string, boolean[]>();
  tokens.forEach((t, i) => {
    const owner = tokens[i - 1] ?? "";
    if (!/^(మీ|నీ|నా|మా)$/u.test(owner)) return;
    const kin = KIN_READING[kinOf(t) ?? ""];
    const noun = kin ? KIN_EN[kin[1]] : thing(t);
    if (noun) owners.set(noun, [...(owners.get(noun) ?? []), owner === "మీ" || owner === "నీ"]);
  });
  let english = en;
  let mismatch = false;
  for (const [noun, yours] of owners) {
    const pattern = new RegExp(`\\b(my|our|your)(?=\\s+(?:(?:new|old|first|own|late)\\s+)?(?:${noun})\\b)`, "gi");
    const found = en.match(pattern) ?? [];
    if (!found.length || (found.length === yours.length && found.every((p, i) => (p.toLowerCase() === "your") === yours[i]))) continue;
    mismatch = true;
    if (found.length !== 1 || yours.length !== 1) continue;
    const replacement = yours[0] ? "your" : "my";
    english = english.replace(pattern, (p) => /^[A-Z]/.test(p) ? replacement[0]!.toUpperCase() + replacement.slice(1) : replacement);
  }
  return { english, mismatch };
}
