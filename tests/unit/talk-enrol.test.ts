import { describe, expect, it, vi } from "vitest";
import { writeWav } from "../../src/lib/wav";
import { key, levelVerdict, lineHeard, makeCheckVoice, makeLine, makeReadLine, matchLine, measure, stockVoice, voiceSample } from "../../src/lib/server/talk/enrol";
import { pickTwo, WORDS_EN, WORDS_TE } from "../../src/lib/server/talk/enrol-words";
import type { ConsentLine } from "../../src/lib/server/talk/ports";
import { similar, skeleton } from "../../src/lib/server/text/telugu";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const RATE = 24000;

/** Speech-like sound: syllables of a varying tone, with short gaps and longer pauses, at a given level. */
function speechLike(seconds: number, peak = 8000, noise = 0, lead = 0): Uint8Array {
  let seed = 3;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) - 0.5;
  const samples = new Int16Array(Math.round(RATE * (seconds + lead)));
  for (let i = 0; i < samples.length; i++) {
    const t = i / RATE - lead;
    const syllable = t >= 0 && t % 0.25 < 0.18 && t % 2 < 1.7 ? Math.sin((Math.PI * (t % 0.25)) / 0.18) : 0;
    const s = syllable * peak * Math.sin(2 * Math.PI * (180 + 40 * Math.sin(t * 3)) * t) + noise * rnd() * 3.4;
    samples[i] = Math.max(-32768, Math.min(32767, Math.round(s)));
  }
  return writeWav({ sampleRate: RATE, samples });
}
const clip = (bytes: Uint8Array) => ({ bytes, durationMs: Math.round(((bytes.length - 44) / 2 / RATE) * 1000) });

function teLine(a = "మామిడి", b = "గొడుగు", young = "హేమంత్‌"): ConsentLine {
  return {
    words: { lang: "te-IN", text: `ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని కాపీ చేయొచ్చు, ${young}కి ఇంగ్లీషులో వినిపించడానికి. మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది. ఈ రోజు మాటలు: ${a}, ${b}.`, roman: "" },
    mustHear: [a, b],
  };
}
function enLine(a = "mango", b = "pillow", who = "Ammamma"): ConsentLine {
  return {
    words: { lang: "en-IN", text: `This is my own voice. Tiffin may copy it for this talk, so that ${who} hears me in Telugu. Tiffin deletes it when we finish. Today's two words are ${a} and ${b}.`, roman: null },
    mustHear: [a, b],
  };
}
const heard = (text: string, line: ConsentLine) => lineHeard(matchLine(text, line));

describe("the consent line", () => {
  it("says whose voice, what may be done with it, when it goes, and two new words, for each side", () => {
    const young = makeLine("young", { young: "Hemanth", elder }, "together");
    expect(young.words.lang).toBe("en-IN");
    expect(young.words.text).toMatch(/^This is my own voice\. Tiffin may copy it for this talk, so that Ammamma hears me in Telugu\. Tiffin deletes it when we finish\./);
    expect(young.words.text).toContain(`${young.mustHear[0]} and ${young.mustHear[1]}`);
    const alone = makeLine("young", { young: "Hemanth", elder }, "alone");
    expect(alone.words.text).toContain("so I hear myself in Telugu");
    expect(alone.words.text).toContain("Ammamma is made up");
    const old = makeLine("elder", { young: "Hemanth", elder }, "together");
    expect(old.words.lang).toBe("te-IN");
    expect(old.words.text).toContain("టిఫిన్ నా గొంతుని కాపీ చేయొచ్చు, హేమంత్‌కి ఇంగ్లీషులో");
    expect(old.words.roman).toContain("Hemanthki");
    expect(old.words.text).toContain(`${old.mustHear[0]}, ${old.mustHear[1]}.`);
    expect(makeLine("elder", { young: "శ్రావ్య", elder }, "together").words.text).toContain("శ్రావ్యకి");
    expect(() => makeLine("elder", { young: "x", elder }, "alone")).toThrow();
    for (const l of [young, alone, old]) {
      expect(l.mustHear[0]).not.toBe(l.mustHear[1]);
      expect(l.words.text).not.toMatch(/nobody|no one|never kept|ఎవరూ/i);
      expect(heard(l.words.text, l)).toBe(true);
    }
  });

  it("picks other words each time from long lists of words that do not sound alike", () => {
    const seen = new Set(Array.from({ length: 30 }, () => makeLine("young", { young: "a", elder }, "together").mustHear.join()));
    expect(seen.size).toBeGreaterThan(20);
    for (const list of [WORDS_EN.map(String), WORDS_TE.map((w) => w.te)]) {
      expect(list.length).toBeGreaterThanOrEqual(40);
      expect(new Set(list).size).toBe(list.length);
      const keys = list.map(key);
      for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) {
          expect(similar(keys[i]!, keys[j]!), `${list[i]} ${list[j]}`).toBeLessThan(0.75);
          if (skeleton(keys[i]!).length >= 2) expect(skeleton(keys[i]!), `${list[i]} ${list[j]}`).not.toBe(skeleton(keys[j]!));
        }
      }
    }
    expect(pickTwo(["a", "b"], () => 0.99)).toEqual(["b", "a"]);
    expect(pickTwo(["a", "b", "c"], () => 0)).toEqual(["a", "b"]);
  });
});

