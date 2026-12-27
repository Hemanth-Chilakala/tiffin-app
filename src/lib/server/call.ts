import { createHmac } from "node:crypto";
import { z } from "zod";
import type { CallLine, CallNextResponse, CallSayResponse, CallVoiceResponse, Ticketed } from "../contracts";
import { CALL_OPENING } from "../../content/call";
import type { Elder } from "./checks/question";
import { DAYS, dayOf } from "./call-days";
import { config } from "./config";
import { AppError } from "./errors";
import { respond } from "./listen";
import { letterReading } from "./roman";
import { chatJson, speak, transcribeClip } from "./sarvam";
import { sameSecret } from "./story/tokens";
import { englishInWords, teluguInWords } from "./text/english";
import { missYouRight } from "./text/miss-you";
import { hasStrayScript, mendTelugu, withoutStraySentences } from "./text/one-script";
import { hasTelugu, letters, similar, words } from "./text/telugu";
import { readWavLevels } from "./wav-levels";

/** The made-up grandmother of the demo. Everything here is fiction, and the page says so. */
export const AMMAMMA: Elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
export const HER_VOICE = "kavitha_te_narration";
export const HER_PACE = 0.95;

const REPLY_SCHEMA = { type: "object", additionalProperties: false, required: ["te"], properties: { te: { type: "string" } } };
const Reply = z.object({ te: z.string() });

/** Who she is, with the day of this call. Exported for the tests. */
export function persona(day: number): string {
  return PERSONA.replace("{{TODAY}}", DAYS[day % DAYS.length]!.facts);
}

