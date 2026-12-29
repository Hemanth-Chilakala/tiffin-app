import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CALL_OPENING } from "../../src/content/call";
import { CallLine } from "../../src/lib/contracts";
import { lookalikeHint, persona, reply, strays } from "../../src/lib/server/call";
import { DAYS, dayOf } from "../../src/lib/server/call-days";
import { numbersMatch } from "../../src/lib/server/checks/meaning";
import {
  againQuestion, guardQuestion, isBrokenTelugu, judgeByHand, judgeCandidates, nameToEnd, newsQuestion, nounQuestion, weQuestion, type CandidateVerdict,
} from "../../src/lib/server/checks/question";
import { respond } from "../../src/lib/server/listen";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { storyTitle } from "../../src/lib/server/story/language";
import { hasStrayScript, mendTelugu, strayLetters, withoutStraySentences } from "../../src/lib/server/text/one-script";
import { jsonResponse, useTempData } from "./helpers";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };

function withLedger() {
  beforeEach(() => {
    const dir = useTempData();
    setLedger(new LocalLedger(`${dir}/ledger.json`));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });
}

/** A Sarvam that answers chat by schema name and Prism by a rule on each question's key and wording. */
function fake(chat: Record<string, unknown[]>, prism: (key: string, instructions: string, state: string) => number) {
  const seen: { chat: string[]; prism: number } = { chat: [], prism: 0 };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (String(url).endsWith("/systemone")) {
      seen.prism++;
      const answers = Object.fromEntries(Object.entries(body.questions as Record<string, { instructions: string }>).map(([k, q]) => [k, { type: "noul", noul: prism(k, q.instructions, String(body.state)) }]));
      return jsonResponse({ answers, usage: { input_tokens: 10 } });
    }
    const name = body.response_format.json_schema.name as string;
    seen.chat.push(name);
    const list = chat[name] ?? [];
    const content = list.length > 1 ? list.shift() : list[0];
    return jsonResponse({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
  });
  return seen;
}

/** Prism that passes every question except the given rule keys. */
const passing = (failKeys: RegExp = /$^/) => (k: string) => (/gloss/.test(k) ? 0.9 : failKeys.test(k) ? 0.9 : 0.05);

const three = (qs: { te: string; en: string; roman?: string; detail: string }[]) =>
  Object.fromEntries(qs.flatMap((q, i) => [[`q${i + 1}_te`, q.te], [`q${i + 1}_en`, q.en], [`q${i + 1}_roman`, q.roman ?? ""], [`q${i + 1}_detail`, q.detail]]));

describe("one script per field (P1)", () => {
  it("finds other scripts, and lets digits, punctuation, joiners and accents through", () => {
    expect(strayLetters("అబ్బా, నీకు ఇష్టమైన జிலేబీ చేస్తాను.", "te")).toEqual(["ி", "ல"]);
    expect(hasStrayScript("సైకిల్‌కి 50 రూపాయలు! ₹50.", "te")).toBe(false);
    expect(hasStrayScript("TV చూస్తూ", "te")).toBe(true);
    expect(hasStrayScript("Café, naïve, 50%: fine.", "latin")).toBe(false);
    expect(hasStrayScript("Aa jaிலேbee", "latin")).toBe(true);
    expect(hasStrayScript("I made జిలేబీ", "latin")).toBe(true);
  });

  it("moves a few letters of another Indian script inside a Telugu word back into Telugu, and leaves whole foreign words", () => {
    expect(mendTelugu("నీకు ఇష్టమైన జிலேబీ చేస్తాను.")).toBe("నీకు ఇష్టమైన జిలేబీ చేస్తాను.");
    expect(mendTelugu("ಕನ್ನಡ ಪದ మరియు తెలుగు")).toBe("ಕನ್ನಡ ಪದ మరియు తెలుగు");
    expect(withoutStraySentences("బాగుంది కన్నా! मैं आऊँगी.")).toBe("బాగుంది కన్నా!");
  });

  withLedger();
  it("mends her reply at once, with no second try, so a good reply never waits", async () => {
    const seen = fake({ call_reply: [{ te: "అబ్బా, నీ ప్రేమకు సంతోషం కన్నా! నువ్వు వస్తే జிலேబీ చేస్తాను." }] }, passing());
    const r = await reply("ఓకే బై, ఐ లవ్ యు గ్రాంమా.", { say: null, history: [{ who: "her", te: CALL_OPENING.her.te }], suggested: null, last: false });
    expect(r.reply!.te).toContain("జిలేబీ");
    expect(hasStrayScript(r.reply!.te, "te")).toBe(false);
    expect(hasStrayScript(r.reply!.roman, "latin")).toBe(false);
    expect(seen.chat).toEqual(["call_reply"]);
  });

  it("asks again when a whole word is in another script, and drops that sentence when both tries have one", async () => {
    let seen = fake({ call_reply: [{ te: "बहुत अच्छा कन्ना!" }, { te: "అబ్బ, చాలా సంతోషం కన్నా!" }] }, passing());
    const base = { say: null, history: [{ who: "her" as const, te: CALL_OPENING.her.te }], suggested: null, last: false };
    expect((await reply("నేను వస్తాను.", base)).reply!.te).toBe("అబ్బ, చాలా సంతోషం కన్నా!");
    expect(seen.chat).toEqual(["call_reply", "call_reply"]);
    seen = fake({ call_reply: [{ te: "అబ్బ, సంతోషం! मैं खुश हूँ." }, { te: "అయ్యో! मैं खुश हूँ." }] }, passing());
    expect((await reply("నేను వస్తాను.", base)).reply!.te).toBe("అబ్బ, సంతోషం!");
  });

  it("refuses a question with another script in its Telugu or its English", () => {
    const heard = "నీకు ఇష్టమైన జిలేబీ చేస్తాను.";
    expect(guardQuestion({ te: "ఆ జிலேబీ ఎప్పుడు చేస్తారు?", en: "When will you make that jilebi?", detail: "జిలేబీ" }, heard, elder)).toContain("script");
    expect(guardQuestion({ te: "ఆ జిలేబీ ఎవరికి ఇష్టం?", en: "Who likes that जलेबी?", detail: "జిలేబీ" }, heard, elder)).toContain("script");
  });
});

