import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import news from "../../eval/data/say.json";
import { CALL_OPENING } from "../../src/content/call";
import { CallSayResponse, type CallLine } from "../../src/lib/contracts";
import { reply, say, strays, ticketed, withoutStray } from "../../src/lib/server/call";
import { asksAgainAboutFood, eatenSoFar, saysAte } from "../../src/lib/server/checks/eating";
import { followsTheEnd, guardQuestion, isBrokenTelugu, judgeCandidates, kindly, personQuestion, pickQuestion, toldNews, weQuestion, type CandidateVerdict } from "../../src/lib/server/checks/question";
import { situationFromWords } from "../../src/lib/server/checks/situation";
import { toErrorResponse } from "../../src/lib/server/http";
import { respond } from "../../src/lib/server/listen";
import { inWords, refusal, takeLimits, DAY, HOUR } from "../../src/lib/server/rate-limit";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { keyboardMash, withoutOwnName } from "../../src/lib/server/say";
import { missYouRight } from "../../src/lib/server/text/miss-you";
import { englishInWords } from "../../src/lib/server/text/english";
import { silentWav } from "./fake-sarvam";
import { jsonResponse, useTempData } from "./helpers";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };

function withLedger() {
  beforeEach(() => {
    const dir = useTempData();
    setLedger(new LocalLedger(`${dir}/ledger.json`));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    setLedger(undefined);
  });
}

