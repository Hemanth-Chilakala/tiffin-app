import { beforeEach, describe, expect, it, vi } from "vitest";

const { chatJson, decide, romanise } = vi.hoisted(() => ({ chatJson: vi.fn(), decide: vi.fn(), romanise: vi.fn() }));
vi.mock("../../src/lib/server/sarvam", async (original) => ({ ...(await original<object>()), chatJson, decide, romanise }));

import { aboutThem, guardQuestion, isKind, kindly, moreQuestion, ownRelative } from "../../src/lib/server/checks/question";
import { situationFromWords, situationOf, situationWithin, type Situation, type SituationKey } from "../../src/lib/server/checks/situation";
import { respond } from "../../src/lib/server/listen";
import { BusyError, IncompleteAnswers } from "../../src/lib/server/sarvam";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const words = situationFromWords;
const KEYS: SituationKey[] = ["loss", "unwell", "otherUnwell", "money", "noCall", "doNotAsk", "eat", "past", "more"];
/** Prism's answers to the situation questions: the keys given are yes, the rest no. */
const said = (...yes: SituationKey[]) => Object.fromEntries(KEYS.map((k) => [k, { type: "noul", noul: yes.includes(k) ? 0.95 : 0.03 }]));
/** A reading as Prism would give it. */
const prism = (...yes: SituationKey[]): Situation =>
  ({ is: Object.fromEntries(KEYS.map((k) => [k, yes.includes(k)])) as Situation["is"], lossInDoubt: yes.includes("loss"), from: "prism" });

beforeEach(() => {
  chatJson.mockReset();
  decide.mockReset();
  romanise.mockReset().mockRejectedValue(new Error("no reading"));
});

describe("asking Prism what the line is about", () => {
  it("reads Prism's answers, and keeps the loss protection on in doubt", async () => {
    decide.mockResolvedValueOnce({ ...said("unwell", "more"), loss: { type: "noul", noul: 0.3 } });
    const s = await situationOf("పొద్దున్నే మల్లె చెట్టుకి నీళ్ళు పోశాను, మెట్లు ఎక్కితే మోకాలు నొప్పి");
    expect(s).toMatchObject({ from: "prism", lossInDoubt: true, is: { unwell: true, more: true, loss: false } });
  });
  it.each([new BusyError(429), new IncompleteAnswers(), new Error("down")])("falls back to the words when Prism fails (%s)", async (err) => {
    decide.mockRejectedValueOnce(err);
    expect(await situationOf("నువ్వు ఫోన్ కూడా చేయవు")).toMatchObject({ from: "words", is: { noCall: true } });
  });
  it("never waits long for it", async () => {
    const s = await situationWithin(new Promise(() => {}), "నువ్వు ఫోన్ కూడా చేయవు", 10);
    expect(s.from).toBe("words");
  });
});

