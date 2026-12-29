import { randomInt } from "node:crypto";
import { readWav, writeWav, type Pcm } from "../../wav";
import { teluguName } from "../../client/telugu-name";
import { speak, transcribeClip } from "../sarvam";
import { hasTelugu, roughRoman, similar, skeleton, words as split } from "../text/telugu";
import { pickTwo, WORDS_EN, WORDS_TE } from "./enrol-words";
import type { CheckVoice, Clip, ConsentLine, MakeLine, ReadLine } from "./ports";

/**
 * Before talking, each person reads one line aloud: their consent, and the sample their voice is copied from. It says
 * whose voice it is, what Tiffin may do with it and when it is removed, and ends with two words that differ each time.
 * It never says that nobody keeps it: Sarvam may keep what it processed for some time.
 * Each line is one sentence per part, so a part left out or turned round can be found: own voice, permission, deletion, words.
 */
const random = () => randomInt(2 ** 32) / 2 ** 32;

export const makeLine: MakeLine = (side, names, mode) => {
  if (side === "young") {
    const [a, b] = pickTwo(WORDS_EN, random);
    const text = mode === "alone"
      ? `This is my own voice. Tiffin may copy it for this practice, so I hear myself in Telugu. Ammamma is made up. Tiffin deletes it when I finish. Today's words are ${a} and ${b}.`
      : `This is my own voice. Tiffin may copy it for this talk, so that ${names.elder.roman} hears me in Telugu. Tiffin deletes it when we finish. Today's two words are ${a} and ${b}.`;
    return { words: { lang: "en-IN", text, roman: null }, mustHear: [a, b] };
  }
  if (mode === "alone") throw new RangeError("in a practice talk the elder is made up and reads no line");
  const [a, b] = pickTwo(WORDS_TE, random);
  const young = names.young.trim();
  const spelled = hasTelugu(young) ? young : teluguName(young) || young;
  // A name ending in a bare consonant keeps its half form before the ending: హేమంత్‌కి, not హేమంత్కి.
  const youngTe = spelled.endsWith("్") ? `${spelled}\u200C` : spelled;
  const text = `ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని కాపీ చేయొచ్చు, ${youngTe}కి ఇంగ్లీషులో వినిపించడానికి. మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది. ఈ రోజు మాటలు: ${a.te}, ${b.te}.`;
  const roman = `Idi naa sonta gontu. Ippudu Tiffin naa gontuni copy cheyochchu, ${young}ki inglishulo vinipinchadaaniki. Maatlaadatam ayyaaka Tiffin daanni teesestundi. Ee roju maatalu: ${a.roman}, ${b.roman}.`;
  return { words: { lang: "te-IN", text, roman }, mustHear: [a.te, b.te] };
};

/** The sentence that gives the permission, and the word in it that must be heard as said, never turned round. */
const PERMISSION = { sentence: 1, en: "may", te: "చేయొచ్చు" };
const NEGATIVE_EN = /^(not|never|no|cannot|cant|mustnt|shouldnt|wont|dont|doesnt|nobody|nothing|neither)$|nt$/;
const NEGATIVE_TE = /దు$|లేను$|^(నాట్|నో|నెవర్)$/u;
const NEGATIVE_EN_IN_TE = /^(not|no|never)$/;
/** Copying as heard, in either script and however spelt: copy, kopi, కాపీ, కోపీ, కాఫీ, కాపీచేయొచ్చు. */
const COPYING = /^[ck]+[ao]+(p|f)/;
/** A plain no, anywhere in what was read. The line itself has none of these, nor do its two words. */
const REFUSAL_EN = /^(not|never|cannot|cant|dont|doesnt|wont|mustnt|shouldnt|refuse|disagree)$/;
const REFUSAL_TE = /(ద్దు|కూడదు|ఒప్పుకోను|ఒప్పుకోము|ఒప్పుకోలేను)$|^(నాట్|నెవర్|డోంట్)$/u;

/** Speech level, noise and clipping, measured from the WAV itself. */
export interface Levels {
  durationMs: number;
  /** Time in 20 ms frames clearly above the room's own noise. */
  speechMs: number;
  /** Median loudness of those frames, dBFS. */
  speechDb: number;
  /** Speech above the quietest frames, dB. */
  snrDb: number;
  /** The quietest frames: the room. */
  floorDb: number;
  /** Share of samples at full scale. */
  clipped: number;
}

