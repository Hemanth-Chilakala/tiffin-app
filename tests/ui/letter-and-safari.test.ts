import { describe, expect, it, vi } from "vitest";
import type { LetterResponse } from "../../src/lib/contracts";
import { ApiError } from "../../src/lib/client/api";
import { clipType, isSafariEngine, pickMimeType } from "../../src/lib/client/capture";
import { LETTER_WORDS, LetterReader, type LetterDeps, type LetterStage } from "../../src/lib/client/letter-reader";
import { decodePhoto, PhotoError, photoProblem, type Decoded } from "../../src/lib/client/photo";

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

const page = (over: Partial<LetterResponse> = {}): LetterResponse =>
  ({ kind: "recipe", title: null, lines: [{ roman: "Uppu", en: "Salt" }], question: null, ...over }) as unknown as LetterResponse;
const ammamma = { te: "అమ్మమ్మ", roman: "Ammamma" };
const nanamma = { te: "నానమ్మ", roman: "Nanamma" };

function setup() {
  const sample = deferred<Blob>();
  const reads: { photo: Blob; who: typeof ammamma; signal: AbortSignal; answer: ReturnType<typeof deferred<LetterResponse>> }[] = [];
  const live = new Set<string>();
  let n = 0;
  const deps: LetterDeps = {
    fetchSample: vi.fn(() => sample.promise),
    prepare: async (file) => file,
    read: vi.fn((photo, who, signal) => {
      const answer = deferred<LetterResponse>();
      reads.push({ photo, who, signal, answer });
      return answer.promise;
    }),
    createUrl: () => {
      const u = `blob:${++n}`;
      live.add(u);
      return u;
    },
    revokeUrl: (u) => void live.delete(u),
  };
  const stages: LetterStage[] = [];
  const reader = new LetterReader(deps, (s) => stages.push(s));
  return { reader, deps, sample, reads, live, stages };
}

describe("/letter reading a page", () => {
  it('says "getting the page" at the tap, before the sample has downloaded', () => {
    const s = setup();
    void s.reader.readSample("/demo/recipe.jpg", ammamma);
    expect(s.stages).toEqual([{ at: "getting", source: "sample" }]);
    expect(s.reader.busy).toBe(true);
  });

  it("ignores a second tap on the sample while it is running, so it is paid for once", async () => {
    const s = setup();
    void s.reader.readSample("/demo/recipe.jpg", ammamma);
    void s.reader.readSample("/demo/recipe.jpg", ammamma);
    s.sample.resolve(new Blob(["sample"]));
    await tick();
    expect(s.deps.fetchSample).toHaveBeenCalledTimes(1);
    expect(s.deps.read).toHaveBeenCalledTimes(1);
  });

  it("lets a newer photo win over a slow sample", async () => {
    const s = setup();
    void s.reader.readSample("/demo/recipe.jpg", ammamma);
    void s.reader.readPhoto(new Blob(["mine"]), nanamma);
    await tick();
    s.sample.resolve(new Blob(["sample"]));
    await tick();
    expect(s.reads).toHaveLength(1);
    expect(s.reads[0]!.who).toBe(nanamma);
    s.reads[0]!.answer.resolve(page());
    await tick();
    expect(s.stages.at(-1)).toMatchObject({ at: "read", source: "photo", elder: nanamma });
  });

  it("does not submit the same photo twice while its reading is running", async () => {
    const s = setup();
    const file = new Blob(["same"]);
    void s.reader.readPhoto(file, ammamma);
    await tick();
    void s.reader.readPhoto(file, ammamma);
    await tick();
    expect(s.deps.read).toHaveBeenCalledTimes(1);
    expect(s.reads[0]!.signal.aborted).toBe(false);
  });

  it("drops a slower earlier reading, aborts it, and releases its photo", async () => {
    const s = setup();
    void s.reader.readPhoto(new Blob(["first"]), ammamma);
    await tick();
    void s.reader.readPhoto(new Blob(["second"]), ammamma);
    await tick();
    expect(s.reads[0]!.signal.aborted).toBe(true);
    s.reads[0]!.answer.resolve(page());
    s.reads[1]!.answer.resolve(page({ lines: [{ roman: "Bellam", en: "Jaggery" }] } as Partial<LetterResponse>));
    await tick();
    const read = s.stages.filter((x) => x.at === "read");
    expect(read).toHaveLength(1);
    expect(s.live.size).toBe(1);
  });

  it("shows an earlier reading of the sample, marked as saved, when the live one fails or comes back empty", async () => {
    for (const fail of [(s: ReturnType<typeof setup>) => s.reads[0]!.answer.reject(new ApiError("rate_limited", "", 429)), (s: ReturnType<typeof setup>) => s.reads[0]!.answer.resolve(page({ kind: "none", lines: [] }))]) {
      const s = setup();
      s.deps.savedSample = async () => page();
      void s.reader.readSample("/demo/recipe.jpg", ammamma);
      s.sample.resolve(new Blob(["sample"]));
      await tick();
      fail(s);
      await tick();
      expect(s.stages.at(-1)).toMatchObject({ at: "read", source: "sample", saved: true });
    }
  });

  it("never shows the saved sample for someone's own photo", async () => {
    const s = setup();
    s.deps.savedSample = vi.fn(async () => page());
    void s.reader.readPhoto(new Blob(["mine"]), ammamma);
    await tick();
    s.reads[0]!.answer.reject(new ApiError("rate_limited", "", 429));
    await tick();
    expect(s.deps.savedSample).not.toHaveBeenCalled();
    expect(s.stages.at(-1)).toMatchObject({ at: "choose" });
  });

  it("releases the photo on failure and on Read another page", async () => {
    const s = setup();
    void s.reader.readPhoto(new Blob(["a"]), ammamma);
    await tick();
    s.reads[0]!.answer.reject(new ApiError("rate_limited", "", 429));
    await tick();
    expect(s.live.size).toBe(0);
    expect(s.stages.at(-1)).toMatchObject({ at: "choose", problem: expect.stringMatching(/try again/) });

    void s.reader.readPhoto(new Blob(["b"]), ammamma);
    await tick();
    s.reads[1]!.answer.resolve(page());
    await tick();
    expect(s.live.size).toBe(1);
    s.reader.again();
    expect(s.live.size).toBe(0);
    expect(s.stages.at(-1)).toEqual({ at: "choose", problem: null });
  });

  it("explains a page with no handwriting, and a sample that did not load", async () => {
    const s = setup();
    void s.reader.readPhoto(new Blob(["a"]), ammamma);
    await tick();
    s.reads[0]!.answer.resolve(page({ lines: [] }));
    await tick();
    expect(s.stages.at(-1)).toEqual({ at: "choose", problem: LETTER_WORDS.nothingRead });

    void s.reader.readSample("/demo/recipe.jpg", ammamma);
    s.sample.reject(new Error("404"));
    await tick();
    expect(s.stages.at(-1)).toEqual({ at: "choose", problem: LETTER_WORDS.sampleFailed });
  });

  it("does nothing after the page has closed", async () => {
    const s = setup();
    void s.reader.readPhoto(new Blob(["a"]), ammamma);
    await tick();
    s.reader.dispose();
    const before = s.stages.length;
    s.reads[0]!.answer.resolve(page());
    await tick();
    expect(s.stages.length).toBe(before);
    expect(s.live.size).toBe(0);
  });
});

