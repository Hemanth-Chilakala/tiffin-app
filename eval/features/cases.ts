import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { FamilyLanguage, LetterResponse, SayRequestText, SayResponse } from "../../src/lib/contracts";
import type { ReadLanguage } from "../../src/lib/server/story/record";
import news from "../data/say.json";
import letters from "../data/letter.json";
import family from "../data/family.json";

export const elder = news.elder;
export type Page = typeof letters.pages[number];
export type Tale = typeof family.stories[number];
export type Split = "dev" | "unseen";
export type Job =
  | { id: string; task: "page"; page: Page }
  | { id: string; task: "say"; line: typeof news.lines[number] }
  | { id: string; task: "story"; story: Tale; lang: ReadLanguage }
  | { id: string; task: "check"; en: string; text: string; kind: string; lang?: ReadLanguage; question?: boolean };

const languages = FamilyLanguage.exclude(["en-IN"]);
export function jobs(split: Split): Job[] {
  const list: Job[] = [];
  for (const page of letters.pages) if (page.split === split) list.push({ id: page.id, task: "page", page });
  for (const line of news.lines) if (line.split === split) {
    SayRequestText.parse(line.text);
    list.push({ id: line.id, task: "say", line });
  }
  for (const p of news.planted) if (p.split === split) {
    list.push({ id: p.id + "-control", task: "check", en: p.en, kind: "control", text: p.good });
    for (const w of p.wrong) list.push({ id: p.id + "-" + w.kind, task: "check", en: p.en, kind: w.kind, text: w.te });
  }
  for (const lang of languages.options) {
    for (const story of family.stories) if (story.split === split) {
      list.push({ id: story.id + "-" + lang, task: "story", story, lang });
    }
    for (const p of family.planted) if (p.split === split && p.lang === lang) {
      for (const kind of [p.kind, "control"]) {
        list.push({ id: lang + "-" + kind, task: "check", en: p.en, kind, lang,
          question: p.kind === "respect", text: kind === "control" ? p.good : p.wrong });
      }
    }
  }
  if (new Set(list.map(j => j.id)).size !== list.length) throw new Error("Duplicate feature case");
  return list;
}

export function picture(page: Page) {
  return readFileSync(`eval/data/pages/${page.id}.jpg`);
}

export function fingerprint(list: Job[]) {
  const hash = createHash("sha256").update(JSON.stringify([elder, list]));
  for (const j of list) if (j.task === "page") hash.update(picture(j.page));
  return hash.digest("hex");
}

// Strip voice tickets at the boundary. No raw requests, headers or credentials in the public results.
const Say = SayResponse.extend({ phrase: SayResponse.shape.phrase.unwrap().omit({ ticket: true }).nullable() });
const PageResult = LetterResponse.extend({ question: LetterResponse.shape.question.unwrap().omit({ ticket: true }).nullable() });
const Family = z.object({
  lines: z.record(z.string(), z.object({ text: z.string(), ok: z.boolean() })),
  questions: z.record(z.string(), z.string().nullable()),
});
export const Result = z.discriminatedUnion("task", [
  z.object({ task: z.literal("say"), value: Say }),
  z.object({ task: z.literal("page"), value: PageResult }),
  z.object({ task: z.literal("story"), value: Family }),
  z.object({ task: z.literal("check"), reasons: z.array(z.string()), backEn: z.string().optional() }),
  z.object({ task: z.literal("error"), error: z.string() }),
]);
export type Result = z.infer<typeof Result>;
export const Saved = z.object({
  format: z.literal("tiffin-features-1"), split: z.enum(["dev", "unseen"]), startedAt: z.iso.datetime(),
  fingerprint: z.string(), results: z.record(z.string(), Result), credits: z.number().nonnegative(),
});
export type Saved = z.infer<typeof Saved>;

export function remaining(run: Saved, list: Job[]) {
  if (run.fingerprint !== fingerprint(list)) throw new Error("Inputs or split have changed. Cannot reuse this run.");
  for (const [id, r] of Object.entries(run.results)) {
    const j = list.find(item => item.id === id);
    if (!j || (r.task !== j.task && r.task !== "error")) throw new Error("Unexpected result " + id);
  }
  return list.filter(j => !Object.hasOwn(run.results, j.id));
}
