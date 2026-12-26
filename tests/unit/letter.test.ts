import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LetterResponse } from "../../src/lib/contracts";
import { checkTicket } from "../../src/lib/server/call";
import { inspectImage } from "../../src/lib/server/image-info";
import { familyWords, echoesTelugu, oneScript, align, assemble, lineReading, looksLikeIdentity, mergedReading, askWriter, readLetter, reflow, soundKey, strayEnglish } from "../../src/lib/server/letter";
import { chatPace } from "../../src/lib/server/sarvam/chat-pace";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { readPage } from "../../src/lib/server/sarvam/document";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { jsonResponse, useTempData } from "./helpers";

// The route imports with "@/": point those at the same modules the test uses.
vi.mock("@/lib/contracts", () => import("../../src/lib/contracts"));
vi.mock("@/lib/server/errors", () => import("../../src/lib/server/errors"));
vi.mock("@/lib/server/http", () => import("../../src/lib/server/http"));
vi.mock("@/lib/server/log", () => import("../../src/lib/server/log"));
vi.mock("@/lib/server/rate-limit", () => import("../../src/lib/server/rate-limit"));
vi.mock("@/lib/server/image-info", () => import("../../src/lib/server/image-info"));
vi.mock("@/lib/server/letter", () => import("../../src/lib/server/letter"));
vi.mock("@/lib/server/sarvam", () => import("../../src/lib/server/sarvam"));

const AMMAMMA = { te: "అమ్మమ్మ", roman: "Ammamma" };

// ---------------------------------------------------------------- made-up images

function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, Buffer.from(data), Buffer.alloc(4)]);
}

function png(width: number, height: number, { animated = false, end = true } = {}): Uint8Array {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return new Uint8Array(Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...(animated ? [chunk("acTL", new Uint8Array(8))] : []),
    chunk("IDAT", new Uint8Array([1, 2, 3])),
    ...(end ? [chunk("IEND", new Uint8Array())] : []),
  ]));
}

function jpeg(width: number, height: number, { scan = true } = {}): Uint8Array {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x0c, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9]);
  return new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, ...(scan ? [sos] : [])]));
}

describe("photo checks", () => {
  it("takes a JPEG or PNG of one page by its bytes and reads its size", () => {
    expect(inspectImage(jpeg(1200, 1600))).toEqual({ ok: true, info: { format: "jpeg", mime: "image/jpeg", width: 1200, height: 1600 } });
    expect(inspectImage(png(537, 733))).toEqual({ ok: true, info: { format: "png", mime: "image/png", width: 537, height: 733 } });
  });

  it("refuses anything else with a plain sentence", () => {
    const refused = (bytes: Uint8Array) => {
      const r = inspectImage(bytes);
      return r.ok ? null : r.reason;
    };
    expect(refused(new Uint8Array(Buffer.from("GIF89a................")))).toMatch(/JPEG or PNG/);
    expect(refused(new Uint8Array())).toMatch(/empty/);
    expect(refused(png(200, 900))).toMatch(/too small/);
    expect(refused(png(800, 3000))).toMatch(/single page/);
    expect(refused(png(800, 1000, { animated: true }))).toMatch(/still photo/);
    expect(refused(png(800, 1000, { end: false }))).toMatch(/damaged/);
    expect(refused(jpeg(800, 1000, { scan: false }))).toMatch(/damaged/);
    expect(refused(png(13_000, 9000))).toMatch(/too large/);
    // Cut off on the way up: the image data runs past the end, or the scan never ends.
    const whole = png(800, 1000);
    expect(refused(whole.subarray(0, whole.length - 20))).toMatch(/damaged/);
    const photo = jpeg(800, 1000);
    expect(refused(photo.subarray(0, photo.length - 2))).toMatch(/damaged/);
    expect(refused(new Uint8Array(6 * 1024 * 1024 + 1))).toMatch(/6 MB/);
  });
});

// ---------------------------------------------------------------- word by word

