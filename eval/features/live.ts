import { AppError } from "../../src/lib/server/errors";
import { inspectImage } from "../../src/lib/server/image-info";
import { readLetter } from "../../src/lib/server/letter";
import { chatPace } from "../../src/lib/server/sarvam/chat-pace";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { round6 } from "../../src/lib/server/sarvam/ledger";
import { checkTelugu, sayYourWay } from "../../src/lib/server/say";
import { checkAll, translateStory, type Item } from "../../src/lib/server/story/family";
import type { StoryRecord } from "../../src/lib/server/story/record";
import { elder, picture, Result, type Job, type Tale } from "./cases";

// Reserve synchronously from this process's allowance before parallel branches reach the shared ledger.
export class LimitedLedger extends LocalLedger {
  private held = new Map<string, number>();
  stopped = false;
  constructor(public left: number) { super(); }
  override async reserve(kind: string, amount: number) {
    if (round6(amount) > this.left || this.stopped) {
      this.stopped = true;
      throw new AppError("budget", "Feature allowance reached");
    }
    this.left = round6(this.left - round6(amount));
    const entry = await super.reserve(kind, amount);
    this.held.set(entry.id, entry.amount);
    return entry;
  }
  private refund(id: string, actual: number) {
    if (!this.held.has(id)) return;
    this.left = round6(this.left + this.held.get(id)! - round6(actual));
    this.held.delete(id);
  }
  override async settle(id: string, actual: number) {
    await super.settle(id, actual);
    this.refund(id, actual);
  }
  override async release(id: string) {
    await super.release(id);
    this.refund(id, 0);
  }
}

export function limitCalls(book: LimitedLedger) {
  setLedger(book);
  // Every attempt, including retries, takes a background turn. Allow waiting beyond the UI's busy timeout.
  chatPace.reset({ backgroundPerMinute: 15 });
  const turn = chatPace.turn.bind(chatPace);
  chatPace.turn = () => turn(Date.now() + 180_000, false);
  // The server pacer's timer is unref'd. Keep the CLI alive while it waits.
  const keepAlive = setInterval(() => {}, 60_000);
  return () => {
    clearInterval(keepAlive);
    chatPace.turn = turn;
    chatPace.reset();
    setLedger(undefined);
  };
}

function record(s: Tale): StoryRecord {
  return {
    id: s.id, elder, titleEn: null, status: "ready", failure: null, createdAt: "", updatedAt: "",
    ownerHash: "", recordHash: "", audio: null, batch: null, batchRequested: false, lease: null,
    segments: s.lines.map((en, i) => ({
      id: String(i), te: "", en, startMs: i, endMs: i + 1, support: { status: "ok", reasons: [] },
    })),
    questionsWritten: true, questions: [{
      id: "q", segmentId: "0", te: "", roman: "", en: s.question, whyEn: "", hasSlowAudio: false, answer: null,
    }],
  };
}

export async function perform(j: Job): Promise<Result> {
  switch (j.task) {
    case "say":
      return Result.parse({ task: j.task, value: await sayYourWay({ text: j.line.text, audio: null, elder: j.line.elder ?? elder }) });
    case "page": {
      const image = picture(j.page);
      const info = inspectImage(image);
      if (!info.ok) throw new Error(info.reason);
      return Result.parse({ task: j.task, value: await readLetter({ image, info: info.info, elder }) });
    }
    case "story":
      return Result.parse({ task: j.task, value: await translateStory(record(j.story), j.lang) });
    case "check": {
      if (!j.lang) {
        const checked = await checkTelugu(j.text, j.en, elder);
        return { task: j.task, reasons: checked.failures, backEn: checked.backEn };
      }
      const item: Item = { key: j.id, en: j.en, kind: j.question ? "question" : "line", doubtful: false };
      const result = await checkAll([item], new Map([[j.id, j.text]]), j.lang, elder);
      return { task: j.task, reasons: result.get(j.id)!.reasons };
    }
  }
}