/** Sarvam asks for at least 4 s of speech in a sample; our line is about 10 s of it. */
const MIN_SPEECH_MS = 4000;
const MIN_SPEECH_DB = -42;
const MIN_SNR_DB = 14;
const MAX_CLIPPED = 0.005;
/** Even the pauses are this loud: noise, which hides the speech instead of there being too little of it. */
const NOISY_FLOOR_DB = -45;
const FRAME_MS = 20;

export function measure(pcm: Pcm): Levels {
  const frame = Math.round((pcm.sampleRate * FRAME_MS) / 1000);
  const db: number[] = [];
  let clipped = 0;
  for (let at = 0; at + frame <= pcm.samples.length; at += frame) {
    let sum = 0;
    for (let i = at; i < at + frame; i++) {
      const s = pcm.samples[i]!;
      sum += s * s;
      if (s >= 32700 || s <= -32700) clipped++;
    }
    db.push(10 * Math.log10(Math.max(sum / frame, 1e-9) / 32768 ** 2));
  }
  const sorted = [...db].sort((a, b) => a - b);
  const floor = Math.max(sorted[Math.floor(sorted.length * 0.1)] ?? -90, -90);
  const speech = db.filter((d) => d > floor + 12 && d > -70).sort((a, b) => a - b);
  const speechDb = speech.length ? speech[Math.floor(speech.length / 2)]! : -90;
  return {
    durationMs: Math.round((pcm.samples.length / pcm.sampleRate) * 1000),
    speechMs: speech.length * FRAME_MS,
    speechDb,
    snrDb: speechDb - floor,
    floorDb: floor,
    clipped: pcm.samples.length ? clipped / pcm.samples.length : 0,
  };
}

/**
 * What goes to voice cloning: the clip without its silent ends (a little kept either side) and never over 15 s, the
 * most Sarvam takes. Cleaning noise is left out on purpose: a noisy clip is refused instead (see the report of 27 Dec).
 */
export function voiceSample(bytes: Uint8Array): Uint8Array {
  const pcm = readWav(bytes);
  const frame = Math.round((pcm.sampleRate * FRAME_MS) / 1000);
  const db: number[] = [];
  for (let at = 0; at + frame <= pcm.samples.length; at += frame) {
    let sum = 0;
    for (let i = at; i < at + frame; i++) sum += pcm.samples[i]! ** 2;
    db.push(10 * Math.log10(Math.max(sum / frame, 1e-9) / 32768 ** 2));
  }
  const loud = Math.max(...db, -90);
  const voiced = (d: number) => d > loud - 35;
  const first = db.findIndex(voiced);
  const last = db.length - 1 - [...db].reverse().findIndex(voiced);
  if (first < 0) return bytes;
  const keep = Math.round(pcm.sampleRate * 0.25);
  const start = Math.max(0, first * frame - keep);
  const end = Math.min(pcm.samples.length, (last + 1) * frame + keep, start + pcm.sampleRate * 15);
  return writeWav({ sampleRate: pcm.sampleRate, samples: pcm.samples.slice(start, end) });
}

type Kind = "plain" | "name" | "word" | "short";
interface Expected {
  key: string;
  raw: string;
  sentence: number;
  kind: Kind;
}

/** Both scripts in one plain form, so "Tiffin" heard as టిఫిన్ still matches. */
export function key(token: string): string {
  const t = token.normalize("NFC").replace(/[\u200B-\u200D]/g, "");
  return (hasTelugu(t) ? roughRoman(t) : t).toLowerCase().replace(/[^a-z]/g, "");
}

function alike(a: string, b: string): number {
  if (!a || !b) return 0;
  const s = similar(a, b);
  const sa = skeleton(a);
  return sa.length >= 2 && sa === skeleton(b) ? Math.max(s, 0.8) : s;
}

const MATCH = 0.65;

function expectedTokens(line: ConsentLine): Expected[] {
  const names = nameKeys(line);
  const sentences = line.words.text.match(/[^.!?]+[.!?]?/g) ?? [];
  return sentences.flatMap((s, sentence) =>
    split(joinApostrophes(s)).map((raw): Expected => {
      const k = key(raw);
      const kind: Kind = line.mustHear.some((w) => key(w) === k) ? "word" : names.some((n) => k.startsWith(n)) ? "name" : k.length <= 2 ? "short" : "plain";
      return { key: k, raw, sentence, kind };
    }),
  );
}

