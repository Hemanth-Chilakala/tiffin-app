"use client";

import { useEffect, useRef, useState } from "react";
import { LetterResponse } from "../../contracts";
import { readLetter } from "../api";
import { LetterReader, type LetterStage } from "../letter-reader";
import { preparePhoto } from "../photo";
import type { Elder } from "../saved-elder";

async function fetchSample(url: string, signal: AbortSignal): Promise<Blob> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("sample missing");
  return res.blob();
}

const savedSample = async () => LetterResponse.parse((await import("../../../content/letter-sample.json")).default);

/**
 * /letter without markup: pick a photo or the sample, see "getting the page" from the tap, then the reading.
 * The newest choice wins, double taps are ignored, and old photo URLs are released.
 */
export function useLetter() {
  const [stage, setStage] = useState<LetterStage>({ at: "choose", problem: null });
  const reader = useRef<LetterReader | null>(null);
  if (!reader.current) {
    reader.current = new LetterReader(
      { fetchSample, prepare: preparePhoto, read: readLetter, savedSample, createUrl: (b) => URL.createObjectURL(b), revokeUrl: (u) => URL.revokeObjectURL(u) },
      setStage,
    );
  }

  useEffect(() => {
    const r = reader.current!;
    return () => r.dispose();
  }, []);

  return {
    stage,
    /** True from the tap until the reading is on screen or has failed. */
    busy: stage.at === "getting" || stage.at === "reading",
    readPhoto: (file: Blob, who: Elder) => void reader.current!.readPhoto(file, who),
    readSample: (url: string, who: Elder) => void reader.current!.readSample(url, who),
    /** "Read another page": back to choosing, and the old photo is released. */
    again: () => reader.current!.again(),
  };
}
