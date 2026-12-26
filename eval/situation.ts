/**
 * The situation check on hand-written elder lines (eval/data/situation.json). See eval/README.md.
 * Offline by default: scores the word patterns and prints an estimate. --yes asks Prism; --from rescores a saved run.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { assertAllowance, actorSpent } from "../scripts/budget";
import { kindly } from "../src/lib/server/checks/question";
import { fromScores, situationFromWords, situationOf, SITUATION_KEYS, type Situation, type SituationKey } from "../src/lib/server/checks/situation";
import { config } from "../src/lib/server/config";
import { sleep, writeFileAtomic } from "../src/lib/server/lock";
import { prismCost } from "../src/lib/server/sarvam/pricing";
import data from "./data/situation.json";

type Line = (typeof data.lines)[number];
type Saved = { split: string; startedAt: string; credits: number; results: Record<string, { scores?: Record<SituationKey, number>; from: string; ms: number }> };

const allowance = 2;
/** Prism is shared; at most 30 requests a minute from here. */
const GAP_MS = 2000;
const CARE: SituationKey[] = ["loss", "unwell", "otherUnwell", "money", "noCall", "doNotAsk", "eat"];

const { values: args } = parseArgs({ options: { yes: { type: "boolean" }, final: { type: "boolean" }, from: { type: "string" } } });
process.env.STORE = "local";
process.env.SPEND_ACTOR ||= "situation";
const split = args.final ? "unseen" : "dev";
const lines = data.lines.filter((l) => l.split === split);
const elder = data.elder;

/** What the labels say, as a situation, so the hand-written line it should get can be compared. */
function labelled(l: Line): Situation {
  const is = Object.fromEntries(SITUATION_KEYS.map((k) => [k, l.yes.includes(k)])) as Record<SituationKey, boolean>;
  return { is, lossInDoubt: is.loss, from: "words" };
}

function score(name: string, got: (l: Line) => Situation) {
  const rows: string[] = [];
  const wrong: string[] = [];
  for (const k of SITUATION_KEYS) {
    let tp = 0, fp = 0, fn = 0, tn = 0;
    for (const l of lines) {
      if (l.either.includes(k)) continue;
      if (k === "more" && !CARE.some((c) => l.yes.includes(c))) continue;
      const want = l.yes.includes(k);
      const s = got(l);
      const has = s.is[k];
      if (want && has) tp++; else if (has) fp++; else if (want) fn++; else tn++;
      const p = s.scores ? ` (${s.scores[k].toFixed(2)})` : "";
      if (want !== has) wrong.push(`${l.id} ${k}: expected ${want ? "yes" : "no"}${p}. ${l.en}`);
    }
    rows.push(`| ${k} | ${tp} | ${fp} | ${fn} | ${tn} |`);
  }
  // Protection: every death keeps "why" and "when" out.
  const unprotected = lines.filter((l) => l.yes.includes("loss") && !got(l).lossInDoubt);
  const overProtected = lines.filter((l) => !l.yes.includes("loss") && !l.either.includes("loss") && got(l).lossInDoubt);
  // The line a person sees: which caring question, and whether it replaces the model's.
  const care: string[] = [];
  let same = 0;
  for (const l of lines) {
    const want = kindly(l.te, elder, labelled(l));
    const had = kindly(l.te, elder, got(l));
    const show = (c: typeof want) => (c ? `"${c.question.en}"${c.first ? " first" : " if none"}` : "none");
    if (show(want) === show(had)) same++;
    else care.push(`${l.id}: expected ${show(want)}, got ${show(had)}. ${l.en}`);
  }
  return [
    `### ${name}, ${split} (${lines.length} lines)`, "",
    "| situation | yes, right | yes, wrong | missed | no, right |", "|---|---|---|---|---|", ...rows, "",
    `Caring line as labelled: ${same}/${lines.length}.`,
    `Deaths left without protection: ${unprotected.length}${unprotected.map((l) => ` ${l.id}`).join("")}. Protection on with no death: ${overProtected.length}${overProtected.map((l) => ` ${l.id}`).join("")}.`, "",
    "Wrong situations:", ...wrong.map((w) => `- ${w}`), "", "Wrong caring lines:", ...care.map((c) => `- ${c}`), "",
  ].join("\n");
}

const file = args.from;
let run: Saved | null = file ? JSON.parse(readFileSync(file, "utf8")) : null;
if (run && run.split !== split) throw new Error("Split mismatch. Unseen data requires --final.");
const estimate = lines.length * prismCost(1200);
console.log(`${split}: ${lines.length} lines. Prism estimate ${estimate.toFixed(4)} credits.`);

if (!run && args.yes) {
  if (!config().sarvamKey || config().killSwitch) throw new Error("Live calls unavailable");
  await assertAllowance(allowance, estimate);
  run = { split, startedAt: new Date().toISOString(), credits: 0, results: {} };
  const before = await actorSpent();
  for (const l of lines) {
    const t = performance.now();
    const s = await situationOf(l.te);
    run.results[l.id] = { scores: s.scores, from: s.from, ms: Math.round(performance.now() - t) };
    console.log(l.id, s.from, run.results[l.id]!.ms + " ms");
    await sleep(GAP_MS);
  }
  run.credits = (await actorSpent()) - before;
}

const out = [score("Word patterns only (when Prism fails)", (l) => situationFromWords(l.te))];
if (run) {
  const saved = run;
  const failed = lines.filter((l) => saved.results[l.id]?.from !== "prism").map((l) => l.id);
  const ms = lines.map((l) => saved.results[l.id]?.ms ?? 0).sort((a, b) => a - b);
  out.unshift(
    score("Prism", (l) => (saved.results[l.id]?.scores ? fromScores(l.te, saved.results[l.id]!.scores!) : situationFromWords(l.te))),
    `Prism failed (word patterns used): ${failed.length}${failed.map((id) => ` ${id}`).join("")}. Time per check: median ${ms[Math.floor(ms.length / 2)]} ms, slowest ${ms.at(-1)} ms. Credits: ${saved.credits.toFixed(4)}.`, "",
  );
  const dir = file ? path.dirname(file) : path.join("eval/results", "situation-" + run.startedAt.replace(/[:.]/g, "-"));
  if (!file) await writeFileAtomic(path.join(dir, "raw.json"), JSON.stringify(run, null, 1) + "\n");
  await writeFileAtomic(path.join(dir, "report.md"), `# Situation check\n\nHand-written lines, not real speech. Prism judges the Telugu alone.\n\n${out.join("\n")}`);
  console.log("Wrote " + dir);
}
console.log(out.join("\n"));