describe("the word patterns, when Prism cannot be asked", () => {
  it.each([
    "మీ తాతయ్య ఇప్పుడు లేరు, గుడికి వెళ్ళారు", "మీ మావయ్య వాళ్ళు ఇక్కడ లేరు కదా, అమెరికా వెళ్ళారు",
  ])("does not take someone who is out for dead: %s", (te) => {
    expect(words(te)).toMatchObject({ is: { loss: false }, lossInDoubt: false });
    expect(aboutThem(te, elder)).toBeNull();
    expect(isKind("మావయ్య వాళ్ళు ఎప్పుడు వస్తారు?", te)).toBe(true);
  });
  it("leaves a death in a film, and an animal's, to the usual questions", () => {
    const film = "ఆ సినిమాలో చివర్లో హీరో చనిపోతాడు, అందరూ ఏడ్చారు";
    expect(words(film)).toMatchObject({ is: { loss: false }, lossInDoubt: false });
    expect(isKind("అందరూ ఎందుకు ఏడ్చారు?", film)).toBe(true);
    expect(words("మా ఆవు నిన్న చనిపోయింది").is.loss).toBe(false);
    expect(aboutThem("మా ఆవు నిన్న చనిపోయింది", elder)).toBeNull();
  });
  it("knows 'since he passed'", () => {
    const te = "మీ తాతయ్య పోయాక నేను ఒక్కదాన్నే ఉంటున్నాను";
    expect(words(te).is.loss).toBe(true);
    expect(isKind("ఎందుకు ఒక్కరే ఉంటున్నారు?", te)).toBe(false);
    expect(aboutThem(te, elder)?.en).toBe("Ammamma, what was my grandfather like?");
  });
  it.each([
    "బజారు దగ్గర కొత్త ఆసుపత్రి కట్టారు", "మీ మావయ్య హాస్పిటల్లో డాక్టర్ గా పని చేస్తున్నారు",
    "నిన్న సినిమా చూశాను, అందులో హీరోకి పెద్ద ఆపరేషన్ జరుగుతుంది", "నవ్వీ నవ్వీ కడుపు నొప్పి వచ్చింది",
    "ఈసారి పంట బాగా పండింది, డబ్బులు చాలా వచ్చాయి", "పెళ్ళికి డబ్బులు చాలా ఖర్చు అయ్యాయి, కానీ బాగా జరిగింది",
    "మీ అమ్మ పెళ్ళికి అప్పు చేశాం, ఐదేళ్ళలో తీర్చేశాం", "పదేళ్ళ క్రితం నాకు ఆపరేషన్ అయింది",
    "నీ పుట్టినరోజుకి డబ్బు పంపాను, అమ్మకి చెప్పకు",
  ])("has no caring line for %s", (te) => expect(kindly(te, elder)).toBeNull());
  it("asks after the neighbour, not after Ammamma, when the neighbour is ill", () => {
    expect(kindly("పక్కింటి సుబ్బమ్మకి జ్వరం వచ్చింది", elder)?.question.en).toBe("Ammamma, how are they now?");
    expect(kindly("తాతయ్యకి ఒంట్లో బాగాలేదు, ఆసుపత్రిలో చేర్పించాం", elder)?.question).toEqual({
      te: "అమ్మమ్మ, తాతయ్య ఇప్పుడు ఎలా ఉన్నారు?", roman: "Ammamma, taatayya ippudu elaa unnaaru?", en: "Ammamma, how is my grandfather now?",
    });
  });
  it("reads each word on its own: a temple, 'must fetch' and 'twenty-five' are not the old days", () => {
    expect(kindly("జ్వరంగా ఉంది, మందులు తేవాలి", elder)?.question.en).toBe("Ammamma, how is it now?");
    expect(kindly("జ్వరంగా ఉంది, దేవాలయానికి కూడా వెళ్ళలేదు", elder)?.question.en).toBe("Ammamma, has a doctor seen it?");
    const debt = "పాతిక వేలు అప్పు చేశాను, ఎలా తీర్చాలో తెలియదు";
    expect(kindly(debt, elder)?.question.en).toBe("Ammamma, can I help in some way?");
    expect(moreQuestion(debt, elder, 0).en).not.toContain("feel then");
  });
  it.each(["ఫోన్ చేయవేంటి కన్నా?", "ఈ మధ్య ఫోన్ చేయడమే మానేశావు", "నువ్వు అసలు ఫోన్ చేయట్లేదు"])("hears 'you never call' in %s", (te) => {
    expect(kindly(te, elder)?.question.en).toBe("Ammamma, when should I call you next?");
  });
  it("answers a telling-off about food with a promise and a question back", () => {
    expect(kindly("ఎన్ని సార్లు చెప్పాలి నీకు, వేళకి తిను", elder)?.question).toEqual({
      te: "సరే అమ్మమ్మ, తప్పకుండా తింటాను. మీరు తిన్నారా?", roman: "Sare Ammamma, tappakundaa tintaanu. meeru tinnaaraa?", en: "Okay Ammamma, I will eat for sure. Have you eaten?",
    });
  });
});

