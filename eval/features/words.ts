import { markUnsure } from "../../src/lib/client/photo";
import type { LetterLine } from "../../src/lib/contracts";
import type { Page } from "./cases";

export function tokens(s: string): string[] {
  return s.normalize("NFC").replace(/[\u200b-\u200d]/gu, "").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

function displayed(line: LetterLine) {
  const te = tokens(line.te);
  const marks = markUnsure(line.roman, line.unsure).flatMap(piece => tokens(piece.text).map(() => piece.unsure));
  // A word with no identifiable highlight cannot count as a marked guess.
  return te.map((text, i) => ({ text, guess: te.length === marks.length && marks[i] === true }));
}

/** Minimum word edits. A missing word is never a wrong word shown to the reader. */
export function compare(page: Pick<Page, "lines" | "amounts">, lines: LetterLine[]) {
  const ref = page.lines.flatMap(tokens);
  const seen = lines.flatMap(displayed);
  const d = Array.from({ length: ref.length + 1 }, (_, i) => Array.from({ length: seen.length + 1 }, (_, j) => i + j));
  for (let i = 1; i <= ref.length; i++) for (let j = 1; j <= seen.length; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1,
      d[i - 1]![j - 1]! + Number(ref[i - 1] !== seen[j - 1]!.text));
  }

  const aligned = new Map<number, number>();
  const errors: { type: "missing" | "guess" | "SURE"; detail: string }[] = [];
  let i = ref.length, j = seen.length;
  while (i || j) {
    const word = seen[j - 1];
    const cost = d[i]![j]!;
    if (word && ref[i - 1] === word.text) {
      aligned.set(--i, --j);
    } else if (i && cost === d[i - 1]![j]! + 1) {
      errors.push({ type: "missing", detail: "#" + i + " " + ref[--i] });
    } else {
      const extra = cost === d[i]![j - 1]! + 1;
      const before = extra ? "extra" : ref[--i];
      errors.push({ type: word!.guess ? "guess" : "SURE", detail: "#" + j-- + " " + before + " → " + word!.text });
    }
  }

  const missedAmounts = page.amounts.filter(amount => {
    const phrase = tokens(amount);
    const start = ref.findIndex((_, n) => phrase.every((w, k) => ref[n + k] === w));
    if (start < 0) throw new Error("Unknown reference amount " + amount);
    const at = aligned.get(start);
    return at === undefined || !phrase.every((_, k) => aligned.get(start + k) === at + k);
  });
  return { total: ref.length, shown: seen.length, right: aligned.size, errors: errors.reverse(), missedAmounts };
}