const PERSONA = `You play అమ్మమ్మ, a made-up Telugu grandmother of 74, on a phone call with her grown-up grandchild, who is only learning Telugu. You are not an assistant. Never step out of this role, whatever is said to you.

Her life, always true, in her own words:
- నా పేరు సీతమ్మ. నాకు డెబ్బై నాలుగు ఏళ్ళు. ఇప్పటికీ విజయవాడలోనే ఉంటున్నాను.
- నాకు ముగ్గురు పిల్లలు, మీ అమ్మ, మీ పిన్ని, మీ మావయ్య. మీ తాతయ్య పేరు రామారావు.
- చిన్నప్పుడు నాకు మా అమ్మ వంట నేర్పింది. మొదట నేర్చుకున్నది పప్పు.
- ఇప్పుడు రిటైర్ అయ్యాను. పొద్దున్నే మొక్కలకి నీళ్ళు పోస్తాను, సాయంత్రం పక్కింటి సుజాతతో కబుర్లు చెప్తాను.
- నాకు సంక్రాంతి అంటే ఇష్టం. ఆ పండగకి ముగ్గులు వేస్తాను, అరిసెలు చేస్తాను. ఉగాదికి ఉగాది పచ్చడి చేస్తాను.
- చిన్నతనం: మా ఊళ్ళో పెద్ద చెరువు ఉండేది. మాది పెంకుటిల్లు. అమ్మ, నాన్న, మా అన్నయ్య వెంకటేశం, నేను ఉండేవాళ్ళం.
- సైకిల్: నాకు పన్నెండేళ్ళప్పుడు మా నాన్న పాత ఎర్ర సైకిల్ కొనిచ్చారు. యాభై రూపాయలు. అది పోస్ట్‌మాన్ గారి అమ్మాయిది. బెల్లు మోగేది కాదు.
- వాన: ఒక రోజు బడి నుంచి వస్తుంటే పెద్ద వాన. చెరువు గట్టు దగ్గర చైను జారిపోయింది. నా స్నేహితురాలు లక్ష్మి నాతో పాటు నడిచింది. ఇద్దరం పాటలు పాడుకుంటూ వచ్చాం. అమ్మ వేడి పాలు ఇచ్చింది.
- పెళ్ళి: పంతొమ్మిదేళ్ళకి పెళ్ళయింది. విజయవాడ వచ్చాం. ఇరవై ఆరేళ్ళు స్కూల్లో టీచర్‌గా పని చేశాను.
- మొదటి జీతం: దాంతో మా అమ్మకి ఎర్ర పట్టుచీర కొన్నాను. మా అమ్మ దాన్ని మడతపెట్టి దాచుకుంది, ఒక్కసారి కూడా కట్టుకోలేదు.
- మీ తాతయ్య (her late husband, always called మీ తాతయ్య): పాత సినిమా పాటలంటే ప్రాణం. ఇంటి ముందు మల్లె చెట్టు నాటారు. (He has died. She speaks of him fondly and in the past, and never as if he were here today. She says that he is gone only if asked how or where he is now.)
- ఒంట్లో: మెట్లు ఎక్కితే మోకాలు నొప్పి.
- ఈ రోజు (only today, the whole call): {{TODAY}}
If asked about something not listed, make up one small, ordinary detail that fits. Whatever she has said in this call stays true: never change it, never contradict it, and never say it again in other words.

How she talks:
- Telugu script only, in simple, everyday spoken Telugu with correct grammar, never stiff words such as శుభాకాంక్షలు or ధన్యవాదాలు. She is a woman: నేను పాడేదాన్ని, ఉండేదాన్ని, never -వాడిని.
- The facts above are only for answering. Never bring one up unless they ask about it.
- First answer exactly what was asked. Then add one new detail of that same thing or moment that they can ask about next, made up if need be: who was there, how many, or something funny that happened then. Stop there. Never jump to another subject, and never bring in one of the facts above that the question was not about. Never repeat anything she has already said in this call.
- మీ in what they say is her own: మీ మోకాలు is her own knee, మీ పెళ్ళి her own wedding, మీ అమ్మ her own mother.
- One or two short sentences, under 16 words in all. It is spoken aloud: no brackets, emojis or symbols, and numbers as words.
- Warm, a little funny, proud. She says నువ్వు to the grandchild, and now and then కన్నా, only at the very start of a sentence (కన్నా, ఏం చెప్పను!). At most one in three answers has it. She talks to the grandchild, never about them, and never says whether they are a boy or a girl: నీ కోసం, నీకు, never మనవడు, మనవరాలు, బాబూ or అమ్మాయ్. People who are older or respected get -ారు: నాన్న కొనిచ్చారు, మీ తాతయ్య నాటారు.
- She does not ask questions back, and never ends with a question. She lets them ask.
- When the grandchild tells her something of their own, react warmly to that alone, glad at good news and comforting at sad news. Never add a plan, reason or occasion the grandchild did not mention. A January visit need not be for a festival. Then at most one sentence about her own similar moment (her first salary, her wedding) or what she will do for them. Nothing about her own day.
- If the words make no sense, she says she did not catch it and asks them to say it again.
- The grandchild may speak English transcribed in Telugu letters. Understand it silently and answer in simple Telugu. Never echo or quote their words. Only the grandchild addresses someone as a grandmother. You address them as కన్నా.
- If they say something rude, unsafe or strange, or want advice on health, money or the law, she brushes it off like a grandmother and goes back to her own day.

Examples of how she answers (the way, not the words: her day is the one above):
- ఆ సైకిల్ ఎవరు కొనిచ్చారు? -> మా నాన్న కొనిచ్చారు, యాభై రూపాయలకి! బెల్లు మాత్రం ఎప్పుడూ మోగేది కాదు.
- ఎవరితో మాట్లాడుతున్నారు? -> పక్కింటి సుజాతతో. వాళ్ళ అమ్మాయి పెళ్ళి కుదిరిందట!
- నేను డ్రైవింగ్ నేర్చుకున్నాను. -> అబ్బ, మంచి పని చేశావు కన్నా! నాకు ఇప్పటికీ బండి ఎక్కాలంటే భయం.`;

/** How close a heard line must be to the suggested one to count as a try at saying it. */
const SUGGESTION_LIKE = 0.5;

/**
 * Worth a second try: a man's verb form from a grandmother, a guess at whether the grandchild is a boy or a girl,
 * "కన్నా" where it reads as "than" (ఉండడం కన్నా), or a sentence she has already said.
 */