describe("with Prism's reading", () => {
  it("shows the caring line first only when nothing else was said", () => {
    const knee = "పొద్దున్నే మల్లె చెట్టుకి నీళ్ళు పోశాను, మెట్లు ఎక్కితే మోకాలు నొప్పి";
    expect(kindly(knee, elder, prism("unwell", "more"))?.first).toBe(false);
    expect(kindly("మోకాళ్ళు నొప్పిగా ఉన్నాయి కన్నా", elder, prism("unwell"))?.first).toBe(true);
  });
  it("puts a death before a complaint", () => {
    const te = "మీ తాతయ్య పోయాక నేను ఒక్కదాన్నే ఉంటున్నాను";
    expect(kindly(te, elder, prism("loss", "noCall"))).toBeNull();
  });
  it("lets past questions through when the line is partly about before, and 'or not' is not a past habit", () => {
    const house = "ఇప్పుడు కొత్త ఇల్లు కట్టారు, అంతకుముందు మట్టి ఇల్లు";
    const q = { te: "ఆ మట్టి ఇల్లు ఎలా ఉండేది?", en: "What was that mud house like?", detail: "మట్టి ఇల్లు" };
    expect(guardQuestion(q, house, elder)).not.toContain("tense");
    expect(guardQuestion(q, house, elder, prism("past", "more"))).not.toContain("tense");
    expect(guardQuestion(q, "ఒకప్పుడు ఇక్కడ పెద్ద చెరువు, ఇప్పుడు ఇళ్ళు కట్టారు", elder)).not.toContain("tense");
    const yoga = { te: "యోగా మీకు నచ్చిందా లేదా?", en: "Do you like yoga or not?", detail: "యోగా" };
    expect(guardQuestion(yoga, "ఈ మధ్య రోజూ యోగా చేస్తున్నాను", elder)).not.toContain("tense");
  });
  it("answers Tinnava? instead of promising to eat", () => {
    const asked = "తిన్నావా నాన్నా? ఏం తిన్నావు ఇవాళ?";
    const s = situationFromWords(asked);
    expect(kindly(asked, elder, { ...s, is: { ...s.is, eat: true } })?.question.roman).toBe("Tinnaanu Ammamma. Meeru tinnaaraa?");
    expect(kindly("వేళకి తిను, ఎన్ని సార్లు చెప్పాలి!", elder)?.question.roman).toContain("tappakundaa tintaanu");
  });

  it("lets a question point at a river or a festival, but not at a person", () => {
    const q = (te: string, en: string, detail: string, heard: string) => guardQuestion({ te, en, detail }, heard, elder);
    expect(q("ఆ గోదావరి ఎలా దాటేవారు?", "How did you cross that Godavari?", "గోదావరి", "చిన్నప్పుడు గోదావరి దాటేదాన్ని.")).toEqual([]);
    expect(q("ఆ పద్మ ఎలా ఉండేది?", "What was that Padma like?", "పద్మ", "చిన్నప్పుడు పద్మ నాతో ఆడుకునేది.")).toContain("disrespectful");
  });

  it("takes 'ఎలా ఉంది?' after an outing as 'how was it?'", () => {
    const film = { te: "ఆ సినిమా ఎలా ఉంది?", en: "How was the film?", detail: "సినిమా" };
    expect(guardQuestion(film, "నిన్న సినిమాకి వెళ్ళాను", elder)).not.toContain("gloss");
    const trip = { te: "తిరుపతి ప్రయాణం ఎలా ఉంది?", en: "How was the Tirupati trip?", detail: "తిరుపతి" };
    expect(guardQuestion(trip, "మొన్న తిరుపతి వెళ్ళి వచ్చాను", elder)).not.toContain("gloss");
  });
});

describe("whose relative, in the English", () => {
  it("changes only the relative that was changed in the Telugu", () => {
    const q = { te: "మీ నాన్న, మీ తాతయ్య ఏం పండించేవారు?", roman: "mee naanna, mee taatayya em pandinchevaaru?", en: "What did your father and your grandfather grow?" };
    expect(ownRelative(q, "మీ తాతయ్య, మా నాన్న ఇద్దరూ పొలం వెళ్ళేవారు").en).toBe("What did your father and my grandfather grow?");
  });
  it("knows the relative's own word in English letters", () => {
    const q = { te: "మీ తాతయ్యగారు ఎక్కడ నేర్పించారు?", roman: "mee taatayyagaaru ekkada nerpinchaaru?", en: "Where did your Taatayya teach you?" };
    expect(ownRelative(q, "మీ తాతయ్య నాకు సైకిల్ నేర్పించారు").en).toBe("Where did my Taatayya teach you?");
  });
  it("fixes the English even when the Telugu needed nothing", () => {
    const q = { te: "అమ్మమ్మ, వాళ్ళు అక్కడికి ఎలా వెళ్ళారు?", roman: "", en: "How did your uncle's family go there?" };
    expect(ownRelative(q, "మీ మావయ్య వాళ్ళు ఇక్కడ లేరు కదా, అమెరికా వెళ్ళారు").en).toBe("How did my uncle's family go there?");
  });
});

