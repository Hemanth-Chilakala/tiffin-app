import { writeWav } from "../../../../scripts/wav";
import { SILENCE_PEAK } from "../capture";
import { MIN_TURN_MS } from "../hold-machine";
import type { ClipKind } from "./machine";

export const limits = {
  line: { ms: 15_000, warnMs: 12_000, minMs: 5000, rate: 24_000 },
  turn: { ms: 20_000, warnMs: 16_000, minMs: MIN_TURN_MS, rate: 16_000 },
};

export function wavBlob(data: Float32Array, rate: number) {
  const samples = new Int16Array(data.length);
  for (let i = 0; i < data.length; i++) {
    samples[i] = Math.max(-32768, Math.min(32767, Math.round(data[i]! * 32768)));
  }
  const bytes = writeWav({ samples, sampleRate: rate });
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "audio/wav" });
}

export function rms(data: Float32Array) {
  let sum = 0;
  for (const sample of data) sum += sample ** 2;
  return Math.sqrt(sum / data.length);
}

export type ClipResult = Blob | "too_short" | "silent";

export async function finishClip(kind: ClipKind, data: Float32Array<ArrayBuffer>, sampleRate: number): Promise<ClipResult> {
  const { ms, minMs, rate } = limits[kind];
  const frames = Math.min(data.length, ms * sampleRate / 1000);
  if (frames < minMs * sampleRate / 1000) return "too_short";
  const mono = data.subarray(0, frames);
  const window = Math.round(sampleRate / 50);
  let peak = 0;
  for (let i = 0; i < frames; i += window) peak = Math.max(peak, rms(mono.subarray(i, i + window)));
  if (peak < SILENCE_PEAK) return "silent";
  if (rate === sampleRate) return wavBlob(mono, rate);

  // Use the browser's rate converter, including its anti-alias filter, with the mic already closed.
  const context = new OfflineAudioContext(1, Math.round(frames * rate / sampleRate), rate);
  const source = context.createBufferSource();
  source.buffer = context.createBuffer(1, frames, sampleRate);
  source.buffer.copyToChannel(mono, 0);
  source.connect(context.destination);
  source.start();
  const rendered = await context.startRendering();
  return wavBlob(rendered.getChannelData(0), rate);
}
