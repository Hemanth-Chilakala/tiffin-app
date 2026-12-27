/**
 * Runs carry on the spoken turns, one after another so the times are honest, and prints every output in full.
 *   STORE=local SPEND_ACTOR=eval node --env-file=.env scripts/run-ts.mjs eval/talk/run.ts dev [elder|young|<id>...]
 * Outputs go to .data/eval-talk/ (git-ignored): the spoken clips, and the results as JSON for the report.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { AMMAMMA } from "../../src/lib/server/call";
import { makeCarry, type CarryTrace } from "../../src/lib/server/talk/carry";
import { durationMs, readPcm } from "../../src/lib/server/talk/carry-wav";
import { CLIPS, ELDER_SAMPLE, YOUNG_SAMPLE } from "./make-clips";
import { DEV, UNSEEN, type TalkCase } from "./turns";

const [set = "dev", ...filters] = process.argv.slice(2);
const cases = (set === "unseen" ? UNSEEN : DEV).filter((c) => !filters.length || filters.some((f) => f === c.from || f === c.id));
const OUT = ".data/eval-talk/out";
mkdirSync(OUT, { recursive: true });
const carry = makeCarry();
const samples = { elder: new Uint8Array(readFileSync(ELDER_SAMPLE)), young: new Uint8Array(readFileSync(YOUNG_SAMPLE)) };

const rows: unknown[] = [];
const totals: number[] = [];
for (const c of cases) rows.push(await one(c));
writeFileSync(`.data/eval-talk/results-${set}-${filters.join("_") || "all"}.json`, JSON.stringify(rows, null, 1));
totals.sort((a, b) => a - b);
console.log(`\n${cases.length} turns; total ms median ${totals[Math.floor(totals.length / 2)]}, worst ${totals.at(-1)}`);

async function one(c: TalkCase) {
  const bytes = new Uint8Array(readFileSync(`${CLIPS}/${c.id}.wav`));
  const trace: CarryTrace = { timings: {} };
  const started = performance.now();
  const r = await carry({ from: c.from, audio: { bytes, durationMs: durationMs(readPcm(bytes)!) }, voice: samples[c.from], elder: AMMAMMA, recent: [], asked: [] }, trace);
  const ms = Math.round(performance.now() - started);
  totals.push(ms);
  const question = r.kind === "ready" ? await r.question : null;
  const questionMs = Math.round(performance.now() - started);
  if (r.kind === "ready" && !r.own) writeFileSync(`${OUT}/${c.id}.wav`, r.spoken.bytes);
  const row = {
    id: c.id, from: c.from, meaning: c.meaning, kind: r.kind, reason: r.kind === "again" ? r.reason : null, own: r.kind === "ready" ? r.own : null,
    expectOwn: !!c.own, hearing: trace.hearing, heard: r.heard?.text ?? null, said: r.kind === "ready" ? r.said?.text ?? null : null,
    roman: r.kind === "ready" ? r.said?.roman ?? r.heard.roman : null, backEn: r.kind === "ready" ? r.backEn : null,
    spokenMs: r.kind === "ready" ? r.spoken.durationMs : null, ms, timings: trace.timings, meanings: trace.meanings, support: trace.support, voice: trace.voice,
    question, questionMs,
  };
  console.log(`\n${c.id} ${c.from} ${r.kind}${r.kind === "again" ? `:${r.reason}` : ""}${row.own ? " OWN" : ""} ${ms}ms ${JSON.stringify(trace.timings)}`);
  console.log(`  meant : ${c.meaning}`);
  console.log(`  hearing: ${JSON.stringify(trace.hearing)}`);
  console.log(`  said  : ${row.said}${row.roman ? `  [${row.roman}]` : ""}`);
  if (row.backEn) console.log(`  back  : ${row.backEn}`);
  if (trace.support) console.log(`  check : ${JSON.stringify(trace.support)}`);
  if (trace.meanings) console.log(`  tried : ${JSON.stringify(trace.meanings)}`);
  for (const v of trace.voice ?? []) console.log(`  voice : ${v.ms}ms [${v.failures.join(",")}] heard "${v.heard}"`);
  if (question) console.log(`  ask   : ${question.te} [${question.roman}] ${question.en} (${questionMs}ms)`);
  return row;
}