/** The names in a line come from what the family typed, so they are never held against the reader. */
function nameKeys(line: ConsentLine): string[] {
  const text = line.words.text;
  if (line.words.lang === "en-IN") {
    const named = /so that (.+?) hears me/.exec(text)?.[1];
    return [...(named ? split(named) : []), "ammamma"].map(key).filter((k) => k.length > 1);
  }
  const named = /, (.+?)కి ఇంగ్లీషులో/u.exec(text)?.[1];
  return named ? split(named).map(key).filter((k) => k.length > 1) : [];
}

/** "can't" stays one word, so it can be read as "not". */
const joinApostrophes = (text: string) => text.replace(/(\p{L})['’](\p{L})/gu, "$1$2");

export interface LineMatch {
  /** Share of the line's ordinary words heard, in order. */
  coverage: number;
  perSentence: number[];
  words: [boolean, boolean];
  permission: "given" | "missing" | "turned";
}

/** How much of the line is in what Saaras heard: words in order, allowing a word split in two or two run together. */
export function matchLine(heard: string, line: ConsentLine): LineMatch {
  const exp = expectedTokens(line);
  const got = split(joinApostrophes(heard)).map((raw) => ({ raw, key: key(raw) }));
  const n = exp.length;
  const m = got.length;
  const best: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const move: string[][] = Array.from({ length: n + 1 }, () => new Array<string>(m + 1).fill(""));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      let score = best[i + 1]![j]!;
      let step = "skipE";
      if (j < m && best[i]![j + 1]! > score) [score, step] = [best[i]![j + 1]!, "skipT"];
      if (j < m && alike(exp[i]!.key, got[j]!.key) >= MATCH && 1 + best[i + 1]![j + 1]! > score) [score, step] = [1 + best[i + 1]![j + 1]!, "one"];
      if (j + 1 < m && alike(exp[i]!.key, got[j]!.key + got[j + 1]!.key) >= MATCH && 1 + best[i + 1]![j + 2]! > score) [score, step] = [1 + best[i + 1]![j + 2]!, "split"];
      if (i + 1 < n && j < m && alike(exp[i]!.key + exp[i + 1]!.key, got[j]!.key) >= MATCH && 2 + best[i + 2]![j + 1]! > score) [score, step] = [2 + best[i + 2]![j + 1]!, "join"];
      best[i]![j] = score;
      move[i]![j] = step;
    }
  }
  const at = new Array<number>(n).fill(-1);
  for (let i = 0, j = 0; i < n; ) {
    const step = move[i]![j];
    if (step === "one") [at[i], i, j] = [j, i + 1, j + 1];
    else if (step === "split") [at[i], i, j] = [j, i + 1, j + 2];
    else if (step === "join") [at[i], at[i + 1], i, j] = [j, j, i + 2, j + 1];
    else if (step === "skipT") j++;
    else i++;
  }
  const counted = exp.map((e, i) => ({ e, heard: at[i]! >= 0 })).filter((x) => x.e.kind === "plain");
  const sentences = Math.max(...exp.map((e) => e.sentence)) + 1;
  const perSentence = Array.from({ length: sentences }, (_, s) => {
    const own = counted.filter((x) => x.e.sentence === s);
    return own.length ? own.filter((x) => x.heard).length / own.length : 1;
  });
  const words = line.mustHear.map((w) => heardWord(key(w), got.map((g) => g.key))) as [boolean, boolean];
  return { coverage: counted.length ? counted.filter((x) => x.heard).length / counted.length : 0, perSentence, words, permission: permissionOf(exp, at, got, line) };
}

function heardWord(want: string, got: string[]): boolean {
  return got.some((g, j) => {
    const pair = g + (got[j + 1] ?? "");
    // A word with an ending added (మామిడిపండు, "mangoes") still counts.
    return [g, pair, g.slice(0, want.length + 1)].some((x) => alike(want, x) >= 0.75);
  });
}

