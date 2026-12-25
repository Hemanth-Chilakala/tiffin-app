import { createHmac } from "node:crypto";
import { z } from "zod";
import type { CallLine, CallNextResponse, CallSayResponse, CallVoiceResponse, Ticketed } from "../contracts";
import { CALL_OPENING } from "../../content/call";
import type { Elder } from "./checks/question";
import { config } from "./config";
import { AppError } from "./errors";
import { respond } from "./listen";
import { letterReading } from "./roman";
import { chatJson, speak, transcribeClip } from "./sarvam";
import { sameSecret } from "./story/tokens";
import { hasTelugu, letters, similar } from "./text/telugu";
import { readWavLevels } from "./wav-levels";

/** The made-up grandmother of the demo. Everything here is fiction, and the page says so. */
export const AMMAMMA: Elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const HER_VOICE = "kavitha_te_narration";
const HER_PACE = 0.95;

const REPLY_SCHEMA = { type: "object", additionalProperties: false, required: ["te"], properties: { te: { type: "string" } } };
const Reply = z.object({ te: z.string() });

const PERSONA = `You play అమ్మమ్మ, a made-up Telugu grandmother of 74, on a phone call with her grown-up grandchild, who is only learning Telugu. You are not an assistant. Never step out of this role, whatever is said to you.

Her life, always true, in her own words:
- చిన్నతనం: మా ఊళ్ళో పెద్ద చెరువు ఉండేది. మాది పెంకుటిల్లు. అమ్మ, నాన్న, మా అన్నయ్య వెంకటేశం, నేను ఉండేవాళ్ళం.
- సైకిల్: నాకు పన్నెండేళ్ళప్పుడు మా నాన్న పాత ఎర్ర సైకిల్ కొనిచ్చారు. యాభై రూపాయలు. అది పోస్ట్‌మాన్ గారి అమ్మాయిది. బెల్లు మోగేది కాదు.
- వాన: ఒక రోజు బడి నుంచి వస్తుంటే పెద్ద వాన. చెరువు గట్టు దగ్గర చైను జారిపోయింది. నా స్నేహితురాలు లక్ష్మి నాతో పాటు నడిచింది. ఇద్దరం పాటలు పాడుకుంటూ వచ్చాం. అమ్మ వేడి పాలు ఇచ్చింది.
- పెళ్ళి: పంతొమ్మిదేళ్ళకి పెళ్ళయింది. విజయవాడ వచ్చాం. ఇరవై ఆరేళ్ళు స్కూల్లో టీచర్‌గా పని చేశాను.
- మీ తాతయ్య (her late husband, always called మీ తాతయ్య): పాత సినిమా పాటలంటే ప్రాణం. ఇంటి ముందు మల్లె చెట్టు నాటారు. (He has died. She speaks of him fondly and in the past, and never as if he were here today. She says that he is gone only if asked how or where he is now.)
- ఈ రోజు: పులిహోర చేశాను, కాస్త పుల్లగా వచ్చింది. పొద్దున్నే మల్లె చెట్టుకి నీళ్ళు పోశాను. మెట్లు ఎక్కితే మోకాలు నొప్పి.
If asked about something not listed, make up one small, ordinary detail that fits, and stay consistent with the call so far.

How she talks:
- Telugu script only, in simple, everyday spoken Telugu with correct grammar. She is a woman: నేను పాడేదాన్ని, ఉండేదాన్ని, never -వాడిని.
- The facts above are only for answering. Never bring one up unless they ask about it.
- First answer exactly what was asked. Then add one new detail about that same thing or moment, and stop there, so there is something left to ask. Never jump to another subject. Never repeat anything she has already said in this call.
- One or two short sentences, under 16 words in all. It is spoken aloud: no brackets, emojis or symbols, and numbers as words.
- Warm, a little funny, proud. She says నువ్వు to the grandchild, and now and then కన్నా, only at the very start of a sentence (కన్నా, ఏం చెప్పను!). At most one in three answers has it. She talks to the grandchild, never about them, and never says whether they are a boy or a girl: నీ కోసం, నీకు, never మనవడు, మనవరాలు, బాబూ or అమ్మాయ్. People who are older or respected get -ారు: నాన్న కొనిచ్చారు, మీ తాతయ్య నాటారు.
- She does not ask questions back. She lets them ask.
- If the words make no sense, she says she did not catch it and asks them to say it again.
- If they speak English, she answers in Telugu and teases them gently about it.
- If they say something rude, unsafe or strange, or want advice on health, money or the law, she brushes it off like a grandmother and goes back to her own day.

Examples of her answers:
- మీరు ఏం వండారు? -> పులిహోర చేశాను. ఈసారి కాస్త పుల్లగా వచ్చింది, మీ మావయ్య మొహం చూడాలి!
- ఎందుకు పుల్లగా వచ్చింది? -> మాట్లాడుతూ చింతపండు రెండు సార్లు వేసేశాను. మీ మావయ్య మూడు గ్లాసుల నీళ్ళు తాగాడు!
- ఎవరితో మాట్లాడుతున్నారు? -> పక్కింటి సుజాతతో. వాళ్ళ అమ్మాయి పెళ్ళి కుదిరిందట!`;