describe("which words are unsure", () => {
  it("never shows a meaning in English where the writer's Telugu word belongs", () => {
    const read = ["తగినంత ఉప్పు", "50 గ్రాముల పల్లీలు"];
    expect(strayEnglish("Enough ఉప్పు", [read])).toEqual(["enough"]);
    expect(strayEnglish("Cooker లో ఉడికించాలి", [["cooker లో ఉడికించాలి"]])).toEqual([]);
    expect(assemble(["Enough ఉప్పు", "50 గ్రాముల పల్లీలు"], [read, read]).map((l) => l.te)).toEqual(read);
  });

  it("does not ask about a measure, only about a word worth asking about", () => {
    const line = { te: "50 గ్రాముల పల్లీలు", unsure: [false, true, true] };
    const meant = new Map([["గ్రాముల", "grams"], ["పల్లీలు", "peanuts"]]);
    expect(askWriter([line], meant, "recipe", { te: "అమ్మమ్మ", roman: "Ammamma" })?.en).toBe("Ammamma, did you write “peanuts” in the recipe?");
    // Seen while filming: no meaning was known, so the word was only spelled again.
    const raw = { te: "2 కప్పుల పచ్చిని కొబ్బరి", unsure: [false, false, true, false] };
    expect(askWriter([raw], new Map([["పచ్చిని", "pachchini"]]), "recipe", { te: "అమ్మమ్మ", roman: "Ammamma" })?.en).toBe("Ammamma, who taught you to make this dish?");
  });

  it("hears spellings that sound the same as the same word, but not a changed letter or number", () => {
    expect(soundKey("జీలకర్ర")).toBe(soundKey("జిలకర్ర"));
    expect(soundKey("జీడిపప్పులు")).toBe(soundKey("జీడిపపులు"));
    expect(soundKey("పెసలు")).not.toBe(soundKey("పిసలు"));
    expect(soundKey("50")).not.toBe(soundKey("60"));
  });

  it("keeps support when words are only spaced differently", () => {
    const a = align(["అర", "కప్పు", "నెయ్యి", "మన", "పెరట్లో", "మామిడి", "చెట్టు"], ["అరకప్పు", "నెయ్యి", "మనపెరట్లో", "మామిడిచెట్టు"]);
    expect(a.supported).toEqual([true, true, true, true, true, true, true]);
    const b = align(["పాలు", "పోయాలి"], ["పాము", "పోయాలి"]);
    expect(b.supported).toEqual([false, true]);
  });

  it("marks words the readings disagree on, and words the tidying changed", () => {
    const first = ["పెసరట్టు", "ఒక గ్లాసు పెసలు రాత్రంతా నానబెట్టాలి.", "పైన ఉల్లిపాయ ముక్కలు వల్లి."];
    const second = ["పెసరట్టు", "ఒక గ్లాసు పిసలు రాత్రంతా నానబెట్టాలి.", "పైన ఉల్లిపాయ ముక్కలు వల్లి."];
    const lines = assemble(["పెసరట్టు", "ఒక గ్లాసు పెసలు రాత్రంతా నానబెట్టాలి.", "పైన ఉల్లిపాయ ముక్కలు చల్లి."], [first, second]);
    expect(lines.map((l) => l.unsure)).toEqual([[false], [false, false, true, false, false], [false, false, false, true]]);
    expect(lineReading(lines[1]!, AMMAMMA).unsure).toEqual(["pesalu"]);
    const third = lineReading(lines[2]!, AMMAMMA);
    expect(third.roman.split(/[ .]/)).toContain(third.unsure[0]);
  });

  it("shows a line as it was read when the tidying changed a number, and never shows a line nobody read", () => {
    const read = ["2 చెంచాల ఆవాలు", "10 పచ్చిమిర్చి"];
    const lines = assemble(["3 చెంచాల ఆవాలు", "10 పచ్చిమిర్చి", "ఈ పచ్చడి చాలా రుచిగా ఉంటుంది."], [read, read]);
    expect(lines.map((l) => l.te)).toEqual(["2 చెంచాల ఆవాలు", "10 పచ్చిమిర్చి"]);
    expect(lines[0]!.unsure[0]).toBe(true);
  });

  it("puts back a whole line the tidying left out, where it was", () => {
    const read = ["టమాటా పచ్చడి", "అర కిలో టమాటాలు", "10 పచ్చిమిర్చి"];
    expect(assemble(["టమాటా పచ్చడి", "10 పచ్చిమిర్చి"], [read, read]).map((l) => l.te)).toEqual(read);
  });

  it("brackets only the disagreements for the model, and joins lines cut mid-sentence", () => {
    expect(mergedReading([["ఒక గ్లాసు పాలు", "10 జీడిపప్పులు"], ["ఒక గ్లాసు పాము", "10 జీడిపపులు"]])).toBe("ఒక గ్లాసు {పాలు | పాము}\n10 జీడిపప్పులు");
    expect(reflow(["టమాటా పచ్చడి", "చేసే విధానం", "బాణలిలో నూనె వేసి టమాటాలు, పచ్చిమిర్చి", "వేయించాలి. చల్లారాక రుబ్బాలి.", "2 చెంచాల ఆవాలు", "Note - తడి ఉండకూడదు."]))
      .toEqual(["టమాటా పచ్చడి", "చేసే విధానం", "బాణలిలో నూనె వేసి టమాటాలు, పచ్చిమిర్చి వేయించాలి.", "చల్లారాక రుబ్బాలి.", "2 చెంచాల ఆవాలు", "Note - తడి ఉండకూడదు."]);
  });

  it("knows an identity card", () => {
    expect(looksLikeIdentity("ఆధార్ 1234 5678 9012")).toBe(true);
    expect(looksLikeIdentity("ఒక గ్లాసు పెసలు")).toBe(false);
    for (const label of ["Date of Birth", "PAN Card", "INCOME TAX DEPARTMENT", "D.O.B. 01/01/1950", "పుట్టిన తేదీ", "పేరు: రాము\nపుట్టిన తేదీ: 01-01-1950", "జనన తేది 1950"]) {
      expect(looksLikeIdentity(label), label).toBe(true);
    }
    // A letter may speak of a birthday.
    for (const line of ["నీ పుట్టిన రోజుకి వస్తాను.", "నీ పుట్టిన తేదీ నాడు గుడికి వెళ్ళాను."]) expect(looksLikeIdentity(line), line).toBe(false);
  });

  it("never keeps a line that dropped a word both readings saw at its start, or one nobody read", () => {
    const read = ["2 చెంచాల ఉప్పు"];
    expect(assemble(["చెంచాల ఉప్పు"], [read, read]).map((l) => l.te)).toEqual(["2 చెంచాల ఉప్పు"]);
    expect(assemble(["2 చెంచాల ఉప్పు", "రాము"], [read, read]).map((l) => l.te)).toEqual(["2 చెంచాల ఉప్పు"]);
  });
});

