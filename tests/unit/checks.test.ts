import { describe, expect, it } from "vitest";
import { codeReasons, numbersMatch, unmatchedNames } from "../../src/lib/server/checks/meaning";
import { guardQuestion, pickQuestion } from "../../src/lib/server/checks/question";
import { codeVerdict } from "../../src/lib/server/practice";
import { chooseRoman, isSaneRoman, restoreAddressEn } from "../../src/lib/server/roman";
import { buildSegments } from "../../src/lib/server/story/segments";
import { englishNumbers, teluguNumbers } from "../../src/lib/server/text/numbers";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const heard = "మా నాన్నగారు 40 రూపాయలకి ఒక పాత సైకిల్ కొన్నారు. దాని మీదే నేను రోజూ 6 కిలోమీటర్లు స్కూల్ కి వెళ్ళేదాన్ని.";

describe("numbers", () => {
  it("reads digits and number words in both languages", () => {
    expect(teluguNumbers("నలభై రూపాయలు, 6 కిలోమీటర్లు")).toEqual([6, 40]);
    expect(englishNumbers("forty rupees, six kilometres and four hundred and twenty")).toEqual([40, 6, 420]);
    expect(englishNumbers("It cost 1,250 rupees")).toEqual([1250]);
  });

  it("flags a dropped or changed number, not the article 'one'", () => {
    const te = "మా నాన్నగారు 40 రూపాయలకి ఒక పాత సైకిల్ కొన్నారు.";
    expect(numbersMatch(te, "My father bought an old bicycle for 40 rupees.")).toBe(true);
    expect(numbersMatch(te, "My father bought an old bicycle.")).toBe(false);
    expect(numbersMatch(te, "My father bought an old bicycle for 400 rupees.")).toBe(false);
    expect(numbersMatch("ఒకరోజు వానలో పడ్డాను.", "One day I fell in the rain.")).toBe(true);
  });
});

describe("names", () => {
  it("accepts a name spelt differently across scripts", () => {
    expect(unmatchedNames("మా తమ్ముడు రాము నీళ్ళలో పడ్డాడు.", "My younger brother Ramu fell into the water.")).toEqual([]);
    expect(unmatchedNames("మేము రాజమండ్రి దగ్గర ఉండేవాళ్ళం.", "We lived near Rajahmundry.")).toEqual([]);
  });

  it("flags a name the Telugu does not contain", () => {
    expect(unmatchedNames("మా తమ్ముడు రాము నీళ్ళలో పడ్డాడు.", "My younger brother Suresh fell into the water.")).toEqual(["Suresh"]);
    expect(codeReasons("మా తమ్ముడు రాము 3 సార్లు పడ్డాడు.", "My brother Krishna fell twice.")).toEqual(["number", "name"]);
  });
});

describe("question guards", () => {
  const ok = { te: "అమ్మమ్మ, ఆ సైకిల్ ఎలా ఉండేది?", en: "Ammamma, what did that bicycle look like?", detail: "పాత సైకిల్" };

  it("passes a short, respectful question about something she said", () => {
    expect(guardQuestion(ok, heard, elder)).toEqual([]);
  });

  it("refuses generic praise", () => {
    const praise = { te: "అమ్మమ్మా, మీ ధైర్యం చాలా గొప్పది.", en: "Grandma, your courage is very great.", detail: "" };
    expect(guardQuestion(praise, heard, elder)).toEqual(expect.arrayContaining(["praise", "not_a_question"]));
  });

  it("refuses the informal pronoun and informal verb endings", () => {
    const informal = { te: "నీ సైకిల్ ఎవరు కొన్నారు?", en: "Who bought your bicycle?", detail: "సైకిల్" };
    expect(guardQuestion(informal, heard, elder)).toContain("informal");
    const verb = { te: "ఆ సైకిల్ ఎక్కడ దాచావు?", en: "Where did you keep that bicycle?", detail: "సైకిల్" };
    expect(guardQuestion(verb, heard, elder)).toContain("informal");
  });

  it("refuses plain imperatives", () => {
    const imperative = { te: "ఆ సైకిల్ గురించి చెప్పు?", en: "Tell me about that bicycle?", detail: "సైకిల్" };
    expect(guardQuestion(imperative, heard, elder)).toContain("informal");
    expect(guardQuestion({ ...imperative, te: "ఆ సైకిల్ గురించి చెప్పండి?" }, heard, elder)).not.toContain("informal");
  });

  it("works the same for a grandfather", () => {
    const tatayya = { te: "తాతయ్య", roman: "Tatayya" };
    const said = "మా నాన్నగారు పని కోసం పట్నం వెళ్ళారు.";
    expect(guardQuestion({ te: "తాతయ్య, ఏ పట్నం వెళ్ళారు?", en: "Tatayya, which city did he go to?", detail: "పట్నం" }, said, tatayya)).toEqual([]);
    expect(guardQuestion({ te: "అమ్మమ్మ, ఏ పట్నం వెళ్ళారు?", en: "Ammamma, which city?", detail: "పట్నం" }, said, tatayya)).toContain("address");
    expect(restoreAddressEn("Grandpa, which city did he go to?", tatayya)).toBe("Tatayya, which city did he go to?");
  });

  it("refuses a changed form of address but allows her own mother to be mentioned", () => {
    const changed = { te: "అమ్మా, ఆ సైకిల్ ఎలా ఉండేది?", en: "Amma, what did the bicycle look like?", detail: "సైకిల్" };
    expect(guardQuestion(changed, heard, elder)).toContain("address");
    const vocative = { ...ok, te: "అమ్మమ్మా, ఆ సైకిల్ ఎలా ఉండేది?" };
    expect(guardQuestion(vocative, heard, elder)).toEqual([]);
    const mother = { te: "మీ అమ్మ ఆ సైకిల్ చూశారా?", en: "Did your mother see that bicycle?", detail: "సైకిల్" };
    expect(guardQuestion(mother, heard, elder)).not.toContain("address");
  });

  it("refuses a number she did not say, and a question in her own voice", () => {
    const number = { te: "ఆ 400 రూపాయలు ఎవరిచ్చారు?", en: "Who gave the 400 rupees?", detail: "40 రూపాయలకి" };
    expect(guardQuestion(number, heard, elder)).toContain("number");
    const firstPerson = { te: "నేను స్కూల్ కి ఎలా వెళ్ళేదాన్ని?", en: "How did I go to school?", detail: "స్కూల్ కి" };
    expect(guardQuestion({ ...firstPerson, te: "స్కూల్ కి ఎలా వెళ్ళాను?" }, heard, elder)).toContain("first_person");
  });

  it("refuses a question whose detail is not in what she said", () => {
    const invented = { te: "ఆ బస్సు ఎక్కడికి వెళ్ళేది?", en: "Where did that bus go?", detail: "బస్సు" };
    expect(guardQuestion(invented, heard, elder)).toContain("not_anchored");
  });

  it("prefers three to six words", () => {
    const long = { te: "అమ్మమ్మ, మీరు రోజూ ఆ పాత సైకిల్ మీద స్కూల్ కి ఎలా వెళ్ళేవారు?", en: "x?", detail: "" };
    expect(pickQuestion([{ candidate: long, failures: [], scores: {} }, { candidate: ok, failures: [], scores: {} }])).toBe(ok);
    expect(pickQuestion([{ candidate: ok, failures: ["generic"], scores: {} }])).toBeNull();
  });
});