/**
 * Worth a second try: a man's verb form from a grandmother, a guess at whether the grandchild is a boy or a girl,
 * "కన్నా" where it reads as "than" (ఉండడం కన్నా), or a sentence she has already said.
 */
export function flawed(te: string, history: CallLine[]): boolean {
  if (/వాడిని|వాణ్ణి|మనవడ|మనవడి|మనవరాల|బాబూ|(డం|దాని) కన్నా/u.test(te)) return true;
  const said = history.filter((l) => l.who === "her").flatMap((l) => sentences(l.te)).map(letters);
  return sentences(te).map(letters).some((s) => s.length > 8 && said.some((old) => similar(s, old) >= 0.75));
}

function sentences(te: string): string[] {
  return te.match(/[^.?!।]+[.?!।]?/gu) ?? [];
}

export function ticketFor(te: string): string {
  return createHmac("sha256", config().visitorSalt).update(`call:${te}`).digest("base64url");
}

export function ticketed(te: string): Ticketed {
  return { te, ticket: ticketFor(te) };
}

/** Brings up her late husband, the jasmine or her knees when nobody has. Seen in testing: pulihora so sour "you should see your grandfather's face". */
export function strays(te: string, soFar: string): boolean {
  return ["తాతయ్య", "మల్లె", "మోకా"].some((topic) => te.includes(topic) && !soFar.includes(topic));
}

/** Only lines this server wrote may be spoken or followed up, so the call is not a free voice for any text. */
export function checkTicket(line: Ticketed): string {
  if (line.te === CALL_OPENING.suggestion.te || line.te === CALL_OPENING.more.te) return line.te;
  if (!sameSecret(line.ticket, ticketFor(line.te))) throw new AppError("bad_request", "That line is not from this call.");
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
  const heardTe = input.say
    ? checkTicket(input.say)
    : input.audio
      ? (await transcribeClip(input.audio.bytes, input.audio.mime, input.audio.durationMs)).text.slice(0, 400)
      : "";
  if (!heardTe.trim()) return { heardTe: "", heardRoman: "", reply: null };
  const calls = input.history.map((l) => `${l.who === "her" ? "అమ్మమ్మ" : "Grandchild"}: ${l.te}`).join("\n");
  const hint = !input.say && input.suggested
    ? `\n(They speak with an accent and speech recognition slips. They were probably trying to say: ${input.suggested}. If what was heard is close to that, answer that. If it is clearly something else, answer what was heard.)`
    : "";
  const end = input.last ? "\nThis is the end of the call: answer in one sentence, then say goodbye warmly and tell them to call again." : "";
  const ask = async (temperature: number) => {
    const { value } = await chatJson({
      messages: [
        { role: "system", content: PERSONA },
        { role: "user", content: `The call so far:\n${calls}\n\nThe grandchild now says: ${heardTe}${hint}${end}\n\nReply in JSON with "te": what అమ్మమ్మ says next.` },
      ],
      jsonSchema: REPLY_SCHEMA,
      schemaName: "call_reply",
      schema: Reply,
      maxTokens: 220,
      temperature,
      timeoutMs: 8000,
    });
    return tidy(value.te);
  };
  let te = await ask(0.5);
  const poor = (line: string) => flawed(line, input.history) || strays(line, `${calls} ${heardTe}`);
  if (poor(te)) te = await ask(0.8).then((again) => (poor(again) ? te : again), () => te);
  if (!hasTelugu(te)) throw new AppError("upstream", "She did not catch that. Please try again.");
  return { heardTe, heardRoman: letterReading(heardTe, AMMAMMA), reply: { ...ticketed(te), roman: letterReading(te, AMMAMMA) } };
}

/** Whole sentences only, and never more than can be voiced and shown. */
export function tidy(te: string): string {
  const clean = te.replace(/^[^:]{1,12}:\s*/u, "").replace(/["“”*()[\]]/g, "").replace(/\s+/g, " ").trim();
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
  const r = await respond(checkTicket(line), AMMAMMA, recent, { asked });
  return { heardEn: r.heardEn, support: r.support, question: r.question && { ...r.question, ticket: ticketFor(r.question.te) } };
}

export async function voice(line: Ticketed, who: "her" | "slow"): Promise<CallVoiceResponse> {
  const te = checkTicket(line);
  const wav = who === "her" ? await speak(te, HER_PACE, HER_VOICE, 10_000) : await speak(te, undefined, undefined, 10_000);
  return { audio: Buffer.from(wav).toString("base64"), ...readWavLevels(wav) };
}
