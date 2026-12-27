/**
 * The two words read at the end of the consent line, picked at random each time, so an old recording of someone cannot
 * be used. Everyday things, easy to hear and to say, none unlucky or awkward to say to an elder, and no two that sound alike.
 * Left out on purpose: crow, owl, cat, broom, mirror, knife, ladder (unlucky or awkward), and pairs that sound alike, such as parrot and carrot or చెరువు and చెరుకు.
 */
export const WORDS_EN = [
  "mango", "bicycle", "pillow", "garden", "rainbow", "button", "pencil", "parrot", "apple", "umbrella",
  "rocket", "teapot", "blanket", "orange", "guitar", "pumpkin", "lemon", "peacock", "coconut", "lantern",
  "jasmine", "tomato", "banana", "sandwich", "honey", "elephant", "cushion", "sugar", "ribbon", "balloon",
  "camera", "tractor", "cabbage", "papaya", "scooter", "cookie", "onion", "window", "helmet", "chocolate",
  "mountain", "pepper", "notebook", "kettle", "dolphin",
] as const;

/** Spoken village and kitchen words, written as people say them. Roman readings are for the screen only. */
export const WORDS_TE: { te: string; roman: string }[] = [
  { te: "మామిడి", roman: "maamidi" }, { te: "గులాబి", roman: "gulaabi" }, { te: "చిలుక", roman: "chiluka" },
  { te: "నెమలి", roman: "nemali" }, { te: "కొబ్బరి", roman: "kobbari" }, { te: "బెల్లం", roman: "bellam" },
  { te: "గొడుగు", roman: "godugu" }, { te: "దిండు", roman: "dindu" }, { te: "కుర్చీ", roman: "kurchee" },
  { te: "కిటికీ", roman: "kitikee" }, { te: "తలుపు", roman: "talupu" }, { te: "బియ్యం", roman: "biyyam" },
  { te: "చెంబు", roman: "chembu" }, { te: "గిన్నె", roman: "ginne" }, { te: "మల్లెపూలు", roman: "mallepoolu" },
  { te: "పుచ్చకాయ", roman: "puchchakaaya" }, { te: "ఉల్లిపాయ", roman: "ullipaaya" }, { te: "జామపండు", roman: "jaamapandu" },
  { te: "ఏనుగు", roman: "enugu" }, { te: "కుందేలు", roman: "kundelu" }, { te: "గుర్రం", roman: "gurram" },
  { te: "గాలిపటం", roman: "gaalipatam" }, { te: "పుస్తకం", roman: "pustakam" }, { te: "ముగ్గు", roman: "muggu" },
  { te: "గాజులు", roman: "gaajulu" }, { te: "దీపం", roman: "deepam" }, { te: "వేరుశనగ", roman: "verushanaga" },
  { te: "నిమ్మకాయ", roman: "nimmakaaya" }, { te: "కొండ", roman: "konda" }, { te: "చెరువు", roman: "cheruvu" },
  { te: "పడవ", roman: "padava" }, { te: "చందమామ", roman: "chandamaama" }, { te: "ఉయ్యాల", roman: "uyyaala" },
  { te: "తేనె", roman: "tene" }, { te: "వెన్న", roman: "venna" }, { te: "తామరపువ్వు", roman: "taamarapuvvu" },
  { te: "అప్పడం", roman: "appadam" }, { te: "జిలేబి", roman: "jilebi" }, { te: "బంతి", roman: "banti" },
  { te: "గడియారం", roman: "gadiyaaram" }, { te: "పావురం", roman: "paavuram" },
  { te: "కోయిల", roman: "koyila" }, { te: "మేక", roman: "meka" },
];

/** Two different words; `random` is for the tests. */
export function pickTwo<T>(list: readonly T[], random: () => number = Math.random): [T, T] {
  const a = Math.floor(random() * list.length) % list.length;
  const b = (a + 1 + (Math.floor(random() * (list.length - 1)) % (list.length - 1))) % list.length;
  return [list[a]!, list[b]!];
}