describe("roman reading", () => {
  const te = "అమ్మమ్మ, ఆ సైకిల్ ఎలా ఉండేది?";

  it("rejects a looping or wrong transliteration and keeps the family's word", () => {
    expect(isSaneRoman("Aa cycle ela kaiththirundhirundhirundhirundhi", te)).toBe(false);
    expect(isSaneRoman("Ammamma, aa cycle eselaa kaatuundi?", te)).toBe(false);
    expect(chooseRoman(te, elder, "Amma, aa saikil ela undedi?", null)).toBe("Ammamma, aa saikil ela undedi?");
    expect(chooseRoman(te, elder, null, null)).toBe("Ammamma, aa saikil elaa undeedi?");
  });

  it("puts the family's word into the English too, but not for her own mother", () => {
    expect(restoreAddressEn("Grandma, how did Ramu get out?", elder)).toBe("Ammamma, how did Ramu get out?");
    expect(restoreAddressEn("Did your mother cook?", elder)).toBe("Did your mother cook?");
  });
});

describe("practice decisions made by code", () => {
  const target = { te: "ఆ సైకిల్ ఇంతకు ముందు ఎవరిది, అమ్మమ్మా?", roman: "", en: "Whose was the bicycle before, Ammamma?" };
  it("hears silence and noise as not heard", () => {
    expect(codeVerdict("", target)).toBe("not_heard");
    expect(codeVerdict("ఆ", target)).toBe("not_heard");
    expect(codeVerdict("hmm", target)).toBe("not_heard");
  });
  it("is strict about a different question word or number", () => {
    expect(codeVerdict("ఆ సైకిల్ ఎప్పుడు కొన్నారు అమ్మమ్మ?", target)).toBe("try_again");
    expect(codeVerdict("ఆ 2 సైకిల్ ఎవరిది?", target)).toBe("try_again");
  });
  it("matches the same sentence with spacing changes, and leaves the rest to Prism", () => {
    expect(codeVerdict("ఆ సైకిల్ ఇంతకుముందు ఎవరిది అమ్మమ్మా?", target)).toBe("match");
    expect(codeVerdict("అమ్మమ్మ, ఆ సైకిల్ ముందు ఎవరిది?", target)).toBe("ask_prism");
  });
});

describe("segments from word timestamps", () => {
  it("splits at pauses and sentence ends, and fills missing times", () => {
    const w = (text: string, start: number | null, end: number | null) => ({ text, start, end });
    const segments = buildSegments([
      w("మా", 0.0, 0.3), w("ఊరిలో", 0.35, 0.9), w("చెరువు", 0.95, 1.5), w("ఉండేది.", 1.55, 2.2),
      w("వేసవిలో", 2.3, 2.9), w("ఈత", null, null), w("కొట్టేవాళ్ళం.", 3.3, 4.2),
      w("ఒకసారి", 5.4, 6.0), w("రాము", 6.1, 6.5), w("పడ్డాడు.", 6.6, 7.4),
    ]);
    expect(segments.map((s) => s.te)).toEqual(["మా ఊరిలో చెరువు ఉండేది.", "వేసవిలో ఈత కొట్టేవాళ్ళం.", "ఒకసారి రాము పడ్డాడు."]);
    expect(segments.map((s) => [s.id, s.startMs, s.endMs])).toEqual([["s1", 0, 2200], ["s2", 2300, 4200], ["s3", 5400, 7400]]);
  });
});
