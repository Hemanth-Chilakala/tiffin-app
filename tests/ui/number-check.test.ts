import { describe, expect, it } from "vitest";
import { checkNumbers } from "../../src/lib/client/number-check";

const TE = "యాభై రూపాయలకి ఇచ్చేశారు.";

describe("number check on the side page", () => {
  it("passes when the English keeps her number, in words or digits", () => {
    expect(checkNumbers(TE, "They let us have it for fifty rupees.").flagged).toBe(false);
    expect(checkNumbers(TE, "They let us have it for 50 rupees.").flagged).toBe(false);
  });

  it("flags a changed number and says which one", () => {
    const r = checkNumbers(TE, "They let us have it for forty rupees.");
    expect(r.flagged).toBe(true);
    expect(r.leftOut).toEqual([50]);
    expect(r.added).toEqual([40]);
  });

  it("flags a number that was dropped", () => {
    expect(checkNumbers(TE, "They let us have it cheaply.").leftOut).toEqual([50]);
  });
});
