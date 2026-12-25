/**
 * Tiffin evaluation. Prints its cost estimate and stops unless --yes is given.
 *
 *   node --env-file=.env scripts/run-ts.mjs eval/run.ts                 estimate only (dev items)
 *   node --env-file=.env scripts/run-ts.mjs eval/run.ts --yes           run the dev items
 *   node --env-file=.env scripts/run-ts.mjs eval/run.ts --final --yes   also the unseen items (once, at the end)
 *   ... --sound phone|noisy                                             the same audio as a phone call on speaker
 *   node --env-file=.env scripts/run-ts.mjs eval/run.ts --from eval/fixtures/saved-run.json   score saved responses, spends nothing
 *
 * Spending goes through the local ledger under SPEND_ACTOR ("eval" unless set). Writes to eval/results/<time>/.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkMeaning } from "../src/lib/server/checks/meaning";
import { listen, type ListenTrace } from "../src/lib/server/listen";
import { LocalLedger } from "../src/lib/server/sarvam/ledger-local";
import { charCost, chatCost, PRICE, prismCost, sttCost, tokenUpperBound } from "../src/lib/server/sarvam/pricing";
import { assertAllowance } from "../scripts/budget";
import { synthesise, VOICES } from "../scripts/voice";
import { readWav, writeWav, msOf } from "../scripts/wav";
import { loadDataset, RawRun, type Dataset, type Item, type ListenRecord, type SupportRecord } from "./lib/data";
import { markdownReport, reviewSheet } from "./lib/report";
import { score } from "./lib/score";
import { SOUNDS, throughPhone, type Sound } from "./lib/sound";

const ALLOWANCE = 80;
const AUDIO_DIR = ".data/eval-audio";
const SAMPLE_RATE = 16000;
const MODELS = {
  speech: "saaras:v4",
  language: "sarvam-105b-conversations",
  checks: "sarvam-prism",
  "test voice": `bulbul:v4-flash ${VOICES.ammamma.speaker}`,
};

/**
 * Worst-case allowances for the estimate, larger than anything seen so far: the listen prompt is about 2.5 kB,
 * a reply at most 500 tokens, each Prism request a few kB, and transliteration at most twice per utterance.
 */
const LISTEN_PROMPT_BYTES = 4000;
const LISTEN_OUTPUT_TOKENS = 500;
const PRISM_BYTES_PER_CALL = 6000;
const ROMAN_CHARS = 120;

function audioPath(item: Item): string {
  const key = createHash("sha256").update(`${item.te}|${JSON.stringify(VOICES.ammamma)}|${SAMPLE_RATE}`).digest("hex").slice(0, 10);
  return path.join(AUDIO_DIR, `${item.id}-${key}.wav`);
}

function estimate(items: Item[]): { audio: number; listen: number; support: number } {
  const audio = items.filter((i) => !existsSync(audioPath(i))).reduce((a, i) => a + charCost(i.te, PRICE.ttsFlashPerThousandChars), 0);
  let listenCost = 0;
  let support = 0;
  for (const item of items) {
    const seconds = Math.max(5, [...item.te].length / 5);
    listenCost += sttCost(seconds) + chatCost(LISTEN_PROMPT_BYTES + tokenUpperBound(item.te), LISTEN_OUTPUT_TOKENS) +
      2 * prismCost(PRISM_BYTES_PER_CALL) + 2 * charCost("x".repeat(ROMAN_CHARS), PRICE.transliteratePerThousandChars);
    support += item.planted.length * prismCost(PRISM_BYTES_PER_CALL);
  }
  return { audio, listen: listenCost, support };
}

/** Credits by kind for the ledger entries one call added. Only this run's own entries count, so other runs can share the ledger. */
async function costSince(ledger: LocalLedger, seen: Set<string>): Promise<Record<string, number>> {
  const cost: Record<string, number> = {};
  for (const e of await ledger.entries()) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    if (e.actor !== process.env.SPEND_ACTOR) continue;
    if (e.status !== "released") cost[e.kind] = (cost[e.kind] ?? 0) + e.amount;
  }
  return cost;
}

function message(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 200) : "unknown error";
}

