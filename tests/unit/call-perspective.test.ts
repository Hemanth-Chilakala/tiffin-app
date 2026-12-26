import { describe, expect, it } from "vitest";
import { AMMAMMA, flawed, ownMother, persona } from "../../src/lib/server/call";
import { codeReasons, dearInstead } from "../../src/lib/server/checks/meaning";
import { guardQuestion, isKind, kindly, ownRelative, pickQuestion } from "../../src/lib/server/checks/question";
import { ownership, speakerNamed } from "../../src/lib/server/checks/possessive";
import { nameAsSaid } from "../../src/lib/server/listen";
import { situationFromWords } from "../../src/lib/server/checks/situation";

describe("the speaker changes between a meaning and a suggestion", () => {
  it("catches reversed possessives even if the model missed them", () => {
    expect(codeReasons("మీ నాన్నగారు కూడా ఇలాగే కొత్త పనికి వెళ్ళారు.", "My father also went to a new job like this.")).toContain("changed");
    expect(codeReasons("మా సైకిల్ పోయింది.", "Your bicycle is gone.")).toContain("changed");
    expect(codeReasons("నా ఫోన్ పోయింది.", "Our phone is gone.")).toEqual([]);
  });

  it("repairs only clear reversals and flags ambiguity", () => {
    expect(ownership("మీ నాన్నగారు నా ఫోన్ తీసుకున్నారు.", "My father took your phone.").english).toBe("Your father took my phone.");
    expect(ownership("నా సైకిల్, నీ సైకిల్.", "Your bike and my bike.")).toEqual({ english: "Your bike and my bike.", mismatch: true });
    expect(ownership("మీ నాన్నగారు మా నాన్నతో వచ్చారు.", "My father came.").mismatch).toBe(true);
    expect(ownership("నా సైకిల్, నీ సైకిల్.", "My bike.").mismatch).toBe(true);
  });

  it("does not ask about a topic she explicitly closed, even with other news", () => {
    const heard = "ఆ గొడవ గురించి అడగకు, నేను పప్పు చేశాను.";
    expect(situationFromWords(heard).is.doNotAsk).toBe(true);
    expect(isKind("ఆ గొడవ ఎందుకు జరిగింది?", heard)).toBe(false);
  });

  it("does not turn her own sick father into the learner's father", () => {
    const heard = "నా నాన్నకి జ్వరం వచ్చింది.";
    expect(kindly(heard, AMMAMMA)?.question.en).toBe("Ammamma, how is your father now?");
  });

  it("changes your studies to my studies in all three readings", () => {
    const heard = "ఆమె నీ చదువు గురించి అడిగింది.";
    const q = { te: "ఆమె మీ చదువు గురించి ఏం అడిగారు?", en: "What did she ask about your studies?", roman: "Aame mee chaduvu gurinchi em adigaaru?" };
    const changed = ownRelative(q, heard);
    expect(changed).toEqual({ te: "ఆమె నా చదువు గురించి ఏం అడిగారు?", en: "What did she ask about my studies?", roman: "Aame naa chaduvu gurinchi em adigaaru?" });
    expect(guardQuestion({ ...changed, detail: "చదువు" }, heard, AMMAMMA)).toEqual([]);
  });

  it("does not give the learner's Monday trip to Ammamma", () => {
    const heard = "నాకు మొదటిసారి టీచర్‌గా ఉద్యోగం వచ్చినప్పుడు సంతోషం వేసింది. నువ్వు సోమవారం వెళ్ళేటప్పుడు మంచి భోజనం తిని వెళ్ళు.";
    expect(guardQuestion({ te: "సోమవారం ఏ సమయానికి వెళ్తున్నారు?", en: "At what time are you going on Monday?", detail: "సోమవారం" }, heard, AMMAMMA)).toContain("wrong_person");
    expect(guardQuestion({ te: "టీచర్‌గా ఎక్కడ పని చేశారు?", en: "Where did you work as a teacher?", detail: "టీచర్‌గా" }, heard, AMMAMMA)).toEqual([]);
    expect(guardQuestion({ te: "సోమవారం ఎక్కడికి వెళ్తారు?", en: "Where will you go on Monday?", detail: "సోమవారం" }, "సోమవారం వెళ్తావు కదా కన్నా!", AMMAMMA)).toContain("wrong_person");
    expect(guardQuestion({ te: "ఎప్పుడు వస్తున్నారు?", en: "When are you coming?", detail: "వస్తావు" }, "జనవరిలో వస్తావు కదా కన్నా!", AMMAMMA)).toContain("wrong_person");
  });

  it("breaks a tie against two whys in a row", () => {
    const why = { candidate: { te: "ఆ పాటలు ఎందుకు పాడారు?", en: "Why did you sing those songs?", detail: "పాటలు" }, failures: [], scores: {} };
    const where = { ...why, candidate: { ...why.candidate, te: "ఆ పాటలు ఎక్కడ పాడారు?", en: "Where did you sing those songs?" } };
    expect(pickQuestion([why, where], "ఆ పాటలు పాడాను.", "అక్కడికి ఎందుకు వెళ్ళారు?")).toBe(where.candidate);
  });
});