describe("questions written by hand pass the 'already answered' check too (P2, P5)", () => {
  withLedger();
  // The /listen demo clip, public/demo/answer-feeling.mp3, as Saaras writes it.
  const feeling = "భయమా? లేదు. లక్ష్మి నాతో పాటు నడిచింది. ఇద్దరం దారంతా పాటలు పాడుకుంటూ వచ్చాం.";
  const feelingEn = "Scared? No. Lakshmi walked with me. We both sang songs all the way.";

  it("never gives 'who was with you?' after she named Lakshmi, when Prism says it is answered", async () => {
    fake(
      {
        listen_meaning: [{ s1: feelingEn }],
        listen_reply: [three([
          { te: "ఆ లక్ష్మి ఏం చెప్పారు?", en: "What did that Lakshmi say?", detail: "లక్ష్మి" },
          { te: "ఆ ఇద్దరం ఎప్పుడు వెళ్ళారు?", en: "When did you both go?", detail: "ఇద్దరం" },
          { te: "ఆ దారిలో ఏం చేశాం?", en: "What did we do on the way?", detail: "దారంతా" },
        ])],
      },
      (k, q, state) => (/gloss/.test(k) ? 0.9 : /answered/.test(k) && /QUESTION 1 \(Telugu\): అమ్మమ్మ, అప్పుడు మీతో ఎవరెవరు/u.test(state) && q.includes("QUESTION 1") ? 0.95 : 0.05),
    );
    const r = await respond(feeling, elder, []);
    expect(r.question?.te).not.toContain("ఎవరెవరు");
    expect(r.question?.te).not.toBe(newsQuestion(elder).te);
  });

  it("does not call a habit 'tense' after a finished event with no word for when, so 'what songs did you sing?' can pass", () => {
    const songs = { te: "ఆ దారిలో ఏం పాటలు పాడేవారు?", en: "What songs did you sing on the way?", detail: "పాటలు" };
    const now = { is: { loss: false, unwell: false, otherUnwell: false, money: false, noCall: false, eat: false, doNotAsk: false, more: true, past: false }, lossInDoubt: false, from: "prism" as const };
    expect(guardQuestion(songs, feeling, elder, now as never)).not.toContain("tense");
  });

  it("asks about a thing she named before 'what else is new?', in her word and with its English", () => {
    const verdicts: CandidateVerdict[] = [
      { candidate: { te: "ఆ అప్పడాలు ఎప్పుడు చేస్తారు?", en: "When will you make those appadalu?", detail: "వేడి వేడి అప్పడాలు" }, failures: ["answered"], scores: {} },
    ];
    const heard = "అబ్బా, జనవరిలో వస్తావా కన్నా! అప్పుడు నీకోసం వేడి వేడి అప్పడాలు చేస్తాను.";
    expect(nounQuestion(verdicts, heard, elder)).toEqual({
      te: "అమ్మమ్మ, అప్పడాల గురించి ఇంకా చెప్తారా?", roman: expect.stringMatching(/^Ammamma, appadaala gurinchi inkaa cheptaaraa\?$/i), en: "Ammamma, will you tell me more about the appadalu?",
    });
    const named: CandidateVerdict[] = [{ candidate: { te: "ఆ లక్ష్మి ఏం చెప్పారు?", en: "What did that Lakshmi say?", detail: "లక్ష్మి" }, failures: ["disrespectful"], scores: {} }];
    expect(nounQuestion(named, "లక్ష్మి నాతో పాటు నడిచింది.", elder)?.en).toBe("Ammamma, will you tell me more about Lakshmi?");
    // Not from a question whose detail is not in her words, and never a verb.
    expect(nounQuestion([{ ...verdicts[0]!, failures: ["not_anchored"] }], heard, elder)).toBeNull();
  });

  it("takes 'what else is new?' only when every other hand-written question failed, and judges them in one request", async () => {
    const heard = "అబ్బా, జనవరిలో వస్తావా కన్నా! అప్పుడు నీకోసం వేడి వేడి అప్పడాలు చేస్తాను.";
    const seen = fake(
      {
        listen_meaning: [{ s1: "You're coming in January! Then I'll make you hot appadalu." }],
        listen_reply: [three([
          { te: "ఆ అప్పడాలు అమ్మమ్మ ఎప్పుడు చేస్తారు?", en: "When will you make those appadalu, Ammamma?", detail: "వేడి వేడి అప్పడాలు" },
          { te: "ఆ జనవరిలో అమ్మమ్మ ఎప్పుడు వస్తారు?", en: "When will you come in that January?", detail: "జనవరిలో" },
          { te: "ఆ అప్పడాలు ఎందుకు వేడిగా చేస్తారా?", en: "Why do you make them hot?", detail: "అప్పడాలు" },
        ])],
      },
      passing(),
    );
    const r = await respond(heard, elder, ["Hello, dear! Have you eaten?"]);
    // The model's "when?" is answered (she said when), so the thing she named comes before "what else is new?".
    expect(r.question?.te).toBe("అమ్మమ్మ, అప్పడాల గురించి ఇంకా చెప్తారా?");
    expect(seen.prism).toBeGreaterThan(0);
  });

  it("a hand-written question that could not be checked is not shown", async () => {
    vi.stubGlobal("fetch", async () => jsonResponse({ answers: {}, usage: { input_tokens: 1 } }));
    expect(await judgeByHand([newsQuestion(elder)], "పులిహోర చేశాను.", "I made pulihora.", elder)).toEqual([false]);
    expect(await judgeByHand([newsQuestion(elder)], "పులిహోర చేశాను.", "", elder)).toEqual([false]);
  });

  it("moves her name from inside the question to its end, instead of losing the question", () => {
    expect(nameToEnd({ te: "ఆ అప్పడాలు అమ్మమ్మ ఎప్పుడు చేస్తారు?", roman: "Aa appadaalu Ammamma eppudu chestaaru?" }, elder)).toEqual({
      te: "ఆ అప్పడాలు ఎప్పుడు చేస్తారు, అమ్మమ్మ?", roman: "Aa appadaalu eppudu chestaaru, Ammamma?",
    });
    const fine = { te: "అమ్మమ్మ, ఆ బండి ఎందుకు?", roman: "Ammamma, aa bandi enduku?" };
    expect(nameToEnd(fine, elder)).toBe(fine);
  });
});

