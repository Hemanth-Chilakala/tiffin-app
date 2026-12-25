import { describe, expect, it } from "vitest";
import { cer, missingWords, normalise, wer } from "./text";

describe("text comparison", () => {
  it("ignores punctuation, joiners and spacing", () => {
    expect(normalise("ఆ రోజు  వాన ఆగలేదు.")).toBe("ఆ రోజు వాన ఆగలేదు");
    expect(normalise("పోస్ట్\u200cమాన్")).toBe("పోస్ట్మాన్");
    expect(cer("ఆ రోజు వాన ఆగలేదు.", "ఆ రోజు వాన ఆగలేదు")).toBe(0);
  });

  it("counts substitutions against the reference length", () => {
    expect(wer("one two three four", "one two tree four")).toBe(0.25);
    expect(cer("abcd", "abed")).toBe(0.25);
    expect(cer("", "")).toBe(0);
    expect(cer("", "x")).toBe(1);
  });

  it("lists reference words that were not heard", () => {
    expect(missingWords("యాభై రూపాయలకి ఇచ్చేశారు", "అరవై రూపాయలకి ఇచ్చేశారు")).toEqual(["యాభై"]);
  });
});
