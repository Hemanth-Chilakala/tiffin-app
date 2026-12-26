/**
 * Recognises the recording formats Tiffin accepts by their first bytes and reads their duration,
 * so limits and spend reservations rest on the file itself, not on what the browser claims.
 */
export type AudioFormat = "wav" | "webm" | "ogg" | "mp4" | "mp3";

export interface AudioInfo {
  format: AudioFormat;
  mime: string;
  /** Null when the file does not say, which callers treat as the longest allowed. */
  durationMs: number | null;
}

const MIME: Record<AudioFormat, string> = {
  wav: "audio/wav", webm: "audio/webm", ogg: "audio/ogg", mp4: "audio/mp4", mp3: "audio/mpeg",
};

export function inspectAudio(bytes: Uint8Array): AudioInfo | null {
  const format = sniff(bytes);
  if (!format) return null;
  let durationMs: number | null = null;
  try {
    durationMs = READERS[format](bytes);
  } catch {
    durationMs = null;
  }
  // Zero is never a real length: it means the file did not say, which callers treat as the longest allowed.
  if (durationMs !== null && !(durationMs > 0 && Number.isFinite(durationMs))) durationMs = null;
  return { format, mime: MIME[format], durationMs: durationMs === null ? null : Math.round(durationMs) };
}

function sniff(b: Uint8Array): AudioFormat | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...b.subarray(start, end));
  if (b.length < 12) return null;
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "wav";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  if (ascii(0, 4) === "OggS") return "ogg";
  if (ascii(4, 8) === "ftyp") return "mp4";
  if (ascii(0, 3) === "ID3" || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0)) return "mp3";
  return null;
}

const READERS: Record<AudioFormat, (b: Uint8Array) => number | null> = { wav, webm, ogg, mp4, mp3 };

function view(b: Uint8Array): DataView {
  return new DataView(b.buffer, b.byteOffset, b.byteLength);
}

function wav(b: Uint8Array): number | null {
  const v = view(b);
  let byteRate = 0;
  for (let off = 12; off + 8 <= b.length; ) {
    const id = String.fromCharCode(...b.subarray(off, off + 4));
    const size = v.getUint32(off + 4, true);
    if (id === "fmt ") byteRate = v.getUint32(off + 16, true);
    if (id === "data" && byteRate > 0) {
      // Streamed WAV files sometimes leave the size at its maximum; the file length is the truth then.
      const dataBytes = Math.min(size, b.length - off - 8);
      return (dataBytes / byteRate) * 1000;
    }
    off += 8 + size + (size % 2);
  }
  return null;
}

function ogg(b: Uint8Array): number | null {
  const v = view(b);
  // The last page carries the final granule position; Opus always counts at 48 kHz.
  for (let off = b.length - 27; off >= 0; off--) {
    if (b[off] === 0x4f && b[off + 1] === 0x67 && b[off + 2] === 0x67 && b[off + 3] === 0x53) {
      const granule = Number(v.getBigUint64(off + 6, true));
      const head = String.fromCharCode(...b.subarray(28, 36));
      if (head === "OpusHead") {
        const preSkip = v.getUint16(28 + 10, true);
        return ((granule - preSkip) / 48000) * 1000;
      }
      if (head.slice(1, 7) === "vorbis") return (granule / v.getUint32(28 + 12, true)) * 1000;
      return null;
    }
  }
  return null;
}

interface Box {
  type: string;
  start: number;
  body: number;
  end: number;
}

function boxes(b: Uint8Array, start: number, end: number): Box[] {
  const v = view(b);
  const out: Box[] = [];
  for (let off = start; off + 8 <= end; ) {
    let size = v.getUint32(off);
    const type = String.fromCharCode(...b.subarray(off + 4, off + 8));
    let header = 8;
    if (size === 1) {
      if (off + 16 > end) break;
      size = Number(v.getBigUint64(off + 8));
      header = 16;
    } else if (size === 0) size = end - off;
    if (size < header) break;
    out.push({ type, start: off, body: off + header, end: Math.min(off + size, end) });
    off += size;
  }
  return out;
}