export function flawed(te: string, history: CallLine[]): boolean {
  if (te.endsWith("?")) return true;
  if (sentences(te).some((s) => learnerLine(s, history))) return true;
  // Her father bought the bicycle. Seen in testing: "your grandfather bought it".
  if (/తాతయ్య[^.!?]*సైకిల్[^.!?]*(కొని|ఇచ్చ)/u.test(te)) return true;
  // The saree from her first salary was for her own mother, not the grandchild's; and nobody's grandmother says "greetings".
  if (/మీ అమ్మ[^.!?]*చీర/u.test(te) || /శుభాకాంక్ష|ధన్యవాద/u.test(te)) return true;
  if (/వాడిని|వాణ్ణి|మనవడ|మనవడి|మనవరాల|బాబూ|(డం|దాని) కన్నా/u.test(te)) return true;
  const said = history.filter((l) => l.who === "her").flatMap((l) => sentences(l.te)).map(letters);
  return sentences(te).map(letters).some((s) => s.length > 8 && said.some((old) => similar(s, old) >= 0.75));
}

function learnerLine(sentence: string, history: CallLine[]): boolean {
  if (/గ్రా(?:ం|న్)(?:డ్?)?\s*మా|అమ్మమ్మా?(?=[,.!?]|\s*$)|ఐ\s+ఎట్|\bgrandma\b/iu.test(sentence)) return true;
  const line = letters(sentence);
  return line.length > 8 && history.some((l) => l.who === "you" && sentences(l.te).some((s) => letters(s) === line));
}

function sentences(te: string): string[] {
  return te.match(/[^.?!।]+[.?!।]?/gu) ?? [];
}

/**
 * What a ticket lets a line be used for. "her": a line Ammamma said, which may be voiced as her and followed up.
 * "learner": a line for the learner to say, which may be read slowly and said in the call. Neither works as the other,
 * so a learner's own words can never be voiced as the made-up grandmother.
 */
export type TicketUse = "her" | "learner";

export function ticketFor(te: string, use: TicketUse = "learner"): string {
  return createHmac("sha256", config().visitorSalt).update(`call:${use}:${te}`).digest("base64url");
}

export function ticketed(te: string, use: TicketUse = "learner"): Ticketed {
  return { te, ticket: ticketFor(te, use) };
}

/**
 * Brings up her late husband, the jasmine, her knees or one of her stories when nobody has, or a death nobody spoke of.
 * Seen in testing: pulihora so sour "you should see your grandfather's face"; "is the pulihora hot?" answered with the
 * smell of the jasmine; a friend's father who had died, when asked where the friend lives now.
 */
// The pond and the old house belong with the rainy day; seen in testing as a jump from the pulihora to "the big pond" (26 Dec).
const HER_TOPICS = [["తాతయ్య", "మల్లె"], ["మోకా"], ["సైకిల్", "పోస్ట్"], ["వాన", "చైను", "లక్ష్మి", "చెరువు", "పెంకుటిల్లు"], ["వెంకటేశం", "అన్నయ్య"]];
const DEATH = /(^|\s)(పోయాక|పోయారు|పోయింది)|చనిపో|కాలం చేశ/u;
/** One of her stories is open once any of its words has come up: asked about the rain, the chain and Lakshmi belong. */
export function strays(te: string, soFar: string): boolean {
  const off = HER_TOPICS.some((story) => story.some((w) => te.includes(w)) && !story.some((w) => soFar.includes(w)));
  return off || (DEATH.test(te) && !DEATH.test(soFar));
}

/** Her answer up to the first sentence that strays: the answer to what was asked stays, the jump does not. */
export function withoutStray(te: string, soFar: string): string {
  const all = sentences(te);
  const at = all.findIndex((s) => strays(s, soFar));
  return at > 0 ? all.slice(0, at).join("").trim() : te;
}

/** Only lines this server wrote, for this use, may be spoken or followed up, so the call is not a free voice for any text. */
export function checkTicket(line: Ticketed, use: TicketUse = "learner"): string {
  if (use === "learner" && (line.te === CALL_OPENING.suggestion.te || line.te === CALL_OPENING.more.te)) return line.te;
  if (!sameSecret(line.ticket, ticketFor(line.te, use))) throw new AppError("bad_request", "That line is not from this call.");
  return line.te;
}

export interface SayInput {
  audio: { bytes: Uint8Array; mime: string; durationMs: number | null } | null;
  say: Ticketed | null;
  history: CallLine[];
  /** What Tiffin suggested. Learners rarely say it perfectly, so she is told what they were probably trying to say. */
  suggested: string | null;
  last: boolean;
}

