import type { CallLine } from "../contracts";

/**
 * Her day, one of several, so a second call is not the first one again. Seen live (26 Dec): every call was the sour
 * pulihora with the tamarind added twice, word for word. Each day is only facts, each with something she cooked (the
 * first thing she hears is usually "what did you cook?"); she tells them in her own words.
 * `mark`: a word that is in her line once she has spoken of that day, so a call keeps its day even without the number.
 */
export const DAYS: { mark: string; facts: string }[] = [
  { mark: "పులిహోర", facts: "పులిహోర చేశాను, ఈసారి కాస్త పుల్లగా వచ్చింది. ఇంట్లో ఒకరు తిని మొహం చిట్లించారు." },
  { mark: "పెసరట్టు", facts: "పెసరట్టు, అల్లం పచ్చడి చేశాను. మొదటి అట్టు పెనానికి అతుక్కుపోయింది. పక్కింటి సుజాత మనవడు వచ్చి నాలుగు అట్లు తినేశాడు." },
  { mark: "వంకాయ", facts: "గుత్తి వంకాయ కూర చేశాను. పొద్దున బజారుకి వెళ్ళాను, కూరగాయల అతనితో బేరమాడితే రెండు వంకాయలు ఎక్కువ ఇచ్చాడు." },
  { mark: "లడ్డూ", facts: "రవ్వ లడ్డూలు చేశాను, ఎదురింటి శారద గారి పుట్టినరోజు. ఒక లడ్డూ కింద పడితే పక్కింటి పిల్లి ఎత్తుకుపోయింది." },
  { mark: "ఇడ్లీ", facts: "ఇడ్లీ, కొబ్బరి పచ్చడి చేశాను. మీ పిన్ని పొద్దున ఫోన్ చేసి గంట సేపు మాట్లాడింది, ఈలోగా ఇడ్లీలు చల్లారిపోయాయి." },
  { mark: "టమాటా", facts: "పెరట్లో టమాటాలు బాగా కాశాయి, టమాటా పప్పు చేశాను. కోతి వచ్చి అన్నిటికంటే పెద్ద టమాటా ఎత్తుకుపోయింది. పక్కింటి రాజు కర్ర పట్టుకుని వెనకాల పరిగెత్తాడు." },
  { mark: "గారెలు", facts: "గారెలు చేశాను. టీవీలో పాత సినిమా చూస్తూ మొదటి వాయి కాస్త మాడ్చేశాను. మీ మావయ్య మాడినవే బాగున్నాయని తినేశాడు." },
  { mark: "పాయసం", facts: "ఈరోజు గుడిలో పూజ ఉంది. పాయసం చేశాను, గుడికి తీసుకెళ్ళాను. పూజారి గారు రెండో గిన్నె అడిగి మరీ తాగారు." },
];

/**
 * The day of this call: the number the client chose when the call started (on its first line), else the day her own
 * words so far belong to, else the first. The same for every turn of one call.
 */
export function dayOf(history: CallLine[]): number {
  const chosen = history.find((l) => l.day !== undefined)?.day;
  if (chosen !== undefined) return chosen % DAYS.length;
  const said = history.filter((l) => l.who === "her").map((l) => l.te).join(" ");
  const found = DAYS.findIndex((d) => said.includes(d.mark));
  return found >= 0 ? found : 0;
}
