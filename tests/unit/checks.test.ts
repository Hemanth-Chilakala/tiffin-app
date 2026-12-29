import { describe, expect, it } from "vitest";
import { codeReasons, numbersMatch, unmatchedNames } from "../../src/lib/server/checks/meaning";
import { aboutThem, guardQuestion, isKind, isBrokenTelugu, openQuestion, pickPlainer, pickQuestion, rejectionNotes } from "../../src/lib/server/checks/question";
import { codeVerdict } from "../../src/lib/server/practice";
import { addressed, chooseRoman, isSaneRoman, lengthenVowels, letterReading, plainLetters, readingPasses, restoreAddressEn, roughReading, setOffAddress } from "../../src/lib/server/roman";
import { buildSegments } from "../../src/lib/server/story/segments";
import { englishNumbers, teluguNumbers } from "../../src/lib/server/text/numbers";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const heard = "మా నాన్నగారు 40 రూపాయలకి ఒక పాత సైకిల్ కొన్నారు. దాని మీదే నేను రోజూ 6 కిలోమీటర్లు స్కూల్ కి వెళ్ళేదాన్ని.";

describe("numbers", () => {
  it("reads digits and number words in both languages", () => {
    expect(teluguNumbers("నలభై రూపాయలు, 6 కిలోమీటర్లు")).toEqual([40, 6]);
    expect(englishNumbers("forty rupees, six kilometres and four hundred and twenty")).toEqual([40, 6, 420]);
    expect(englishNumbers("It cost 1,250 rupees")).toEqual([1250]);
  });

  it("reads millions and billions, in words and digits, beside lakhs and crores", () => {
    expect(englishNumbers("They let us have it for fifty million rupees.")).toEqual([50_000_000]);
    expect(englishNumbers("50 million rupees, 1.5 million people")).toEqual([50_000_000, 1_500_000]);
    expect(englishNumbers("fifty billion")).toEqual([50_000_000_000]);
    expect(englishNumbers("millions of people, a billion stars")).toEqual([1_000_000, 1_000_000_000]);
    expect(englishNumbers("two million five hundred thousand")).toEqual([2_500_000]);
    expect(englishNumbers("five lakh rupees and 2 crores")).toEqual([500_000, 20_000_000]);
    expect(teluguNumbers("యాభై మిలియన్ల రూపాయలకి")).toEqual([50_000_000]);
    expect(numbersMatch("ఐదు కోట్ల రూపాయలకి ఇచ్చారు.", "They let us have it for fifty million rupees.")).toBe(true);
    expect(numbersMatch("యాభై రూపాయలకి ఇచ్చారు.", "They let us have it for fifty million rupees.")).toBe(false);
    expect(numbersMatch("యాభై లక్షలకి ఇచ్చారు.", "They let us have it for 50 million.")).toBe(false);
  });

  it("flags a dropped or changed number, not the article 'one'", () => {
    const te = "మా నాన్నగారు 40 రూపాయలకి ఒక పాత సైకిల్ కొన్నారు.";
    expect(numbersMatch(te, "My father bought an old bicycle for 40 rupees.")).toBe(true);
    expect(numbersMatch(te, "My father bought an old bicycle.")).toBe(false);
    expect(numbersMatch(te, "My father bought an old bicycle for 400 rupees.")).toBe(false);
    expect(numbersMatch("ఒకరోజు వానలో పడ్డాను.", "One day I fell in the rain.")).toBe(true);
  });
});

describe("both", () => {
  it("stands for a two, never asks for one, and hides no other number", () => {
    expect(numbersMatch("ఇద్దరం కలిసి స్కూల్ కి వెళ్ళేవాళ్ళం.", "Both of us went to school together.")).toBe(true);
    expect(numbersMatch("ఇద్దరూ వచ్చారు.", "The two of them came.")).toBe(true);
    expect(numbersMatch("అమ్మా నాన్నా వచ్చారు.", "Both my parents came.")).toBe(true);
    expect(numbersMatch("ముగ్గురం వెళ్ళాం.", "Both of us went.")).toBe(false);
  });
});

