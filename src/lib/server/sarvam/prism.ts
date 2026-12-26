import { z } from "zod";
import { AppError } from "../errors";
import { Pacer } from "./chat-pace";
import { paidCall } from "./client";
import { prismCost, tokenUpperBound } from "./pricing";

export type PrismQuestion =
  | { type: "noul"; instructions: string; criteria?: { true: string; false: string } }
  | { type: "choice"; instructions?: string; criteria: Record<string, string> };

const Answer = z.union([
  z.object({ type: z.literal("noul"), noul: z.number() }),
  z.object({ type: z.literal("choice"), choice: z.string(), probabilities: z.record(z.string(), z.number()) }),
  z.object({ type: z.literal("score"), score: z.number() }),
]);
const PrismResponse = z.object({ answers: z.record(z.string(), Answer), usage: z.object({ input_tokens: z.number() }) });

export type PrismAnswers = z.infer<typeof PrismResponse>["answers"];

/**
 * Prism answered, but not every question, or not in the shape asked. Thrown after the call is settled, so it is
 * billed normally. Callers treat it like any failed check: "not sure", never "fine".
 */
export class IncompleteAnswers extends AppError {
  constructor() {
    super("upstream", "The checks did not all come back. Please try again.");
    this.name = "IncompleteAnswers";
  }
}

const isProbability = (p: unknown) => typeof p === "number" && p >= 0 && p <= 1;

/** Every question has its answer, of the type asked, with a probability between 0 and 1 for each option. */
export function complete(answers: PrismAnswers, questions: Record<string, PrismQuestion>): boolean {
  return Object.entries(questions).every(([id, q]) => {
    const a = answers[id];
    if (q.type === "noul") return a?.type === "noul" && isProbability(a.noul);
    return a?.type === "choice" && Object.keys(q.criteria).every((option) => isProbability(a.probabilities[option]));
  });
}

/**
 * Every Prism call on this instance. Prism's limit is not known, so there is no cap per minute; after a 429 the calls
 * wait together and then start a little apart, live ones first, instead of each knocking again on its own.
 */
export const prismPace = new Pacer({ backgroundPerMinute: Number.POSITIVE_INFINITY, gapMs: 500, carefulMs: 5000 });

/** Sarvam Prism decisions: typed questions about one state, answered with probabilities. */
export async function decide(state: string | Record<string, unknown>, questions: Record<string, PrismQuestion>): Promise<PrismAnswers> {
  const stateText = typeof state === "string" ? state : JSON.stringify(state);
  const bound = tokenUpperBound(stateText) + tokenUpperBound(JSON.stringify(questions)) + 32 * Object.keys(questions).length;
  const body = JSON.stringify({ model: "sarvam-prism", state, questions });
  const response = await paidCall({
    kind: "prism",
    worstCase: prismCost(bound),
    path: "/v2/systemone",
    contentType: "application/json",
    timeoutMs: 15_000,
    pace: prismPace,
    body: () => body,
    parse: (json) => PrismResponse.parse(json),
    cost: (r) => prismCost(r.usage.input_tokens),
  });
  if (!complete(response.answers, questions)) throw new IncompleteAnswers();
  return response.answers;
}

/** Probability of yes, or of one option of a choice. `decide` has made sure every answer asked for is there. */
export function probability(answers: PrismAnswers, id: string, option?: string): number {
  const a = answers[id];
  if (!a) return 0;
  if (a.type === "noul") return a.noul;
  if (a.type === "choice") return option ? (a.probabilities[option] ?? 0) : 0;
  return 0;
}