describe("a turn", () => {
  const reply = (q: string, en: string, detail: string) => ({
    value: Object.fromEntries([1, 2, 3].flatMap((i) => [[`q${i}_te`, q], [`q${i}_en`, en], [`q${i}_roman`, ""], [`q${i}_detail`, detail]])),
  });
  const answer = (situation: Record<string, unknown>) => async (_state: unknown, questions: Record<string, unknown>) => {
    if ("loss" in questions) return situation;
    // The meaning and question checks: nothing wrong, and the English matches.
    return Object.fromEntries(Object.keys(questions).map((k) => [k, { type: "noul", noul: /gloss/.test(k) ? 0.95 : 0.02 }]));
  };
  const chat = (q: ReturnType<typeof reply>) => async (req: { schemaName: string }) =>
    req.schemaName === "listen_meaning" ? { value: { english: "I watered the jasmine; my knee hurts on the stairs." } } : q;

  it("corrects the owner before judging a meaning, in the shared call and listen path", async () => {
    chatJson.mockImplementation(async (req: { schemaName: string }) => req.schemaName === "listen_meaning"
      ? { value: { english: "My father also started a new job." } }
      : reply("నాన్న ఏమన్నారు?", "What did my father say?", "నాన్నగారు"));
    decide.mockImplementation(answer(said()));
    const r = await respond("మీ నాన్నగారు కూడా కొత్త పనికి వెళ్ళారు.", elder, []);
    expect(r.heardEn).toBe("Your father also started a new job.");
    expect(r.support.status).toBe("ok");
    expect(decide.mock.calls.some(([state]) => state.includes("ENGLISH (translation): Your father"))).toBe(true);
  });

  it("keeps a clear request for privacy even if the model misses it", async () => {
    decide.mockResolvedValueOnce(said());
    expect((await situationOf("అప్పు సంగతి ఇంట్లో ఎవరితోనూ చెప్పొద్దు")).is.doNotAsk).toBe(true);
  });

  it("does not repeat the last-resort news question when every other option was rejected", async () => {
    chatJson.mockImplementation(chat(reply("ఏం జరిగింది?", "What happened?", "not there")));
    decide.mockImplementation(async (state: string, questions: Record<string, unknown>) => {
      if (state.includes("QUESTION 1")) return Object.fromEntries(Object.keys(questions).map((k) => [k, { type: "noul", noul: 1 }]));
      return answer(said())(state, questions);
    });
    const r = await respond("నేను ఈరోజు పప్పు చేశాను.", elder, [], { asked: ["అమ్మమ్మ, ఇంకా ఏంటి విశేషాలు?"] });
    expect(r.question).toBeNull();
  });

  it("does not pay for another set of questions when the meaning failed", async () => {
    chatJson.mockImplementation(chat(reply("ఏం జరిగింది?", "What happened?", "not there")));
    decide.mockImplementation(async (state: string, questions: Record<string, unknown>) => ({
      ...await answer(said())(state, questions), changed: { type: "noul", noul: 1 },
    }));
    const r = await respond("నేను ఈరోజు పప్పు చేశాను.", elder, []);
    expect(r.support.status).toBe("listen");
    expect(chatJson.mock.calls.filter(([req]) => req.schemaName === "listen_reply")).toHaveLength(1);
  });

  it("tries a failed translation once more, on her words alone, and keeps the turn", async () => {
    const te = "నేను ఈరోజు పప్పు చేశాను.";
    const meanings = ["I made dal today. I have been going there every day lately.", "I made dal today."];
    chatJson.mockImplementation(async (req: { schemaName: string }) => req.schemaName === "listen_meaning"
      ? { value: { english: meanings.shift() } }
      : reply("ఆ పప్పు ఎలా చేశారు?", "How did you make that dal?", "పప్పు"));
    decide.mockImplementation(async (state: string, questions: Record<string, unknown>) => {
      const all = await answer(said())(state, questions);
      return "added" in questions && state.includes("lately") ? { ...all, added: { type: "noul", noul: 1 } } : all;
    });
    const r = await respond(te, elder, ["Hello, dear!"]);
    expect(r.heardEn).toBe("I made dal today.");
    expect(r.support.status).toBe("ok");
    expect(r.question?.te).toBe("ఆ పప్పు ఎలా చేశారు?");
  });

  it("drops a last sentence she never said without asking for another translation", async () => {
    chatJson.mockImplementation(async (req: { schemaName: string }) => req.schemaName === "listen_meaning"
      ? { value: { english: "I made dal today. The cat ate it. They aren't there." } }
      : reply("ఆ పప్పు ఎలా చేశారు?", "How did you make that dal?", "పప్పు"));
    decide.mockImplementation(async (state: string, questions: Record<string, unknown>) => {
      const all = await answer(said())(state, questions);
      return "added" in questions && state.includes("aren't") ? { ...all, added: { type: "noul", noul: 1 } } : all;
    });
    const r = await respond("నేను ఈరోజు పప్పు చేశాను. పిల్లి తినేసింది.", elder, []);
    expect(r).toMatchObject({ heardEn: "I made dal today. The cat ate it.", support: { status: "ok" } });
    expect(chatJson).toHaveBeenCalledTimes(2);
  });

  it("does not ask why when what she said makes the reason plain", async () => {
    const te = "కోతి టమాటా ఎత్తుకుపోయింది, పక్కింటి రాజు కర్ర పట్టుకుని పరిగెత్తాడు.";
    chatJson.mockImplementation(async (req: { schemaName: string }) => req.schemaName === "listen_meaning"
      ? { value: { english: "A monkey took the tomato, and Raju next door ran after it with a stick." } }
      : { value: {
        q1_te: "రాజు కర్ర ఎందుకు పట్టుకున్నాడు?", q1_en: "Why did Raju hold a stick?", q1_roman: "", q1_detail: "కర్ర",
        q2_te: "రాజుకి ఆ కోతి దొరికిందా?", q2_en: "Did Raju catch that monkey?", q2_roman: "", q2_detail: "కోతి",
        q3_te: "", q3_en: "", q3_roman: "", q3_detail: "",
      } });
    decide.mockImplementation(async (state: string, questions: Record<string, unknown>) =>
      ({ ...await answer(said())(state, questions), ...("q1_plain" in questions ? { q1_plain: { type: "noul", noul: 0.9 } } : {}) }));
    expect((await respond(te, elder, [])).question?.en).toBe("Did Raju catch that monkey?");
  });

  it("still asks the model, and shows its question when something else was said", async () => {
    const te = "పొద్దున్నే మల్లె చెట్టుకి నీళ్ళు పోశాను, మెట్లు ఎక్కితే మోకాలు నొప్పి";
    chatJson.mockImplementation(chat(reply("అమ్మమ్మ, ఆ మల్లె చెట్టు ఎక్కడ ఉంది?", "Ammamma, where is that jasmine plant?", "మల్లె చెట్టుకి")));
    decide.mockImplementation(answer(said("unwell", "more")));
    const r = await respond(te, elder, []);
    expect(chatJson.mock.calls.map((c) => c[0].schemaName)).toContain("listen_reply");
    expect(r.question?.en).toContain("jasmine");
  });
  it("shows the caring line when nothing else was said, though the model was asked", async () => {
    chatJson.mockImplementation(chat(reply("అమ్మమ్మ, ఆ నొప్పి ఎందుకు వచ్చింది?", "Ammamma, why did that pain come?", "నొప్పిగా")));
    decide.mockImplementation(answer(said("unwell")));
    const r = await respond("మోకాళ్ళు నొప్పిగా ఉన్నాయి కన్నా", elder, []);
    expect(chatJson.mock.calls.map((c) => c[0].schemaName)).toContain("listen_reply");
    expect(r.question?.en).toBe("Ammamma, has a doctor seen it?");
  });
  it("after a death with nothing that passed, asks what they were like", async () => {
    chatJson.mockImplementation(chat(reply("అమ్మమ్మ, ఆయన ఎప్పుడు పోయారు?", "Ammamma, when did he pass?", "తాతయ్య")));
    decide.mockImplementation(answer(said("loss")));
    const r = await respond("మీ తాతయ్య పోయాక నేను ఒక్కదాన్నే ఉంటున్నాను", elder, []);
    expect(r.question?.en).toBe("Ammamma, what was my grandfather like?");
  });
  it("with Prism down, reads the words and shows no caring line for a hospital that was built", async () => {
    chatJson.mockImplementation(chat(reply("అమ్మమ్మ, ఆ ఆసుపత్రి ఎక్కడ కట్టారు?", "Ammamma, where did they build that hospital?", "ఆసుపత్రి")));
    decide.mockImplementation(async (_s: unknown, questions: Record<string, unknown>) => {
      if ("loss" in questions) throw new BusyError(429);
      return answer({})(_s, questions);
    });
    const r = await respond("బజారు దగ్గర కొత్త ఆసుపత్రి కట్టారు", elder, []);
    expect(r.question?.en).not.toMatch(/how is it now|doctor/);
  });
});
