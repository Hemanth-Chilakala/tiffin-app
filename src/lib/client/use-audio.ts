"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type AudioStatus = "idle" | "loading" | "playing" | "paused" | "ended" | "blocked" | "error";

/**
 * One audio element for a whole page. Reusing it matters on phones: once a tap has let it play,
 * later clips on the same element can start without another tap.
 */
export function useAudio() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const endRef = useRef<(() => void) | null>(null);
  const [status, setStatus] = useState<AudioStatus>("idle");
  const [timeMs, setTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [src, setSrc] = useState<string | null>(null);

  const element = useCallback(() => {
    if (!audioRef.current) {
      const a = new Audio();
      a.preload = "auto";
      a.addEventListener("ended", () => {
        setStatus("ended");
        setTimeMs(a.duration * 1000 || 0);
        endRef.current?.();
      });
      a.addEventListener("error", () => setStatus("error"));
      a.addEventListener("loadedmetadata", () => setDurationMs(Number.isFinite(a.duration) ? a.duration * 1000 : null));
      audioRef.current = a;
    }
    return audioRef.current;
  }, []);

  // Captions follow the audio clock every frame while playing; timeupdate alone is too coarse.
  useEffect(() => {
    if (status !== "playing") return;
    let frame = 0;
    const tick = () => {
      const a = audioRef.current;
      if (a) setTimeMs(a.currentTime * 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [status]);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      endRef.current = null;
    },
    [],
  );

  const resume = useCallback(async () => {
    const a = element();
    try {
      await a.play();
      setStatus("playing");
    } catch (error) {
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
      a.currentTime = (opts.fromMs ?? 0) / 1000;
      setTimeMs(opts.fromMs ?? 0);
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

  return { play, pause, resume, stop, status, timeMs, durationMs, src };
}
