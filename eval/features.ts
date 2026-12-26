/** Estimate by default. See eval/README.md for live runs, resume and offline scoring. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { actorSpent, assertAllowance } from "../scripts/budget";
import { config } from "../src/lib/server/config";
import { AppError } from "../src/lib/server/errors";
import { sleep, writeFileAtomic } from "../src/lib/server/lock";
import { chatCost, PRICE, prismCost } from "../src/lib/server/sarvam/pricing";
import { fingerprint, jobs, remaining, Saved, type Job } from "./features/cases";
import { limitCalls, LimitedLedger, perform } from "./features/live";
import { report } from "./features/report";

const allowance = 40;

// Planning estimate, including room for retries. LimitedLedger enforces the hard cap per reservation.
function estimate(j: Job) {
  const chat = chatCost(4000, 600), check = prismCost(4000);
  switch (j.task) {
    case "page": return 2 * PRICE.documentPerPage + 3 * chatCost(8000, 4000) + 6 * check;
    case "say": return 4 * chat + 5 * check + 60 * PRICE.translatePerThousandChars / 1000;
    case "story": return 3 * chat + 2 * check + 80 * PRICE.translatePerThousandChars / 1000;
    case "check": return chat + 2 * check;
  }
}

const { values: args } = parseArgs({ options: {
  yes: { type: "boolean" }, final: { type: "boolean" }, from: { type: "string" }, resume: { type: "string" },
} });
if (args.from && (args.yes || args.resume)) throw new Error("--from is offline only");
process.env.STORE = "local";
process.env.SPEND_ACTOR ||= "features";
const split = args.final ? "unseen" : "dev";
const list = jobs(split);
const file = args.from ?? args.resume;
const run: Saved = file ? Saved.parse(JSON.parse(readFileSync(file, "utf8"))) : {
  format: "tiffin-features-1", split, fingerprint: fingerprint(list), startedAt: new Date().toISOString(), results: {}, credits: 0,
};
if (run.split !== split) throw new Error("Split mismatch. Unseen data requires --final.");
const todo = remaining(run, list);
const dir = file ? path.dirname(file) : path.join("eval/results", "features-" + run.startedAt.replace(/[:.]/g, "-"));
const raw = path.join(dir, "raw.json");
const save = () => writeFileAtomic(raw, JSON.stringify(run, null, 2) + "\n");

async function live() {
  const cost = todo.reduce((sum, j) => sum + estimate(j), 0);
  console.log(`${split}: ${todo.length}/${list.length} jobs left. Estimated ${cost.toFixed(3)} credits. Hard allowance ${allowance}.`);
  if (!args.yes || !todo.length) return;
  if (file && path.resolve(file) !== path.resolve(raw)) throw new Error("Resume from raw.json");
  if (!config().sarvamKey || config().killSwitch) throw new Error("Live calls unavailable");
  const spent = await assertAllowance(allowance, cost);
  process.env.SPEND_ACTOR += ":features-" + run.startedAt;
  if (args.resume) await sleep(60_100); // Previous process may have just used its full minute.
  const book = new LimitedLedger(allowance - spent);
  const stop = limitCalls(book);
  console.log("Saving to " + raw);
  try {
    for (const j of todo) {
      // Even an interruption between billing and saving must not silently buy another attempt.
      run.results[j.id] = { task: "error", error: "interrupted, outcome unknown" };
      await save();
      try {
        run.results[j.id] = await perform(j);
      } catch (e) {
        const error = e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown";
        run.results[j.id] = { task: "error", error };
        if (error === "budget" || error === "paused") book.stopped = true;
      }
      run.credits = await actorSpent();
      await save();
      console.log(j.id, run.results[j.id]!.task, run.credits.toFixed(4));
      if (book.stopped) break;
    }
  } finally {
    stop();
  }
}

if (!args.from) await live();
if (args.from || args.yes) {
  const output = report(run, list);
  await writeFileAtomic(path.join(dir, "report.md"), output.markdown);
  await writeFileAtomic(path.join(dir, "sheet.md"), output.sheet);
  console.log("Wrote report and unscored sheet in " + dir);
}
