const LONGEST = 2000;

/**
 * Makes a photo small and upright before it leaves the phone. Redrawing it also drops everything a phone
 * tucks inside a picture, such as where it was taken.
 */
export async function preparePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), "image/jpeg", 0.92));
  } finally {
    bitmap.close();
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
