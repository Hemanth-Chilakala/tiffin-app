import type { Story } from "../contracts";

/**
 * Captions are one line of her speech at a time, shown as big as fits. Real lines can run to 110 characters,
 * so the size steps down with length. The CSS for each size is proven at ten window sizes.
 */
export type CaptionSize = "l" | "m" | "s" | "xs";

export function captionSize(text: string): CaptionSize {
  const n = [...text.trim()].length;
  if (n <= 42) return "l";
  if (n <= 64) return "m";
  if (n <= 88) return "s";
  return "xs";
}

/** The question to say aloud is shorter than a caption but must stay the biggest thing on the say screen. */
export function sayLineSize(roman: string): CaptionSize {
  const n = [...roman.trim()].length;
  if (n <= 30) return "l";
  if (n <= 46) return "m";
  if (n <= 64) return "s";
  return "xs";
}

/** Grandmother names, as families write them. Only these get Ammamma drawn; anyone else gets the tiffin alone. */
const GRANDMOTHER = new Set([
  "ammamma", "amamma", "ammama", "amama", "nanamma", "nannamma", "naanamma", "nayanamma", "nayanamma", "bamma", "baamma",
  "avva", "ammammagaru", "nanammagaru", "grandma", "granny", "grandmother", "nani", "nanima", "dadi", "paati", "aaji",
]);
const GRANDMOTHER_TE = ["అమ్మమ్మ", "నానమ్మ", "నాన్నమ్మ", "నాయనమ్మ", "బామ్మ", "అవ్వ"];

export function isGrandmother(elder: Story["elder"] | null | undefined): boolean {
  if (!elder) return false;
  const roman = elder.roman.toLowerCase().replace(/[^a-z]/g, "");
  return GRANDMOTHER.has(roman) || GRANDMOTHER_TE.some((w) => elder.te.includes(w));
}
