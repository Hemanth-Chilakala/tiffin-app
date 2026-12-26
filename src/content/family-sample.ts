import type { FamilyLanguage, FamilyStory } from "@/lib/contracts";
import demo from "./demo.json";
import { SAMPLE_ID } from "./family";
import words from "./family-sample.json";

/**
 * The made-up bicycle story as a relative would get it. Written in advance by the same translation a real story goes
 * through, then corrected by hand, so the page says so.
 */
export function sampleStory(lang: FamilyLanguage): FamilyStory {
  const w = words[lang];
  const lines = w.lines as Record<string, string>;
  const questions = w.questions as Record<string, { say: string; text: string }>;
  return {
    id: SAMPLE_ID,
    elder: demo.story.elder,
    lang,
    title: w.title,
    audioUrl: demo.story.audioUrl,
    durationMs: demo.story.durationMs,
    lines: demo.story.segments.map((s) => ({ id: s.id, startMs: s.startMs, endMs: s.endMs, text: lines[s.id] ?? "", support: "ok" })),
    questions: demo.story.questions.map((q) => ({ id: q.id, say: questions[q.id]?.say ?? "", text: questions[q.id]?.text ?? "" })),
  };
}