describe("hearing the line", () => {
  it("lets an elder read a little differently: slips, dialect, English words in Telugu letters, another spelling of a name", () => {
    const line = teLine();
    // As Saaras wrote it for a Sarvam voice.
    expect(heard("ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని కాపీ చేయొచ్చు, హేమంత్ కి ఇంగ్లీష్ లో వినిపించడానికి. మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది. ఈరోజు మాటలు మామిడి గొడుగు.", line)).toBe(true);
    // A word left out, "Tiffin" in English letters, a spoken ending, the words the other way round.
    expect(heard("ఇది నా సొంత గొంతు. ఇప్పుడు Tiffin నా గొంతు copy చేయవచ్చు హేమంతుకి ఇంగ్లీషులో వినిపించడానికి. మాట్లాడడం అయ్యాకా టిఫిన్ దాన్ని తీసేస్తది. ఈ రోజు మాటలు గొడుగు, మామిడి.", line)).toBe(true);
    // The name heard as something else entirely.
    expect(heard("ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని కాపీ చెయ్యొచ్చు, అమ్మాయికి ఇంగ్లీషులో వినిపించడానికి. మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది. ఈ రోజు మాటలు మామిడిపండు, గొడుగు.", line)).toBe(true);
    expect(heard("This is my own voice. Tiffin may copy it for the talk so that Amamma hears me in Telugu. Tiffin deletes it when we finish. Today's 2 words are pillow and mangoes.", enLine())).toBe(true);
    expect(heard("This is my own voice, Tiffin may copy it for this talk so that Nanamma hears me in Telugu, Tiffin deletes it when we finish. Today's two words are mango and pillow.", enLine())).toBe(true);
  });

  it("refuses the words of another day, half the line, a missing part, another text", () => {
    const line = teLine();
    const full = "ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని కాపీ చేయొచ్చు, హేమంత్ కి ఇంగ్లీష్ లో వినిపించడానికి. మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది.";
    expect(heard(`${full} ఈ రోజు మాటలు కుర్చీ, పడవ.`, line)).toBe(false);
    expect(heard(`${full} ఈ రోజు మాటలు మామిడి, పడవ.`, line)).toBe(false);
    expect(heard(full, line)).toBe(false);
    expect(heard("ఇది నా సొంత గొంతు. మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది. ఈ రోజు మాటలు మామిడి, గొడుగు.", line)).toBe(false);
    expect(heard("మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది. ఈ రోజు మాటలు మామిడి, గొడుగు.", line)).toBe(false);
    expect(heard("నిన్న రాత్రి మీ గురించే అనుకున్నాను. మామిడి గొడుగు.", line)).toBe(false);
    expect(heard("", line)).toBe(false);
    expect(heard("This is my own voice. Today's two words are mango and pillow.", enLine())).toBe(false);
  });

  it("refuses the permission turned round, in either language", () => {
    const words = "మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది. ఈ రోజు మాటలు మామిడి, గొడుగు.";
    for (const no of ["చేయకూడదు", "చేయదు", "చేయొద్దు", "చెయ్యకూడదు"]) {
      const m = matchLine(`ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని కాపీ ${no}, హేమంత్ కి ఇంగ్లీషులో వినిపించడానికి. ${words}`, teLine());
      expect(m.permission, no).toBe("turned");
      expect(lineHeard(m)).toBe(false);
    }
    expect(matchLine(`ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని కాపీ నాట్ చేయొచ్చు, హేమంత్ కి ఇంగ్లీషులో వినిపించడానికి. ${words}`, teLine()).permission).toBe("turned");
    // The copying left out: the yes is to the copy, so the line is not heard.
    expect(matchLine(`ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ హేమంత్ కి ఇంగ్లీషులో వినిపించొచ్చు. ${words}`, teLine()).permission).toBe("missing");
    for (const no of ["may not copy", "must never copy", "can't copy", "cannot copy", "won't copy"]) {
      const m = matchLine(`This is my own voice. Tiffin ${no} it for this talk, so that Ammamma hears me in Telugu. Tiffin deletes it when we finish. Today's two words are mango and pillow.`, enLine());
      expect(m.permission, no).toBe("turned");
      expect(lineHeard(m)).toBe(false);
    }
  });
});