describe("Telugu number words with endings", () => {
  it("reads ordinals, ages, times, compounds and people", () => {
    expect(teluguNumbers("అది కూడా ఐదో తరగతి వరకే.")).toEqual([5]);
    expect(teluguNumbers("రోజూ నాలుగింటికే లేచేది.")).toEqual([4]);
    expect(teluguNumbers("సైన్యంలో పదిహేనేళ్ళు పనిచేశాడు.")).toEqual([15]);
    expect(teluguNumbers("నాకు పదహారేళ్ళు, మీ తాతయ్యకి ఇరవై రెండు.")).toEqual([16, 22]);
    expect(teluguNumbers("పదిమంది వచ్చారు, ఐదుగురు పిల్లలు, ముగ్గురం వెళ్ళాం, రెండుసార్లు")).toEqual([10, 5, 3, 2]);
  });

  it("reads hundreds, thousands, lakhs and halves", () => {
    expect(teluguNumbers("మూడొందల యాభై రూపాయలు")).toEqual([350]);
    expect(teluguNumbers("రెండు వేల ఐదు వందలు")).toEqual([2500]);
    expect(teluguNumbers("యాభై వేలకి కొన్నాం")).toEqual([50000]);
    expect(teluguNumbers("రెండు లక్షలు")).toEqual([200000]);
    expect(teluguNumbers("నూట ఇరవై")).toEqual([120]);
    expect(teluguNumbers("ఒకటిన్నర గంట, రెండున్నర ఏళ్ళు, అర గంట")).toEqual([1.5, 2.5, 0.5]);
  });

  it("leaves ordinary words alone", () => {
    for (const text of ["ఒక రోజు", "మా రెండో వాడు వచ్చాడు", "పదిలంగా ఉంచాను", "ఏడుపు వచ్చింది", "అరటి పండు", "ఆరోగ్యం", "ఏడాది తర్వాత", "పదవి", "వందనం"]) {
      expect(teluguNumbers(text)).toEqual([]);
    }
  });

  it("matches digits with words, and still catches a changed number", () => {
    expect(numbersMatch("నాకు పదహారేళ్ళు, మీ తాతయ్యకి ఇరవై రెండు.", "I was 16 and your grandfather was twenty-two.")).toBe(true);
    expect(numbersMatch("ఐదో తరగతి వరకే.", "Only up to the fifth class.")).toBe(true);
    expect(numbersMatch("ఐదో తరగతి వరకే.", "Only up to seventh class.")).toBe(false);
    expect(numbersMatch("రోజూ నాలుగింటికే లేచేది.", "She got up at 4:00 every day.")).toBe(true);
    expect(numbersMatch("రోజూ నాలుగింటికే లేచేది.", "She got up at five every day.")).toBe(false);
    expect(numbersMatch("మూడున్నర గంటలు నడిచాం.", "We walked for three and a half hours.")).toBe(true);
    expect(numbersMatch("మూడున్నర గంటలు నడిచాం.", "We walked for three hours.")).toBe(false);
    expect(numbersMatch("మా రెండో వాడు పట్నంలో ఉంటాడు.", "My second son lives in the city.")).toBe(true);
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

describe("broken Telugu", () => {
  const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
  it("rejects sentences no one would say", () => {
    for (const q of [
      "అమ్మమ్మ, ఆ లాంతరు ఎలా ఉందా?", "మీరు బడికి ఏ వేసుకుని వెళ్ళేవారు?", "మీరు ఇంకా ఎవరిని చూశారా?", "అక్కడ ఏం జరిగి?", "ఎప్పుడు అమ్మమ్మ బడికి వెళ్ళేవారు?",
      "ఆయన ఎక్కడ పనిచేశారో?", "అమ్మమ్మ, అది ఎక్కడ అమ్మమ్మ?", "ఆ రోజుల్లో అమ్మమ్మ సినిమా టికెట్ ఎంత?", "ఆ సినిమా పేరు ఏమైనా గుర్తుంది?",
      "అమ్మమ్మ, ఆ 15 ఏళ్ళు ఎలా ఉండేది?", "మీ నానమ్మ ఎప్పుడు చేసేవారు?", "పెళ్ళప్పుడు ఎక్కడ జరిగింది?",
    ]) expect(isBrokenTelugu(q, elder), q).toBe(true);
  });
  it("leaves good questions alone", () => {
    for (const q of [
      "ఆ లాంతరు ఎలా ఉండేది, అమ్మమ్మా?", "బడికి ఏం వేసుకుని వెళ్ళేవారు?", "ఆయన ఎలా ఉండేవారో గుర్తుందా?", "అది ఎవరి పెళ్ళి?",
      "ఏ ఊరికి వెళ్ళారు?", "ఇంకేమైనా గుర్తుందా?", "ఎవరైనా వచ్చారా?", "ఆ చెట్టు ఇప్పుడు ఉందా?", "మీరు ఏ పాట పాడారు?",
      "ఆ రోజుల్లో ఎలా ఉండేది?", "మీ నానమ్మ ఆ పులిహోర ఎక్కడ చేసేవారు?", "తర్వాత ఏం చేశారు?",
    ]) expect(isBrokenTelugu(q, elder), q).toBe(false);
  });
  it("refuses to point at a person", () => {
    const q = { te: "ఆ సుశీల నగరంలో ఎలా ఉండేవారు?", en: "How did Susheela live in the city?", detail: "సుశీల" };
    expect(guardQuestion(q, "సుశీల పట్నం వెళ్ళింది.", elder)).toContain("disrespectful");
    expect(guardQuestion({ ...q, te: "ఆ సుశీలకు పట్నంలో ఇల్లు ఉందా?" }, "సుశీల పట్నం వెళ్ళింది.", elder)).toContain("disrespectful");
    expect(guardQuestion({ ...q, te: "మీ సుశీల నగరంలో ఎలా ఉండేవారు?" }, "సుశీల పట్నం వెళ్ళింది.", elder)).toContain("disrespectful");
    expect(guardQuestion({ ...q, te: "సుశీల నగరంలో ఎలా ఉండేవారు?" }, "సుశీల పట్నం వెళ్ళింది.", elder)).not.toContain("disrespectful");
  });
  it("refuses a question that says we", () => {
    const we = { te: "ఆ ముగ్గురం ఏ రంగు వేసుకునేవాళ్ళం?", en: "What colour did we three wear?", detail: "రంగు" };
    expect(guardQuestion(we, "మేము ముగ్గురం ఒకే రంగు వేసుకునేవాళ్ళం.", elder)).toContain("first_person");
  });
  it("wants the English to ask the same thing", () => {
    const said = "మేము చెప్పులు వేసుకునే వెళ్ళేవాళ్ళం కాదు.";
    const how = { te: "ఎలా వేసుకుని వెళ్ళేవారు?", en: "What did you wear, Ammamma?", detail: "వేసుకునే" };
    expect(guardQuestion(how, said, elder)).toContain("gloss");
    expect(guardQuestion({ ...how, te: "ఏం వేసుకుని వెళ్ళేవారు?" }, said, elder)).not.toContain("gloss");
    expect(guardQuestion({ te: "ఆ బడి ఎలా ఉండేది?", en: "What was that school like?", detail: "బడి" }, "ఆ బడి దూరం.", elder)).not.toContain("gloss");
  });
  it("counts people inside a longer word", () => {
    expect(teluguNumbers("ఆ పదిమందిలో ఎవరు పెద్ద?")).toEqual([10]);
  });
  it("handles a family name of two words", () => {
    const c = { te: "గంగ అమ్మ, ఆ సైకిల్ ఎలా ఉండేది?", en: "Ganga amma, what was that bicycle like?", detail: "పాత సైకిల్" };
    expect(guardQuestion(c, heard, { te: "గంగ అమ్మ", roman: "Ganga amma" })).toEqual([]);
  });
  it("has open questions that pass its own rules", () => {
    for (const turn of [0, 1]) expect(isBrokenTelugu(openQuestion(elder, turn).te, elder)).toBe(false);
  });
  it("picks the most natural of the questions that passed", () => {
    const c = (te: string) => ({ te, en: "What?", detail: "" });
    const plain = c("ఆ లాంతరు ఎలా ఉండేది?");
    expect(pickQuestion([
      { candidate: c("ఆ లాంతరు వెలుగు ఎలా?"), failures: [], scores: { grammar: 0.6, strange: 0.8 } },
      { candidate: plain, failures: [], scores: { grammar: 0.1, strange: 0.2 } },
    ])).toBe(plain);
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
    // A name like రాము is not a verb ending.
    expect(guardQuestion({ te: "అప్పుడు రాము వయసు ఎంత?", en: "How old was Ramu then?", detail: "రాము" }, "ఒకసారి మా తమ్ముడు రాము నీళ్ళలో జారిపడ్డాడు.", elder)).not.toContain("first_person");
    expect(guardQuestion({ te: "అమ్మమ్మ, ఆ 3 రోజులు ఏం చేశాం?", en: "Ammamma, what did we do those 3 days?", detail: "3 రోజులు" }, "వరదలు వచ్చినప్పుడు మేమంతా గుడిలో 3 రోజులు ఉన్నాం.", elder)).toContain("first_person");
  });

  it("refuses a question whose detail is not in what she said", () => {
    const invented = { te: "ఆ బస్సు ఎక్కడికి వెళ్ళేది?", en: "Where did that bus go?", detail: "బస్సు" };
    expect(guardQuestion(invented, heard, elder)).toContain("not_anchored");
  });

  it("tells talking about a relative from addressing them", () => {
    const said = "మీ తాతయ్యని నేను మొదటిసారి పెళ్ళిలోనే చూశాను.";
    expect(guardQuestion({ te: "అమ్మమ్మ, తాతయ్య ఎలా ఉండేవారు?", en: "Ammamma, what was Grandpa like?", detail: "తాతయ్యని" }, said, elder)).not.toContain("address");
    // Addressing her as తాతయ్య is still wrong.
    expect(guardQuestion({ te: "తాతయ్య, పెళ్ళి ఎక్కడ జరిగింది?", en: "Tatayya, where was the wedding?", detail: "పెళ్ళిలోనే" }, said, elder)).toContain("address");
    // Her own grandmother ("మా నానమ్మ") is "మీ నానమ్మ"; a bare నానమ్మ would be the grandchild's.
    const pulihora = "మా నానమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.";
    expect(guardQuestion({ te: "అమ్మమ్మ, నానమ్మ ఎక్కడ చేశారు?", en: "Ammamma, where did Nanamma make it?", detail: "పులిహోర" }, pulihora, elder)).toContain("address");
    expect(guardQuestion({ te: "అమ్మమ్మ, మీ నానమ్మ ఎక్కడ చేశారు?", en: "Ammamma, where did your grandmother make it?", detail: "పులిహోర" }, pulihora, elder)).not.toContain("address");
  });

  it("refuses a relative mirrored back with మీ", () => {
    const said = "పెళ్ళప్పుడు నాకు 16 ఏళ్ళు, మీ తాతయ్యకి 22.";
    const mirrored = { te: "అమ్మమ్మ, మీ తాతయ్య ఎలా ఉండేవారు?", en: "Ammamma, what was your grandfather like?", detail: "తాతయ్యకి" };
    expect(guardQuestion(mirrored, said, elder)).toContain("mirrored");
    expect(guardQuestion({ ...mirrored, te: "అమ్మమ్మ, తాతయ్య ఎలా ఉండేవారు?", en: "Ammamma, what was Grandpa like?" }, said, elder)).not.toContain("mirrored");
    // Her "మా అమ్మ" is her own mother; "మీ అమ్మ" back is right.
    expect(guardQuestion({ te: "మీ అమ్మ ఎక్కడ ఉండేవారు?", en: "Where did your mother live?", detail: "అమ్మ" }, "మా అమ్మ రోజూ నీళ్ళు తెచ్చేది.", elder)).not.toContain("mirrored");
  });

  it("falls back to a plainer question only when its single fault is being general", () => {
    const plain = { te: "అమ్మమ్మ, పెళ్ళి ఎక్కడ జరిగింది?", en: "Ammamma, where was the wedding?", detail: "పెళ్ళి" };
    const wrong = { te: "అమ్మమ్మ, పెళ్ళి ఎవరు చేశారు?", en: "Ammamma, who arranged it?", detail: "పెళ్ళి" };
    const verdicts = [
      { candidate: wrong, failures: ["generic" as const, "wrong_fact" as const], scores: { generic: 0.5 } },
      { candidate: plain, failures: ["generic" as const], scores: { generic: 0.8 } },
    ];
    expect(pickQuestion(verdicts)).toBeNull();
    expect(pickPlainer(verdicts)).toBe(plain);
    expect(pickPlainer([{ candidate: wrong, failures: ["assumes_outcome"], scores: {} }])).toBeNull();
    // Asking what was just said is never shown.
    const repeat = { te: "అమ్మమ్మ, ఆ చెట్టు ఎక్కడ ఉండేది?", en: "Ammamma, where was that tree?", detail: "చెట్టు" };
    expect(pickPlainer([
      { candidate: repeat, failures: ["answered"], scores: { generic: 0.1 } },
      { candidate: plain, failures: ["generic"], scores: { generic: 0.8 } },
    ])).toBe(plain);
    expect(pickPlainer([{ candidate: repeat, failures: ["answered"], scores: { generic: 0.1 } }])).toBeNull();
    expect(rejectionNotes(verdicts)[0]).toMatch(/too general.*fact wrong|fact wrong.*too general/);
  });

  it("prefers three to six words", () => {
    const long = { te: "అమ్మమ్మ, మీరు రోజూ ఆ పాత సైకిల్ మీద స్కూల్ కి ఎలా వెళ్ళేవారు?", en: "x?", detail: "" };
    expect(pickQuestion([{ candidate: long, failures: [], scores: {} }, { candidate: ok, failures: [], scores: {} }])).toBe(ok);
    expect(pickQuestion([{ candidate: ok, failures: ["generic"], scores: {} }])).toBeNull();
  });
});

describe("roman reading", () => {
  const te = "అమ్మమ్మ, ఆ సైకిల్ ఎలా ఉండేది?";

  it("is gentle after a death, without mistaking a closed school for one", () => {
    expect(isKind("తాతయ్య ఎలా పోయారు?", "మీ తాతయ్య చనిపోయారు.")).toBe(false);
    expect(isKind("తాతయ్య ఎలా ఉండేవారు?", "మీ తాతయ్య చనిపోయారు.")).toBe(true);
    expect(aboutThem("ఆ పాత బడి ఇప్పుడు లేదు.", elder)).toBeNull();
    const c = { te: "బస్సులు ఎందుకు లేవు?", roman: "", en: "Why were there no buses?", detail: "బస్సులు లేవు" };
    expect(guardQuestion(c, "అప్పట్లో బస్సులు లేవు.", elder)).not.toContain("informal");
  });

  it("knows the order of ఎలా and what it asks about", () => {
    expect(isBrokenTelugu("ఆ గంజి ఎలా రుచి ఉండేది?", elder)).toBe(true);
    expect(isBrokenTelugu("ఆ సైకిల్ ఏ ఊరు తెచ్చారు?", elder)).toBe(true);
    expect(isBrokenTelugu("ఆ పది రూపాయలు ఎలా ఉండేవి?", elder)).toBe(true);
    expect(isBrokenTelugu("ఆ పది రూపాయలతో ఏం కొన్నారు?", elder)).toBe(false);
    expect(isBrokenTelugu("ఆ సైకిల్ ఏ ఊరి నుంచి తెచ్చారు?", elder)).toBe(false);
    expect(isBrokenTelugu("ఆ ఉల్లిపాయలు ఎక్కడ ఇంత ఖరీదు అయ్యేవో?", elder)).toBe(true);
    expect(isBrokenTelugu("ఆ గంజి రుచి ఎలా ఉండేది?", elder)).toBe(false);
  });

  it("does not ask who did what she just said she did herself", () => {
    const c = { te: "మల్లె చెట్టుకి ఎవరు నీళ్ళు పోశారు?", roman: "", en: "Who watered the jasmine tree?", detail: "మల్లె చెట్టుకి" };
    expect(guardQuestion(c, "పొద్దున్నే మల్లె చెట్టుకి నీళ్ళు పోశాను.", elder)).toContain("who_told");
    expect(guardQuestion(c, "పొద్దున్నే మల్లె చెట్టుకి నీళ్ళు పోశారు.", elder)).not.toContain("who_told");
  });

  it("reads a whole line letter by letter, for people who cannot read the script", () => {
    expect(letterReading("ఇంటి ముందు నాటారు కన్నా. ఇప్పుడు అక్కడ కూర్చోవాలని ఉంది.", elder)).toBe("Inti mundu naataaru kannaa. Ippudu akkada koorchovaalani undi.");
  });

  it("writes long vowels where the Telugu has them, and leaves the family's own word alone", () => {
    expect(lengthenVowels("Ammamma, mokalu noppi enduku vachindi?", "అమ్మమ్మ, మోకాలు నొప్పి ఎందుకు వచ్చింది?", "Ammamma")).toBe("Ammamma, mokaalu noppi enduku vachindi?");
    expect(lengthenVowels("Pillalaki pathalu ela cheppevaru?", "పిల్లలకి పాఠాలు ఎలా చెప్పేవారు?")).toBe("Pillalaki paathaalu elaa cheppevaaru?");
    // "cycle" has no syllables to line up with, so it stays as people write it.
    expect(lengthenVowels("aekkade", "అక్కడే")).toBe("akkade");
    expect(lengthenVowels("Mi cycle", "మీ సైకిల్")).toBe("Mee cycle");
  });

  it("is easy to say: numbers as words, ఏ as ye, and the name set off", async () => {
    const say = async (te: string, roman: string) => (await chooseRoman(te, elder, roman, async () => null)).roman;
    expect(await say("ఆ 3 రోజులు ఎలా గడిచాయి?", "Aa 3 rojulu ela gadichayi?")).toBe("Aa moodu rojulu elaa gadichaayi?");
    expect(await say("ఏ మందులు ఇచ్చారు?", "Ee mandulu ichcharu?")).toBe("Ye mandulu ichchaaru?");
    expect(setOffAddress("అమ్మమ్మ ఏం వేసుకుని వెళ్ళేవారు?", "అమ్మమ్మ")).toBe("అమ్మమ్మ, ఏం వేసుకుని వెళ్ళేవారు?");
    expect(setOffAddress("ఎక్కడ జరిగింది అమ్మమ్మ?", "అమ్మమ్మ")).toBe("ఎక్కడ జరిగింది, అమ్మమ్మ?");
    expect(setOffAddress("Ammamma, em chesaaru?", "Ammamma")).toBe("Ammamma, em chesaaru?");
  });

  it("writes long vowels the easy way and parts the name from the verb", async () => {
    const say = async (te: string, roman: string) => (await chooseRoman(te, elder, roman, async () => null)).roman;
    expect(await say("కరెంటు ఎందుకు లేదు?", "Karentu enduku leedu?")).toBe("Karentu enduku ledu?");
    expect(await say("మీ బడి ఎక్కడ ఉండేది?", "Mii badi ekkada undedi?")).toBe("Mee badi ekkada undedi?");
    expect(addressed("అది ఎప్పుడు పంపించారమ్మమ్మ?", "Adi eppudu pampincharammamma?", elder))
      .toEqual({ te: "అది ఎప్పుడు పంపించారు, అమ్మమ్మ?", roman: "Adi eppudu pampincharu, Ammamma?" });
  });

  it("does not add a syllable to a name", () => {
    expect(readingPasses("Ramanammamma eppudu pampincharu?", "రమణమ్మ ఎప్పుడు పంపించారు?", elder)).toBe(false);
    expect(readingPasses("Ramanamma eppudu pampincharu?", "రమణమ్మ ఎప్పుడు పంపించారు?", elder)).toBe(true);
    expect(plainLetters("mee ulllo")).toBe("mee ullo");
  });

  it("drops capitals inside words", () => {
    expect(plainLetters("Ammamma, aa neeLLu ekkaDi nunchi?")).toBe("Ammamma, aa neellu ekkadi nunchi?");
  });

  it("joins a name written apart", async () => {
    const te = "అమ్మమ్మ, ఆ బడి ఎక్కడ ఉండేది?";
    expect((await chooseRoman("ఆ పాత పాట ఎక్కడ విన్నారు?", elder, "Aa pata pata ekkada vinnaru?", async () => null)).roman).toBe("Aa paatha paata ekkada vinnaaru?");
    const r = await chooseRoman(te, elder, "Amma amma, aa badi ekkada undedi?", async () => null);
    expect(r).toEqual({ roman: "Ammamma, aa badi ekkada undedi?", source: "model" });
  });

  it("rejects looping, wrong-word and wrong-ending readings", () => {
    expect(isSaneRoman("Aa cycle ela kaiththirundhirundhirundhirundhi", te)).toBe(false);
    expect(isSaneRoman("Ammamma, aa cycle eselaa kaatuundi?", te)).toBe(false);
    // Seen on the live service: the ending does not match తడిశాయి.
    expect(isSaneRoman("Ammamma, aa pustakalu eni tadiyaasina?", "అమ్మమ్మ, ఆ పుస్తకాలు ఎన్ని తడిశాయి?")).toBe(false);
    expect(isSaneRoman("Ammamma, aa pustakalu enni tadisaayi?", "అమ్మమ్మ, ఆ పుస్తకాలు ఎన్ని తడిశాయి?")).toBe(true);
    // A dropped or changed final vowel is a different word.
    expect(readingPasses("Ammamma, thatayy ela kanipincharu?", "అమ్మమ్మ, తాతయ్య ఎలా కనిపించారు?", elder)).toBe(false);
    expect(readingPasses("Ammamma, aa neellu ekkada nunchi techhevaaru?", "అమ్మమ్మ, ఆ నీళ్ళు ఎక్కడి నుంచి తెచ్చేవారు?", elder)).toBe(false);
    // The informal ending is not a reading of the respectful one.
    expect(readingPasses("Ammamma meeru eppudu tinnavu?", "అమ్మమ్మ మీరు ఎప్పుడు తిన్నారు?", elder)).toBe(false);
  });

  it("accepts learners' spellings and scholarly accents, but not another word", () => {
    expect(readingPasses("Ammamma, aame rojoo poddunne lechevaara?", "అమ్మమ్మ, ఆమె రోజూ పొద్దున్నే లేచేవారా?", elder)).toBe(true);
    expect(readingPasses("Tatayya, mee inti mundu ekkada undedi?", "తాతయ్య, మీ ఇంటి ముందు ఎక్కడ ఉండేది?", { te: "తాతయ్య", roman: "Tatayya" })).toBe(true);
    // An English spelling is not how the Telugu word is read aloud; the letter reading "saikil" is shown instead.
    expect(readingPasses("Ammamma, aa cycle ekkada undi?", "అమ్మమ్మ, ఆ సైకిల్ ఎక్కడ ఉంది?", elder)).toBe(false);
    expect(readingPasses("Ammamma, aa lantaru velugu ela ayyundi?", "అమ్మమ్మ, ఆ లాంతరు వెలుగు ఎలా ఉండేది?", elder)).toBe(false);
    expect(plainLetters("mīru enta bhayapaḍāru")).toBe("miiru enta bhayapadaaru");
    expect(readingPasses("Ammamma, mīru enta bhayapaḍāru?", "అమ్మమ్మ, మీరు ఎంత భయపడ్డారు?", elder)).toBe(true);
  });

  it("uses the model's reading first and asks for transliteration only when it fails", async () => {
    let asked = 0;
    const transliterate = async () => {
      asked++;
      return "Amma, aa saikil ela undedi?";
    };
    expect(await chooseRoman(te, elder, "Ammamma, aa saikil ela undedi?", transliterate)).toEqual({ roman: "Ammamma, aa saikil elaa undedi?", source: "model" });
    expect(asked).toBe(0);
    expect(await chooseRoman(te, elder, "Aa cycle eselaa kaatuundi?", transliterate)).toEqual({ roman: "Ammamma, aa saikil elaa undedi?", source: "transliteration" });
    expect(asked).toBe(1);
    expect(await chooseRoman(te, elder, null, async () => null)).toEqual({ roman: "Ammamma, aa saikil elaa undedi?", source: "letters" });
  });

  it("always shows a reading that passes the check against the Telugu", () => {
    for (const q of ["అమ్మమ్మ, ఆ బడి ఎక్కడ ఉండేది?", "తాతయ్య, 2 అణాలు అంటే ఎంత?", "నానమ్మ, ఆ పదిమంది ఎవరు?", "అమ్మమ్మ, ఆ సైకిల్ ఏ రంగులో ఉండేది?"]) {
      const e = { te: q.split(",")[0]!, roman: "Elder" };
      expect(isSaneRoman(roughReading(q, e), q, e)).toBe(true);
    }
  });

  it("puts the family's word into an English address, and only there", () => {
    expect(restoreAddressEn("Grandma, how did Ramu get out?", elder)).toBe("Ammamma, how did Ramu get out?");
    expect(restoreAddressEn("Where was that school, Amma?", elder)).toBe("Where was that school, Ammamma?");
    expect(restoreAddressEn("Did your mother cook?", elder)).toBe("Did your mother cook?");
    expect(restoreAddressEn("Where did Grandma's mother fetch water from?", elder)).toBe("Where did Grandma's mother fetch water from?");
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
