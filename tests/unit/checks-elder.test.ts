import { describe, expect, it } from "vitest";
import { letterReading } from "../../src/lib/server/roman";
import { aboutThem, guardQuestion, isKind, kindly, moreQuestion, ownRelative } from "../../src/lib/server/checks/question";
import { situationFromWords } from "../../src/lib/server/checks/situation";
import { restoreAddressEn } from "../../src/lib/server/roman";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const dad = { te: "నాన్న", roman: "Naanna" };
const heard = "మీ నాన్న నిన్న ఇంటికి వచ్చారు.";
const check = (te: string, family = elder, said = heard) =>
  guardQuestion({ te, en: "When did Dad come home?", detail: "ఇంటికి" }, said, family);

describe("addressing an elder", () => {
  it.each(["నాన్న", "నాన్నా", "నాన్నగారు", "నాన్నగారూ"])("keeps %s out of another elder's address", (name) => {
    expect(check(`${name}, ఇంటికి ఎప్పుడు వచ్చారు?`)).toContain("address");
    expect(check(`ఇంటికి ఎప్పుడు వచ్చారు, ${name}?`)).toContain("address");
    expect(check(`${name}, ఇంటికి ఎప్పుడు వచ్చారు?`, dad)).not.toContain("address");
  });

  it("keeps a father who was mentioned as a relative", () => {
    expect(check("నాన్న ఇంటికి ఎప్పుడు వచ్చారు?")).not.toContain("address");
    expect(check("నాన్నగారు ఇంటికి ఎప్పుడు వచ్చారు?")).not.toContain("address");
    expect(check("మీ నాన్నగారు ఇంటికి ఎప్పుడు వచ్చారు?", elder, "మా నాన్న ఇంటికి వచ్చారు.")).not.toContain("address");
    expect(check("మీ నాన్నగారు ఇంటికి ఎప్పుడు వచ్చారు?")).toContain("mirrored");
  });

  it("repairs only an English address", () => {
    expect(restoreAddressEn("Naannagaaru, when did Dad come?", elder)).toBe("Ammamma, when did Dad come?");
    expect(restoreAddressEn("When did my father come, Dad?", elder)).toBe("When did my father come, Ammamma?");
  });

  it.each(["తింటావ్", "వచ్చావ్", "తిను", "వెళ్ళు", "వెళ్లు"])("blocks singular %s", (verb) => {
    expect(check(`అమ్మమ్మ, ఇప్పుడు ${verb}?`)).toContain("informal");
  });
  it.each(["తింటారు", "వచ్చారు", "తినండి", "వెళ్ళండి", "వెళ్లండి"])("allows respectful %s", (verb) => {
    expect(check(`అమ్మమ్మ, ఇప్పుడు ${verb}?`)).not.toContain("informal");
  });
});

describe("loss and ordinary journeys", () => {
  it.each(["మీ తాతయ్య పోయి రెండేళ్ళయింది.", "ఆయన పోయి రెండేళ్లయింది.", "తాతయ్య పోయి రెండు ఏళ్ళు అయింది."])("recognises %s", (said) => {
    expect(aboutThem(said, elder)).not.toBeNull();
    expect(isKind("ఆయన ఎప్పుడు పోయారు?", said)).toBe(false);
    expect(isKind("ఆయన ఎలా ఉండేవారు?", said)).toBe(true);
  });
  it("names the one relative who has gone, as the grandchild would", () => {
    expect(aboutThem("మీ తాతయ్య పోయి రెండేళ్లయింది కన్నా.", elder)).toEqual({ te: "అమ్మమ్మ, తాతయ్య ఎలా ఉండేవారు?", roman: "Ammamma, taatayya elaa undevaaru?", en: "Ammamma, what was my grandfather like?" });
    expect(aboutThem("మా నాన్న చనిపోయారు.", elder)?.en).toBe("Ammamma, what was your father like?");
    const both = "మీ తాతయ్య, మా అన్నయ్య ఇద్దరూ ఇప్పుడు లేరు.";
    const died = situationFromWords(both);
    expect(aboutThem(both, elder, { ...died, is: { ...died.is, loss: true } })?.en).toContain("what were they like");
  });
  it("does not ask how a death happened", () => {
    expect(isKind("ఎలా జరిగింది?", "మా అన్నయ్య చనిపోయారు.")).toBe(false);
  });
  it.each(["పొలానికి పోయి వచ్చాను.", "మా అబ్బాయి అమెరికాకి పోయి రెండేళ్లయింది.", "కరెంటు పోయి రెండేళ్లయింది."])("allows %s", (said) => {
    expect(aboutThem(said, elder)).toBeNull();
    expect(isKind("ఎలా జరిగింది?", said)).toBe(true);
  });
});

