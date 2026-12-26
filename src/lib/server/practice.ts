import type { Phrase, PracticeResponse } from "../contracts";
import { decide, IncompleteAnswers, probability, transcribeClip } from "./sarvam";
import { teluguNumbers } from "./text/numbers";
import { hasTelugu, letters, similar, words } from "./text/telugu";

/** Question words. Saying a different one asks a different question, however close the rest sounds. */
const QUESTION_WORDS = [
  "ఎక్కడ", "ఎప్పుడు", "ఎవరు", "ఎవరి", "ఎవర", "ఏమి", "ఏం", "ఏమ", "ఎందుకు", "ఎలా", "ఎంత", "ఎన్ని", "ఏది", "ఏ", "ఎన్నో", "ఎటు",
];

function questionWords(te: string): string[] {
  const found = new Set<string>();
  for (const w of words(te)) {
    // Longest first, so ఎక్కడికి counts as ఎక్కడ and not as ఏ.
    const hit = [...QUESTION_WORDS].sort((a, b) => b.length - a.length).find((q) => w.startsWith(q));
    if (hit) found.add(normaliseQuestionWord(hit));
  }
  return [...found].sort();
}

function normaliseQuestionWord(q: string): string {
  if (q === "ఏం" || q === "ఏమ") return "ఏమి";
  if (q === "ఎవర" || q === "ఎవరి") return "ఎవరు";
  return q;
}

export type PracticeDecision = "match" | "try_again" | "not_heard" | "ask_prism";

/** The decisions code can make alone. Anything in between goes to Prism. */
export function codeVerdict(heardTe: string, target: Phrase): PracticeDecision {
  if (!hasTelugu(heardTe) || letters(heardTe).length < 3) return "not_heard";
  const a = questionWords(heardTe);
  const b = questionWords(target.te);
  if (a.length > 0 && b.length > 0 && a.join() !== b.join()) return "try_again";
  if (teluguNumbers(heardTe).sort().join() !== teluguNumbers(target.te).sort().join()) return "try_again";
  if (similar(letters(heardTe.replace(/[,]/g, "")), letters(target.te)) >= 0.92) return "match";
  return "ask_prism";
}

export async function comparePractice(heardTe: string, target: Phrase): Promise<PracticeResponse["verdict"]> {
  const quick = codeVerdict(heardTe, target);
  if (quick !== "ask_prism") return quick;
  const answers = await decide(
    `TARGET QUESTION (Telugu): ${target.te}\nTARGET QUESTION (English): ${target.en}\nWHAT THE LEARNER SAID (speech recognition, Telugu): ${heardTe}`,
    {
      same: {
        type: "choice",
        instructions:
          "A learner with an accent practised saying the TARGET QUESTION. Speech recognition may have changed endings or small words. Which describes WHAT THE LEARNER SAID?",
        criteria: {
          same: "Asks the same thing as the target question, even with small changes in words, word order, endings or pronunciation",
          different: "Asks something different from the target question, or changes who, what, when, where, why or how many",
          not_speech: "Noise, a fragment, or not a question at all",
        },
      },
    },
  ).catch((err: unknown) => {
    if (err instanceof IncompleteAnswers) return null;
    throw err;
  });
  if (!answers) return "try_again";
  if (probability(answers, "same", "same") >= 0.6) return "match";
  if (probability(answers, "same", "not_speech") >= 0.6) return "not_heard";
  return "try_again";
}

export interface PracticeInput {
  audio: Uint8Array;
  mime: string;
  durationMs: number | null;
  target: Phrase;
}

export async function practice(input: PracticeInput): Promise<PracticeResponse> {
  const transcript = await transcribeClip(input.audio, input.mime, input.durationMs);
  return { heardTe: transcript.text, verdict: await comparePractice(transcript.text, input.target) };
}