// ---------------------------------------------------------------- the whole page, with a made-up Sarvam

const READ = {
  handwritten: "పెసరట్టు\nఒక గ్లాసు పెసలు రాత్రంతా నానబెట్టాలి.\n3 పచ్చిమిర్చి, ఉప్పు వేసి రుబ్బాలి.",
  printed: "<table><tr><td>పెసరట్టు</td></tr></table>\nఒక గ్లాసు పిసలు రాత్రంతా నానబెట్టాలి.\n3 పచ్చిమిర్చి, ఉప్పు వేసి రుబ్బాలి.",
};

interface Fake {
  read?: Partial<Record<"handwritten" | "printed", string>>;
  /** Status answers per content type; the last repeats. */
  states?: Partial<Record<"handwritten" | "printed", string[]>>;
  submitStatus?: Partial<Record<"handwritten" | "printed", number>>;
  /** The tidying's reply, or one per call. */
  tidy?: unknown;
  tidies?: unknown[];
  guesses?: { n: number; word: string; english: string }[];
  /** The guesses when the English is asked for a second time, for some lines only. */
  guessesAgain?: { n: number; word: string; english: string }[];
  /** Null leaves the answer out. `en` is the English of the line the key is about. */
  prism?: (key: string, en: string) => number | null;
}

/** What each English request asked, in order. */
const englishAsks: string[] = [];

