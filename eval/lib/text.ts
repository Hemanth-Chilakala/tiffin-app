/** Text comparison used by the demo audio check and the evaluation. Telugu-aware only as far as Unicode allows. */

/** NFC, no joiners, no punctuation, single spaces, lower case. */
export function normalise(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function editDistance<T>(a: readonly T[], b: readonly T[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length]!;
}

/** Character error rate over code points, spaces ignored. */
export function cer(reference: string, heard: string): number {
  const ref = [...normalise(reference).replace(/ /g, "")];
  const hyp = [...normalise(heard).replace(/ /g, "")];
  return ref.length === 0 ? (hyp.length === 0 ? 0 : 1) : editDistance(ref, hyp) / ref.length;
}

/** Word error rate over space-separated words. */
export function wer(reference: string, heard: string): number {
  const ref = normalise(reference).split(" ").filter(Boolean);
  const hyp = normalise(heard).split(" ").filter(Boolean);
  return ref.length === 0 ? (hyp.length === 0 ? 0 : 1) : editDistance(ref, hyp) / ref.length;
}

/** Reference words that do not appear in what was heard, for showing failures. */
export function missingWords(reference: string, heard: string): string[] {
  const hyp = new Set(normalise(heard).split(" "));
  return normalise(reference).split(" ").filter((w) => w && !hyp.has(w));
}
