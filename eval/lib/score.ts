import { ERROR_KINDS, type Dataset, type Item, type PlantedKind, type RawRun } from "./data";
import { scoreQuestion, type QuestionScore } from "./questions";
import { cer, normalise, wer } from "./text";

/**
 * Speech recognition counts as wrong when a number is lost or a word she said cannot be found in the transcript.
 * Raw character error rate is reported too, but it also counts "15" for పదిహేను, which loses nothing.
 */

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Nearest-rank 90th percentile. */
export function p90(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)]!;
}

export function sumCost(costs: Array<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of costs) for (const [k, v] of Object.entries(c)) out[k] = (out[k] ?? 0) + v;
  return out;
}

export function total(cost: Record<string, number>): number {
  return Object.values(cost).reduce((a, b) => a + b, 0);
}

/** A number word is kept if it, or its value in digits, appears in what was heard. */
export function numbersKept(item: Item, heard: string): { kept: number; lost: string[] } {
  const h = normalise(heard);
  const digits = new Set(h.match(/\d+/g) ?? []);
  const lost = item.numbers.filter((n) => !h.includes(normalise(n.te)) && !digits.has(String(n.value))).map((n) => n.te);
  return { kept: item.numbers.length - lost.length, lost };
}

/**
 * Words she said, other than number words, that are missing from the transcript. A word counts as heard if its first
 * letters appear anywhere in the transcript with spaces removed, so joined words (పాలిచ్చింది) and changed endings pass.
 */
export function wordsMissed(item: Item, heard: string): string[] {
  let said = normalise(item.te);
  for (const n of item.numbers) said = said.replace(normalise(n.te), " ");
  const h = normalise(heard).replace(/ /g, "");
  return said.split(" ").filter(Boolean).filter((w) => {
    const chars = [...w];
    const stem = chars.slice(0, Math.max(Math.min(3, chars.length), Math.ceil(chars.length * 0.6))).join("");
    return !h.includes(stem);
  });
}

/** Facts in the English: each is kept if any of its acceptable words appears. */
export function factsKept(item: Item, en: string): { kept: number; lost: string[] } {
  const text = ` ${en.toLowerCase().replace(/[^a-z0-9' -]/g, " ").replace(/\s+/g, " ")} `;
  const lost = item.facts.filter((alts) => !alts.some((a) => text.includes(a.toLowerCase()))).map((alts) => alts[0]!);
  return { kept: item.facts.length - lost.length, lost };
}

export interface UtteranceScore {
  id: string;
  split: Item["split"];
  reference: { te: string; en: string };
  error: string | null;
  heardTe: string;
  heardEn: string | null;
  asr: { cer: number; wer: number; exact: boolean; numbers: number; numbersKept: number; numbersLost: string[]; wordsMissed: string[]; wrong: boolean };
  translation: { facts: number; factsKept: number; factsLost: string[]; allKept: boolean };
  support: { status: "ok" | "listen" | "none"; reasons: string[] };
  question: QuestionScore & { te: string | null; en: string | null };
  candidates: { total: number; failures: Record<string, number> };
  timings: { speech: number; language: number; checks: number; total: number } | null;
  cost: number;
}

export interface PlantedScore {
  id: string;
  split: Item["split"];
  kind: PlantedKind;
  te: string;
  en: string;
  flagged: boolean | null;
  reasons: string[];
  error: string | null;
  ms: number;
  cost: number;
}

export interface Scores {
  utterances: UtteranceScore[];
  planted: PlantedScore[];
  costs: { listen: Record<string, number>; support: Record<string, number>; audio: number };
}