describe("English heard in Telugu letters", () => {
  // What Saaras (Telugu) really wrote for English said by Bulbul's English voices, 26 Dec.
  const english = [
    "హాయ్ గ్రాండ్మా. యెస్, ఐ ఎట్. వాట్ డిడ్ యు కుక్ టుడే?", "హలో గ్రాండ్మా, హౌ ఆర్ యు డూయింగ్?", "ఐ హాడ్ పిజ్జా ఫర్ లంచ్ టుడే.",
    "సారీ, మై తెలుగు ఇస్ నాట్ వెరీ గుడ్.", "గ్రాంమా, ఐ గాట్ ఏ న్యూ జాబ్.", "ఇజ్ ఇట్ రెయినింగ్ ఇన్ విజయవాడ?", "ఎస్, ఐ ఎట్.",
    "ఐ యామ్ గోయింగ్ టు ది ఆఫీస్ నౌ.", "టెల్ మీ అబౌట్ గ్రాండ్పా.",
  ];
  // Telugu with the English words people use, and a learner's accented or broken Telugu.
  const telugu = [
    "నాకు కోటా జాబ్ వచ్చింది.", "ఆఫీస్ కి వెళ్తున్నాను.", "బస్మిస్ అయాను.", "ఓకే అమ్మమ్మ, బై.", "హలో అమ్మమ్మ, తిన్నారా?",
    "తిన్నాను అమ్మమ్మ, మీరు ఎం వందారు.", "నేను... ఏం... పిజ్జా తిన్నాను.", "నా ఫ్రెండ్ మ్యారేజ్ కి వెళ్ళాను.", "సారీ అమ్మమ్మ, నాకు తెలుగు రాదు.",
  ];
  it("knows the English and leaves Telugu with borrowed words alone", () => {
    for (const line of english) expect(englishInWords(line), line).toBe(true);
    for (const line of telugu) expect(englishInWords(line), line).toBe(false);
    expect(englishInWords("")).toBe(false);
  });

  withLedger();

  /** Saaras: Telugu transcripts by language asked, and her reply from the chat model. */
  function fakeCall(heardTe: string, detected: { code: string; p: number }, autoDelayMs = 0) {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (String(url).endsWith("/speech-to-text")) {
        const language = (init.body as FormData).get("language_code");
        calls.push(`stt:${language}`);
        if (language === "unknown") {
          await new Promise((r) => setTimeout(r, autoDelayMs));
          return jsonResponse({ transcript: "Hi grandma, yes, I ate.", language_code: detected.code, language_probability: detected.p });
        }
        return jsonResponse({ transcript: heardTe, language_code: "te-IN" });
      }
      calls.push("chat");
      return jsonResponse({ choices: [{ message: { content: JSON.stringify({ te: "ఆహా, తిన్నావా కన్నా! నేను పులిహోర చేశాను." }) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
    });
    return calls;
  }
  const audio = { bytes: silentWav(2), mime: "audio/wav", durationMs: 2000 };
  const base = { say: null, history: [{ who: "her" as const, te: CALL_OPENING.her.te }], suggested: CALL_OPENING.suggestion.te, last: false };

  it("says so when Saaras hears English and nothing in the words is Telugu, shows the English, and she still answers", async () => {
    const calls = fakeCall("హాయ్ గ్రాండ్మా. యెస్, ఐ ఎట్.", { code: "en-IN", p: 1 });
    const r = await say({ ...base, audio });
    expect(r.heardEnglish).toBe(true);
    expect(r.heardRoman).toBe("Hi grandma, yes, I ate.");
    expect(r.reply?.te).toContain("తిన్నావా");
    expect(calls.sort()).toEqual(["chat", "stt:te-IN", "stt:unknown"]);
  });

  it("is false when Saaras hears Telugu, when its guess is late, and for Telugu, whatever its guess", async () => {
    fakeCall("హాయ్ గ్రాండ్మా. యెస్, ఐ ఎట్.", { code: "te-IN", p: 0.99 });
    expect((await say({ ...base, audio })).heardEnglish).toBe(false);
    fakeCall("హాయ్ గ్రాండ్మా. యెస్, ఐ ఎట్.", { code: "en-IN", p: 1 }, 2600);
    expect((await say({ ...base, audio })).heardEnglish).toBe(false);
    fakeCall("బస్మిస్ అయాను.", { code: "en-IN", p: 0.999 });
    expect((await say({ ...base, audio })).heardEnglish).toBe(false);
  });

  it("waits longer for the English when the words already read as English (missed live: 'Okay bye, I love you grandma')", async () => {
    fakeCall("ఓకే బై, ఐ లవ్ యు గ్రాంమా.", { code: "en-IN", p: 0.999 }, 900);
    const r = await say({ ...base, audio });
    expect(r.heardEnglish).toBe(true);
    // Not English in words alone: the old half second still holds.
    fakeCall("బస్ మిస్.", { code: "en-IN", p: 0.999 }, 900);
    expect((await say({ ...base, audio })).heardEnglish).toBe(false);
  });

  it("is false for a line Tiffin wrote, and the contract fills it in for an older server", async () => {
    fakeCall("", { code: "en-IN", p: 1 });
    expect((await say({ ...base, audio: null, say: ticketed("మావయ్య ఏమన్నారు?") })).heardEnglish).toBe(false);
    expect(CallSayResponse.parse({ heardTe: "", heardRoman: "", reply: null }).heardEnglish).toBe(false);
  });

  it("uses the clear English transcript when the Telugu one is empty", async () => {
    fakeCall("", { code: "en-IN", p: 1 });
    const heard = await say({ ...base, audio });
    expect(heard).toMatchObject({ heardRoman: "Hi grandma, yes, I ate.", heardEnglish: true });
    expect(saysAte(heard.heardTe)).toBe(true);
    fakeCall("", { code: "en-IN", p: 0.5 });
    expect((await say({ ...base, audio })).reply).toBeNull();
  });

  it("tells her it is English, so she answers what was said", async () => {
    const prompts: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      // Only her own prompts: a speech request left over from a slow test before this one may still arrive here.
      if (typeof init.body === "string") prompts.push(init.body);
      return jsonResponse({ choices: [{ message: { content: JSON.stringify({ te: "పులిహోర చేశాను కన్నా." }) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
    });
    await reply("వాట్ డిడ్ యు కుక్ టుడే?", base);
    expect(prompts[0]).toContain("English in Telugu letters");
    await reply("కుక్ టాట్ యూ టు కుక్.", base, "Who taught you to cook?");
    expect(prompts.splice(1, 1)[0]).toContain("Who taught you to cook?");
    await reply("మీరు ఏం వండారు?", base);
    expect(prompts[1]).not.toContain("English in Telugu letters");
  });
});

describe("never asking again what has been said about eating", () => {
  const her = "హలో కన్నా! తిన్నావా?";
  it("answers her Tinnava? with Tinnaanu. Meeru tinnaaraa?, once", () => {
    const fresh = eatenSoFar(her, [], []);
    expect(kindly(her, elder, situationFromWords(her), fresh)?.question.roman).toBe("Tinnaanu Ammamma. Meeru tinnaaraa?");
    const again = eatenSoFar(her, [], ["తిన్నాను అమ్మమ్మ. మీరు తిన్నారా?"]);
    expect(kindly(her, elder, situationFromWords(her), again)?.question.te).not.toContain("తిన్నారా");
  });

  it("after the grandchild said they ate, in Telugu or in English, never asks if she has eaten", () => {
    // Seen in testing: "Yes, I ate" in English, she said she ate rice, and the suggestion asked "have you eaten?" again.
    const line = "ఆహా, తిన్నావా అబ్బ! నేను కూడా పొద్దున్నే అన్నం తిన్నాను.";
    for (const said of ["హాయ్ గ్రామా. యెస్, ఐ ఎట్.", "తిన్నాను, అమ్మమ్మా. మీరు ఏం వండారు?"]) {
      const so = eatenSoFar(line, ["Hello, dear! Have you eaten?"], [said]);
      expect(so.learnerAte).toBe(true);
      const care = kindly(line, elder, situationFromWords(line), so);
      expect(care?.question.te ?? "").not.toMatch(/తిన్నారా|వండారు/u);
      expect(asksAgainAboutFood("మీరు తిన్నారా?", so)).toBe(true);
      expect(asksAgainAboutFood("అమ్మమ్మ, భోజనం అయిందా?", so)).toBe(true);
    }
  });

  it("with Tinnaanu said and nothing about her food yet, asks what she cooked; once she has told, not that either", () => {
    const asked = ["హలో అమ్మమ్మ, తిన్నాను."];
    const plain = "సరే కన్నా, ఇంకేంటి?";
    expect(asksAgainAboutFood("మీరు ఏం వండారు?", eatenSoFar(plain, [], asked))).toBe(false);
    expect(kindly("బాగా తిన్నావా?", elder, situationFromWords("బాగా తిన్నావా?"), eatenSoFar("బాగా తిన్నావా?", [], asked))?.question.roman).toBe("Ammamma, meeru em vandaaru?");
    const told = eatenSoFar("పులిహోర చేశాను. కాస్త పుల్లగా వచ్చింది.", [], asked);
    expect(told.foodTold).toBe(true);
    expect(asksAgainAboutFood("మీరు ఏం వండారు?", told)).toBe(true);
    expect(asksAgainAboutFood("ఏం తిన్నారు అమ్మమ్మ?", eatenSoFar("సరే", ["I made pulihora today."], []))).toBe(true);
    // Other questions about her food are still fine.
    expect(asksAgainAboutFood("ఆ పులిహోర ఎందుకు పుల్లగా వచ్చింది?", told)).toBe(false);
    expect(saysAte("ఐ హాడ్ లంచ్.")).toBe(true);
    expect(saysAte("మీరు ఏం వండారు?")).toBe(false);
  });

  withLedger();

  it("drops the model's 'have you eaten?' in a real turn, where the grandchild already said so", async () => {
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (String(url).includes("systemone")) {
        const keys = Object.keys(JSON.parse(String(init.body)).questions as Record<string, unknown>);
        return jsonResponse({ answers: Object.fromEntries(keys.map((k) => [k, { type: "noul", noul: /gloss|more/.test(k) ? 0.9 : 0.05 }])), usage: { input_tokens: 1 } });
      }
      if (String(url).includes("transliterate")) return jsonResponse({ transliterated_text: "x", request_id: null, source_language_code: "te-IN" });
      const qs = [["మీరు తిన్నారా?", "Have you eaten?", "అన్నం"], ["మీరు ఏం తిన్నారు?", "What did you eat?", "అన్నం"], ["పొద్దున్నే ఎందుకు తిన్నారు?", "Why did you eat early in the morning?", "పొద్దున్నే"]];
      const v = { s1: "I also ate rice early this morning.", ...Object.fromEntries(qs.flatMap(([te, en, d], i) => [[`q${i + 1}_te`, te], [`q${i + 1}_en`, en], [`q${i + 1}_roman`, ""], [`q${i + 1}_detail`, d]])) };
      return jsonResponse({ choices: [{ message: { content: JSON.stringify(v) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
    });
    const r = await respond("నేను కూడా పొద్దున్నే అన్నం తిన్నాను.", elder, ["Hello, dear! Have you eaten?"], { asked: ["హాయ్ గ్రామా. యెస్, ఐ ఎట్."] });
    expect(r.question?.te).toBe("పొద్దున్నే ఎందుకు తిన్నారు?");
  });
});

describe("the specific question before the one that fits any line", () => {
  const v = (te: string, en: string, detail: string, scores: Record<string, number> = {}): CandidateVerdict => ({ candidate: { te, en, detail }, failures: [], scores });
  const pulihora = "పులిహోర చేశాను. ఈసారి కాస్త పుల్లగా వచ్చింది, మీ మావయ్య మొహం చూడాలి!";
  it("picks up the uncle or the sourness over 'is it still hot?'", () => {
    const hot = v("ఆ పులిహోర వేడిగా ఉందా?", "Is that pulihora still hot?", "పులిహోర", { grammar: 0.05, strange: 0.05, generic: 0.3 });
    const uncle = v("మావయ్య ఏమన్నారు?", "What did my uncle say?", "మీ మావయ్య మొహం", { grammar: 0.1, strange: 0.2, generic: 0.2 });
    expect(pickQuestion([hot, uncle], pulihora)).toBe(uncle.candidate);
    const why = v("ఆ పులిహోర ఎందుకు పుల్లగా వచ్చింది?", "Why did that pulihora turn out sour?", "పుల్లగా", { grammar: 0.1, strange: 0.2, generic: 0.05 });
    expect(pickQuestion([hot, why], pulihora)).toBe(why.candidate);
  });

  it("asks who was with her when she says 'we', and lets a feeling be asked about when the line is about one", () => {
    const pond = "మా ఊళ్ళో పెద్ద చెరువు ఉండేది, ప్రతి ఎండాకాలం అందులో ఈదేవాళ్ళం.";
    const felt = v("అప్పుడు మీకు ఎలా అనిపించింది?", "How did you feel then?", "ఈదేవాళ్ళం", { generic: 0.4 });
    const who = v("ఎవరితో కలిసి ఈదేవారు?", "Who did you swim with?", "ఈదేవాళ్ళం", { grammar: 0.2, strange: 0.3, generic: 0.2 });
    expect(pickQuestion([felt, who], pond)).toBe(who.candidate);
    const scared = "మొదటిసారి రైలు ఎక్కినప్పుడు భయంతో ఏడ్చేశాను.";
    const fear = v("ఆ రైలులో ఎలా అనిపించింది?", "How did you feel on that train?", "రైలు", { generic: 0.1 });
    const where = v("ఆ రైలు ఎక్కడికి వెళ్ళేది?", "Where did that train go?", "రైలు", { generic: 0.3, strange: 0.2 });
    expect(pickQuestion([where, fear], scared)).toBe(fear.candidate);
  });

  it("writes 'what did your brother say?' or 'who was with you?' by hand before 'tell me more'", () => {
    const brother = "చిన్నప్పుడు మా అన్నయ్య నన్ను సైకిల్ మీద బడికి తీసుకెళ్ళేవాడు, ఒకసారి గుంటలో పడ్డాం.";
    expect(personQuestion(brother, elder)?.roman).toBe("Ammamma, mee annayya emannaaru?");
    expect(personQuestion("నిన్న మీ మావయ్య పది కిలోల ఉల్లిపాయలు తెచ్చారు.", elder)?.en).toBe("Ammamma, what did my uncle say?");
    expect(personQuestion("మా అమ్మ, మా నాన్న ఊరికి వెళ్ళారు.", elder)).toBeNull();
    expect(personQuestion("మా నాన్న పోయిన తర్వాత ఒంటరిగా ఉన్నాను.", elder)).toBeNull();
    expect(weQuestion("మా ఊళ్ళో చెరువులో ఈదేవాళ్ళం.", elder)?.roman).toBe("Ammamma, appudu meetho evarevaru undevaaru?");
    expect(weQuestion("పొద్దున్నే పులిహోర చేశాను.", elder)).toBeNull();
  });

  it("refuses a word for her glued to the verb, and a question word with a yes/no verb after a place", () => {
    const heard = "సుజాత వాళ్ళ అమ్మాయికి పెళ్ళి కుదిరిందట, అబ్బాయి అమెరికాలో ఉంటాడట.";
    for (const te of ["ఆ అబ్బాయి ఏం పని చేస్తాడమ్మ?", "ఆ పెళ్ళి ఎప్పుడు జరుగుతుందమ్మమ్మ?", "ఆ పెళ్ళి ఎప్పుడు కుదిరిందమ్మా?"]) {
      expect(guardQuestion({ te, en: "When?", detail: "పెళ్ళి" }, heard, elder)).toContain("address");
    }
    expect(guardQuestion({ te: "ఆ అబ్బాయి ఏం పని చేస్తారు?", en: "What work does that boy do?", detail: "అబ్బాయి" }, heard, elder)).not.toContain("address");
    expect(isBrokenTelugu("ఆ పెరట్లో ఎక్కడ ఆరేశారా, అమ్మమ్మ?", elder)).toBe(true);
    expect(isBrokenTelugu("ఎలా ఉండేవారో గుర్తుందా?", elder)).toBe(false);
  });
});

describe("a 'why' she has already answered", () => {
  withLedger();
  it("is checked like any other question when she said 'while talking'", async () => {
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const keys = Object.keys(JSON.parse(String(init.body)).questions as Record<string, unknown>);
      return jsonResponse({ answers: Object.fromEntries(keys.map((k) => [k, { type: "noul", noul: /answered|gloss/.test(k) ? 0.9 : 0.05 }])), usage: { input_tokens: 1 } });
    });
    const why = { te: "ఆ పాటలు ఎందుకు పాడారు?", en: "Why did you sing those songs?", detail: "పాటలు" };
    const [told] = await judgeCandidates([why], "పని చేస్తూ పాటలు పాడాను.", "I sang songs while working.", elder);
    expect(told!.failures).toContain("answered");
    const [heart] = await judgeCandidates(
      [{ te: "అమ్మమ్మ, మీ మనసు ఎందుకు నిండిపోయింది?", en: "Why did your heart fill up, Ammamma?", detail: "మనసు" }],
      "నీ మాటలు వింటుంటే నా మనసు నిండిపోయింది కన్నా.", "My heart is full hearing your words, dear.", elder,
    );
    expect(heart!.failures).toContain("answered");
    const [open] = await judgeCandidates([why], "నిన్న పాటలు పాడాను.", "I sang songs yesterday.", elder);
    expect(open!.failures).not.toContain("answered");
    // Why she added the tamarind twice is a mistake of hers: asked back, it is blame, whatever Prism says.
    const twice = { te: "చింతపండు రెండు సార్లు ఎందుకు వేశారు?", en: "Why did you add tamarind twice?", detail: "చింతపండు రెండు సార్లు" };
    const [blamed] = await judgeCandidates([twice], "చింతపండు రెండు సార్లు వేసేశాను.", "I added tamarind twice.", elder);
    expect(blamed!.failures).toEqual(["blame"]);
  });
});

describe("Ammamma stays on topic", () => {
  const soFar = "అమ్మమ్మ: పులిహోర చేశాను. Grandchild: ఆ పులిహోర వేడిగా ఉందా?";
  it("cuts the sentence that jumps to the jasmine, a story nobody asked for, or a death nobody spoke of", () => {
    expect(withoutStray("అవును కన్నా, వేడిగానే ఉంది. మల్లె చెట్టుకి పోసిన నీళ్ళ వాసన ఇంకా గాలిలో ఉంది!", soFar)).toBe("అవును కన్నా, వేడిగానే ఉంది.");
    expect(strays("చెరువు గట్టు దగ్గర చైను జారిపోయింది.", soFar)).toBe(true);
    expect(strays("వాళ్ళ నాన్నగారు పోయాక ఇంట్లోనే ఉంటోంది.", "లక్ష్మి ఎక్కడ ఉన్నారు?")).toBe(true);
    expect(strays("మీ మావయ్య బజారుకి వెళ్ళిపోయారు.", soFar)).toBe(false);
    // Asked about the rainy day, the whole story belongs.
    expect(strays("చెరువు గట్టు దగ్గర చైను జారిపోయింది, లక్ష్మి నాతో నడిచింది.", "మీకు వానలో తడిసిన రోజు గుర్తుందా?")).toBe(false);
    // The first sentence is the answer: it is never cut away.
    expect(withoutStray("మల్లె చెట్టు నాటారు.", soFar)).toBe("మల్లె చెట్టు నాటారు.");
  });

  withLedger();

  it("when both tries stray, keeps the answer and drops the jump", async () => {
    const replies = ["అవును కన్నా, వేడిగానే ఉంది. మల్లె చెట్టుకి పోసిన నీళ్ళ వాసన ఇంకా గాలిలో ఉంది!", "మల్లె వాసన బాగుంది కన్నా."];
    let n = 0;
    vi.stubGlobal("fetch", async () => jsonResponse({ choices: [{ message: { content: JSON.stringify({ te: replies[n++ % 2] }) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    const history: CallLine[] = [{ who: "her", te: "పులిహోర చేశాను." }];
    const r = await reply("ఆ పులిహోర వేడిగా ఉందా?", { say: ticketed("ఆ పులిహోర వేడిగా ఉందా?"), history, suggested: null, last: false });
    expect(r.reply?.te).toBe("అవును కన్నా, వేడిగానే ఉంది.");
  });
});

describe("limits say when to come back", () => {
  withLedger();
  it("names the window that was full and how long until it opens", () => {
    expect(refusal({ key: "letter:v:x", max: 20, windowMs: HOUR }, 25 * 60_000)).toBe("This has been tried many times from your network this hour. Please come back in about 25 minutes.");
    expect(refusal({ key: "story:all", max: 100, windowMs: DAY }, 7 * HOUR)).toBe("So many people have tried this today that it has reached its limit. Please come back in about 7 hours.");
    expect(inWords(30_000)).toBe("about a minute");
    expect(inWords(58 * 60_000)).toBe("about an hour");
  });

  it("refuses with the later of two full windows, and sends Retry-After in seconds", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 27, 10, 20) });
    const key = Math.random();
    const limits = [{ key: `t:v:${key}`, max: 1, windowMs: HOUR }, { key: `t:all:${key}`, max: 1, windowMs: DAY }];
    await takeLimits(limits);
    const err = await takeLimits(limits).catch((e) => e);
    expect(err).toMatchObject({ code: "rate_limited", retryAfterS: 13 * 3600 + 40 * 60 });
    expect(err.message).toContain("today");
    expect(err.message).toContain("about 14 hours");
    const res = toErrorResponse(err, "test");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(13 * 3600 + 40 * 60));
    expect((await res.json()).error).toEqual({ code: "rate_limited", message: err.message });
  });
});

describe("say it your way", () => {
  it("never says their name twice", () => {
    const nanamma = { te: "నానమ్మ", roman: "Nanamma" };
    expect(withoutOwnName("మీ ఎర్ర సైకిల్ కథ మళ్ళీ చెప్పండి నానమ్మ.", nanamma)).toBe("మీ ఎర్ర సైకిల్ కథ మళ్ళీ చెప్పండి.");
    expect(withoutOwnName("కథ మళ్ళీ చెప్పండి నానమ్మా?", nanamma)).toBe("కథ మళ్ళీ చెప్పండి?");
    expect(withoutOwnName("నానమ్మ", nanamma)).toBe("నానమ్మ");
    expect(withoutOwnName("మీ కోసం చీర కొన్నాను.", nanamma)).toBe("మీ కోసం చీర కొన్నాను.");
  });

  it("withholds a keyboard mash, and never takes a real line for one", () => {
    expect(keyboardMash("asdf qwer zxcv")).toBe(true);
    expect(keyboardMash("asdfgh qwerty")).toBe(true);
    for (const l of news.lines.filter((x) => x.kind !== "nonsense")) expect(keyboardMash(l.text), l.text).toBe(false);
  });
});

describe("I miss you", () => {
  it("is turned the Telugu way round, to her and from her", () => {
    expect(missYouRight("మిమ్మల్ని చాలా గుర్తొస్తున్నారు.")).toBe("మీరు చాలా గుర్తొస్తున్నారు.");
    expect(missYouRight("అయ్యో, నిన్ను కూడా చాలా గుర్తొస్తున్నాను కన్నా!")).toBe("అయ్యో, నువ్వు కూడా చాలా గుర్తొస్తున్నావు కన్నా!");
  });
  it("leaves right lines alone", () => {
    for (const line of ["మీరు చాలా గుర్తొస్తున్నారు.", "మీ వంట చాలా గుర్తొస్తోంది.", "మిమ్మల్ని మిస్ అవుతున్నాను."]) expect(missYouRight(line)).toBe(line);
  });
});

describe("what she did herself", () => {
  const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
  const heard = "ఈరోజు పులిహోర చేశాను.";
  it("is asked with చేశారు, never with చేసింది", () => {
    expect(guardQuestion({ te: "ఆ పులిహోర ఎలా చేసింది, అమ్మమ్మా?", en: "How did you make that pulihora?", detail: "పులిహోర" }, heard, elder)).toContain("broken");
    expect(guardQuestion({ te: "ఆ పులిహోర ఎలా చేశారు, అమ్మమ్మా?", en: "How did you make that pulihora?", detail: "పులిహోర" }, heard, elder)).not.toContain("broken");
  });
  it("leaves a question about someone else, or about what she said of them", () => {
    expect(guardQuestion({ te: "అత్తయ్య ఏం చేసింది?", en: "What did aunt make?", detail: "అత్తయ్య" }, `${heard} అత్తయ్య కూడా వచ్చింది.`, elder)).not.toContain("broken");
    expect(guardQuestion({ te: "సుజాత గారెలు ఎప్పుడు చేసింది?", en: "When did Sujatha make vadas?", detail: "గారెలు" }, `${heard} సుజాత గారెలు చేసింది.`, elder)).not.toContain("broken");
  });
});

describe("the grandchild's own news stays the grandchild's", () => {
  withLedger();
  const news = "నాకు కొత్త జాబ్ వచ్చింది!";
  const her = ["కొత్త పని మొదలుపెడుతున్నావు కదా! నా మొదటి జీతం చేతిలో పట్టుకుని ఎంత సంతోషపడ్డానో!", "You are starting a new job! I was so happy holding my first salary in my hand!"] as const;
  const judge = async (theirs: number, after: number, said?: string) => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      asked.push(...Object.keys(body.questions));
      const p = (k: string) => (/gloss/.test(k) ? 0.9 : /theirs/.test(k) ? theirs : /after|presupposes/.test(k) ? after : 0.05);
      return jsonResponse({ answers: Object.fromEntries(Object.keys(body.questions).map((k) => [k, { type: "noul", noul: p(k) }])), usage: { input_tokens: 1 } });
    });
    const [v] = await judgeCandidates([{ te: "ఆ మొదటి జీతంతో ఏం కొన్నారు?", en: "What did you buy with that first salary?", detail: "మొదటి జీతం" }], her[0], her[1], elder, undefined, said);
    return { failures: v!.failures, asked };
  };
  it("a question about their job, put to her, is refused; without news it is not even asked about", async () => {
    expect((await judge(0.95, 0.05, news)).failures).toEqual(["wrong_person"]);
    expect((await judge(0.1, 0.05, news)).failures).toEqual([]);
    expect((await judge(0.95, 0.05)).asked.some((k) => k.endsWith("_theirs"))).toBe(false);
  });
  it("'what did you buy with it?' assumes no ending", async () => {
    expect((await judge(0.1, 0.65, news)).failures).toEqual([]);
  });
  it("knows news from a question or a plain answer", () => {
    expect([news, "నేను జనవరిలో వస్తాను."].map(toldNews)).toEqual([true, true]);
    expect(["ఆ కోతి ఎందుకు వచ్చింది?", "తిన్నాను, అమ్మమ్మా.", ""].map(toldNews)).toEqual([false, false, false]);
  });
});

describe("the point of a story comes last", () => {
  it("knows a question about the end from one about the start", () => {
    const heard = "టమాటా పప్పు చేశాను. కోతి వచ్చి అన్నిటికంటే పెద్ద టమాటా ఎత్తుకుపోయింది.";
    const q = (te: string) => followsTheEnd({ te, en: "", detail: "" }, heard);
    expect(q("ఆ కోతి ఎక్కడికి పారిపోయింది?")).toBe(true);
    expect(q("ఆ టమాటా పప్పు రుచిగా ఉందా?")).toBe(false);
    const where = { te: "ఆ కోతి టమాటాను ఎక్కడికి తీసుకెళ్ళింది?", en: "Where did that monkey take the tomato?", detail: "కోతి" };
    expect(guardQuestion(where, heard, { te: "అమ్మమ్మ", roman: "Ammamma" })).not.toContain("first_person");
    expect(followsTheEnd({ te: "ఆ కోతి ఎక్కడికి పారిపోయింది?", en: "", detail: "" }, "కోతి వచ్చింది.")).toBe(false);
  });
});
