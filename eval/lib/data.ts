import { readFileSync } from "node:fs";
import { z } from "zod";
import { ListenResponse, Support } from "../../src/lib/contracts";

export const PlantedKind = z.enum(["paraphrase", "number", "relation", "reversed", "missing", "invented"]);
export type PlantedKind = z.infer<typeof PlantedKind>;
export const ERROR_KINDS = ["number", "relation", "reversed", "missing", "invented"] as const satisfies PlantedKind[];

export const Item = z.object({
  id: z.string(),
  split: z.enum(["dev", "unseen"]),
  te: z.string(),
  en: z.string(),
  /** Number words as written in `te`, with their value, so speech recognition can be checked for them. */
  numbers: z.array(z.object({ te: z.string(), value: z.number() })).default([]),
  /** Each fact is a list of acceptable English words; a translation keeps the fact if it contains any of them. */
  facts: z.array(z.array(z.string()).min(1)).min(1),
  planted: z.array(z.object({ kind: PlantedKind, en: z.string() })).min(1),
});
export type Item = z.infer<typeof Item>;

export const Dataset = z.object({
  about: z.string(),
  elder: z.object({ te: z.string(), roman: z.string() }),
  items: z.array(Item).min(1),
});
export type Dataset = z.infer<typeof Dataset>;

export function loadDataset(file = "eval/data/utterances.json"): Dataset {
  return Dataset.parse(JSON.parse(readFileSync(file, "utf8")));
}

/** Credits by ledger kind for one call, e.g. { stt_rest: 0.04, prism: 0.001 }. */
export const Cost = z.record(z.string(), z.number());

/** One utterance through the whole hold-to-listen pipeline. */
export const ListenRecord = z.object({
  id: z.string(),
  audioMs: z.number().nullable(),
  response: ListenResponse.nullable(),
  error: z.string().nullable(),
  /** Every candidate question with the rules it broke, from the pipeline's trace. */
  candidates: z.array(z.object({ te: z.string(), en: z.string(), detail: z.string(), failures: z.array(z.string()) })),
  cost: Cost,
});
export type ListenRecord = z.infer<typeof ListenRecord>;

/** One planted English translation through the support check alone. */
export const SupportRecord = z.object({
  id: z.string(),
  index: z.number().int(),
  kind: PlantedKind,
  en: z.string(),
  support: Support.nullable(),
  error: z.string().nullable(),
  ms: z.number(),
  cost: Cost,
});
export type SupportRecord = z.infer<typeof SupportRecord>;

export const RawRun = z.object({
  format: z.literal("tiffin-eval-raw-1"),
  /** "fixture" for hand-written responses used to build the scoring; "live" for a real run. */
  source: z.enum(["fixture", "live"]),
  synthetic: z.literal(true),
  startedAt: z.string(),
  includesUnseen: z.boolean(),
  /** What the microphone heard; see lib/sound.ts. */
  sound: z.string().default("clean"),
  models: z.record(z.string(), z.string()),
  audioCost: z.number(),
  listen: z.array(ListenRecord),
  support: z.array(SupportRecord),
});
export type RawRun = z.infer<typeof RawRun>;
