/** Minimal 16-bit PCM WAV reading and writing, enough to trim and join synthesised lines. */

export interface Pcm {
  sampleRate: number;
  samples: Int16Array;
}

export function readWav(bytes: Uint8Array): Pcm {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("not a WAV file");
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = tag(at);
    // Streamed WAVs sometimes give the data chunk size as 0 or 0xFFFFFFFF; then it runs to the end of the file.
    let size = view.getUint32(at + 4, true);
    if (id === "data" && (size === 0 || at + 8 + size > bytes.length)) size = bytes.length - at - 8;
    if (id === "fmt ") {
      channels = view.getUint16(at + 10, true);
      sampleRate = view.getUint32(at + 12, true);
      bits = view.getUint16(at + 22, true);
    } else if (id === "data") {
      if (bits !== 16 || channels !== 1) throw new Error(`expected 16-bit mono, got ${bits}-bit ${channels}-channel`);
      const count = Math.floor(size / 2);
      const samples = new Int16Array(count);
      for (let i = 0; i < count; i++) samples[i] = view.getInt16(at + 8 + i * 2, true);
      return { sampleRate, samples };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error("WAV has no data chunk");
}

export function writeWav(pcm: Pcm): Uint8Array {
  const dataBytes = pcm.samples.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const put = (at: number, s: string) => [...s].forEach((c, i) => (out[at + i] = c.charCodeAt(0)));
  put(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  put(8, "WAVE");
  put(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, pcm.sampleRate, true);
  view.setUint32(28, pcm.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  put(36, "data");
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < pcm.samples.length; i++) view.setInt16(44 + i * 2, pcm.samples[i]!, true);
  return out;
}

/** Cuts leading and trailing silence: 10 ms frames quieter than 40 dB below the loudest frame, keeping 30 ms either side. */
export function trimSilence(pcm: Pcm): Pcm {
  const frame = Math.round(pcm.sampleRate / 100);
  const frames = Math.floor(pcm.samples.length / frame);
  const rms: number[] = [];
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) sum += pcm.samples[i]! ** 2;
    rms.push(Math.sqrt(sum / frame));
  }
  const threshold = Math.max(...rms, 1) / 100;
  const first = rms.findIndex((r) => r > threshold);
  const last = rms.length - 1 - [...rms].reverse().findIndex((r) => r > threshold);
  if (first < 0) return pcm;
  const start = Math.max(0, (first - 3) * frame);
  const end = Math.min(pcm.samples.length, (last + 4) * frame);
  return { sampleRate: pcm.sampleRate, samples: pcm.samples.slice(start, end) };
}

export function silence(sampleRate: number, ms: number): Int16Array {
  return new Int16Array(Math.round((sampleRate * ms) / 1000));
}

export function concat(parts: Int16Array[]): Int16Array {
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function msOf(sampleRate: number, samples: number): number {
  return Math.round((samples * 1000) / sampleRate);
}