describe("a line whose meaning failed its check gets only 'say it again' (P6)", () => {
  withLedger();
  it("offers no question that assumes the doubtful part", async () => {
    fake(
      {
        listen_meaning: [{ s1: "Oh no, did you take the bus, dear! I used to get anxious just learning to drive." }],
        listen_reply: [three([
          { te: "ఆ కంగారు ఎందుకు వచ్చేది?", en: "Why did you get anxious?", detail: "కంగారు" },
          { te: "డ్రైవింగ్ ఎవరు నేర్పించారు?", en: "Who taught you driving?", detail: "డ్రైవింగ్" },
          { te: "ఆ బస్సు ఎక్కడికి వెళ్ళింది?", en: "Where did that bus go?", detail: "బస్మిస్" },
        ])],
      },
      (k, q) => (/gloss/.test(k) ? 0.9 : /ENGLISH state any fact/.test(q) ? 0.9 : 0.05),
    );
    const r = await respond("అయ్యో, బస్మిస్ అయ్యావా కన్నా! నాకు ఒకప్పుడు డ్రైవింగ్ నేర్చుకుంటేనే కంగారు వచ్చేది.", elder, []);
    expect(r.support).toEqual({ status: "listen", reasons: ["added"] });
    expect(r.question).toEqual(againQuestion(elder));
    expect(r.question!.en).toBe("Ammamma, will you say that once more?");
  });
});

