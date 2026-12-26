/**
 * Microphone capture for short clips. Browser only.
 * "off" turns echo cancellation, noise suppression and gain control off, which can suit a phone on speaker
 * beside the device: browser processing sometimes treats the far voice as noise.
 */
export type ProcessingMode = "default" | "off";

export type AppliedAudio = {
  echoCancellation: boolean | null;
  noiseSuppression: boolean | null;
  autoGainControl: boolean | null;
  sampleRate: number | null;
  channelCount: number | null;
  device: string;
};

export class MicError extends Error {
  constructor(
    readonly kind: "denied" | "no_mic" | "unsupported",
    message: string,
  ) {
    super(message);
  }
}

export function constraintsFor(mode: ProcessingMode): MediaTrackConstraints {
  if (mode === "default") return { channelCount: 1 };
  return { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false };
}

export async function openMic(mode: ProcessingMode): Promise<MediaStream> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    throw new MicError("unsupported", "This browser cannot record here. Try Chrome, or open the page over https.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: constraintsFor(mode), video: false });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      throw new MicError("denied", "The microphone is blocked for this page.");
    }
    if (name === "NotFoundError" || name === "OverconstrainedError") {
      throw new MicError("no_mic", "No microphone was found.");
    }
    throw new MicError("no_mic", "The microphone could not start. Another app may be using it.");
  }
}

export function appliedSettings(stream: MediaStream): AppliedAudio | null {
  const track = stream.getAudioTracks()[0];
  if (!track) return null;
  const s = track.getSettings();
  return {
    echoCancellation: typeof s.echoCancellation === "boolean" ? s.echoCancellation : null,
    noiseSuppression: typeof s.noiseSuppression === "boolean" ? s.noiseSuppression : null,
    autoGainControl: typeof s.autoGainControl === "boolean" ? s.autoGainControl : null,
    sampleRate: s.sampleRate ?? null,
    channelCount: s.channelCount ?? null,
    device: track.label || "microphone",
  };
}

export function describeSettings(a: AppliedAudio | null): string {
  if (!a) return "not known yet";
  const flag = (v: boolean | null) => (v === null ? "not reported" : v ? "on" : "off");
  return [
    `echo cancellation ${flag(a.echoCancellation)}`,
    `noise suppression ${flag(a.noiseSuppression)}`,
    `gain control ${flag(a.autoGainControl)}`,
    a.sampleRate ? `${a.sampleRate} Hz` : "rate not reported",
  ].join(", ");
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}

/**
 * Chrome and Firefox record Opus in WebM. iPhone Safari records AAC in fragmented MP4 and reports "audio/mp4";
 * newer Safari also claims WebM, but its MP4 path is the one every iPhone has, so Safari is asked for MP4 first.
 */
export function pickMimeType(isSupported: (type: string) => boolean, safari: boolean): string | undefined {
  const mp4 = ["audio/mp4", "audio/mp4;codecs=mp4a.40.2"];
  const options = safari
    ? [...mp4, "audio/webm;codecs=opus", "audio/webm"]
    : ["audio/webm;codecs=opus", ...mp4, "audio/ogg;codecs=opus", "audio/webm"];
  return options.find((t) => {
    try {
      return isSupported(t);
    } catch {
      return false;
    }
  });
}

/** Safari's engine: every browser on iPhone and iPad (they all use it), and Safari on a Mac, but not desktop Chrome or Edge. */
export function isSafariEngine(ua: string, touchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return true;
  return /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|Android/.test(ua);
}

function isSafari(): boolean {
  return typeof navigator !== "undefined" && isSafariEngine(navigator.userAgent, navigator.maxTouchPoints ?? 0);
}

/**
 * The type a finished clip is labelled with. Some Safari versions leave `mimeType` empty, so the pieces' own type,
 * then the type asked for, come before a guess. The server reads the bytes anyway; this only names the file.
 */
export function clipType(recorderType: string, firstChunkType: string | undefined, asked: string | undefined): string {
  return recorderType || firstChunkType || asked || "audio/webm";
}

/** One clip from an open stream, with a live level so silence can be caught before anything is sent. */
export class ClipRecorder {
  private recorder: MediaRecorder;
  private chunks: Blob[] = [];
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private samples: Float32Array<ArrayBuffer> | null = null;
  private peakRms = 0;
  private startedAt = 0;
  private sampler: number | null = null;

  private asked: string | undefined;

  constructor(stream: MediaStream) {
    const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t), isSafari());
    this.asked = mimeType;
    this.recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    try {
      this.context = new AudioContext();
      const source = this.context.createMediaStreamSource(stream);
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 1024;
      source.connect(this.analyser);
      this.samples = new Float32Array(this.analyser.fftSize);
    } catch {
      // Without a level meter, silence is left for the server to notice.
      this.context = null;
    }
  }

  start(): void {
    this.chunks = [];
    this.peakRms = 0;
    this.startedAt = performance.now();
    void this.context?.resume();
    // Sample on its own clock, so silence is judged even when no meter is on screen.
    if (this.analyser) this.sampler = window.setInterval(() => this.level(), 50);
    // Small slices keep the final flush short when the button is released.
    this.recorder.start(250);
  }

  /** Current loudness, 0 to 1. Also tracks the loudest moment of the clip. */
  level(): number {
    if (!this.analyser || !this.samples) return 0;
    this.analyser.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const v of this.samples) sum += v * v;
    const rms = Math.sqrt(sum / this.samples.length);
    if (rms > this.peakRms) this.peakRms = rms;
    return Math.min(1, rms * 6);
  }

  /** Null when the level could not be measured, so the caller must not treat the clip as silent. */
  peak(): number | null {
    return this.analyser && this.context?.state === "running" ? this.peakRms : null;
  }

  elapsedMs(): number {
    return this.startedAt ? performance.now() - this.startedAt : 0;
  }

  stop(): Promise<{ blob: Blob; durationMs: number }> {
    const durationMs = this.elapsedMs();
    this.stopSampling();
    return new Promise((resolve) => {
      const finish = () => resolve({ blob: new Blob(this.chunks, { type: clipType(this.recorder.mimeType, this.chunks[0]?.type, this.asked) }), durationMs });
      if (this.recorder.state === "inactive") return finish();
      this.recorder.onstop = finish;
      this.recorder.stop();
    });
  }

  private stopSampling(): void {
    if (this.sampler !== null) window.clearInterval(this.sampler);
    this.sampler = null;
  }

  /** Safe to call more than once. */
  dispose(): void {
    this.stopSampling();
    try {
      if (this.recorder.state !== "inactive") this.recorder.stop();
    } catch {
      // Already stopping.
    }
    const context = this.context;
    this.context = null;
    this.analyser = null;
    if (context && context.state !== "closed") void context.close().catch(() => {});
  }
}

/**
 * Starts one clip on an open stream. If the browser cannot record (MediaRecorder missing a format, or start throwing),
 * the stream is stopped too, so a failure never leaves the microphone on, and a MicError is thrown.
 */
export function startClip(stream: MediaStream): ClipRecorder {
  let rec: ClipRecorder | null = null;
  try {
    rec = new ClipRecorder(stream);
    rec.start();
    return rec;
  } catch {
    rec?.dispose();
    stopStream(stream);
    throw new MicError("unsupported", "Recording could not start in this browser.");
  }
}

/** Below this loudest-moment level, a clip is treated as silence. Kept low: a missed turn costs more than a wasted call. */
export const SILENCE_PEAK = 0.004;
