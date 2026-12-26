const LONGEST = 2000;

/** A decoded picture, drawn upright, and how to let it go. */
export type Decoded = { source: CanvasImageSource; width: number; height: number; close: () => void };
export type Decoder = (file: Blob) => Promise<Decoded>;

export class PhotoError extends Error {
  constructor(readonly heic: boolean) {
    super("That picture could not be opened.");
  }
}

/** Plain words for a photo that could not be opened. */
export function photoProblem(error: PhotoError): string {
  return error.heic
    ? "This browser cannot open that photo, which the phone saved as HEIC. Take a screenshot of it and choose that instead."
    : "That picture could not be opened. Try a photo in JPEG or PNG.";
}

const fromBitmap: Decoder = async (file) => {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
};

/**
 * Through an <img>: Safari opens HEIC photos this way when createImageBitmap refuses them. Modern browsers turn an
 * image upright by itself, and draw it that way.
 */
const fromImage: Decoder = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) {
        URL.revokeObjectURL(url);
        return reject(new Error("empty picture"));
      }
      resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("not a picture this browser can open"));
    };
    img.src = url;
  });

const isHeic = (file: Blob) => /hei[cf]/i.test(file.type) || (file instanceof File && /\.hei[cf]$/i.test(file.name));

/** Tries each way of opening the picture in turn. Throws a PhotoError when none works. */
export async function decodePhoto(file: Blob, decoders: Decoder[] = [fromBitmap, fromImage]): Promise<Decoded> {
  for (const decode of decoders) {
    try {
      return await decode(file);
    } catch {
      // Try the next way.
    }
  }
  throw new PhotoError(isHeic(file));
}

/**
 * Makes a photo small and upright before it leaves the phone. Redrawing it also drops everything a phone
 * tucks inside a picture, such as where it was taken.
 */
export async function preparePhoto(file: Blob): Promise<Blob> {
  const picture = await decodePhoto(file);
  try {
    const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new PhotoError(false);
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture.source, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new PhotoError(false))), "image/jpeg", 0.92));
  } finally {
    picture.close();
  }
}

export type Piece = { text: string; unsure: boolean };

/** Splits a line around the words that were hard to read, so the page can mark them. */
export function markUnsure(roman: string, unsure: readonly string[]): Piece[] {
  let pieces: Piece[] = [{ text: roman, unsure: false }];
  for (const word of [...unsure].sort((a, b) => b.length - a.length)) {
    if (!word) continue;
    pieces = pieces.flatMap((p) => {
      if (p.unsure) return [p];
      const parts: Piece[] = [];
      let rest = p.text;
      for (let at = findWord(rest, word); at >= 0; at = findWord(rest, word)) {
        if (at > 0) parts.push({ text: rest.slice(0, at), unsure: false });
        parts.push({ text: rest.slice(at, at + word.length), unsure: true });
        rest = rest.slice(at + word.length);
      }
      if (rest) parts.push({ text: rest, unsure: false });
      return parts;
    });
  }
  return pieces;
}

/** Whole words only: "uppu" must not light up inside "pappuppu". */
function findWord(text: string, word: string): number {
  const letter = /[A-Za-z0-9]/;
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    if (!letter.test(text[at - 1] ?? "") && !letter.test(text[at + word.length] ?? "")) return at;
  }
  return -1;
}