async function runLive(data: Dataset, items: Item[], includesUnseen: boolean, sound: Sound): Promise<RawRun> {
  process.env.SPEND_ACTOR = `${process.env.SPEND_ACTOR}:${sound}-${Date.now()}`;
  const ledger = new LocalLedger();
  const seen = new Set((await ledger.entries()).map((e) => e.id));
  mkdirSync(AUDIO_DIR, { recursive: true });

  let audioCost = 0;
  for (const item of items) {
    if (existsSync(audioPath(item))) continue;
    const pcm = await synthesise(item.te, VOICES.ammamma, SAMPLE_RATE);
    writeFileSync(audioPath(item), writeWav(pcm));
    const c = await costSince(ledger, seen);
    audioCost += Object.values(c).reduce((a, b) => a + b, 0);
    console.log(`audio ${item.id}`);
  }

  const listenRecords: ListenRecord[] = [];
  for (const item of items) {
    let file = audioPath(item);
    if (sound !== "clean") {
      const heard = file.replace(/\.wav$/, `-${sound}.wav`);
      if (!existsSync(heard)) throughPhone(file, heard, sound);
      file = heard;
    }
    const bytes = new Uint8Array(readFileSync(file));
    const pcm = readWav(bytes);
    const audioMs = msOf(pcm.sampleRate, pcm.samples.length);
    const trace: ListenTrace = { verdicts: [] };
    let response: ListenRecord["response"] = null;
    let error: string | null = null;
    try {
      response = await listen({ audio: bytes, mime: "audio/wav", durationMs: audioMs, elder: data.elder, recent: [] }, trace);
    } catch (err) {
      error = message(err);
    }
    listenRecords.push({
      id: item.id, audioMs, response, error,
      candidates: trace.verdicts.map((v) => ({ te: v.candidate.te, en: v.candidate.en, detail: v.candidate.detail, failures: v.failures })),
      cost: await costSince(ledger, seen),
    });
    console.log(`listen ${item.id}: ${error ?? `${response!.support.status}, ${response!.timingsMs.total} ms`}`);
  }

  const supportRecords: SupportRecord[] = [];
  // The planted translations are text only, so the sound of the call cannot change them.
  for (const item of sound === "clean" ? items : []) {
    for (const [index, planted] of item.planted.entries()) {
      const start = performance.now();
      let support: SupportRecord["support"] = null;
      let error: string | null = null;
      try {
        support = await checkMeaning(item.te, planted.en, [data.elder.roman]);
      } catch (err) {
        error = message(err);
      }
      supportRecords.push({
        id: item.id, index, kind: planted.kind, en: planted.en, support, error,
        ms: Math.round(performance.now() - start), cost: await costSince(ledger, seen),
      });
    }
    console.log(`support ${item.id}`);
  }

  return {
    format: "tiffin-eval-raw-1", source: "live", synthetic: true, startedAt: new Date().toISOString(), includesUnseen,
    sound: SOUNDS[sound].label, models: MODELS, audioCost, listen: listenRecords, support: supportRecords,
  };
}

function write(run: RawRun, data: Dataset, dir: string) {
  mkdirSync(dir, { recursive: true });
  const scores = score(run, data);
  writeFileSync(path.join(dir, "raw.json"), JSON.stringify(run, null, 2) + "\n");
  writeFileSync(path.join(dir, "report.md"), markdownReport(run, data, scores));
  writeFileSync(path.join(dir, "sheet.html"), reviewSheet(run, scores));
  console.log(`Wrote ${dir}/report.md, sheet.html and raw.json`);
}

async function main() {
  // Scripts always spend through the shared local ledger, labelled with who ran them.
  process.env.STORE = "local";
  process.env.SPEND_ACTOR ||= "eval";
  const args = process.argv.slice(2);
  const data = loadDataset();
  const from = args.includes("--from") ? args[args.indexOf("--from") + 1] : undefined;
  if (from) {
    const run = RawRun.parse(JSON.parse(readFileSync(from, "utf8")));
    write(run, data, path.join("eval/results", run.source === "fixture" ? "fixture" : run.startedAt.replace(/[:.]/g, "-")));
    return;
  }
  const includesUnseen = args.includes("--final");
  const sound = (args.includes("--sound") ? args[args.indexOf("--sound") + 1] : "clean") as Sound;
  if (!(sound in SOUNDS)) throw new Error(`--sound must be one of ${Object.keys(SOUNDS).join(", ")}`);
  const items = data.items.filter((i) => includesUnseen || i.split === "dev");
  const e = estimate(items);
  const worst = e.audio + e.listen + e.support;
  console.log(`${items.length} utterances (${includesUnseen ? "dev and unseen" : "dev only"}), ${items.reduce((a, i) => a + i.planted.length, 0)} planted translations.`);
  console.log(`Cost estimate, worst case: test audio ${e.audio.toFixed(3)} + pipeline ${e.listen.toFixed(3)} + planted checks ${e.support.toFixed(3)} = ${worst.toFixed(3)} credits.`);
  await assertAllowance(ALLOWANCE, worst);
  if (!args.includes("--yes")) {
    console.log("Estimate only. Add --yes to run.");
    return;
  }
  const run = await runLive(data, items, includesUnseen, sound);
  write(run, data, path.join("eval/results", run.startedAt.replace(/[:.]/g, "-")));
}

await main();