function fake(f: Fake = {}) {
  const calls: string[] = [];
  const polls: Record<string, number> = {};
  let tidied = 0;
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    calls.push(`${init?.method ?? "GET"} ${url.pathname}`);
    if (url.pathname === "/doc-ai/v1/job/parse") {
      const ct = (init!.body as FormData).get("content_type") as "handwritten" | "printed";
      const status = f.submitStatus?.[ct];
      if (status) return jsonResponse({ error: { code: "x" } }, status);
      return jsonResponse({ job_id: `job-${ct}`, status: "pending" }, 202);
    }
    const job = /\/doc-ai\/v1\/job\/job-(\w+)\/(status|results)/.exec(url.pathname);
    if (job) {
      const ct = job[1] as "handwritten" | "printed";
      if (job[2] === "status") {
        const states = f.states?.[ct] ?? ["running", "completed"];
        polls[ct] = (polls[ct] ?? 0) + 1;
        return jsonResponse({ status: states[Math.min(polls[ct]! - 1, states.length - 1)] });
      }
      const text = f.read?.[ct] ?? READ[ct];
      const body = { job_id: `job-${ct}`, documents: [{ pages: [{ blocks: [{ text, layout_tag: "paragraph", reading_order: 1 }] }] }] };
      // /results is gzip-compressed without saying so.
      return new Response(gzipSync(JSON.stringify(body)), { status: 200 });
    }
    if (url.pathname === "/v2/chat/completions") {
      const body = JSON.parse(String(init!.body));
      const name = body.response_format.json_schema.name as string;
      const user = body.messages.at(-1).content as string;
      const content = name === "letter_tidy"
        ? (f.tidies?.[Math.min(tidied++, f.tidies.length - 1)] ?? f.tidy ?? { kind: "recipe", title_en: "Pesarattu", pairs: [{ pair: "{పెసలు | పిసలు}", first_means: "moong", second_means: "not a word", meant: "పెసలు" }], lines: ["పెసరట్టు", "ఒక గ్లాసు పెసలు రాత్రంతా నానబెట్టాలి.", "3 పచ్చిమిర్చి, ఉప్పు వేసి రుబ్బాలి."] })
        : name === "letter_proof"
          ? { wrong: [] }
          : name === "letter_english" && englishAsks.push(user)
            ? {
                lines: user.split("\n").filter((l) => /^\d+\. /.test(l)).map((l) => {
                  const n = Number(l.split(".")[0]);
                  return { n, en: ["Pesarattu", "Soak 1 glass of moong overnight.", "Add 3 green chillies and salt, and grind."][n - 1] ?? "" };
                }),
                guesses: (user.includes("Translate only lines") ? f.guessesAgain : undefined) ?? f.guesses ?? [{ n: 2, word: "పెసలు", english: "moong" }],
              }
            : {};
      if (typeof content === "string") return jsonResponse({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
      return jsonResponse({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }], usage: { prompt_tokens: 300, completion_tokens: 200 } });
    }
    if (url.pathname === "/v2/systemone") {
      const body = JSON.parse(String(init!.body));
      const score = f.prism ?? ((k: string) => (/gloss$/.test(k) ? 0.9 : 0.03));
      const lineEn = (k: string) => new RegExp(`LINE ${/^l(\d+)_/.exec(k)?.[1]} ENGLISH: (.*)`).exec(String(body.state))?.[1] ?? "";
      const answers = Object.keys(body.questions).flatMap((k) => {
        const p = score(k, lineEn(k));
        return p === null ? [] : [[k, { type: "noul", noul: p }]];
      });
      return jsonResponse({ answers: Object.fromEntries(answers), usage: { input_tokens: 400 } });
    }
    if (url.pathname === "/transliterate") return jsonResponse({ transliterated_text: "Ammamma, ee pesarattulo pesalu veyaalaa?" });
    return jsonResponse({ error: { code: "not_found" } }, 404);
  });
  return calls;
}

const photo = () => ({ image: jpeg(1200, 1600), info: { format: "jpeg" as const, mime: "image/jpeg" as const, width: 1200, height: 1600 }, elder: AMMAMMA });