describe("care before curiosity", () => {
  const en = (said: string) => kindly(said, elder)?.question.en;
  it("answers bad news with care, written by hand", () => {
    expect(en("నిన్న రాత్రి నుంచి జ్వరంగా ఉంది, మందు వేసుకున్నాను.")).toContain("how is it now");
    expect(en("మోకాళ్ళు నొప్పిగా ఉన్నాయి కన్నా.")).toContain("doctor");
    expect(en("పింఛను ఇంకా పడలేదు, మందులు కొనడానికి డబ్బులు లేవు.")).toContain("can I help");
    expect(en("మీ నాన్నతో గొడవైంది, ఏం జరిగిందో అడగకు.")).toBe("Okay Ammamma, how are you?");
    expect(en("నీకు అసలు నా మీద ధ్యాసే లేదు, ఫోనే చేయవు.")).toContain("when should I call you next");
    expect(en("వారం రోజులైంది రా, ఒక్కసారైనా ఫోను చేశావా?")).toContain("when should I call you next");
    expect(en("అప్పు సంగతి ఇంట్లో ఎవరితోనూ చెప్పొద్దు.")).toBe("Okay Ammamma, how are you?");
    expect(en("కోడలికీ నాకూ మాటలు లేవు, మధ్యలో నువ్వు కలగజేసుకోకు.")).toBe("Okay Ammamma, how are you?");
    expect(en("ఎన్నిసార్లు చెప్పాలి, బండి మీద వెళ్తూ ఫోను ఎత్తకు!")).toBe("Okay Ammamma, what else is new?");
    expect(en("మీ మావయ్య మొన్న చనిపోయారు, అత్తయ్య ఒక్కతే ఉంది.")).toBe("Ammamma, how are you?");
  });
  it.each([
    "చిన్నప్పుడు నాకు జ్వరం వస్తే అమ్మ కషాయం ఇచ్చేది.", "జ్వరం తగ్గింది కన్నా.", "వాన ఎంత పడిందో అడగకు!", "మీ మావయ్య ఫోన్ చేయలేదు.", "పులిహోర చేశాను.",
    "మీ తాతయ్య పోయి రెండేళ్లయింది కన్నా.",
  ])("leaves %s to the usual questions", (said) => expect(kindly(said, elder)).toBeNull());
  it("asks about the outing when the pain is only in passing", () => {
    expect(kindly("మోకాళ్ళ నొప్పి ఉన్నా గుడికి వెళ్ళాను.", elder)?.first).toBe(false);
  });
  it("never asks why someone is ill", () => {
    expect(isKind("ఆ జ్వరం ఎందుకు వచ్చింది?", "నిన్న నుంచి జ్వరంగా ఉంది.")).toBe(false);
  });
});