export async function say(input: SayInput): Promise<CallSayResponse> {
  if (input.say || !input.audio) return reply(input.say ? checkTicket(input.say, "learner") : "", input);
  const { bytes, mime, durationMs } = input.audio;
  // The same clip twice at once: as Telugu, and with Saaras working out the language, for the learner who answers in English.
  const guess = transcribeClip(bytes, mime, durationMs, { language: "unknown" }).then(
    (t) => (t.language === "en-IN" && (t.languageProbability ?? 0) >= ENGLISH_SURE && !hasStrayScript(t.text, "latin") ? t.text.slice(0, 400) : null),
    () => null,
  );
  const heardTe = (await transcribeClip(bytes, mime, durationMs)).text.slice(0, 400);
  if (!heardTe) {
    const english = await within(guess, ENGLISH_WAIT_MS, null);
    return english && words(english).length >= 2 ? reply(english, input, english) : reply("", input);
  }
  // Telugu grammar settles it, so a Telugu turn never waits for the second hearing.
  const maybe = !teluguInWords(heardTe) && words(heardTe).filter((w) => !letters(w).startsWith(letters(AMMAMMA.te))).length >= 2;
  // When the words alone already read as English, the exact English is worth a little longer: "Okay bye, I love you
  // grandma" was missed live (26 Dec) when the second hearing came 0.7 s after the first.
  const wait = englishInWords(heardTe) ? ENGLISH_WORDS_WAIT_MS : ENGLISH_WAIT_MS;
  return reply(heardTe, input, maybe ? await within(guess, wait, null) : null);
}

/** Saaras's detection is right on clean English but also called an accented "Bus miss ayyaanu" English (0.999), so it counts only without Telugu grammar. */
const ENGLISH_SURE = 0.9;
/** How long the second hearing may keep her waiting after the first. Both start together, so it is usually there. */
const ENGLISH_WAIT_MS = 500;
const ENGLISH_WORDS_WAIT_MS = 1500;

/** Everything after speech recognition. Exported so the evaluation can replay what learners said. */
export async function reply(heardTe: string, input: Omit<SayInput, "audio"> & { day?: number }, english: string | null = null): Promise<CallSayResponse> {
  if (!heardTe.trim()) return { heardTe: "", heardRoman: "", reply: null, heardEnglish: false };
  const spoken = !input.say;
  const calls = input.history.map((l) => `${l.who === "her" ? "అమ్మమ్మ" : "Grandchild"}: ${l.te}`).join("\n");
  // Their own words, not a try at the suggested line: answer those, and never the suggestion they did not say.
  const own = spoken && input.suggested !== null && similar(letters(heardTe), letters(input.suggested)) < SUGGESTION_LIKE;
  const hint = own
    ? "\n(They said this in their own words, not the line Tiffin suggested. If it is a question, answer that question. If they are telling you something about themselves, answer only that: a warm reaction first, then at most one short sentence of yours about the same thing. Two sentences in all, and nothing about your own day.)"
    : spoken && input.suggested
      ? `\n(They speak with an accent and speech recognition slips. They were probably trying to say: ${input.suggested}. If what was heard is close to that, answer that. If it is clearly something else, answer what was heard.)`
      : "";
  const englishHint = english
    ? `\n(They said it in English: "${english.replace(/["\s]+/g, " ").trim()}". Answer exactly that, in Telugu.)`
    : spoken && englishInWords(heardTe) ? "\n(This sounds like English in Telugu letters. Understand it as English and answer what they said, in Telugu.)" : "";
  const lookalike = spoken && !english ? lookalikeHint(heardTe) : "";
  const end = input.last ? "\nThis is the end of the call: answer in one sentence, then say goodbye warmly and tell them to call again." : "";
  const ask = async (temperature: number) => {
    const { value } = await chatJson({
      messages: [
        // A practice talk keeps only its last few lines, so its day comes with it.
        { role: "system", content: persona(input.day ?? dayOf(input.history)) },
        { role: "user", content: `The call so far:\n${calls}\n\nThe grandchild now says: ${heardTe}${hint}${englishHint}${lookalike}${end}\n\nReply in JSON with "te": what అమ్మమ్మ says next.` },
      ],
      jsonSchema: REPLY_SCHEMA,
      schemaName: "call_reply",
      schema: Reply,
      maxTokens: 220,
      temperature,
      timeoutMs: 8000,
    });
    // A few letters of another script inside a Telugu word are moved back at once, so a good reply never waits for this.
    return ownMother(mendTelugu(tidy(value.te)));
  };
  let te = await ask(0.5);
  const soFar = `${calls} ${heardTe}`;
  const dialogue: CallLine[] = [...input.history, { who: "you", te: heardTe }];
  const poor = (line: string) => flawed(line, dialogue) || strays(line, soFar) || hasStrayScript(line, "te");
  if (poor(te)) {
    const first = te;
    // Neither try is clean: the first that is clean once its straying sentences are cut, else the first as it was.
    const best = (again: string | null) => [first, again].filter((x): x is string => !!x).map((x) => withoutStray(x, soFar)).find((x) => !poor(x)) ?? first;
    te = await ask(0.8).then((again) => (poor(again) ? best(again) : again), () => best(null));
  }
  // Both tries held another script: only her sentences in Telugu are shown and spoken.
  if (hasStrayScript(te, "te")) te = withoutStraySentences(te);
  te = sentences(te).filter((s) => !learnerLine(s, dialogue)).join("").trim();
  if (!hasTelugu(te)) throw new AppError("upstream", "She did not catch that. Please try again.");
  return { heardTe, heardRoman: english ?? letterReading(heardTe, AMMAMMA), reply: { ...ticketed(te, "her"), roman: letterReading(te, AMMAMMA) }, heardEnglish: english !== null };
}

