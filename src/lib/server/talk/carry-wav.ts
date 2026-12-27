/** 16-bit PCM WAV, read and rebuilt without a library: the cloned voice and the voice sample are always this. */

export interface Pcm {
  rate: number;
  channels: number;
  /** Interleaved 16-bit samples. */
  samples: Int16Array;
}

export function readPcm(wav: Uint8Array): Pcm | null {
  if (wav.byteLength < 44) return null;
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (o: number) => String.fromCharCode(wav[o]!, wav[o + 1]!, wav[o + 2]!, wav[o + 3]!);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let rate = 0;
  let channels = 1;
  let bits = 16;
  for (let o = 12; o + 8 <= wav.byteLength; ) {
    const size = v.getUint32(o + 4, true);
    if (tag(o) === "fmt ") {
      channels = v.getUint16(o + 10, true);
      rate = v.getUint32(o + 12, true);
      bits = v.getUint16(o + 22, true);
    }
    if (tag(o) === "data") {
      if (!rate || bits !== 16 || channels < 1) return null;
      const start = o + 8;
      // Streamed files can claim any size; trust the bytes that are there.
      const bytes = Math.min(size, wav.byteLength - start) & ~1;
      const copy = wav.slice(start, start + bytes);
      return { rate, channels, samples: new Int16Array(copy.buffer, copy.byteOffset, bytes / 2) };
    }
    o += 8 + size + (size % 2);
  }
  return null;
}

export function writePcm({ rate, channels, samples }: Pcm): Uint8Array {
  const data = samples.length * 2;
  const out = new Uint8Array(44 + data);
  const v = new DataView(out.buffer);
  const put = (o: number, s: string) => [...s].forEach((c, i) => (out[o + i] = c.charCodeAt(0)));
  put(0, "RIFF");
  v.setUint32(4, 36 + data, true);
  put(8, "WAVE");
  put(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * channels * 2, true);
  v.setUint16(32, channels * 2, true);
  v.setUint16(34, 16, true);
  put(36, "data");
  v.setUint32(40, data, true);
  out.set(new Uint8Array(samples.buffer, samples.byteOffset, data), 44);
  return out;
}

export function durationMs(pcm: Pcm): number {
  return Math.round((pcm.samples.length / pcm.channels / pcm.rate) * 1000);
}

const WINDOW_MS = 20;
/** Quieter than this, against the loudest window, is silence. */
const SILENT = 0.04;
const KEEP_MS = 120;

/** Silence cut from both ends, keeping a little so the first and last sounds are not clipped. Unchanged when it cannot be read. */
export function trimSilence(wav: Uint8Array): Uint8Array {
  const pcm = readPcm(wav);
  if (!pcm) return wav;
  const frame = Math.max(1, Math.round((pcm.rate * WINDOW_MS) / 1000)) * pcm.channels;
  const levels: number[] = [];
  for (let i = 0; i < pcm.samples.length; i += frame) {
    let sum = 0;
    const end = Math.min(pcm.samples.length, i + frame);
    for (let j = i; j < end; j++) sum += (pcm.samples[j]! / 32768) ** 2;
    levels.push(Math.sqrt(sum / Math.max(1, end - i)));
  }
  const peak = Math.max(...levels, 0);
  if (peak < 0.005) return wav;
  const loud = (x: number) => x >= peak * SILENT;
  const first = levels.findIndex(loud);
  const last = levels.length - 1 - [...levels].reverse().findIndex(loud);
  const keep = Math.round(KEEP_MS / WINDOW_MS);
  const from = Math.max(0, first - keep) * frame;
  const to = Math.min(pcm.samples.length, (last + 1 + keep) * frame);
  if (from === 0 && to === pcm.samples.length) return wav;
  return writePcm({ ...pcm, samples: pcm.samples.slice(from, to) });
}

export const SAMPLE_MIN_MS = 5000;
export const SAMPLE_MAX_MS = 15_000;
/** A little under the limit, so a rounding at Sarvam cannot refuse it. */
const SAMPLE_CUT_MS = 14_500;

/** The voice sample as voice cloning takes it: 5 to 15 s. A longer one is cut; a shorter one, or one that cannot be read, is null. */
export function fitSample(voice: Uint8Array): Uint8Array | null {
  const pcm = readPcm(voice);
  if (!pcm) return null;
  const ms = durationMs(pcm);
  if (ms < SAMPLE_MIN_MS) return null;
  if (ms <= SAMPLE_CUT_MS) return voice;
  const keep = Math.round((pcm.rate * SAMPLE_CUT_MS) / 1000) * pcm.channels;
  return writePcm({ ...pcm, samples: pcm.samples.slice(0, keep) });
}