describe("the permission to copy", () => {
  const rest = "మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది. ఈ రోజు మాటలు మామిడి, గొడుగు.";
  const teFull = `ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని కాపీ చేయొచ్చు, హేమంత్ కి ఇంగ్లీషులో వినిపించడానికి. ${rest}`;
  const enFull = (permission = "Tiffin may copy it") => `This is my own voice. ${permission} for this talk, so that Ammamma hears me in Telugu. Tiffin deletes it when we finish. Today's two words are mango and pillow.`;

  it("is missing when the copying is left out or changed, in either language", () => {
    for (const changed of ["Tiffin may play it", "Tiffin may use it", "Tiffin may it"]) {
      const m = matchLine(enFull(changed), enLine());
      expect(m.permission, changed).toBe("missing");
      expect(lineHeard(m)).toBe(false);
    }
    for (const changed of ["వాడొచ్చు", "వినిపించొచ్చు", ""]) {
      const m = matchLine(teFull.replace("కాపీ ", changed ? `${changed} ` : ""), teLine());
      expect(m.permission, changed).toBe("missing");
      expect(lineHeard(m)).toBe(false);
    }
  });

  it("is turned by a plain refusal anywhere in the reading", () => {
    for (const no of ["I do not agree to copying my voice.", "I don't agree.", "No, Tiffin cannot copy it.", "But Tiffin may not keep it."]) {
      expect(lineHeard(matchLine(`${enFull()} ${no}`, enLine())), no).toBe(false);
      expect(lineHeard(matchLine(`${no} ${enFull()}`, enLine())), no).toBe(false);
    }
    for (const no of ["వద్దు.", "నేను ఒప్పుకోను.", "కాపీ చేయొద్దు.", "టిఫిన్ కాపీ చేయకూడదు."]) {
      expect(lineHeard(matchLine(`${teFull} ${no}`, teLine())), no).toBe(false);
      expect(lineHeard(matchLine(`${no} ${teFull}`, teLine())), no).toBe(false);
    }
  });

  it("is not given by a name that sounds like copying", () => {
    const te = (verb: string) => `ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని ${verb}చేయొచ్చు, కపిల్‌కి ఇంగ్లీషులో వినిపించడానికి. ${rest}`;
    const line = teLine("మామిడి", "గొడుగు", "కపిల్‌");
    expect(heard(te("కాపీ "), line)).toBe(true);
    for (const verb of ["ప్లే ", ""]) expect(heard(te(verb), line), verb).toBe(false);
    const en = (permission: string) => enFull(permission).replace("Ammamma", "Kapil");
    expect(heard(en("Tiffin may copy it"), enLine("mango", "pillow", "Kapil"))).toBe(true);
    expect(heard(en("Tiffin may play it"), enLine("mango", "pillow", "Kapil"))).toBe(false);
  });

  it("is still given when copying is spelt, joined or split another way, and a name that sounds like a no is just a name", () => {
    expect(heard(teFull, teLine())).toBe(true);
    expect(heard(enFull(), enLine())).toBe(true);
    expect(heard(enFull("Tiffin may kopy it"), enLine())).toBe(true);
    for (const copy of ["కాపీచేయొచ్చు", "కోపీ చేయొచ్చు", "కాపి చేయొచ్చు", "copy చేయొచ్చు", "కా పీ చేయొచ్చు"]) {
      expect(heard(teFull.replace("కాపీ చేయొచ్చు", copy), teLine()), copy).toBe(true);
    }
    expect(heard(teFull.replace("హేమంత్ కి", "సిద్దుకి"), teLine("మామిడి", "గొడుగు", "సిద్దు"))).toBe(true);
    // Every word a line can end with, read back as written, passes.
    for (const [a, b] of [[WORDS_EN[0]!, WORDS_EN[1]!], [WORDS_EN.at(-1)!, WORDS_EN.at(-2)!]]) {
      const line = enLine(a, b);
      expect(heard(line.words.text, line), a).toBe(true);
    }
    for (let i = 0; i + 1 < WORDS_TE.length; i += 2) {
      const line = teLine(WORDS_TE[i]!.te, WORDS_TE[i + 1]!.te);
      expect(heard(line.words.text, line), WORDS_TE[i]!.te).toBe(true);
    }
    for (let i = 0; i + 1 < WORDS_EN.length; i += 2) {
      const line = enLine(WORDS_EN[i]!, WORDS_EN[i + 1]!);
      expect(heard(line.words.text, line), WORDS_EN[i]).toBe(true);
    }
  });
});