describe("opening a photo", () => {
  const ok: Decoded = { source: {} as CanvasImageSource, width: 10, height: 20, close: () => {} };

  it("falls back to the next way of opening it, such as an <img> for HEIC on Safari", async () => {
    const first = vi.fn(async () => {
      throw new Error("createImageBitmap refused");
    });
    expect(await decodePhoto(new Blob(["x"]), [first, async () => ok])).toBe(ok);
    expect(first).toHaveBeenCalledOnce();
  });

  it("says HEIC when a HEIC photo cannot be opened at all", async () => {
    const fail = async (): Promise<Decoded> => {
      throw new Error("no");
    };
    const error = await decodePhoto(new File(["x"], "IMG_0001.HEIC"), [fail, fail]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PhotoError);
    expect(photoProblem(error as PhotoError)).toMatch(/HEIC/);
    const plain = await decodePhoto(new Blob(["x"], { type: "image/jpeg" }), [fail]).catch((e: unknown) => e);
    expect(photoProblem(plain as PhotoError)).toMatch(/JPEG or PNG/);
  });
});

describe("recording on Safari", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
  const iphoneChrome = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0 Mobile/15E148 Safari/604.1";
  const macSafari = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
  const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";
  const android = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36";

  it("knows Safari's engine, on every iPhone browser too", () => {
    expect(isSafariEngine(iphone, 5)).toBe(true);
    expect(isSafariEngine(iphoneChrome, 5)).toBe(true);
    expect(isSafariEngine(macSafari, 0)).toBe(true);
    expect(isSafariEngine(chrome, 0)).toBe(false);
    expect(isSafariEngine(android, 5)).toBe(false);
  });

  it("asks iPhone Safari for the MP4 it really records, even if it also claims WebM", () => {
    const safari = (t: string) => t === "audio/mp4" || t === "audio/webm;codecs=opus";
    expect(pickMimeType(safari, true)).toBe("audio/mp4");
    expect(pickMimeType((t) => t === "audio/mp4", true)).toBe("audio/mp4");
    expect(pickMimeType(() => true, false)).toBe("audio/webm;codecs=opus");
    expect(pickMimeType(() => false, true)).toBeUndefined();
    expect(
      pickMimeType(() => {
        throw new Error("old browser");
      }, true),
    ).toBeUndefined();
  });

  it("names a finished clip by what was really recorded", () => {
    expect(clipType("", "audio/mp4", "audio/mp4")).toBe("audio/mp4");
    expect(clipType("", undefined, "audio/mp4")).toBe("audio/mp4");
    expect(clipType("audio/mp4; codecs=mp4a.40.2", "", undefined)).toBe("audio/mp4; codecs=mp4a.40.2");
    expect(clipType("", undefined, undefined)).toBe("audio/webm");
  });
});
