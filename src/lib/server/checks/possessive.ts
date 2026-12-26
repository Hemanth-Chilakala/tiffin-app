import { words } from "../text/telugu";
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
