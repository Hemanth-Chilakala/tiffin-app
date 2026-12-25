"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type AudioStatus = "idle" | "loading" | "playing" | "paused" | "ended" | "blocked" | "error";

/**
 * One audio element for a whole page. Reusing it matters on phones: once a tap has let it play,
 * later clips on the same element can start without another tap.
 * React state changes only when the status or clip changes; read the clock with `currentMs()` inside a frame.
 * The element is never connected to Web Audio, which can silence playback on some iPhones.
 */
export function useAudio() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const endRef = useRef<(() => void) | null>(null);
  const [status, setStatus] = useState<AudioStatus>("idle");
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [src, setSrc] = useState<string | null>(null);

  const element = useCallback(() => {
    if (!audioRef.current) {
      const a = new Audio();
      a.preload = "auto";
      a.addEventListener("ended", () => {
        setStatus("ended");
        const done = endRef.current;
        endRef.current = null;
        done?.();
      });
      a.addEventListener("error", () => setStatus((s) => (s === "idle" ? s : "error")));
      a.addEventListener("loadedmetadata", () => setDurationMs(Number.isFinite(a.duration) ? a.duration * 1000 : null));
      audioRef.current = a;
    }
    return audioRef.current;
  }, []);

  useEffect(
    () => () => {
      endRef.current = null;
      audioRef.current?.pause();
    },
    [],
  );

  const resume = useCallback(async () => {
    const a = element();
    try {
      await a.play();
      setStatus("playing");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus(error instanceof DOMException && error.name === "NotAllowedError" ? "blocked" : "error");
    }
  }, [element]);

  /** Start a clip from `fromMs`. `onEnd` runs once when it finishes on its own. */
  const play = useCallback(
    async (url: string, opts: { fromMs?: number; onEnd?: () => void } = {}) => {
      const a = element();
      endRef.current = opts.onEnd ?? null;
      if (a.getAttribute("src") !== url) {
        a.src = url;
        setSrc(url);
        setDurationMs(null);
      }
      try {
        a.currentTime = (opts.fromMs ?? 0) / 1000;
      } catch {
        // Not seekable yet; it starts from the beginning.
      }
      setStatus("loading");
      await resume();
    },
    [element, resume],
  );

  const pause = useCallback(() => {
    audioRef.current?.pause();
    setStatus((s) => (s === "playing" || s === "loading" ? "paused" : s));
  }, []);

  const stop = useCallback(() => {
    endRef.current = null;
    audioRef.current?.pause();
    setStatus("idle");
  }, []);

  /** Where the current clip is, in ms. Cheap; call it every frame. */
  const currentMs = useCallback(() => (audioRef.current ? audioRef.current.currentTime * 1000 : 0), []);

  return { play, pause, resume, stop, status, durationMs, src, currentMs };
}

export type AudioPlayer = ReturnType<typeof useAudio>;
