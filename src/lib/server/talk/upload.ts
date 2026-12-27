import { AppError } from "../errors";

/**
 * The length of an uploaded WAV, from its frames. Only what the phones make is taken: 16-bit PCM, one or two channels,
 * 8 to 48 kHz, with a header that agrees with itself. The stated byte rate is never trusted on its own, since a file
 * that halves it would pass for half its length.
 */
export function wavFrames(bytes: Uint8Array): { durationMs: number } | null {
  if (bytes.byteLength < 44) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o]!, bytes[o + 1]!, bytes[o + 2]!, bytes[o + 3]!);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let fmt: { channels: number; rate: number; byteRate: number; align: number; bits: number; format: number } | null = null;
  for (let o = 12; o + 8 <= bytes.byteLength; ) {
    const size = v.getUint32(o + 4, true);
    if (tag(o) === "fmt ") {
      if (size < 16 || o + 24 > bytes.byteLength) return null;
      fmt = {
        format: v.getUint16(o + 8, true),
        channels: v.getUint16(o + 10, true),
        rate: v.getUint32(o + 12, true),
        byteRate: v.getUint32(o + 16, true),
        align: v.getUint16(o + 20, true),
        bits: v.getUint16(o + 22, true),
      };
    }
    if (tag(o) === "data") {
      if (!fmt) return null;
      const { format, channels, rate, byteRate, align, bits } = fmt;
      // 1 is plain PCM; 0xFFFE is the extensible header some recorders write for the same samples.
      const pcm = (format === 1 || format === 0xfffe) && bits === 16;
      if (!pcm || channels < 1 || channels > 2 || rate < 8000 || rate > 48_000) return null;
      if (align !== channels * 2 || byteRate !== rate * align) return null;
      // Streamed files can leave the size at its maximum: the bytes that are there decide.
      const frames = Math.floor(Math.min(size, bytes.byteLength - o - 8) / align);
      return frames > 0 ? { durationMs: Math.round((frames / rate) * 1000) } : null;
    }
    o += 8 + size + (size % 2);
  }
  return null;
}

/** A recording's length, refusing anything else, and anything longer than `maxMs`. */
export function wavLength(bytes: Uint8Array, maxMs: number): number {
  const wav = wavFrames(bytes);
  if (!wav) throw new AppError("bad_request", "That does not look like a recording Tiffin can read.");
  if (wav.durationMs > maxMs) throw new AppError("too_long", `Recordings can be at most ${Math.floor(maxMs / 1000)} seconds.`);
  return wav.durationMs;
}

const TELUGU_LETTER = /[\u0C05-\u0C39\u0C58-\u0C61]/u;
const LATIN_LETTER = /[A-Za-z]/;
const ANY_LETTER = /\p{L}/u;

/**
 * Names go into the consent line, the prompts and the headings, so each must be a real word or two in its own script:
 * trimmed, with spaces folded, at most 40 characters. Null when it is not usable.
 */
export function usableName(text: string, script: "telugu" | "latin" | "any"): string | null {
  const name = text.normalize("NFC").replace(/\s+/gu, " ").trim();
  if ([...name].length < 1 || [...name].length > 40) return null;
  // Control characters are refused; the joiners Telugu spelling uses (U+200C, U+200D) are not.
  if (/[\p{Cc}\p{Co}\p{Cs}<>{}[\]\\]/u.test(name)) return null;
  const letter = script === "telugu" ? TELUGU_LETTER : script === "latin" ? LATIN_LETTER : ANY_LETTER;
  return letter.test(name) ? name : null;
}
