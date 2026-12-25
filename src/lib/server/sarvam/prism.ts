import { z } from "zod";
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
    body: () => body,
    parse: (json) => PrismResponse.parse(json),
    cost: (r) => prismCost(r.usage.input_tokens),
  });
  return response.answers;
}

/** Probability of yes, or of one option of a choice. Missing answers count as 0. */
export function probability(answers: PrismAnswers, id: string, option?: string): number {
  const a = answers[id];
  if (!a) return 0;
  if (a.type === "noul") return a.noul;
  if (a.type === "choice") return option ? (a.probabilities[option] ?? 0) : 0;
  return 0;
}