function child(b: Uint8Array, parent: Box | undefined, type: string): Box | undefined {
  return parent ? boxes(b, parent.body, parent.end).find((x) => x.type === type) : undefined;
}

/**
 * MP4 and M4A. Browsers (Chrome's MediaRecorder, and Safari on iPhone) write fragmented files whose
 * header says 0, so the length is read from the fragments: each one's start time plus its sample durations.
 */
function mp4(b: Uint8Array): number | null {
  const v = view(b);
  const top = boxes(b, 0, b.length);
  const moov = top.find((x) => x.type === "moov");
  if (!moov) return null;

  let headerMs = 0;
  const mvhd = child(b, moov, "mvhd");
  if (mvhd) {
    const at = mvhd.body;
    const [scale, duration] = b[at] === 1
      ? [v.getUint32(at + 20), Number(v.getBigUint64(at + 24))]
      : [v.getUint32(at + 12), v.getUint32(at + 16)];
    if (scale > 0) headerMs = (duration / scale) * 1000;
  }

  // Audio track: its own time scale and its default sample duration for fragments.
  const tracks = boxes(b, moov.body, moov.end).filter((x) => x.type === "trak");
  const audio = tracks.find((t) => {
    const hdlr = child(b, child(b, t, "mdia"), "hdlr");
    return hdlr ? String.fromCharCode(...b.subarray(hdlr.body + 8, hdlr.body + 12)) === "soun" : false;
  }) ?? tracks[0];
  const tkhd = child(b, audio, "tkhd");
  const trackId = tkhd ? v.getUint32(tkhd.body + (b[tkhd.body] === 1 ? 20 : 12)) : 1;
  const mdhd = child(b, child(b, audio, "mdia"), "mdhd");
  const timescale = mdhd ? v.getUint32(mdhd.body + (b[mdhd.body] === 1 ? 20 : 12)) : 0;
  const trex = boxes(b, child(b, moov, "mvex")?.body ?? 0, child(b, moov, "mvex")?.end ?? 0)
    .filter((x) => x.type === "trex")
    .find((x) => v.getUint32(x.body + 4) === trackId);
  const trexDuration = trex ? v.getUint32(trex.body + 12) : 0;

  let fragmentEnd = 0;
  let running = 0;
  if (timescale > 0) {
    for (const moof of top.filter((x) => x.type === "moof")) {
      for (const traf of boxes(b, moof.body, moof.end).filter((x) => x.type === "traf")) {
        const tfhd = child(b, traf, "tfhd");
        if (!tfhd || v.getUint32(tfhd.body + 4) !== trackId) continue;
        const tfhdFlags = v.getUint32(tfhd.body) & 0xffffff;
        let at = tfhd.body + 8;
        if (tfhdFlags & 0x01) at += 8; // base data offset
        if (tfhdFlags & 0x02) at += 4; // sample description index
        const defaultDuration = tfhdFlags & 0x08 ? v.getUint32(at) : trexDuration;
        const tfdt = child(b, traf, "tfdt");
        let start = running;
        if (tfdt) start = b[tfdt.body] === 1 ? Number(v.getBigUint64(tfdt.body + 4)) : v.getUint32(tfdt.body + 4);
        let total = 0;
        for (const trun of boxes(b, traf.body, traf.end).filter((x) => x.type === "trun")) {
          const flags = v.getUint32(trun.body) & 0xffffff;
          const count = v.getUint32(trun.body + 4);
          let p = trun.body + 8;
          if (flags & 0x01) p += 4; // data offset
          if (flags & 0x04) p += 4; // first sample flags
          const per = [0x100, 0x200, 0x400, 0x800].filter((f) => flags & f).length * 4;
          // Without per-sample durations, multiply: the count comes from the file and could be billions.
          if (!(flags & 0x100)) total += count * defaultDuration;
          else for (let i = 0; i < count && p + 4 <= trun.end; i++, p += per) total += v.getUint32(p);
        }
        running = start + total;
        fragmentEnd = Math.max(fragmentEnd, running);
      }
    }
  }
  // Decoders come out up to a few tens of milliseconds longer; 60 ms keeps the estimate from coming in short.
  const fragmentMs = timescale > 0 && fragmentEnd > 0 ? (fragmentEnd / timescale) * 1000 + 60 : 0;
  const best = Math.max(headerMs, fragmentMs);
  return best > 0 ? best : null;
}