describe("awkward questions (P7) and who did what (P3)", () => {
  const g = (te: string, en: string, heard: string, detail = "") => guardQuestion({ te, en, detail: detail || te.split(" ")[1]! }, heard, elder);

  it("refuses 'why did you forget / add it twice?' to an elder, but not about someone else", () => {
    const heard = "మసాలా దినుసులు మర్చిపోయి మళ్ళీ వేసేశాను కన్నా.";
    expect(g("మసాలా దినుసులు మర్చిపోయి మళ్ళీ ఎందుకు వేశారు, అమ్మమ్మ?", "Why did you forget the spices and add them again, Ammamma?", heard, "మసాలా దినుసులు")).toContain("blame");
    expect(g("ఆ దినుసులు తర్వాత ఏం చేశారు?", "What did you do with the spices after that?", heard, "దినుసులు")).not.toContain("blame");
    expect(g("పాలవాడు ఎందుకు మర్చిపోయాడు?", "Why did the milkman forget?", "పాలవాడు పాలు మర్చిపోయాడు.", "పాలవాడు")).not.toContain("blame");
  });

  it("refuses 'why didn't you ... properly?', seen in the practice calls", () => {
    const heard = "పెనంలో నూనె సరిగా వేయలేదు కన్నా.";
    expect(g("అమ్మమ్మ, మీరు పెనంలో నూనె సరిగా ఎందుకు వేయలేదు?", "Ammamma, why did you not put oil properly in the pan?", heard, "నూనె")).toContain("blame");
    expect(g("ఆ బడికి చెప్పులు ఎందుకు వేసుకోలేదు?", "Why did you not wear shoes to that school?", "చెప్పులు లేకుండా బడికి నడిచేదాన్ని.", "చెప్పులు")).toContain("blame");
    expect(g("పాలవాడు ఎందుకు రాలేదు?", "Why didn't the milkman come?", "ఈరోజు పాలవాడు రాలేదు.", "పాలవాడు")).not.toContain("blame");
  });

  it("calls a verb cut before its last vowel broken", () => {
    expect(isBrokenTelugu("అమ్మమ్మ, ఆ అట్టులు ఎందుకు చేస్తార?", elder)).toBe(true);
    expect(isBrokenTelugu("ఆ అట్టులు ఎవరికి చేస్తారు?", elder)).toBe(false);
  });

  it("refuses the habit 'chesevaaru' for what she did once", () => {
    expect(g("ఆ పులిహోర ఎప్పుడు చేసేవారు?", "When did you make that pulihora?", "పులిహోర చేశాను.", "పులిహోర")).toContain("tense");
    expect(g("ఆ పులిహోర ఎవరి కోసం చేసేవారు?", "For whom did you make pulihora?", "ప్రతి పండగకి పులిహోర చేసేదాన్ని.", "పులిహోర")).not.toContain("tense");
  });

  it("refuses 'when?' once she has said when", () => {
    expect(g("ఆ జిలేబీ ఎప్పుడు చేస్తారు?", "When will you make that jilebi?", "నువ్వు మా ఊరికి వస్తే జిలేబీ చేస్తాను.", "జిలేబీ")).toContain("when_told");
    expect(g("ఆ పులిహోర ఎప్పుడు చేశారు?", "When did you make that pulihora?", "ఈరోజు పులిహోర చేశాను.", "పులిహోర")).toContain("when_told");
    expect(g("ఆ సైకిల్ ఎప్పుడు కొన్నారు?", "When did you buy that bicycle?", "మా నాన్న ఒక పాత సైకిల్ కొనిచ్చారు.", "సైకిల్")).not.toContain("when_told");
  });

  it("refuses a relative she never named, and keeps whose relative it is", () => {
    expect(g("అమ్మమ్మ, నాన్న ఏమన్నారు?", "Ammamma, what did my father say?", "మా అన్నయ్య మూడు గ్లాసుల నీళ్ళు తాగాడు!", "అన్నయ్య")).toContain("wrong_person");
    expect(g("అమ్మమ్మ, నాన్న ఏమన్నారు?", "Ammamma, what did my father say?", "మీ నాన్న మూడు గ్లాసుల నీళ్ళు తాగాల్సి వచ్చింది!", "నాన్న")).toEqual([]);
  });

  it("refuses a question that gives her mother's deed to her (the sample story's milk)", () => {
    const heard = "అమ్మ ఏమీ అనలేదు. వేడివేడి పాలు ఇచ్చింది.";
    expect(g("ఆ వేడివేడి పాలు ఎక్కడి నుంచి తెచ్చారు?", "Where did those hot milk come from?", heard, "వేడివేడి పాలు")).toContain("wrong_person");
    expect(g("మీ అమ్మ ఆ పాలు ఎందుకు ఇచ్చారు?", "Why did your mother give you that milk?", heard, "పాలు")).not.toContain("wrong_person");
  });
});

