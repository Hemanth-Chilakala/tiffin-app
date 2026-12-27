import type { AnswerAlone, Carry, CheckVoice, MakeLine, ReadLine } from "./ports";

/** The language work of a talk, in one place, so tests can hand the service fakes. Loaded on first use. */
export interface TalkParts {
  carry: Carry;
  makeLine: MakeLine;
  checkVoice: CheckVoice;
  readLine: ReadLine;
  answerAlone: AnswerAlone;
  /** The accepted clip as it is kept for voice cloning. */
  voiceSample: (bytes: Uint8Array) => Uint8Array;
}

let parts: TalkParts | undefined;

export async function talkParts(): Promise<TalkParts> {
  if (!parts) {
    const [{ carry }, { makeLine, checkVoice, readLine, voiceSample }, { answerAlone }] = await Promise.all([
      import("./carry"),
      import("./enrol"),
      import("./partner"),
    ]);
    parts = { carry, makeLine, checkVoice, readLine, answerAlone, voiceSample };
  }
  return parts;
}

export function setTalkParts(next: TalkParts | undefined): void {
  parts = next;
}
