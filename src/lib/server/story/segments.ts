import type { Word } from "../sarvam";

export interface DraftSegment {
  id: string;
  startMs: number;
  endMs: number;
  te: string;
}

const PAUSE_MS = 600;
const SENTENCE_MIN_MS = 1800;
const MAX_MS = 11_000;
const MAX_WORDS = 24;
const MIN_MS = 900;

/**
 * Short segments from word timestamps: a new one starts after a pause, after a sentence once the
 * segment is long enough to stand alone, or when it gets long. Words without times take their neighbours'.
 */
export function buildSegments(words: Word[]): DraftSegment[] {
  const timed = fillTimes(words.filter((w) => w.text.trim()));
  const groups: { start: number; end: number; words: string[] }[] = [];
  let current: { start: number; end: number; words: string[] } | null = null;
  for (const w of timed) {
    if (current) {
      const gap = w.start - current.end;
      const length = current.end - current.start;
      const sentenceEnded = /[.?!।]$/u.test(current.words.at(-1) ?? "");
      if (gap >= PAUSE_MS || (sentenceEnded && length >= SENTENCE_MIN_MS) || length >= MAX_MS || current.words.length >= MAX_WORDS) {
        groups.push(current);
        current = null;
      }
    }
    if (!current) current = { start: w.start, end: w.end, words: [] };
    current.words.push(w.text.trim());
    current.end = Math.max(current.end, w.end);
  }
  if (current) groups.push(current);

  // A fragment shorter than MIN_MS joins the segment before it.
  const merged: typeof groups = [];
  for (const g of groups) {
    const last = merged.at(-1);
    if (last && g.end - g.start < MIN_MS) {
      last.words.push(...g.words);
      last.end = g.end;
    } else merged.push(g);
  }
  return merged.map((g, i) => ({
    id: `s${i + 1}`,
    startMs: Math.max(0, Math.round(g.start)),
    endMs: Math.max(Math.round(g.start) + 1, Math.round(g.end)),
    te: g.words.join(" "),
  }));
}

function fillTimes(words: Word[]): { text: string; start: number; end: number }[] {
  const out = words.map((w) => ({ text: w.text, start: w.start === null ? NaN : w.start * 1000, end: w.end === null ? NaN : w.end * 1000 }));
  for (let i = 0; i < out.length; i++) {
    const w = out[i]!;
    if (Number.isNaN(w.start)) w.start = i > 0 ? out[i - 1]!.end : 0;
    if (Number.isNaN(w.end)) {
      const next = out.slice(i + 1).find((n) => !Number.isNaN(n.start));
      w.end = next ? next.start : w.start + 300;
    }
    if (w.end < w.start) w.end = w.start;
  }
  return out;
}
