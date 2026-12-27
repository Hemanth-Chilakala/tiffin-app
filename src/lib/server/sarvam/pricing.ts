/**
 * Pay-as-you-go prices in credits (1 credit = 1 rupee), from docs.sarvam.ai/api/getting-started/pricing, read 25 Dec 2026.
 * Worst cases round up, so a reservation is never smaller than the bill.
 */
export const PRICE = {
  sttPerMinute: 0.49,
  chatInputPerMillion: 10,
  chatOutputPerMillion: 25,
  prismInputPerMillion: 4,
  transliteratePerThousandChars: 2,
  translatePerThousandChars: 2,
  documentPerPage: 0.5,
  ttsFlashPerThousandChars: 2,
  voiceClonePerThousandChars: 2,
} as const;

/** Speech to text is billed per second. */
export function sttCost(seconds: number): number {
  return (Math.ceil(Math.max(seconds, 0)) * PRICE.sttPerMinute) / 60;
}

export function chatCost(inputTokens: number, outputTokens: number): number {
  return (inputTokens * PRICE.chatInputPerMillion + outputTokens * PRICE.chatOutputPerMillion) / 1e6;
}

export function prismCost(inputTokens: number): number {
  return (inputTokens * PRICE.prismInputPerMillion) / 1e6;
}

export function charCost(text: string, perThousand: number): number {
  return (charCount(text) * perThousand) / 1000;
}

/** Characters as Sarvam counts them: Unicode code points. */
export function charCount(text: string): number {
  return [...text].length;
}

/** A token never covers less than one byte, so the UTF-8 length bounds the token count from above. */
export function tokenUpperBound(text: string): number {
  return Buffer.byteLength(text, "utf8") + 16;
}
