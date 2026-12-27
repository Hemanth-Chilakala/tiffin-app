import { MicError, openMic, stopStream } from "../capture";
import type { ClipKind } from "./machine";
import { finishClip, limits, rms, type ClipResult } from "./wav";

// Capture mono PCM before any browser codec, including Safari's fragmented MP4.
// The worklet has no output to the speakers. Only the current clip lives in memory.
const processor = `
class TalkMic extends AudioWorkletProcessor {
  process(inputs) {
    const data = inputs[0][0];
    if (data) this.port.postMessage(data);
    return true;
  }
}
registerProcessor("talk-mic", TalkMic);
`;

export function record(clip: ClipKind, events: {
  tick: (elapsedMs: number) => void;
  failed: (reason: MicError["kind"] | "interrupted") => void;
  release: () => void;
}) {
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  let node: AudioWorkletNode | null = null;
  let timer: ReturnType<typeof setTimeout>;
  let clock: ReturnType<typeof setInterval>;
  let closed = false;
  let samples = new Float32Array(0);
  let count = 0;
  let level = 0;
  let rate = 0;
  const limit = limits[clip].ms;

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    clearInterval(clock);
    if (node) {
      node.port.close();
      node.disconnect();
    }
    stopStream(stream);
    if (context && context.state !== "closed") void context.close().catch(() => {});
  }

  function interrupt() {
    if (closed) return;
    close();
    events.failed("interrupted");
  }

  async function start() {
    try {
      if (typeof AudioContext === "undefined" || typeof AudioWorkletNode === "undefined") {
        throw new MicError("unsupported", "Audio recording is unavailable.");
      }
      const ctx = context = new AudioContext();
      // Resume in the gesture, before the permission prompt.
      const resumed = ctx.resume().catch(() => {});
      const mic = await openMic("default");
      if (closed) return stopStream(mic);
      stream = mic;
      const track = mic.getAudioTracks()[0];
      if (!track || track.readyState === "ended") return interrupt();
      track.onended = interrupt;
      track.onmute = interrupt;
      timer = setTimeout(interrupt, 5000);
      const url = URL.createObjectURL(new Blob([processor], { type: "text/javascript" }));
      try {
        await Promise.all([ctx.audioWorklet.addModule(url), resumed]);
      } finally {
        URL.revokeObjectURL(url);
      }
      if (closed) return;
      if (ctx.state !== "running") return interrupt();
      ctx.onstatechange = () => { if (ctx.state !== "running") interrupt(); };
      rate = ctx.sampleRate;
      samples = new Float32Array(rate * limit / 1000);
      node = new AudioWorkletNode(ctx, "talk-mic", { channelCount: 1, channelCountMode: "explicit" });
      node.onprocessorerror = interrupt;
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (closed) return;
        const block = data.subarray(0, samples.length - count);
        samples.set(block, count);
        count += block.length;
        level = Math.max(level * 0.94, Math.min(1, rms(block) * 6));
        if (count === samples.length) events.release();
      };
      // Keep the graph running even in engines that only pull nodes connected to the destination.
      // The processor above never writes to its output, so the speaker gets only zeros.
      ctx.createMediaStreamSource(mic).connect(node);
      node.connect(ctx.destination);
      clearTimeout(timer);
      const at = performance.now();
      events.tick(0);
      timer = setTimeout(events.release, limit);
      clock = setInterval(() => {
        const elapsed = performance.now() - at;
        if (elapsed > count * 1000 / rate + 1500) return interrupt();
        events.tick(Math.min(limit, Math.round(elapsed)));
      }, 100);
    } catch (error) {
      if (closed) return;
      close();
      events.failed(error instanceof MicError ? error.kind : "unsupported");
    }
  }

  async function finish(): Promise<ClipResult> {
    close();
    return rate ? finishClip(clip, samples.subarray(0, count), rate) : "too_short";
  }

  return { start, close, finish, level: () => level };
}
