import { z } from "zod";
import { paidCall } from "./client";
import { charCost, PRICE } from "./pricing";

const Response = z.object({ transliterated_text: z.string() });

/** Telugu script to English letters, as a reading aid. */
export async function romanise(te: string, timeoutMs = 10_000): Promise<string> {
  const input = te.slice(0, 1000);
  const response = await paidCall({
    kind: "transliterate",
    worstCase: charCost(input, PRICE.transliteratePerThousandChars),
    path: "/transliterate",
    contentType: "application/json",
    timeoutMs,
    body: () =>
      JSON.stringify({ input, source_language_code: "te-IN", target_language_code: "en-IN", numerals_format: "international" }),
    parse: (json) => Response.parse(json),
    cost: () => charCost(input, PRICE.transliteratePerThousandChars),
  });
  return response.transliterated_text.trim();
}