/** A phone voice note is sound only. MP4, MOV and WebM files can also carry pictures, which Tiffin never passes on. */
export function hasVideo(b: Uint8Array): boolean {
  const format = sniff(b);
  try {
    if (format === "mp4") return mp4Handlers(b).some((h) => h === "vide" || h === "pict");
    if (format === "webm") return webmHasVideo(b);
  } catch {
    // A file too damaged to walk is judged by the duration readers, which refuse it if they must.
  }
  return false;
}

function mp4Handlers(b: Uint8Array): string[] {
  const moov = boxes(b, 0, b.length).find((x) => x.type === "moov");
  if (!moov) return [];
  return boxes(b, moov.body, moov.end)
    .filter((x) => x.type === "trak")
    .map((t) => child(b, child(b, t, "mdia"), "hdlr"))
    .map((h) => (h && h.body + 12 <= h.end ? String.fromCharCode(...b.subarray(h.body + 8, h.body + 12)) : ""));
}

/** Tracks, then each TrackEntry's TrackType: 1 is video. Tracks come before the first Cluster. */
function webmHasVideo(b: Uint8Array): boolean {
  const INSIDE = new Set([0x18538067, 0x1654ae6b, 0xae]); // Segment, Tracks, TrackEntry
  for (let off = 0; off < b.length; ) {
    const id = readId(b, off);
    if (!id || id.value === 0x1f43b675) return false; // Cluster: the media has begun
    const size = readSize(b, off + id.length);
    if (!size) return false;
    const body = off + id.length + size.length;
    if (INSIDE.has(id.value)) {
      off = body;
      continue;
    }
    if (id.value === 0x83 && readUint(b, body, size.value) === 1) return true;
    if (id.value === 0x86 && String.fromCharCode(...b.subarray(body, Math.min(body + 2, b.length))) === "V_") return true;
    if (size.unknown) return false;
    off = body + size.value;
  }
  return false;
}

/**
 * A copy of an MP4 or M4A with its tags (user data and metadata boxes, where phones keep names, places and dates)
 * blanked in place: each becomes a "free" box of the same size full of zeros, which players skip, so no offset moves.
 * Other formats come back as they are.
 */
export function withoutTags(b: Uint8Array): Uint8Array {
  if (sniff(b) !== "mp4") return b;
  const out = new Uint8Array(b);
  const blank = (box: Box) => {
    out.set([0x66, 0x72, 0x65, 0x65], box.start + 4); // "free"
    out.fill(0, box.body, box.end);
  };
  const walk = (start: number, end: number, depth: number) => {
    for (const box of boxes(b, start, end)) {
      if (box.type === "udta" || box.type === "meta") blank(box);
      else if (depth < 2 && (box.type === "moov" || box.type === "trak")) walk(box.body, box.end, depth + 1);
    }
  };
  try {
    walk(0, b.length, 0);
  } catch {
    return b;
  }
  return out;
}

const MP3_KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MP3_KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const MP3_RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Adds up every frame, so a variable-rate file is measured as exactly as a constant one. Layer III only. */
function mp3(b: Uint8Array): number | null {
  let off = 0;
  if (String.fromCharCode(...b.subarray(0, 3)) === "ID3") {
    off = 10 + (((b[6]! & 0x7f) << 21) | ((b[7]! & 0x7f) << 14) | ((b[8]! & 0x7f) << 7) | (b[9]! & 0x7f));
  }
  if (!mp3Frame(b, off)) return null;
  let ms = 0;
  while (off + 4 <= b.length) {
    const frame = mp3Frame(b, off);
    if (!frame) {
      off++; // Tags or damage between frames: look for the next one.
      continue;
    }
    ms += frame.ms;
    off += frame.bytes;
  }
  return ms > 0 ? ms : null;
}