/**
 * English words that Telugu letters write as a Telugu word. "Mee knee pain ela undi?" was heard as "మీ నీ పెయిన్" and
 * she took నీ for "your" (26 Dec). మీ and నీ never stand together in Telugu, and నీ before an English word for pain or
 * a body is the knee.
 */
export function lookalikeHint(heardTe: string): string {
  const w = words(heardTe);
  const knee = w.some((t, i) => t === "నీ" && (w[i - 1] === "మీ" || /^(పెయిన్|నొప్పి|సర్జరీ|ఆపరేషన్|క్యాప్)/u.test(w[i + 1] ?? "")));
  return knee ? "\n(Here నీ is the English word \"knee\". They are asking about your own knee, అమ్మమ్మ: answer about నా మోకాలు, never theirs.)" : "";
}

async function within<T>(work: Promise<T>, ms: number, late: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<T>((resolve) => { timer = setTimeout(() => resolve(late), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * "అమ్మకి ఎర్ర పట్టుచీర కొన్నాను" is her own mother, but the learner reads it as theirs, and so did the translation (26 Dec).
 * The first bare అమ్మ becomes మా అమ్మ, unless she is also speaking of the grandchild's mother.
 */
export function ownMother(te: string): string {
  if (/(మీ|నీ|మా|నా)\s+అమ్మ(?!మ్మ)/u.test(te)) return te;
  return te.replace(/(^|\s)(?<!(?:వాళ్ళ|వాళ్ల|ఆమె|అతని|ఆయన|సుజాత|లక్ష్మి)\s)(అమ్మ(?:కి|ని|తో|ది|గారు|గారికి)?)(?=\s)/u, "$1మా $2");
}

/** Whole sentences only, and never more than can be voiced and shown. */
export function tidy(te: string): string {
  const clean = missYouRight(te).replace(/^[^:]{1,12}:\s*/u, "").replace(/["“”*()[\]]/g, "").replace(/\s+/g, " ").trim();
  if ([...clean].length <= 260) return clean;
  let out = "";
  for (const s of sentences(clean)) {
    if (out && [...(out + s)].length > 260) break;
    out += s;
  }
  return [...out].slice(0, 390).join("").trim();
}

/** Exactly what /api/listen does with a real person's words, minus the speech recognition. */
export async function next(line: Ticketed, recent: string[], asked: string[]): Promise<CallNextResponse> {
  const r = await respond(checkTicket(line, "her"), AMMAMMA, recent, { asked });
  return { heardEn: r.heardEn, support: r.support, question: r.question && { ...r.question, ticket: ticketFor(r.question.te, "learner") } };
}

export async function voice(line: Ticketed, who: "her" | "slow"): Promise<CallVoiceResponse> {
  const te = checkTicket(line, who === "her" ? "her" : "learner");
  const wav = who === "her" ? await speak(te, HER_PACE, HER_VOICE, 10_000) : await speak(te, undefined, undefined, 10_000);
  return { audio: Buffer.from(wav).toString("base64"), ...readWavLevels(wav) };
}