describe("Ammamma's own words", () => {
  it("keeps a learner's greeting out of the prompt and the answer", () => {
    expect(flawed("పూజారి గారు తాగారు, హాయ్ గ్రాండ్మా!", [])).toBe(true);
    expect(flawed("తిన్నాను, అమ్మమ్మా.", [])).toBe(true);
    expect(flawed("నీకు తెలుగు నేర్చుకోవడం ఎలా వెళ్తోంది?", [])).toBe(true);
    expect(persona(7)).not.toMatch(/హాయ్ గ్రాండ్మా|hi grandma/i);
  });

  it("keeps her name, home, children, cooking teacher and festival the same on different days", () => {
    for (const day of [0, 7]) {
      for (const fact of ["సీతమ్మ", "డెబ్బై నాలుగు", "విజయవాడ", "ముగ్గురు పిల్లలు", "మా అమ్మ వంట నేర్పింది", "సంక్రాంతి"]) {
        expect(persona(day)).toContain(fact);
      }
    }
  });
});

describe("the elder is the one speaking", () => {
  const ammamma = { te: "అమ్మమ్మ", roman: "Ammamma" };
  it("her mother is not her: the line every visitor hears in the sample story", () => {
    expect(speakerNamed("అమ్మ ఏమీ అనలేదు. వేడివేడి పాలు ఇచ్చింది.", "Ammamma did not say anything. She gave me hot milk.", ammamma)).toEqual({
      english: "My mother did not say anything. She gave me hot milk.", mismatch: false,
    });
    expect(speakerNamed("మా అమ్మ నేర్పింది.", "It was Ammamma who taught me.", ammamma).english).toBe("It was my mother who taught me.");
  });
  it("flags her name where nothing says who was meant, and leaves real uses alone", () => {
    expect(speakerNamed("ఇంటికి నడిచాను.", "Ammamma walked home.", ammamma).mismatch).toBe(true);
    expect(speakerNamed("మా అమ్మమ్మ చెప్పింది.", "My Ammamma told me.", ammamma).mismatch).toBe(false);
    expect(speakerNamed("అమ్మ పాలు ఇచ్చింది.", "Mother gave me milk.", ammamma)).toEqual({ english: "Mother gave me milk.", mismatch: false });
  });
  it("a name in a question is the one she said", () => {
    const q = (te: string, en: string) => nameAsSaid({ te, en, roman: "x" }, "మా చెల్లెలు సుశీల పట్నంలో పనిచేసింది. మా అమ్మ కూడా.");
    expect(q("ఆ సుశీలమ్మకు ఆ ఉద్యోగం నచ్చిందా?", "Did that Susheela like that job?")).toEqual({ te: "సుశీలకు ఆ ఉద్యోగం నచ్చిందా?", en: "Did Susheela like that job?", roman: "" });
    const same = { te: "అమ్మమ్మ, ఆ ఆదివారం ఏం చేశారు?", en: "Ammamma, what did you do that Sunday?", roman: "x" };
    expect(q(same.te, same.en)).toEqual(same);
    expect(nameAsSaid({ te: "లక్ష్మమ్మ ఏమన్నారు?", en: "What did Lakshmamma say?", roman: "x" }, "లక్ష్మమ్మ వచ్చింది.").te).toBe("లక్ష్మమ్మ ఏమన్నారు?");
  });
  it("naannaa said to the grandchild is only dear, and a father stays a father", () => {
    expect(dearInstead("సరే నాన్నా, జాగ్రత్త.")).toBe("సరే కన్నా, జాగ్రత్త.");
    expect(dearInstead("మీ నాన్నారు వచ్చారు. నాన్న వెళ్ళారు.")).toBe("మీ నాన్నారు వచ్చారు. నాన్న వెళ్ళారు.");
  });
  it("her mother is hers, in her Telugu and in the English", () => {
    expect(ownMother("మొదటి జీతంతో అమ్మకి చీర కొన్నాను.")).toBe("మొదటి జీతంతో మా అమ్మకి చీర కొన్నాను.");
    for (const te of ["మీ అమ్మ వచ్చింది. అమ్మ బాగుంది.", "అమ్మమ్మ ఇక్కడే ఉంది.", "అమ్మా, బాగున్నాను.", "పక్కింటి సుజాత అమ్మ వచ్చింది."]) expect(ownMother(te)).toBe(te);
    expect(speakerNamed("మా అమ్మకి ఎర్ర చీర కొన్నాను.", "I bought your grandmother an red saree.", ammamma).english).toBe("I bought my mother a red saree.");
    expect(speakerNamed("ఒక గంట పట్టింది.", "It took an hour.", ammamma).english).toBe("It took an hour.");
    expect(flawed("మొదటి జీతంతో మీ అమ్మకి చీర కొన్నాను.", [])).toBe(true);
  });
  it("an uncle is an uncle", () => {
    expect(speakerNamed("మీ మావయ్య తినేశాడు.", "Your uncle-in-law ate them.", ammamma).english).toBe("Your uncle ate them.");
    expect(speakerNamed("మీ మావయ్య తినేశాడు.", "Your brother-in-law ate them.", ammamma).english).toBe("Your uncle ate them.");
    expect(speakerNamed("మీ మావయ్య, మా బావ తినేశారు.", "Your uncle and my brother-in-law ate them.", ammamma).english).toBe("Your uncle and my brother-in-law ate them.");
  });
});
