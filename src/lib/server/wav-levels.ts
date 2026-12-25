const FPS = 25;

/** Length and loudness of 16-bit mono speech, so her mouth can follow a voice made a moment ago. */
export function readWavLevels(wav: Uint8Array): { durationMs: number; envelope: { fps: number; values: number[] } } {
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (o: number) => String.fromCharCode(wav[o]!, wav[o + 1]!, wav[o + 2]!, wav[o + 3]!);
  let rate = 24000;
  let start = 44;
  let bytes = Math.max(0, wav.byteLength - 44);
  for (let o = 12; o + 8 <= wav.byteLength; ) {
    const size = v.getUint32(o + 4, true);
    if (tag(o) === "fmt ") rate = v.getUint32(o + 12, true);
    if (tag(o) === "data") {
      start = o + 8;
      // Streamed files can claim any size; trust the bytes that are there.
      bytes = Math.min(size, wav.byteLength - start);
      break;
    }
    o += 8 + size + (size % 2);
  }
  const samples = Math.floor(bytes / 2);
  const step = Math.max(1, Math.round(rate / FPS));
  const values: number[] = [];
  for (let i = 0; i < samples; i += step) {
    let sum = 0;
    const end = Math.min(samples, i + step);
    for (let j = i; j < end; j++) sum += (v.getInt16(start + j * 2, true) / 32768) ** 2;
    values.push(Math.sqrt(sum / (end - i)));
  }
  const peak = Math.max(...values, 0.02);
  return {
    durationMs: Math.max(1, Math.round((samples / rate) * 1000)),
    envelope: { fps: FPS, values: values.map((x) => Math.round(Math.min(1, x / peak) * 100) / 100) },
  };
}