function permissionOf(exp: Expected[], at: number[], got: { raw: string; key: string }[], line: ConsentLine): LineMatch["permission"] {
  const verb = line.words.lang === "en-IN" ? PERMISSION.en : key(PERMISSION.te);
  const inSentence = exp.map((e, i) => ({ e, j: at[i]! })).filter((x) => x.e.sentence === PERMISSION.sentence);
  const heard = inSentence.filter((x) => x.j >= 0);
  // The span of what was heard for this sentence, and a word either side, where "not" or -కూడదు would be.
  const from = Math.min(...heard.map((x) => x.j)) - 1;
  const to = Math.max(...heard.map((x) => x.j)) + 2;
  const span = heard.length ? got.slice(Math.max(0, from), to) : [];
  const negative = span.some(({ raw, key: k }) =>
    hasTelugu(raw) ? NEGATIVE_TE.test(raw.replace(/[.,!?]+$/u, "")) : line.words.lang === "en-IN" ? NEGATIVE_EN.test(k) : NEGATIVE_EN_IN_TE.test(k),
  );
  if (negative || refused(got, line)) return "turned";
  const verbHeard = inSentence.some((x) => x.e.key === verb && x.j >= 0);
  // The yes is to the copying, so the copying must be heard with it: "Tiffin may play it" gives nothing.
  // A name such as కపిల్ sounds like it and does not count.
  const names = nameKeys(line);
  const copyHeard = span.some((g, i) => !names.some((n) => g.key.startsWith(n)) && (COPYING.test(g.key) || COPYING.test(g.key + (span[i + 1]?.key ?? ""))));
  return verbHeard && copyHeard && heard.length >= inSentence.filter((x) => x.e.kind === "plain").length / 2 ? "given" : "missing";
}

/** A refusal said anywhere, before the line, after it or in it. The family's names are never read as one: సిద్దు is a name. */
function refused(got: { raw: string; key: string }[], line: ConsentLine): boolean {
  const names = nameKeys(line);
  return got.some(({ raw, key: k }) => {
    if (names.some((n) => k.startsWith(n))) return false;
    return hasTelugu(raw) ? REFUSAL_TE.test(raw.replace(/[.,!?:;]+$/u, "")) : REFUSAL_EN.test(k);
  });
}

/** Enough of the line, every part of it, both words, and the permission as written. Tuned on the dev clips of 27 Dec. */
const MIN_COVERAGE = 0.6;
const MIN_SENTENCE = 0.34;

export function lineHeard(match: LineMatch): boolean {
  return match.words.every(Boolean) && match.permission === "given" && match.coverage >= MIN_COVERAGE && match.perSentence.every((s) => s >= MIN_SENTENCE);
}

export type VoiceVerdict = Awaited<ReturnType<CheckVoice>>;

/** Only the levels: free, and first, so a clip that cannot be used is never sent to Saaras. */
export function levelVerdict(levels: Levels): VoiceVerdict {
  if (levels.speechMs < MIN_SPEECH_MS) return { ok: false, reason: levels.floorDb > NOISY_FLOOR_DB ? "not_clear" : "too_short" };
  if (levels.clipped > MAX_CLIPPED || levels.speechDb < MIN_SPEECH_DB || levels.snrDb < MIN_SNR_DB) return { ok: false, reason: "not_clear" };
  return { ok: true };
}

export type Hear = (sample: Uint8Array, durationMs: number, language: "te-IN" | "en-IN") => Promise<string>;

const saaras: Hear = async (sample, durationMs, language) => (await transcribeClip(sample, "audio/wav", durationMs, { language })).text;

/** Throws only when Saaras fails; every answer about the clip itself is a verdict. */
export function makeCheckVoice(hear: Hear = saaras): CheckVoice {
  return async (audio: Clip, line: ConsentLine) => {
    let pcm: Pcm;
    try {
      pcm = readWav(audio.bytes);
    } catch {
      return { ok: false, reason: "not_clear" };
    }
    const levels = levelVerdict(measure(pcm));
    if (!levels.ok) return levels;
    const sample = voiceSample(audio.bytes);
    const heard = await hear(sample, Math.round(((sample.byteLength - 44) / 2 / pcm.sampleRate) * 1000), line.words.lang);
    return lineHeard(matchLine(heard, line)) ? { ok: true } : { ok: false, reason: "line_not_heard" };
  };
}

export const checkVoice: CheckVoice = makeCheckVoice();

/** A stock voice reading Telugu or English. Bulbul v4 Flash. */
export type SpeakIn = (text: string, language: "te-IN" | "en-IN", pace: number, speaker: string) => Promise<Uint8Array>;

export const stockVoice: SpeakIn = (text, language, pace, speaker) => speak(text, pace, speaker, 10_000, language);

/** Slower than talk, but not so slow that the reader copies a slow voice into their sample. */
const LINE_PACE = 0.85;
const LINE_VOICE = { "te-IN": "pooja_te_conversation", "en-IN": "pooja_te_conversation" } as const;

export function makeReadLine(say: SpeakIn = stockVoice): ReadLine {
  return (line) => say(line.words.text, line.words.lang, LINE_PACE, LINE_VOICE[line.words.lang]);
}

export const readLine: ReadLine = makeReadLine();