describe("whose relative, and when", () => {
  it("takes మీ off the grandchild's own relative in all three readings", () => {
    expect(ownRelative({ te: "మీ మావయ్య ఎలా ఉండేవారు?", roman: "Mee maavayya elaa undevaaru?", en: "What was your uncle like?" }, "మీ మావయ్య చనిపోయారు."))
      .toEqual({ te: "మావయ్య ఎలా ఉండేవారు?", roman: "Maavayya elaa undevaaru?", en: "What was my uncle like?" });
    const hers = { te: "మీ అమ్మ ఎక్కడ ఉండేవారు?", roman: "Mee amma ekkada undevaaru?", en: "Where did your mother live?" };
    expect(ownRelative(hers, "మా అమ్మ రోజూ నీళ్ళు తెచ్చేది.")).toBe(hers);
  });
  it("knows her నీ తాత is the grandchild's own", () => {
    const q = { te: "అప్పుడు మీ తాతగారు ఏం చూశారు?", en: "What was your grandfather looking at then?", detail: "తాత" };
    expect(guardQuestion(q, "నా కళ్లద్దాలు వెతుకుతుంటే నీ తాత నవ్వాడు.", elder)).toContain("mirrored");
  });
  it("refuses a question whose English is in another time", () => {
    const said = "రోజూ పొద్దున్నే చెరువు గట్టు దాకా నడుస్తున్నాను.";
    expect(guardQuestion({ te: "ఆ చెరువు గట్టు ఎలా ఉంది?", en: "What was that pond bank like?", detail: "చెరువు గట్టు" }, said, elder)).toContain("gloss");
    expect(guardQuestion({ te: "ఆ చెరువు గట్టు ఎలా ఉండేది?", en: "What was that pond bank like?", detail: "చెరువు గట్టు" }, said, elder)).not.toContain("gloss");
    // Her mother in a childhood story: ఉన్నారు asks how she is today.
    const mother = (te: string) => guardQuestion({ te, en: "What was your mother like?", detail: "అమ్మ" }, "చిన్నప్పుడు మా అమ్మ రోజూ ఎదురుచూసేది.", elder);
    expect(mother("మీ అమ్మగారు ఎలా ఉన్నారు?")).toContain("gloss");
    expect(mother("మీ అమ్మగారు ఎలా ఉండేవారు?")).not.toContain("gloss");
  });
  it("does not speak of today's pond as if it were long gone", () => {
    const q = { te: "ఆ చెరువు ఎలా ఉండేది?", en: "What was that pond like?", detail: "చెరువు" };
    expect(guardQuestion(q, "ఈ మధ్య పొద్దున్నే చెరువు దాకా నడిచి వస్తున్నాను.", elder)).toContain("tense");
    expect(guardQuestion(q, "చిన్నప్పుడు చెరువు దాకా నడిచేవాళ్ళం.", elder)).not.toContain("tense");
    expect(guardQuestion(q, "మా ఊళ్ళో చెరువు ఎండిపోయింది.", elder)).not.toContain("tense");
    const visit = { te: "ఉగాది పండుగ ఎలా జరుపుకునేవారు?", en: "How did you celebrate Ugadi?", detail: "ఉగాదికి" };
    expect(guardQuestion(visit, "ఉగాదికి మీ అమ్మ ఇక్కడికి వస్తానంది.", elder)).toContain("tense");
    const him = { te: "తాతయ్య ఎలా ఉండేవారు?", en: "What was Grandpa like?", detail: "తాతయ్య" };
    expect(guardQuestion(him, "మీ తాతయ్య ఇప్పుడు లేరు.", elder)).not.toContain("tense");
  });
  it("keeps 'how did you feel then?' for memories", () => {
    const now = [0, 1, 2].map((n) => moreQuestion("ఉగాదికి మీ అమ్మ ఇక్కడికి వస్తానంది.", elder, n).en);
    expect(new Set(now).size).toBe(3);
    for (const en of now) expect(en).toMatch(/tell me more|what else is new|what else did you do today/);
    expect(moreQuestion("చిన్నప్పుడు కాలవలో ఈత కొట్టేవాళ్లం.", elder, 0).en).toContain("how did you feel then");
  });
});

describe("English words in a reading", () => {
  const me = { te: "అమ్మమ్మ", roman: "Ammamma" };
  it("spells borrowed words the English way and keeps the Telugu ending", () => {
    expect(letterReading("నాకు కొత్త జాబ్ వచ్చింది! నేను సోమవారం స్టార్ట్ చేస్తున్నాను.", me)).toBe("Naaku kotta job vachchindi! Nenu somavaaram start chestunnaanu.");
    expect(letterReading("స్కూల్లో టీచర్‌గా పని మొదలుపెట్టాను.", me)).toBe("School-lo teacher-gaa pani modalupettaanu.");
    expect(letterReading("ఆఫీసుకి బస్సులో వెళ్తాను.", me)).toBe("Office-ki bus-lo veltaanu.");
  });
  it("leaves Telugu words that only start alike", () => {
    for (const te of ["ఆ కాలం బాగుండేది", "కారం ఎక్కువైంది", "కాలు నొప్పిగా ఉంది", "పాలు తాగు", "బసవ వచ్చాడు"]) expect(letterReading(te, me)).not.toMatch(/call|car\b|car-|bus|pass/);
  });
});