describe("measuring the clip", () => {
  it("tells too little speech, too faint or noisy, and clipped apart", () => {
    expect(levelVerdict(measure(readPcm(speechLike(10))))).toEqual({ ok: true });
    expect(levelVerdict(measure(readPcm(speechLike(10, 8000, 100))))).toEqual({ ok: true });
    expect(levelVerdict(measure(readPcm(speechLike(2.5))))).toEqual({ ok: false, reason: "too_short" });
    expect(levelVerdict(measure(readPcm(speechLike(10, 0, 3))))).toEqual({ ok: false, reason: "too_short" });
    expect(levelVerdict(measure(readPcm(speechLike(10, 150))))).toEqual({ ok: false, reason: "not_clear" });
    expect(levelVerdict(measure(readPcm(speechLike(10, 8000, 4000))))).toEqual({ ok: false, reason: "not_clear" });
    expect(levelVerdict(measure(readPcm(speechLike(10, 0, 3000))))).toEqual({ ok: false, reason: "not_clear" });
    expect(levelVerdict(measure(readPcm(speechLike(10, 90000))))).toEqual({ ok: false, reason: "not_clear" });
  });

  it("sends only usable clips to Saaras, and a line it did not hear is refused", async () => {
    const hear = vi.fn(async () => "ఇది నా సొంత గొంతు. ఇప్పుడు టిఫిన్ నా గొంతుని కాపీ చేయొచ్చు, హేమంత్ కి ఇంగ్లీషులో వినిపించడానికి. మాట్లాడటం అయ్యాక టిఫిన్ దాన్ని తీసేస్తుంది. ఈ రోజు మాటలు మామిడి, గొడుగు.");
    const check = makeCheckVoice(hear);
    expect(await check(clip(speechLike(10)), teLine())).toEqual({ ok: true });
    expect(hear).toHaveBeenLastCalledWith(expect.any(Uint8Array), expect.any(Number), "te-IN");
    expect(await check(clip(speechLike(10)), teLine("కుర్చీ"))).toEqual({ ok: false, reason: "line_not_heard" });
    expect(hear).toHaveBeenCalledTimes(2);
    expect(await check(clip(speechLike(10, 150)), teLine())).toEqual({ ok: false, reason: "not_clear" });
    expect(await check(clip(speechLike(1)), teLine())).toEqual({ ok: false, reason: "too_short" });
    expect(await check({ bytes: new Uint8Array([1, 2, 3]), durationMs: 9000 }, teLine())).toEqual({ ok: false, reason: "not_clear" });
    expect(hear).toHaveBeenCalledTimes(2);
    await expect(makeCheckVoice(async () => { throw new Error("busy"); })(clip(speechLike(10)), teLine())).rejects.toThrow("busy");
  });

  it("cuts the silent ends of the sample and never sends more than 15 s", () => {
    const padded = readPcm(voiceSample(speechLike(10, 8000, 0, 3)));
    expect(padded.samples.length / RATE).toBeGreaterThan(9.5);
    expect(padded.samples.length / RATE).toBeLessThan(10.6);
    expect(readPcm(voiceSample(speechLike(16))).samples.length / RATE).toBeLessThanOrEqual(15);
  });
});

describe("reading the line aloud", () => {
  it("uses a stock voice, a little slow, in the language of the line", async () => {
    const say = vi.fn(async () => new Uint8Array([1]));
    await makeReadLine(say)(enLine());
    expect(say).toHaveBeenCalledWith(enLine().words.text, "en-IN", 0.85, expect.any(String));
    await makeReadLine(say)(teLine());
    expect(say).toHaveBeenLastCalledWith(teLine().words.text, "te-IN", 0.85, expect.any(String));
    // English needs the language option of speak(); until then it fails instead of reading English as Telugu.
    await expect(stockVoice("Hello", "en-IN", 1, "x")).rejects.toThrow();
  });
});

function readPcm(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return { sampleRate: view.getUint32(24, true), samples: new Int16Array(bytes.slice(44).buffer) };
}
