import { englishNumbers, missingNumbers, teluguNumbers } from "../server/text/numbers";

/**
 * The number part of the translation check, as the server runs it, for the "How Tiffin checks" page.
 * Uses only the pure text helpers, so nothing paid or server-only reaches the browser.
 */
export function checkNumbers(te: string, en: string) {
  const inTelugu = teluguNumbers(te);
  const inEnglish = englishNumbers(en);
  const leftOut = missingNumbers(inTelugu, inEnglish, en);
  const added = missingNumbers(inEnglish, inTelugu, te);
  return { inTelugu, inEnglish, leftOut, added, flagged: leftOut.length > 0 || added.length > 0 };
}