describe("her day changes from call to call and stays the same within one (P4)", () => {
  it("has at least six days, each with something cooked, and reads the day from the first line or her words", () => {
    expect(DAYS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(DAYS.map((d) => d.facts)).size).toBe(DAYS.length);
    expect(DAYS.every((d) => /(చేశాను|వండాను)/u.test(d.facts) && d.facts.includes(d.mark))).toBe(true);
    expect(dayOf([{ who: "her", te: CALL_OPENING.her.te, day: 10 }])).toBe(10 % DAYS.length);
    // An older client sends no number: the first day, or the day her own words already belong to.
    expect(dayOf([{ who: "her", te: CALL_OPENING.her.te }])).toBe(0);
    expect(dayOf([{ who: "you", te: "ఏం వండారు?" }, { who: "her", te: "గారెలు చేశాను కన్నా!" }])).toBe(DAYS.findIndex((d) => d.mark === "గారెలు"));
    expect(CallLine.parse({ who: "her", te: "x" })).toEqual({ who: "her", te: "x" });
  });

  it("puts only that day into her prompt, and no line of hers written out by hand", () => {
    const p0 = persona(0);
    const p1 = persona(1);
    expect(p1).toContain(DAYS[1]!.facts);
    expect(p1).not.toContain(DAYS[0]!.facts);
    expect(p0).not.toContain("చింతపండు రెండు సార్లు");
    expect(p0).not.toContain("{{TODAY}}");
  });

  withLedger();
  it("sends the day chosen at the start of the call with every turn", async () => {
    const prompts: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      prompts.push(JSON.parse(String(init.body)).messages[0].content);
      return jsonResponse({ choices: [{ message: { content: JSON.stringify({ te: "గారెలు చేశాను కన్నా." }) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
    });
    const day = DAYS.findIndex((d) => d.mark === "గారెలు");
    await reply("మీరు ఏం వండారు?", { say: null, history: [{ who: "her", te: CALL_OPENING.her.te, day }], suggested: null, last: false });
    expect(prompts[0]).toContain(DAYS[day]!.facts);
  });
});

describe("her line stays on what was asked", () => {
  it("counts the pond and the old house as her rainy-day story, not something to jump to from the cooking", () => {
    expect(strays("మా ఊళ్ళో పెద్ద చెరువు దగ్గర ఆడుకునేవాళ్ళం.", "అమ్మమ్మ: పులిహోర చేశాను. Grandchild: ఎందుకు పుల్లగా వచ్చింది?")).toBe(true);
    expect(strays("చెరువు గట్టు దగ్గర చైను జారిపోయింది.", "Grandchild: ఆ వాన రోజు ఏం జరిగింది?")).toBe(false);
  });

  it("asks nobody 'who was with you?' after a 'let's talk again'", () => {
    expect(weQuestion("సరే కన్నా, మళ్ళీ ఎప్పుడైనా మాట్లాడుకుందాం, జాగ్రత్తగా ఉండు.", elder)).toBeNull();
    expect(weQuestion("ఇద్దరం దారంతా పాటలు పాడుకుంటూ వచ్చాం.", elder)).not.toBeNull();
  });
});

describe("short English and look-alike words (P12)", () => {
  it("tells her that నీ after మీ is the English 'knee'", () => {
    expect(lookalikeHint("మీ నీ పెయిన్ ఎలా ఉంది?")).toContain("knee");
    expect(lookalikeHint("నీ పేరు ఏంటి?")).toBe("");
  });
});

describe("the sample story (P3)", () => {
  it("reads సగం as half, so 'half the paint was gone' is not a changed number", () => {
    expect(numbersMatch("ఎరుపు రంగు కానీ సగం రంగు పోయింది.", "It was red, but half the paint was gone.")).toBe(true);
    expect(numbersMatch("సగం రంగు పోయింది.", "All the paint was gone.")).toBe(false);
    // Her own "పంతొమ్మిదేళ్ళకి" (with త, as her persona spells it) is nineteen: unread, her line failed its check.
    expect(numbersMatch("పంతొమ్మిదేళ్ళకి పెళ్ళయి విజయవాడ వచ్చాను. ఇరవై ఆరేళ్ళు టీచర్‌గా పని చేశాను.", "I married at nineteen and came to Vijayawada. I worked as a teacher for twenty-six years.")).toBe(true);
  });

  it("titles the story as the elder's, never in the elder's 'my'", () => {
    expect(storyTitle("My Old Bicycle Story", elder)).toBe("Ammamma's Old Bicycle Story");
    expect(storyTitle("Ammamma's red bicycle", elder)).toBe("Ammamma's red bicycle");
    expect(storyTitle("How I lost my bicycle", elder)).toBe("");
    expect(storyTitle("ఎర్ర సైకిల్", elder)).toBe("");
  });

  withLedger();
  it("counts 'when I bargained' as a reason, so 'why did he give more?' goes to the already-answered check", async () => {
    fake({}, (k) => (/gloss|answered/.test(k) ? 0.9 : 0.05));
    const [v] = await judgeCandidates(
      [{ te: "ఆ కూరగాయల అతను ఎందుకు ఎక్కువ ఇచ్చాడు?", en: "Why did that vegetable seller give more?", detail: "కూరగాయల అతనితో" }],
      "కూరగాయల అతనితో బేరమాడితే రెండు వంకాయలు ఎక్కువ ఇచ్చాడు.", "When I bargained with the vegetable seller, he gave two extra.", elder,
    );
    expect(v!.failures).toContain("answered");
  });

  it("judges a story question against its own line, so the milk her mother gave stays her mother's", async () => {
    fake({}, passing());
    const [v] = await judgeCandidates(
      [{ te: "ఆ వేడివేడి పాలు ఎక్కడి నుంచి తెచ్చారు?", en: "Where did those hot milk come from?", detail: "వేడివేడి పాలు" }],
      "అమ్మ ఏమీ అనలేదు. వేడివేడి పాలు ఇచ్చింది.", "Mother did not say anything. She gave me hot milk.", elder,
    );
    expect(v!.failures).toContain("wrong_person");
  });
});

describe("a story line is checked with the line before it, for what 'it' stands for", () => {
  withLedger();
  it("gives Prism the line before, only for pronouns, and nothing for the first line", async () => {
    const { checkSegments } = await import("../../src/lib/server/story/language");
    const states: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      states.push(String(body.state));
      return jsonResponse({ answers: Object.fromEntries(Object.keys(body.questions).map((k) => [k, { type: "noul", noul: 0.05 }])), usage: { input_tokens: 10 } });
    });
    const segs = [
      { id: "s1", startMs: 0, endMs: 1, te: "మా నాన్న ఒక పాత సైకిల్ కొనిచ్చారు.", en: "My father bought me an old bicycle." },
      { id: "s2", startMs: 1, endMs: 2, te: "ఎరుపు రంగు కానీ సగం రంగు పోయింది.", en: "It was red, but half the paint was gone." },
    ];
    const out = await checkSegments(segs, elder);
    expect(out.map((s) => s.support.status)).toEqual(["ok", "ok"]);
    const first = states.find((s) => s.includes("సైకిల్ కొనిచ్చారు") && !s.includes("ఎరుపు"))!;
    expect(first).not.toContain("CONTEXT");
    expect(states.find((s) => s.includes("ఎరుపు"))).toMatch(/^CONTEXT \(the line just before, only to tell what a word such as "it"/);
  });
});

describe("money in English letters", () => {
  it("reads ₹50 as rupees, not as a symbol stuck to a number word", async () => {
    const { letterReading } = await import("../../src/lib/server/roman");
    const roman = letterReading("ఆ ₹50 ఎప్పుడు ఇచ్చారు?", elder);
    expect(roman).not.toContain("₹");
    expect(letterReading("₹2,500కి కొన్నాను.", elder)).toMatch(/2500 roopaayalaki/);
    expect(roman).toMatch(/yaabhai roopaayalu/i);
  });
});
