import type { LetterResponse } from "../contracts";
import { ApiError, describeFailure } from "./api";
import { PhotoError, photoProblem } from "./photo";
import type { Elder } from "./saved-elder";
import { Turns } from "./turns";

export type LetterSource = "photo" | "sample";

/**
 * Where /letter is. `getting` starts at the tap itself: the sample is downloading or the photo is being opened.
 * `sample: true` pages are the built-in recipe: never save their elder as the person this browser calls.
 */
export type LetterStage =
  | { at: "choose"; problem: string | null }
  | { at: "getting"; source: LetterSource }
  | { at: "reading"; source: LetterSource; photo: string; elder: Elder }
  | { at: "read"; source: LetterSource; photo: string; elder: Elder; page: LetterResponse; /** An earlier reading of the sample, shown because the live one failed. */ saved?: boolean };

export type LetterDeps = {
  fetchSample: (url: string, signal: AbortSignal) => Promise<Blob>;
  prepare: (file: Blob) => Promise<Blob>;
  read: (photo: Blob, who: Elder, signal: AbortSignal) => Promise<LetterResponse>;
  /** What the sample said when it was read before. The screen says that it is not live. */
  savedSample?: () => Promise<LetterResponse>;
  createUrl: (blob: Blob) => string;
  revokeUrl: (url: string) => void;
};

export const LETTER_WORDS = {
  sampleFailed: "The sample did not load. Try your own page.",
  nothingRead: "No Telugu handwriting came through. Try again in good light, with the page filling the picture.",
} as const;

/**
 * Reading one page at a time. Each tap claims the turn at once and the newest choice wins: a slower earlier one is
 * dropped and its request aborted. A second tap on the same choice while it is running is ignored, so nothing is paid
 * for twice. The photo shown on screen is the only object URL kept; it is released when replaced, on failure, on
 * `again()` and on `dispose()`.
 */
export class LetterReader {
  private turns = new Turns();
  private running: { turn: number; source: LetterSource; abort: AbortController; file?: Blob } | null = null;
  private url: string | null = null;

  constructor(
    private deps: LetterDeps,
    private onStage: (stage: LetterStage) => void,
  ) {}

  get busy(): boolean {
    return this.running !== null;
  }

  readPhoto(file: Blob, who: Elder): Promise<void> {
    if (this.running?.file === file) return Promise.resolve();
    return this.run("photo", who, () => Promise.resolve(file), file);
  }

  readSample(url: string, who: Elder): Promise<void> {
    if (this.running?.source === "sample") return Promise.resolve();
    return this.run("sample", who, (signal) => this.deps.fetchSample(url, signal));
  }

  /** Back to choosing, for "Read another page". */
  again(): void {
    this.stopRunning();
    this.release();
    this.onStage({ at: "choose", problem: null });
  }

  /** The page is closing. */
  dispose(): void {
    this.stopRunning();
    this.release();
  }

  private async run(source: LetterSource, who: Elder, get: (signal: AbortSignal) => Promise<Blob>, original?: Blob): Promise<void> {
    this.stopRunning();
    const turn = this.turns.claim();
    const abort = new AbortController();
    this.running = { turn, source, abort, file: original };
    this.release();
    this.onStage({ at: "getting", source });
    const mine = () => this.turns.isCurrent(turn);
    try {
      let file: Blob;
      try {
        file = await get(abort.signal);
      } catch {
        throw new LetterFailure(LETTER_WORDS.sampleFailed);
      }
      if (!mine()) return;
      const photo = await this.deps.prepare(file);
      if (!mine()) return;
      const url = this.deps.createUrl(photo);
      this.url = url;
      this.onStage({ at: "reading", source, photo: url, elder: who });
      let page: LetterResponse;
      let saved = false;
      try {
        page = await this.deps.read(photo, who, abort.signal);
        if (page.kind === "none" || page.lines.length === 0) throw new LetterFailure(LETTER_WORDS.nothingRead);
      } catch (error) {
        if (source !== "sample" || !this.deps.savedSample || !mine()) throw error;
        page = await this.deps.savedSample();
        saved = true;
      }
      if (!mine()) return;
      this.onStage({ at: "read", source, photo: url, elder: who, page, ...(saved ? { saved } : {}) });
    } catch (error) {
      if (!mine()) return;
      this.release();
      this.onStage({ at: "choose", problem: problemFor(error) });
    } finally {
      if (this.running?.turn === turn) this.running = null;
    }
  }

  private stopRunning(): void {
    this.turns.cancel();
    this.running?.abort.abort();
    this.running = null;
  }

  private release(): void {
    if (this.url) this.deps.revokeUrl(this.url);
    this.url = null;
  }
}

class LetterFailure extends Error {}

function problemFor(error: unknown): string {
  if (error instanceof LetterFailure) return error.message;
  if (error instanceof PhotoError) return photoProblem(error);
  if (error instanceof ApiError) return describeFailure(error).message;
  return photoProblem(new PhotoError(false));
}
