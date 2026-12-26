import { MicError, SILENCE_PEAK, stopStream } from "./capture";
import { Turns } from "./turns";

export type HoldClipPhase = "idle" | "asking" | "recording";
export type HoldClipProblem = "denied" | "no_mic" | "silent" | "mic_allowed";

/** What a recorder must do; `ClipRecorder` does all of it. */
export type Recording = {
  stop(): Promise<{ blob: Blob; durationMs: number }>;
  peak(): number | null;
  level(): number;
  dispose(): void;
};

export type ClipHoldDeps = {
  open: () => Promise<MediaStream>;
  /** Starts recording on the stream. On failure it stops the stream itself and throws. */
  start: (stream: MediaStream) => Recording;
  /** Called just before recording starts, so nothing on the page is playing into the microphone. */
  silence?: () => void;
};

export type ClipHoldEvents = {
  phase: (p: HoldClipPhase) => void;
  clip: (clip: Blob) => void;
  problem: (p: HoldClipProblem) => void;
};

/**
 * Hold to record one short clip, let go to get it. It stops itself at the limit, and silence never leaves the page.
 * `cancel()` ends everything at once: a pending permission, the recording, the time limit and the microphone.
 * A clip that was being finished when it was cancelled is thrown away, never handed on.
 */
export class ClipHold {
  private stream: MediaStream | null = null;
  private recorder: Recording | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private holding = false;
  /** The session that is waiting for the microphone, if any. */
  private opening: number | null = null;
  /** Streams of clips that are still being finished. A new hold may start meanwhile, on its own stream. */
  private ending = new Set<MediaStream>();
  private session = new Turns();

  constructor(
    private deps: ClipHoldDeps,
    private limitMs: number,
    private on: ClipHoldEvents,
  ) {}

  /** Replaces the callbacks, for a component that renders new ones each time. */
  listen(on: ClipHoldEvents): void {
    this.on = on;
  }

  async press(): Promise<void> {
    this.holding = true;
    const mine = this.session.current;
    if (this.opening === mine || this.recorder) return;
    this.opening = mine;
    this.on.phase("asking");
    try {
      const s = await this.deps.open();
      if (!this.session.isCurrent(mine)) return stopStream(s);
      this.stream = s;
      if (!this.holding) {
        // Let go while the browser was asking: the microphone is allowed now, but nothing was said into it.
        this.close();
        this.on.phase("idle");
        return this.on.problem("mic_allowed");
      }
      this.deps.silence?.();
      this.recorder = this.deps.start(s);
      this.on.phase("recording");
      this.timer = setTimeout(() => void this.stop(), this.limitMs);
    } catch (error) {
      if (!this.session.isCurrent(mine)) return;
      this.close();
      this.on.phase("idle");
      this.on.problem(error instanceof MicError && error.kind === "denied" ? "denied" : "no_mic");
    } finally {
      if (this.opening === mine) this.opening = null;
    }
  }

  release(): void {
    this.holding = false;
    if (this.recorder) void this.stop();
  }

  /** Back, hang up, a hidden page or leaving: stop everything and send nothing. */
  cancel(): void {
    this.session.cancel();
    this.holding = false;
    this.opening = null;
    const busy = this.recorder !== null || this.stream !== null || this.ending.size > 0;
    this.close();
    for (const s of this.ending) stopStream(s);
    this.ending.clear();
    if (busy) this.on.phase("idle");
  }

  /** Loudness 0 to 1 while recording. */
  level(): number {
    return this.recorder?.level() ?? 0;
  }

  get active(): boolean {
    return this.recorder !== null || this.stream !== null || this.opening !== null || this.ending.size > 0;
  }

  /** Finishes this clip on its own stream, so a hold that starts meanwhile keeps its microphone and its phase. */
  private async stop(): Promise<void> {
    const rec = this.recorder;
    if (!rec) return;
    const stream = this.stream;
    this.recorder = null;
    this.stream = null;
    if (stream) this.ending.add(stream);
    this.clearTimer();
    const mine = this.session.current;
    let blob: Blob, durationMs: number, peak: number | null;
    try {
      ({ blob, durationMs } = await rec.stop());
      peak = rec.peak();
    } finally {
      rec.dispose();
      stopStream(stream);
      if (stream) this.ending.delete(stream);
    }
    if (!this.session.isCurrent(mine)) return;
    if (!this.active) this.on.phase("idle");
    if (durationMs < 500 || (peak !== null && peak < SILENCE_PEAK)) this.on.problem("silent");
    else this.on.clip(blob);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private close(): void {
    this.clearTimer();
    this.recorder?.dispose();
    this.recorder = null;
    stopStream(this.stream);
    this.stream = null;
  }
}
