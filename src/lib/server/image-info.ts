/**
 * Recognises a photo of one page by its own bytes, not by what the browser claims: JPEG or PNG, a single image,
 * with sensible dimensions. Returns a plain sentence for the person when it is refused.
 */
export interface ImageInfo {
  format: "jpeg" | "png";
  mime: "image/jpeg" | "image/png";
  width: number;
  height: number;
}

export const IMAGE_MAX_BYTES = 6 * 1024 * 1024;
/** Smaller than this, handwriting cannot be read; larger is not a phone photo. */
const MIN_SIDE = 300;
const MAX_SIDE = 12_000;
const MAX_PIXELS = 50_000_000;
/** Taller or wider than this is a strip, a screenshot of a chat or several pages stitched together. */
const MAX_ASPECT = 3;

export type ImageCheck = { ok: true; info: ImageInfo } | { ok: false; reason: string };

export function inspectImage(bytes: Uint8Array): ImageCheck {
  if (bytes.byteLength === 0) return refuse("The photo is empty.");
  if (bytes.byteLength > IMAGE_MAX_BYTES) return refuse("That photo is too large. Please use one under 6 MB.");
  const size = isPng(bytes) ? pngSize(bytes) : isJpeg(bytes) ? jpegSize(bytes) : "unknown";
  if (size === "unknown") return refuse("Please send a JPEG or PNG photo of the page.");
  if (size === "animated") return refuse("Please send a still photo of one page.");
  if (!size) return refuse("That photo seems to be damaged. Please take it again.");
  const { width, height } = size;
  if (Math.min(width, height) < MIN_SIDE) return refuse("That photo is too small to read. Please take it closer, in good light.");
  if (Math.max(width, height) > MAX_SIDE || width * height > MAX_PIXELS) return refuse("That photo is too large. Please use a smaller one.");
  if (Math.max(width, height) / Math.min(width, height) > MAX_ASPECT) return refuse("Please send a photo of a single page.");
  const format = isPng(bytes) ? "png" : "jpeg";
  return { ok: true, info: { format, mime: format === "png" ? "image/png" : "image/jpeg", width, height } };
}

function refuse(reason: string): ImageCheck {
  return { ok: false, reason };
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(b: Uint8Array): boolean {
  return b.length >= 8 && PNG_SIGNATURE.every((v, i) => b[i] === v);
}

function isJpeg(b: Uint8Array): boolean {
  return b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

const ascii = (b: Uint8Array, at: number) => String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);

/**
 * IHDR must come first; an animation control chunk before the image data makes it an animated PNG. Every chunk must
 * fit in the file, the image data must not be empty, and IEND must be there: a cut-off upload is not a photo.
 */
function pngSize(b: Uint8Array): { width: number; height: number } | "animated" | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 33 || ascii(b, 12) !== "IHDR") return null;
  const width = v.getUint32(16);
  const height = v.getUint32(20);
  let sawData = false;
  for (let off = 8; off + 12 <= b.length; ) {
    const length = v.getUint32(off);
    const type = ascii(b, off + 4);
    if (off + 12 + length > b.length) return null;
    if (type === "acTL" && !sawData) return "animated";
    if (type === "IDAT" && length > 0) sawData = true;
    if (type === "IEND") return sawData && width > 0 && height > 0 ? { width, height } : null;
    off += 12 + length;
  }
  return null;
}

/**
 * Walks the markers to the frame header. A progressive or baseline frame is fine; one with no scan data, or cut off
 * before its end-of-image marker, is not a photo. Inside the scan a 0xFF byte is never followed by 0xD9, so that pair
 * after the scan header is the real end (phones may add more after it).
 */
function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let size: { width: number; height: number } | null = null;
  for (let off = 2; off + 4 <= b.length; ) {
    if (b[off] !== 0xff) return null;
    const marker = b[off + 1]!;
    if (marker === 0xff) {
      off++; // padding
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      off += 2;
      continue;
    }
    const length = v.getUint16(off + 2);
    if (length < 2) return null;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (off + 9 > b.length) return null;
      size = { height: v.getUint16(off + 5), width: v.getUint16(off + 7) };
    }
    // The scan follows; the frame header has been read by then.
    if (marker === 0xda) {
      const scan = off + 2 + length;
      if (!size || size.width <= 0 || size.height <= 0 || scan >= b.length) return null;
      return hasEnd(b, scan) ? size : null;
    }
    off += 2 + length;
  }
  return null;
}

function hasEnd(b: Uint8Array, from: number): boolean {
  for (let i = from + 1; i + 1 < b.length; i++) if (b[i] === 0xff && b[i + 1] === 0xd9) return true;
  return false;
}
