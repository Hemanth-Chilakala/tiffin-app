import type { TalkSide } from "../../contracts";
import type { Transcript, ClipOptions } from "../sarvam/stt";
import { englishInWords, teluguInWords } from "../text/english";
import { unlessStopping } from "./carry-voice";
import { hasStrayScript } from "../text/one-script";
import { hasTelugu, letters, roughRoman, similar, words } from "../text/telugu";
import type { Elder } from "../checks/question";

export type Transcribe = (audio: Uint8Array, mime: string, durationMs: number | null, options?: ClipOptions) => Promise<Transcript>;

/** What was said, in which language. "mix" is the young one's English with Telugu in it, which becomes proper Telugu. */
export type Hearing =
  | { lang: "none" }
  | { lang: "te"; te: string }
  | { lang: "en"; en: string }
  /** Young turns: English, or English and Telugu mixed, as text to put into polite Telugu. */
  | { lang: "mix"; text: string }
  /** Young turns: Telugu they said themselves. `en` is Saaras's own English of it, still to be checked. */
  | { lang: "own"; te: string; en: string };

/** Saaras's detection is right on clean English but also called an accented "Bus miss ayyaanu" English (0.999), so it counts only without Telugu grammar. */
const ENGLISH_SURE = 0.9;

/**
 * English words as Telugu letters write them, read roughly. A young one's Telugu with two of these ("అమ్మమ్మ, ఐ ఎట్
 * బిర్యానీ టుడే, చాలా బాగుంది") is a mix, which becomes proper Telugu. Borrowed nouns (job, office) are left out.
 */
const ENGLISH_SMALL = new Set(
  ("ai i yu yuu maai mai mii mi vi vii hii shii it is ij iij aar aam em vaaj vaas did du duu doont didnt kyaan ken kaant vil vont " +
    "vud kud haav hyaav haad vaat vaatt hau vai ven huu da di dha dhi tu tuu phar phor aph aaph aand end bat soo so not naat nat " +
    "dis dhis dat dhat dheer deer dhee dee yes no veri verii riyalii jast aalso olso et eet eeten ate tude tudee tudei tumaaroo " +
    "yestardee gaat get gat goo gooing kam kaming meek meed tel sed spiik nau lav miss mis tenks thenks thyaank thaank pliij sorii " +
    "gud naais gret phaain").split(" "),
);

function englishWordsIn(te: string): number {
  return words(te).filter((t) => ENGLISH_SMALL.has(roughRoman(t).replace(/[^a-z]/g, ""))).length;
}

/** English letters as they sound, so that "Amamma", "Amma ma" and "Ammamma", or "Thatayya" and "Tata ya", read alike. */
const sounded = (latin: string) =>
  latin.toLowerCase().replace(/(garu|gaaru)$/, "").replace(/[^a-z]/g, "").replace(/([kgcjtdpb])h/g, "$1").replace(/w/g, "v").replace(/(.)\1+/g, "$1");

/**
 * Speech recognition spells the family's word for the elder in many ways in an English sentence: "Amamma", "Amma ma",
 * "Mamma", "Nana ma", "Tata ya", even "Hi, I am Mamma" for "Hi Ammamma" (dev set, 27 Dec). Spelt so, /say did not know it
 * for her name and wrote another word ("Ammaayammaa", seen by the lead). One, two or three words in a row that sound like
 * the family's word become that word, once, wherever they are, whether she is spoken to or about.
 */
export function elderNamed(text: string, elder: Elder): string {
  const name = sounded(elder.roman);
  if (name.length < 3) return text;
  const tokens = text.split(/(\s+)/);
  const score = (i: number, span: number) => {
    const joined = tokens.slice(i, i + span * 2 - 1).join("");
    const core = joined.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
    if (!core || /[^A-Za-z\s'-]/.test(core)) return 0;
    const alike = similar(sounded(core), name);
    // A lone word must be at least as long as "Mamma"; two or three words must sound like it nearly exactly.
    if (span === 1) return letters(core).length >= 5 && alike >= 0.8 ? alike : 0;
    return alike >= (span === 2 ? 0.85 : 0.8) ? alike : 0;
  };
  for (let i = 0; i < tokens.length; i += 2) {
    // The closest of one, two or three words from here, the shorter when as close: "I am Mamma" is one name, but in
    // "Thathayya I said" the name is one word.
    const spans = [1, 2, 3].filter((n) => i + n * 2 - 1 <= tokens.length).map((n) => ({ n, alike: score(i, n) })).filter((x) => x.alike > 0);
    const best = spans.sort((a, b) => b.alike - a.alike || a.n - b.n)[0];
    if (!best) continue;
    const joined = tokens.slice(i, i + best.n * 2 - 1).join("");
    const lead = /^[^A-Za-z]*/.exec(joined)![0];
    const tail = /[^A-Za-z]*$/.exec(joined)![0];
    tokens.splice(i, best.n * 2 - 1, `${lead}${elder.roman}${tail}`);
  }
  // "Hi, Ammamma." is said to her, as "Hi Ammamma," is.
  return tokens.join("").replace(new RegExp(`^(hi|hello|hey)\\s*,\\s*(${elder.roman})\\s*[.!]\\s*(\\S?)`, "i"), (_, hi: string, name: string, next: string) => `${hi} ${name}, ${next.toLowerCase()}`);
}

const enough = (text: string) => letters(text).length >= 2;

/**
 * Two hearings of the same clip at once, so neither waits for the other. The elder: Telugu, and Saaras's own guess of
 * the language, which only counts for clean English with no Telugu grammar ("Telugu full of English words is Telugu").
 * The young one: Saaras's guess, and its English translation, which carries any mix of the two.
 */
export async function hear(transcribe: Transcribe, audio: Uint8Array, durationMs: number, from: TalkSide, elder: Elder): Promise<Hearing> {
  const mime = "audio/wav";
  const guessing = transcribe(audio, mime, durationMs, { language: "unknown" });
  if (from === "elder") {
    const [te, guess] = await Promise.all([transcribe(audio, mime, durationMs, { language: "te-IN" }), guessing.catch(unlessStopping(null))]);
    const english = guess && guess.language === "en-IN" && (guess.languageProbability ?? 0) >= ENGLISH_SURE && !hasTelugu(guess.text)
      && !hasStrayScript(guess.text, "latin") && !teluguInWords(te.text) && words(guess.text).length >= 2;
    if (english) return { lang: "en", en: guess.text.trim() };
    return hasTelugu(te.text) && enough(te.text) ? { lang: "te", te: te.text.trim() } : { lang: "none" };
  }
  const [guess, translated] = await Promise.all([guessing, transcribe(audio, mime, durationMs, { mode: "translate", language: "unknown" }).catch(unlessStopping(null))]);
  const g = guess.text.trim();
  const en = translated?.text.trim() ?? "";
  if (hasTelugu(g)) {
    // Their own Telugu: Telugu grammar, and not English said in Telugu letters.
    if (teluguInWords(g) && !englishInWords(g) && englishWordsIn(g) < 2 && enough(en)) return { lang: "own", te: g, en };
    return enough(en) ? { lang: "mix", text: elderNamed(en, elder) } : { lang: "none" };
  }
  if (enough(g) && !hasStrayScript(g, "latin")) return { lang: "mix", text: elderNamed(g, elder) };
  return enough(en) ? { lang: "mix", text: elderNamed(en, elder) } : { lang: "none" };
}