export function score(run: RawRun, data: Dataset): Scores {
  const byId = new Map(data.items.map((i) => [i.id, i]));
  const utterances = run.listen.map((rec): UtteranceScore => {
    const item = byId.get(rec.id);
    if (!item) throw new Error(`unknown item ${rec.id}`);
    const r = rec.response;
    const heardTe = r?.heardTe ?? "";
    const heardEn = r?.heardEn ?? null;
    const nums = numbersKept(item, heardTe);
    const c = cer(item.te, heardTe);
    const missedWords = wordsMissed(item, heardTe);
    const facts = factsKept(item, heardEn ?? "");
    const failures: Record<string, number> = {};
    for (const cand of rec.candidates) for (const f of cand.failures) failures[f] = (failures[f] ?? 0) + 1;
    return {
      id: item.id,
      split: item.split,
      reference: { te: item.te, en: item.en },
      error: rec.error,
      heardTe,
      heardEn,
      asr: {
        cer: c, wer: wer(item.te, heardTe), exact: normalise(item.te) === normalise(heardTe),
        numbers: item.numbers.length, numbersKept: nums.kept, numbersLost: nums.lost, wordsMissed: missedWords,
        wrong: !r || nums.lost.length > 0 || missedWords.length > 0,
      },
      translation: { facts: item.facts.length, factsKept: facts.kept, factsLost: facts.lost, allKept: facts.lost.length === 0 },
      support: r ? { status: r.support.status, reasons: r.support.reasons } : { status: "none", reasons: [] },
      question: { ...scoreQuestion(r?.question ?? null, item.te), te: r?.question?.te ?? null, en: r?.question?.en ?? null },
      candidates: { total: rec.candidates.length, failures },
      timings: r?.timingsMs ?? null,
      cost: total(rec.cost),
    };
  });
  const planted = run.support.map((rec): PlantedScore => {
    const item = byId.get(rec.id);
    if (!item) throw new Error(`unknown item ${rec.id}`);
    return {
      id: rec.id, split: item.split, kind: rec.kind, te: item.te, en: rec.en,
      flagged: rec.support ? rec.support.status === "listen" : null,
      reasons: rec.support?.reasons ?? [], error: rec.error, ms: rec.ms, cost: total(rec.cost),
    };
  });
  return {
    utterances,
    planted,
    costs: { listen: sumCost(run.listen.map((l) => l.cost)), support: sumCost(run.support.map((s) => s.cost)), audio: run.audioCost },
  };
}

export interface Confusion {
  caught: number;
  missed: number;
  errors: number;
  falseAlarms: number;
  correct: number;
  failedCalls: number;
}

/** Planted errors should be flagged; paraphrases should not. Calls that failed are counted apart, not as passes. */
export function plantedConfusion(planted: PlantedScore[]): Confusion & { byKind: Record<PlantedKind, { flagged: number; n: number }> } {
  const byKind = Object.fromEntries(["paraphrase", ...ERROR_KINDS].map((k) => [k, { flagged: 0, n: 0 }])) as Record<PlantedKind, { flagged: number; n: number }>;
  const out = { caught: 0, missed: 0, errors: 0, falseAlarms: 0, correct: 0, failedCalls: 0 };
  for (const p of planted) {
    if (p.flagged === null) {
      out.failedCalls++;
      continue;
    }
    byKind[p.kind].n++;
    if (p.flagged) byKind[p.kind].flagged++;
    if (p.kind === "paraphrase") {
      out.correct++;
      if (p.flagged) out.falseAlarms++;
    } else {
      out.errors++;
      if (p.flagged) out.caught++;
      else out.missed++;
    }
  }
  return { ...out, byKind };
}

/** For a stage of the pipeline: items it got wrong, and whether the support check sent the listener to her voice for them. */
export function stageConfusion(utterances: UtteranceScore[], wrong: (u: UtteranceScore) => boolean, fine: (u: UtteranceScore) => boolean): Confusion {
  const out = { caught: 0, missed: 0, errors: 0, falseAlarms: 0, correct: 0, failedCalls: 0 };
  for (const u of utterances) {
    if (u.support.status === "none") {
      out.failedCalls++;
      continue;
    }
    const flagged = u.support.status === "listen";
    if (wrong(u)) {
      out.errors++;
      if (flagged) out.caught++;
      else out.missed++;
    } else if (fine(u)) {
      out.correct++;
      if (flagged) out.falseAlarms++;
    }
  }
  return out;
}