function mp3Frame(b: Uint8Array, off: number): { bytes: number; ms: number } | null {
  if (b[off] !== 0xff || ((b[off + 1] ?? 0) & 0xe0) !== 0xe0) return null;
  const version = (b[off + 1]! >> 3) & 3; // 3 is MPEG-1, 2 is MPEG-2, 0 is MPEG-2.5
  if (((b[off + 1]! >> 1) & 3) !== 1) return null;
  const rate = MP3_RATES[version]?.[((b[off + 2] ?? 0) >> 2) & 3];
  const kbps = (version === 3 ? MP3_KBPS_V1 : MP3_KBPS_V2)[(b[off + 2] ?? 0) >> 4];
  if (!rate || !kbps) return null;
  const samples = version === 3 ? 1152 : 576;
  const padding = (b[off + 2]! >> 1) & 1;
  return { bytes: Math.floor((samples / 8) * kbps * 1000 / rate) + padding, ms: (samples / rate) * 1000 };
}

/**
 * WebM from MediaRecorder often has no duration and clusters of unknown size, so this walks the
 * elements and takes the latest block time it finds.
 */
function webm(b: Uint8Array): number | null {
  const MASTER = new Set([0x18538067, 0x1f43b675, 0xa0, 0x1549a966]); // Segment, Cluster, BlockGroup, Info
  let scale = 1_000_000; // nanoseconds per tick
  let declared: number | null = null;
  let cluster = 0;
  let latest = -1;
  let off = 0;
  while (off < b.length) {
    const id = readId(b, off);
    if (!id) break;
    const size = readSize(b, off + id.length);
    if (!size) break;
    const body = off + id.length + size.length;
    if (MASTER.has(id.value)) {
      off = body; // step inside, whatever the size says
      continue;
    }
    const end = size.unknown ? b.length : body + size.value;
    if (end > b.length && id.value !== 0xa3 && id.value !== 0xa1) break;
    if (id.value === 0x2ad7b1) scale = readUint(b, body, size.value);
    else if (id.value === 0x4489) declared = readFloat(b, body, size.value);
    else if (id.value === 0xe7) cluster = readUint(b, body, size.value);
    else if (id.value === 0xa3 || id.value === 0xa1) {
      const track = readSize(b, body);
      if (track && body + track.length + 2 <= b.length) {
        const rel = view(b).getInt16(body + track.length);
        latest = Math.max(latest, cluster + rel);
      }
    }
    off = end;
  }
  // The last block lasts one or a few Opus frames; 60 ms keeps the estimate from coming in short.
  if (latest >= 0) return (latest * scale) / 1e6 + 60;
  if (declared !== null) return (declared * scale) / 1e6;
  return null;
}

function readId(b: Uint8Array, off: number): { value: number; length: number } | null {
  const first = b[off];
  if (first === undefined || first === 0) return null;
  const length = Math.clz32(first) - 23;
  if (length > 4 || off + length > b.length) return null;
  let value = 0;
  for (let i = 0; i < length; i++) value = value * 256 + b[off + i]!;
  return { value, length };
}

function readSize(b: Uint8Array, off: number): { value: number; length: number; unknown: boolean } | null {
  const first = b[off];
  if (first === undefined || first === 0) return null;
  const length = Math.clz32(first) - 23;
  if (length > 8 || off + length > b.length) return null;
  let value = first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    value = value * 256 + b[off + i]!;
    if (b[off + i] !== 0xff) allOnes = false;
  }
  return { value, length, unknown: allOnes };
}

function readUint(b: Uint8Array, off: number, len: number): number {
  let value = 0;
  for (let i = 0; i < len; i++) value = value * 256 + (b[off + i] ?? 0);
  return value;
}

function readFloat(b: Uint8Array, off: number, len: number): number {
  const v = view(b);
  return len === 4 ? v.getFloat32(off) : v.getFloat64(off);
}
