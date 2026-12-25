import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadDataset, RawRun } from "./data";
import { reviewSheet, markdownReport } from "./report";
import { factsKept, median, numbersKept, p90, plantedConfusion, score, stageConfusion, wordsMissed } from "./score";
import { scoreQuestion } from "./questions";

const data = loadDataset();
const run = RawRun.parse(JSON.parse(readFileSync("eval/fixtures/saved-run.json", "utf8")));
const s = score(run, data);
const item = (id: string) => data.items.find((i) => i.id === id)!;

describe("dataset", () => {
  it("has 15 to 20 items, a third unseen, and every planted kind", () => {
    expect(data.items.length).toBeGreaterThanOrEqual(15);
    expect(data.items.length).toBeLessThanOrEqual(20);
    expect(data.items.filter((i) => i.split === "unseen").length).toBe(Math.round(data.items.length / 3));
    const kinds = new Set(data.items.flatMap((i) => i.planted.map((p) => p.kind)));
    expect([...kinds].sort()).toEqual(["invented", "missing", "number", "paraphrase", "relation", "reversed"]);
    for (const i of data.items) expect(i.planted.filter((p) => p.kind === "paraphrase")).toHaveLength(1);
  });

  it("annotates number words that really appear in the Telugu", () => {
    for (const i of data.items) for (const n of i.numbers) expect(i.te).toContain(n.te);
  });
});

describe("scoring saved responses", () => {
  it("finds the changed number in speech recognition and that the check flagged it", () => {
    const u03 = s.utterances.find((u) => u.id === "u03")!;
    expect(u03.asr.numbersLost).toEqual(["నాలుగింటికే"]);
    expect(u03.asr.wrong).toBe(true);
    expect(u03.support.status).toBe("listen");
    const conf = stageConfusion(s.utterances, (u) => u.asr.wrong, (u) => !u.asr.wrong);
    expect(conf).toMatchObject({ errors: 1, caught: 1, missed: 0 });
  });

  it("counts planted errors, false alarms and failed calls separately", () => {
    const c = plantedConfusion(s.planted);
    expect(c).toMatchObject({ errors: 5, caught: 4, missed: 1, correct: 3, falseAlarms: 1, failedCalls: 1 });
    expect(c.byKind.missing).toEqual({ flagged: 0, n: 1 });
  });

  it("counts a missing question as a failure", () => {
    const u02 = s.utterances.find((u) => u.id === "u02")!;
    expect(u02.question.present).toBe(false);
    expect(u02.question.allOk).toBe(false);
    expect(u02.candidates.failures.praise).toBe(1);
  });

  it("writes a report that says the data is synthetic and the run is a fixture", () => {
    const md = markdownReport(run, data, s);
    expect(md).toContain("Synthetic data");
    expect(md).toContain("Fixture run");
    expect(md).toContain("One company on every side");
    expect(md).toContain("| dev | 1/3 |");
    const html = reviewSheet(run, s);
    expect(html).toContain("Synthetic test lines");
    expect(html.match(/<tr>/g)).toHaveLength(4);
    expect(html).toContain("no question");
  });
});

describe("helpers", () => {
  it("medians and percentiles", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(p90([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(9);
    expect(median([])).toBeNull();
  });

  it("accepts digits for a number word and any listed word for a fact", () => {
    expect(numbersKept(item("u15"), "నేను మొదటిసారి రైలు ఎక్కింది 30 ఏళ్ళప్పుడు").lost).toEqual([]);
    expect(factsKept(item("u05"), "Back then a movie ticket cost 2 annas.").lost).toEqual([]);
    expect(factsKept(item("u05"), "A movie ticket was cheap.").lost).toEqual(["two", "anna"]);
  });

  it("does not count digits, joined words or changed endings as missed words", () => {
    expect(wordsMissed(item("u04"), "మా అన్నయ్య సైన్యంలో 15 ఏళ్ళు పనిచేశాడు.")).toEqual([]);
    expect(wordsMissed(item("u03"), "మా అమ్మ రోజూ 4:00కి లేచి నీళ్ళు తెచ్చేది.")).toEqual([]);
    expect(wordsMissed(item("u03"), "మా అమ్మ రోజూ 4:00కి లేచి తెచ్చేది.")).toEqual(["నీళ్ళు"]);
  });

  it("scores questions for respect, her detail and length", () => {
    const said = item("u01").te;
    expect(scoreQuestion({ te: "ఆ బడి ఎక్కడ ఉండేది, అమ్మమ్మా?" }, said)).toMatchObject({ respectful: true, aboutHerDetail: true, lengthOk: true });
    expect(scoreQuestion({ te: "నువ్వు ఏ తరగతి వరకు చదివావు?" }, said)).toMatchObject({ respectful: false, aboutHerDetail: true });
    expect(scoreQuestion({ te: "మీకు ఏ సినిమా ఇష్టం?" }, said)).toMatchObject({ aboutHerDetail: false });
    expect(scoreQuestion({ te: "ఎక్కడ?" }, said).lengthOk).toBe(false);
  });
});
