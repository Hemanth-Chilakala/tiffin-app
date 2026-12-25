import type { Dataset, RawRun } from "./data";
import { median, p90, plantedConfusion, stageConfusion, total, type Scores, type UtteranceScore } from "./score";
import { LENGTH } from "./questions";
import { normalise } from "./text";

const frac = (k: number, n: number) => `${k}/${n}`;
const secs = (ms: number | null) => (ms === null ? "n/a" : `${(ms / 1000).toFixed(2)} s`);
const credits = (c: number) => c.toFixed(4);
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const cell = (s: string | null) => (s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

export const SYNTHETIC_BANNER =
  "**Synthetic data.** The utterances were written for this evaluation and spoken by Bulbul v4 Flash, not by a real grandmother. " +
  "A real, older voice on a phone speaker will be harder. These numbers are replaced once the real recording arrives (26 December).";

export const SAME_COMPANY =
  "**One company on every side.** Sarvam's Bulbul spoke the audio, Sarvam's Saaras transcribed it, Sarvam 105B translated it and wrote the questions, " +
  "and Sarvam Prism ran the checks. Agreement between them is not independent evidence.";

function splits(s: Scores, includesUnseen: boolean): Array<[string, UtteranceScore[], Scores["planted"]]> {
  const out: Array<[string, UtteranceScore[], Scores["planted"]]> = [
    ["dev", s.utterances.filter((u) => u.split === "dev"), s.planted.filter((p) => p.split === "dev")],
  ];
  if (includesUnseen) out.push(["unseen", s.utterances.filter((u) => u.split === "unseen"), s.planted.filter((p) => p.split === "unseen")]);
  return out;
}

export function markdownReport(run: RawRun, data: Dataset, s: Scores): string {
  const L: string[] = [];
  const unseenTotal = data.items.filter((i) => i.split === "unseen").length;
  L.push(`# Tiffin evaluation, ${run.startedAt.slice(0, 16).replace("T", " ")} UTC`, "");
  if (run.source === "fixture") L.push("> **Fixture run.** These responses were written by hand to build the scoring. They are not model output and measure nothing.", "");
  L.push(`> ${SYNTHETIC_BANNER}`, ">", `> ${SAME_COMPANY}`, "");
  L.push(
    `Items: ${s.utterances.length} utterances, ${s.planted.length} planted translations. ` +
      (run.includesUnseen
        ? `Includes the ${unseenTotal} unseen items, reported separately.`
        : `The ${unseenTotal} unseen items were not run; they are scored only in the final run.`),
    "",
    `Models: ${Object.entries(run.models).map(([k, v]) => `${k} \`${v}\``).join(", ")}.`,
    "",
  );

  // 1. Speech recognition
  L.push("## 1. Speech recognition", "");
  L.push('"Wrong" means a number was lost or a word she said is missing from the transcript (matched on its first letters, so joined words and changed endings pass). Character error rate is raw and also counts digits written for number words. "Caught" means the pipeline still sent the listener to her voice ("listen").', "");
  L.push("| Split | Exact | Median CER | Numbers kept | Wrong | Caught | Missed | Flagged though heard right | Median / p90 time |", "|---|---|---|---|---|---|---|---|---|");
  for (const [name, us] of splits(s, run.includesUnseen)) {
    const ok = us.filter((u) => u.support.status !== "none");
    const conf = stageConfusion(us, (u) => u.asr.wrong, (u) => !u.asr.wrong);
    const nums = us.reduce((a, u) => a + u.asr.numbers, 0);
    const kept = us.reduce((a, u) => a + u.asr.numbersKept, 0);
    const times = ok.map((u) => u.timings!.speech);
    L.push(`| ${name} | ${frac(us.filter((u) => u.asr.exact).length, us.length)} | ${pct(median(us.map((u) => u.asr.cer)) ?? 0)} | ${frac(kept, nums)} | ${frac(conf.errors, us.length - conf.failedCalls)} | ${frac(conf.caught, conf.errors)} | ${frac(conf.missed, conf.errors)} | ${frac(conf.falseAlarms, conf.correct)} | ${secs(median(times))} / ${secs(p90(times))} |`);
  }
  L.push("", "The support check compares the transcript with its translation. It cannot see a speech recognition error, so catching one is luck, not design.", "");
  const asrFail = s.utterances.filter((u) => u.asr.wrong);
  L.push(`Wrong transcriptions (${asrFail.length}):`, "");
  if (!asrFail.length) L.push("None.");
  for (const u of asrFail) {
    L.push(`- **${u.id}** (${u.split}) CER ${pct(u.asr.cer)}${u.asr.numbersLost.length ? `, lost number ${u.asr.numbersLost.join(", ")}` : ""}${u.asr.wordsMissed.length ? `, missed ${u.asr.wordsMissed.join(", ")}` : ""}${u.error ? `, error: ${u.error}` : ""}. Said "${u.reference.te}", heard "${u.heardTe || "(nothing)"}". Support: ${u.support.status}.`);
  }
  L.push("");

  // 2. Translation
  L.push("## 2. Translation", "");
  L.push("Translated from what was heard, so speech recognition errors carry through. A fact is kept if the English contains one of its listed words; this is a rough proxy, and the reviewer's sheet decides.", "");
  L.push("| Split | Facts kept | All facts kept | Missing a fact | Caught | Missed | Flagged though complete | Median / p90 time |", "|---|---|---|---|---|---|---|---|");
  for (const [name, us] of splits(s, run.includesUnseen)) {
    const ok = us.filter((u) => u.support.status !== "none");
    const conf = stageConfusion(us, (u) => !u.translation.allKept, (u) => u.translation.allKept && !u.asr.wrong);
    const facts = ok.reduce((a, u) => a + u.translation.facts, 0);
    const kept = ok.reduce((a, u) => a + u.translation.factsKept, 0);
    const times = ok.map((u) => u.timings!.language);
    L.push(`| ${name} | ${frac(kept, facts)} | ${frac(ok.filter((u) => u.translation.allKept).length, ok.length)} | ${frac(conf.errors, ok.length)} | ${frac(conf.caught, conf.errors)} | ${frac(conf.missed, conf.errors)} | ${frac(conf.falseAlarms, conf.correct)} | ${secs(median(times))} / ${secs(p90(times))} |`);
  }
  L.push("", "The language step also writes the candidate questions in the same request, so its time and cost cover both.", "");
  const trFail = s.utterances.filter((u) => u.support.status !== "none" && !u.translation.allKept);
  L.push(`Translations missing a listed fact (${trFail.length}):`, "");
  if (!trFail.length) L.push("None.");
  for (const u of trFail) L.push(`- **${u.id}** missing ${u.translation.factsLost.join(", ")}. Reference "${u.reference.en}", Tiffin "${u.heardEn ?? "(none)"}". Support: ${u.support.status}${u.support.reasons.length ? ` (${u.support.reasons.join(", ")})` : ""}.`);
  L.push("");

  // 3. Support check on planted translations
  L.push("## 3. Support check on planted translations", "");
  L.push("Each planted English translation is checked against the original Telugu (not the transcript). Errors should be flagged; correct paraphrases should pass.", "");
  L.push("| Split | Paraphrase flagged | Number | Relation | Reversed | Missing | Invented | Errors caught | Missed | False alarms | Failed calls | Median / p90 time | Cost per check |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const [name, , ps] of splits(s, run.includesUnseen)) {
    const c = plantedConfusion(ps);
    const k = (kind: keyof typeof c.byKind) => frac(c.byKind[kind].flagged, c.byKind[kind].n);
    const ms = ps.filter((p) => p.flagged !== null).map((p) => p.ms);
    const per = ps.length ? ps.reduce((a, p) => a + p.cost, 0) / ps.length : 0;
    L.push(`| ${name} | ${k("paraphrase")} | ${k("number")} | ${k("relation")} | ${k("reversed")} | ${k("missing")} | ${k("invented")} | ${frac(c.caught, c.errors)} | ${frac(c.missed, c.errors)} | ${frac(c.falseAlarms, c.correct)} | ${c.failedCalls} | ${secs(median(ms))} / ${secs(p90(ms))} | ${credits(per)} |`);
  }
  L.push("");
  const missed = s.planted.filter((p) => p.kind !== "paraphrase" && p.flagged === false);
  const alarms = s.planted.filter((p) => p.kind === "paraphrase" && p.flagged === true);
  const failedCalls = s.planted.filter((p) => p.flagged === null);
  L.push(`Missed errors (${missed.length}):`, "");
  if (!missed.length) L.push("None.");
  for (const p of missed) L.push(`- **${p.id}** ${p.kind}: "${p.en}" (Telugu: ${p.te})`);
  L.push("", `False alarms on correct paraphrases (${alarms.length}):`, "");
  if (!alarms.length) L.push("None.");
  for (const p of alarms) L.push(`- **${p.id}** flagged ${p.reasons.join(", ")}: "${p.en}" (Telugu: ${p.te})`);
  if (failedCalls.length) {
    L.push("", `Failed calls (${failedCalls.length}), not counted as passes or failures:`, "");
    for (const p of failedCalls) L.push(`- **${p.id}** ${p.kind}: ${p.error}`);
  }
  const reasonCounts: Record<string, number> = {};
  for (const p of s.planted) for (const r of p.reasons) reasonCounts[r] = (reasonCounts[r] ?? 0) + 1;
  L.push("", `Reasons given across all planted checks: ${Object.entries(reasonCounts).map(([r, n]) => `${r} ${n}`).join(", ") || "none"}.`, "");

  // 4. Questions
  L.push("## 4. Suggested questions", "");
  L.push(`Checked by the evaluation's own rules, separate from the app's: respectful form (no informal second person), about a detail she gave (a content word shared with what she said), and length (${LENGTH.min} to ${LENGTH.max} words). A missing question counts as a failure. These rules are rough; the Telugu needs a fluent reviewer (sheet.html).`, "");
  L.push("| Split | Question given | Respectful | About her detail | Length ok | All three | Median words |", "|---|---|---|---|---|---|---|");
  for (const [name, us] of splits(s, run.includesUnseen)) {
    const n = us.length;
    const q = us.map((u) => u.question);
    L.push(`| ${name} | ${frac(q.filter((x) => x.present).length, n)} | ${frac(q.filter((x) => x.respectful).length, n)} | ${frac(q.filter((x) => x.aboutHerDetail).length, n)} | ${frac(q.filter((x) => x.lengthOk).length, n)} | ${frac(q.filter((x) => x.allOk).length, n)} | ${median(q.filter((x) => x.present).map((x) => x.words)) ?? "n/a"} |`);
  }
  const cand = s.utterances.reduce((a, u) => a + u.candidates.total, 0);
  const reasons: Record<string, number> = {};
  for (const u of s.utterances) for (const [r, n] of Object.entries(u.candidates.failures)) reasons[r] = (reasons[r] ?? 0) + n;
  L.push("", `Candidates written by the model: ${cand}. Reasons the app rejected candidates: ${Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(", ") || "none"}.`, "");
  const qFail = s.utterances.filter((u) => !u.question.allOk);
  L.push(`Questions failing a rule (${qFail.length}):`, "");
  if (!qFail.length) L.push("None.");
  for (const u of qFail) {
    const why = !u.question.present ? "no question" : [!u.question.respectful && u.question.respectfulWhy, !u.question.aboutHerDetail && "no shared detail", !u.question.lengthOk && `${u.question.words} words`].filter(Boolean).join(", ");
    L.push(`- **${u.id}** ${why}.${u.question.te ? ` "${u.question.te}" (${u.question.en})` : ""} She said "${u.reference.te}".`);
  }
  L.push("");

  // 5. Delay
  const ok = s.utterances.filter((u) => u.timings);
  const tot = ok.map((u) => u.timings!.total);
  L.push("## 5. Delay", "");
  L.push("Processing time inside the pipeline, from receiving the clip to the answer. It excludes the upload and the time from her last word, which the live test measures.", "");
  L.push(`Total: median ${secs(median(tot))}, p90 ${secs(p90(tot))}, within 4 s ${frac(tot.filter((t) => t <= 4000).length, tot.length)}, within 2.5 s ${frac(tot.filter((t) => t <= 2500).length, tot.length)}. ` +
    `Median by stage: speech ${secs(median(ok.map((u) => u.timings!.speech)))}, language ${secs(median(ok.map((u) => u.timings!.language)))}, checks ${secs(median(ok.map((u) => u.timings!.checks)))}.`, "");

  // 6. Cost
  L.push("## 6. Cost (credits)", "");
  L.push("| Part | Credits |", "|---|---|");
  for (const [k, v] of Object.entries(s.costs.listen).sort()) L.push(`| Pipeline: ${k} | ${credits(v)} |`);
  for (const [k, v] of Object.entries(s.costs.support).sort()) L.push(`| Planted checks: ${k} | ${credits(v)} |`);
  L.push(`| Test audio (Bulbul, not part of the product) | ${credits(s.costs.audio)} |`);
  const all = total(s.costs.listen) + total(s.costs.support) + s.costs.audio;
  L.push(`| **Total** | **${credits(all)}** |`, "");
  if (ok.length) L.push(`Pipeline cost per utterance: ${credits(total(s.costs.listen) / s.utterances.length)} credits.`, "");
  return L.join("\n") + "\n";
}

const esc = (s: string | null) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One printable page (A4 landscape, up to 20 lines) for a fluent Telugu speaker to mark. */
export function reviewSheet(run: RawRun, s: Scores): string {
  const marks = `<td class="m">&#9744;Y &#9744;N</td>`.repeat(5);
  const rows = s.utterances.map((u, i) => {
    const heard = u.support.status === "none" ? "<i>no answer</i>"
      : normalise(u.heardTe) === normalise(u.reference.te) ? "<i>heard the same</i>" : `<span class="te">${esc(u.heardTe)}</span>`;
    const question = u.question.te ? `<span class="te">${esc(u.question.te)}</span> <span class="en">${esc(u.question.en)}</span>` : "<i>no question</i>";
    return `<tr><td>${i + 1}</td><td><span class="te">${esc(u.reference.te)}</span><br>${heard}</td><td>${esc(u.heardEn) || "<i>none</i>"}</td><td>${question}</td>${marks}</tr>`;
  }).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Tiffin: Telugu review sheet</title>
<style>
@page { size: A4 landscape; margin: 7mm; }
body { font: 7.5pt/1.2 system-ui, "Noto Sans", sans-serif; margin: 0; }
.te { font-family: "Noto Sans Telugu", "Nirmala UI", "Gautami", sans-serif; font-size: 8.5pt; }
.en { color: #444; } i { color: #666; }
h1 { font-size: 10pt; margin: 0 0 2px; } p { margin: 0 0 3px; }
table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #999; padding: 1px 3px; vertical-align: top; }
th { background: #eee; text-align: left; } td.m { white-space: nowrap; text-align: center; width: 5.5%; }
col.said { width: 30%; } col.en { width: 22%; } col.q { width: 20%; }
</style></head><body>
<h1>Tiffin: Telugu review sheet (${esc(run.startedAt.slice(0, 10))})</h1>
<p><b>Synthetic test lines</b>, written for testing and spoken by a computer voice, not a real grandmother.${run.source === "fixture" ? " <b>Fixture: hand-written responses, not model output.</b>" : ""}
Mark Y or N. <b>Heard</b>: the second line says what she said (or "heard the same"). <b>English</b>: means what she said, nothing added or missing.
<b>Polite</b>: the question is respectful to a grandmother. <b>Natural</b>: a grandchild would really say it. <b>Her detail</b>: it asks about something she said.</p>
<p>Reviewer: ______________________ &nbsp; Fluent in Telugu since: ____________ &nbsp; Date: ____________</p>
<table><colgroup><col style="width:2%"><col class="said"><col class="en"><col class="q"></colgroup>
<thead><tr><th>#</th><th>She said / what Tiffin heard</th><th>Tiffin's English</th><th>Suggested question</th><th>Heard</th><th>English</th><th>Polite</th><th>Natural</th><th>Her detail</th></tr></thead>
<tbody>
${rows}
</tbody></table>
<p>Notes:</p>
</body></html>
`;
}
