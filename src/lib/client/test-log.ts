/** The /listen test panel's log. Kept on this device only; copied out as text by the tester. */
export type TurnLog = {
  n: number;
  at: string;
  /** From releasing the button to the result being on screen. */
  releaseToShownMs: number | null;
  serverMs: { speech: number; language: number; checks: number; total: number } | null;
  clipMs: number;
  mode: string;
  settings: string;
  peak: number | null;
  outcome: string;
  heardTe: string;
  heardEn: string;
  questionRoman: string;
  questionEn: string;
  meaning: "right" | "wrong" | null;
  question: "good" | "bad" | null;
};

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function summarise(turns: TurnLog[]): string {
  const sent = turns.filter((t) => t.releaseToShownMs !== null);
  const times = sent.map((t) => t.releaseToShownMs!);
  const med = median(times);
  const within4 = times.filter((t) => t <= 4000).length;
  const count = (key: "meaning" | "question", value: string) => turns.filter((t) => t[key] === value).length;
  return [
    `turns: ${turns.length}, sent: ${sent.length}, with a question: ${turns.filter((t) => t.outcome === "question").length}`,
    `release to shown: median ${med === null ? "-" : Math.round(med)} ms, within 4 s: ${within4}/${times.length}`,
    `meaning right ${count("meaning", "right")}, wrong ${count("meaning", "wrong")}, unmarked ${turns.length - count("meaning", "right") - count("meaning", "wrong")}`,
    `question good ${count("question", "good")}, bad ${count("question", "bad")}, unmarked ${turns.length - count("question", "good") - count("question", "bad")}`,
    "times are from release, not from her last word",
  ].join("\n");
}

const COLUMNS: (keyof TurnLog)[] = [
  "n", "at", "releaseToShownMs", "serverMs", "clipMs", "mode", "settings", "peak", "outcome",
  "heardTe", "heardEn", "questionRoman", "questionEn", "meaning", "question",
];

function cell(value: TurnLog[keyof TurnLog]): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return `speech ${value.speech} / language ${value.language} / checks ${value.checks} / total ${value.total}`;
  if (typeof value === "number") return String(Math.round(value * 1000) / 1000);
  return value.replace(/[\t\n\r]+/g, " ");
}

/** Tab-separated, so it pastes straight into a spreadsheet. */
export function formatLog(turns: TurnLog[]): string {
  const rows = turns.map((t) => COLUMNS.map((c) => cell(t[c])).join("\t"));
  return [summarise(turns), "", COLUMNS.join("\t"), ...rows].join("\n");
}