describe("reading a letter or recipe", () => {
  let ledger: LocalLedger;
  beforeEach(() => {
    const dir = useTempData();
    ledger = new LocalLedger(`${dir}/ledger.json`);
    setLedger(ledger);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  it("gives lines in English letters, says where it guesses, and asks about the word that was hard to read", async () => {
    fake();
    const r = LetterResponse.parse(await readLetter(photo()));
    expect(r.kind).toBe("recipe");
    expect(r.lines.map((l) => l.te)).toEqual(["పెసరట్టు", "ఒక గ్లాసు పెసలు రాత్రంతా నానబెట్టాలి.", "3 పచ్చిమిర్చి, ఉప్పు వేసి రుబ్బాలి."]);
    expect(r.lines[1]).toMatchObject({ en: "Soak 1 glass of moong (?) overnight.", unsure: ["pesalu"] });
    expect(r.lines[1]!.roman).toContain("pesalu");
    expect(r.lines[2]).toMatchObject({ roman: "3 pachchimirchi, uppu vesi rubbaali.", unsure: [] });
    expect(r.question).toMatchObject({
      te: "అమ్మమ్మ, ఈ రెసిపీలో మీరు పెసలు అని రాశారా?",
      roman: "Ammamma, ee resipeelo meeru pesalu ani raashaaraa?",
      en: "Ammamma, did you write “moong” in the recipe?",
    });
    expect(checkTicket(r.question!)).toBe(r.question!.te);
    const parse = (await ledger.entries()).filter((e) => e.kind === "doc_parse");
    expect(parse.map((e) => [e.status, e.amount])).toEqual([["settled", 0.5], ["settled", 0.5]]);
  });

  it("gives a line no English when the English cannot show where it guesses, or the check does not pass", async () => {
    fake({ guesses: [] });
    expect((await readLetter(photo())).lines.map((l) => l.en)).toEqual(["Pesarattu", "", "Add 3 green chillies and salt, and grind."]);
    vi.unstubAllGlobals();
    // Wrong both times it is asked: it stays without English, so the page says it is not sure of that line.
    fake({ prism: (k, en) => (k.endsWith("_added") && en.startsWith("Add 3") ? 0.8 : /gloss$/.test(k) ? 0.9 : 0.03) });
    expect((await readLetter(photo())).lines[2]!.en).toBe("");
  });

  it("asks once more, for only the lines without English, and shows one that passes the second time", async () => {
    englishAsks.length = 0;
    let flagged = 0;
    // Line 3 is flagged by its first check only; line 2's guess cannot be placed until it is asked again.
    fake({
      guesses: [],
      guessesAgain: [{ n: 2, word: "పెసలు", english: "moong" }],
      prism: (k, en) => (k.endsWith("_added") && en.startsWith("Add 3") && flagged++ === 0 ? 0.8 : 0.03),
    });
    const r = await readLetter(photo());
    expect(r.lines.map((l) => l.en)).toEqual(["Pesarattu", "Soak 1 glass of moong (?) overnight.", "Add 3 green chillies and salt, and grind."]);
    expect(englishAsks).toHaveLength(2);
    expect(englishAsks[1]).toContain("Translate only lines 2, 3.");
    expect(englishAsks[1]).toContain("Hard to read: line 2: పెసలు");
  });

  it("never asks about a meaning whose line lost its English", async () => {
    // Line 2 holds the doubtful word; its English fails the check, so the question must not name "moong".
    fake({ prism: (k, en) => (k.endsWith("_changed") && en.includes("moong") ? 0.9 : 0.03) });
    const r = await readLetter(photo());
    expect(r.lines[1]!.en).toBe("");
    expect(r.question?.en).toBe("Ammamma, who taught you to make this dish?");
  });

  it("never shows English Prism did not fully answer for", async () => {
    // An answer missing from Prism is "not sure", never "nothing wrong": the lines it was asked about get no English.
    fake({ prism: (k) => (k === "l3_missing" ? null : 0.03) });
    expect((await readLetter(photo())).lines.map((l) => l.en)).toEqual(["", "", ""]);
  });

  it("says Tiffin is busy when Sarvam stays busy after the readings, rather than give a page with no English", async () => {
    chatPace.reset({ gapMs: 0, carefulMs: 0 });
    try {
      const calls = fake();
      const real = globalThis.fetch;
      vi.stubGlobal("fetch", async (input: string, init?: RequestInit) =>
        new URL(input).pathname === "/v2/chat/completions" ? new Response("{}", { status: 429, headers: { "retry-after": "0" } }) : real(input, init));
      await expect(readLetter(photo())).rejects.toMatchObject({ code: "rate_limited", status: 429 });
      expect(calls.filter((c) => c.includes("parse"))).toHaveLength(2);
    } finally {
      chatPace.reset();
    }
  });

  it("asks something that always fits when every word was clear", () => {
    const ask = (te: string, kind: "recipe" | "letter" | "other") => askWriter([{ te, unsure: te.split(" ").map(() => false) }], new Map(), kind, AMMAMMA)?.te;
    expect(ask("కొబ్బరి లడ్డు", "recipe")).toBe("అమ్మమ్మ, ఈ వంట మీకు ఎవరు నేర్పించారు?");
    // The page already says who taught it.
    expect(ask("మా అమ్మ నేర్పిన లడ్డు", "recipe")).toBe("అమ్మమ్మ, ఈ వంట మొదటిసారి ఎప్పుడు చేశారు?");
    expect(ask("మేము బాగున్నాం", "letter")).toBe("అమ్మమ్మ, ఈ ఉత్తరం రాసిన రోజు మీకు గుర్తుందా?");
  });

  it("does not ask about an unclear word nobody could put into English", () => {
    const line = { te: "ఖపి వేయాలి", unsure: [true, false] };
    expect(askWriter([line], new Map(), "recipe", AMMAMMA)?.te).not.toContain("ఖపి");
  });

  it("gives a heading its usual English without asking anyone", async () => {
    const text = "పెసరట్టు\nకావలసినవి\nఒక గ్లాసు పెసలు";
    fake({ read: { handwritten: text, printed: text }, tidy: { kind: "recipe", title_en: "Pesarattu", pairs: [], lines: text.split("\n") } });
    expect((await readLetter(photo())).lines[1]).toMatchObject({ te: "కావలసినవి", en: "Ingredients", unsure: [] });
  });

  it("finds nothing to read on a page without Telugu or on an identity card, and asks the language model nothing", async () => {
    for (const text of ["Dear Ravi, see you on Sunday.", "భారత ప్రభుత్వం ఆధార్ 1234 5678 9012 పేరు"]) {
      const calls = fake({ read: { handwritten: text, printed: text } });
      expect(await readLetter(photo())).toEqual({ kind: "none", titleEn: null, lines: [], question: null });
      expect(calls.some((c) => c.includes("chat"))).toBe(false);
      vi.unstubAllGlobals();
    }
  });

  it("never shows the page unread when the tidying, which tells a recipe from an official paper, gives nothing usable", async () => {
    fake({ tidy: "not json at all" });
    await expect(readLetter(photo())).rejects.toMatchObject({ code: "upstream" });
  });

  it("asks the tidying once more when its reply did not fit", async () => {
    const lines = ["పెసరట్టు", "ఒక గ్లాసు పెసలు రాత్రంతా నానబెట్టాలి.", "3 పచ్చిమిర్చి, ఉప్పు వేసి రుబ్బాలి."];
    fake({ tidies: ["not json at all", { kind: "recipe", title_en: "Pesarattu", pairs: [], lines }] });
    expect((await readLetter(photo())).lines.map((l) => l.te)).toEqual(lines);
  });

  it("goes on with one reading when the other is refused, and refuses the photo when both fail", async () => {
    fake({ submitStatus: { printed: 500 } });
    const r = await readLetter(photo());
    expect(r.lines[1]!.unsure).toEqual([]);
    // With one reading nothing could be compared, so the page must say any word may be misread.
    expect(r.readOnce).toBe(true);
    vi.unstubAllGlobals();
    fake({ states: { handwritten: ["failed"], printed: ["failed"] } });
    await expect(readLetter(photo())).rejects.toMatchObject({ code: "bad_request" });
    // A failed page may have been billed, so it stays counted.
    expect((await ledger.entries()).filter((e) => e.kind === "doc_parse" && e.status === "settled").length).toBeGreaterThanOrEqual(2);
  });

  it("gives up on a job that does not finish in time and keeps its reservation", async () => {
    fake({ states: { handwritten: ["running"] } });
    await expect(readPage(jpeg(1200, 1600), "image/jpeg", "handwritten", { deadlineMs: 1200 })).rejects.toMatchObject({ code: "upstream" });
    expect((await ledger.entries()).find((e) => e.kind === "doc_parse")?.status).toBe("ambiguous");
  });
});

describe("POST /api/letter", () => {
  it("stops reading a body that says nothing of its length once it is too big", async () => {
    const { POST } = await import("../../src/app/api/letter/route");
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        sent += 1024 * 1024;
        if (sent > 20 * 1024 * 1024) return c.close();
        c.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    const req = new Request("http://local/api/letter", { method: "POST", body, headers: { "content-type": "multipart/form-data; boundary=x" }, duplex: "half" } as RequestInit);
    const res = await POST(req);
    expect(res.status).toBe(413);
    expect(sent).toBeLessThan(10 * 1024 * 1024);
  });

  beforeEach(() => {
    const dir = useTempData();
    setLedger(new LocalLedger(`${dir}/ledger.json`));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  const post = async (form: FormData, headers: Record<string, string> = {}) => {
    const { POST } = await import("../../src/app/api/letter/route");
    const res = await POST(new Request("http://local/api/letter", { method: "POST", body: form, headers }));
    return { status: res.status, body: await res.json() };
  };
  const formWith = (image: Uint8Array | null, elder: unknown = AMMAMMA) => {
    const form = new FormData();
    if (image) form.append("image", new Blob([image as Uint8Array<ArrayBuffer>], { type: "image/jpeg" }), "page.jpg");
    if (elder) form.append("elder", JSON.stringify(elder));
    return form;
  };

  it("answers with a LetterResponse", async () => {
    fake();
    const r = await post(formWith(jpeg(1200, 1600)));
    expect(r.status).toBe(200);
    expect(LetterResponse.parse(r.body).lines).toHaveLength(3);
  });

  it("refuses what is not a photo of one page, in plain words", async () => {
    const calls = fake();
    expect(await post(formWith(new Uint8Array(Buffer.from("%PDF-1.7 ..........."))))).toMatchObject({ status: 400, body: { error: { code: "bad_request", message: "Please send a JPEG or PNG photo of the page." } } });
    expect((await post(formWith(null))).status).toBe(400);
    expect((await post(formWith(jpeg(1200, 1600), null))).status).toBe(400);
    expect(await post(formWith(jpeg(1200, 1600)), { "content-length": String(7 * 1024 * 1024) })).toMatchObject({ status: 413, body: { error: { code: "too_large" } } });
    expect((await post(formWith(jpeg(1200, 1600), { te: "అ".repeat(41), roman: "A" }))).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("speaks of the photo when Document AI cannot read the file, and of the budget when credit runs out", async () => {
    fake({ submitStatus: { handwritten: 400, printed: 400 } });
    expect(await post(formWith(jpeg(1200, 1600)))).toMatchObject({ status: 400, body: { error: { message: "Tiffin could not read this photo. Please try another one." } } });
    vi.unstubAllGlobals();
    fake({ submitStatus: { handwritten: 402, printed: 402 } });
    expect(await post(formWith(jpeg(1200, 1600)))).toMatchObject({ status: 503, body: { error: { code: "budget" } } });
  });
});

describe("what the page is written in", () => {
  it("turns a stray Kannada letter inside a Telugu word into its Telugu twin, and leaves Kannada words alone", () => {
    expect(oneScript("బెల్లಂ ఒక కప్పు")).toBe("బెల్లం ఒక కప్పు");
    expect(oneScript("ಬೆಲ್ಲ")).toBe("ಬೆಲ್ಲ");
  });
  it("knows Telugu spelt in English letters from English", () => {
    expect(echoesTelugu("నీ ఉత్తరం నిన్ననే అందింది", "Nee uttaram ninnane andindi")).toBe(true);
    expect(echoesTelugu("నీ ఉత్తరం నిన్ననే అందింది", "Your letter arrived only yesterday")).toBe(false);
    expect(echoesTelugu("రెండు గ్లాసుల పాలు", "Two glasses of milk")).toBe(false);
    expect(echoesTelugu("పులిహోర", "Pulihora")).toBe(false);
  });
});

describe("familyWords", () => {
  it("keeps the family's own word in the title", () => {
    expect(familyWords("Grandma's Coconut Laddu", [{ te: "అమ్మమ్మ కొబ్బరి లడ్డు" }])).toBe("Ammamma's Coconut Laddu");
    expect(familyWords("Grandma's Coconut Laddu", [{ te: "కొబ్బరి లడ్డు" }])).toBe("Grandma's Coconut Laddu");
    for (const slip of ["Amma Mma", "Ammama", "Amma", "Ammamma"]) {
      expect(familyWords(`${slip} Coconut Laddu`, [{ te: "అమ్మమ్మ కొబ్బరి లడ్డు" }])).toBe("Ammamma Coconut Laddu");
    }
    expect(familyWords("A letter to Grandfather", [{ te: "ప్రియమైన తాతయ్యకి" }])).toBe("A letter to Taatayya");
  });
});
