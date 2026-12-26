"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { onSilence, Turns } from "./turns";

export type AudioStatus = "idle" | "loading" | "playing" | "paused" | "ended" | "blocked" | "error";

/**
 * One audio element for a whole page. Reusing it matters on phones: once a tap has let it play,
 * later clips on the same element can start without another tap.
 * React state changes only when the status or clip changes; read the clock with `currentMs()` inside a frame.
 * The element is never connected to Web Audio, which can silence playback on some iPhones.
 *
 * Playback has turns: `claim()` before fetching a sound, pass the turn to `play`, and a sound that arrives after
 * `stop()`, another `play`, a recording starting anywhere on the page (`silenceAll`) or the page closing stays silent.
 */
export function useAudio() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const endRef = useRef<(() => void) | null>(null);
  const [status, setStatus] = useState<AudioStatus>("idle");
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const turns = useRef(new Turns());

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
      a.addEventListener("waiting", () => setStatus((s) => (s === "playing" ? "loading" : s)));
      a.addEventListener("playing", () => setStatus((s) => (s === "loading" ? "playing" : s)));
      a.addEventListener("loadedmetadata", () => setDurationMs(Number.isFinite(a.duration) ? a.duration * 1000 : null));
      audioRef.current = a;
    }
    return audioRef.current;
  }, []);

  const stop = useCallback(() => {
    turns.current.cancel();
    endRef.current = null;
    audioRef.current?.pause();
    setStatus("idle");
  }, []);

  useEffect(() => {
    const unsubscribe = onSilence(stop);
    const all = turns.current;
    return () => {
      unsubscribe();
      all.cancel();
      endRef.current = null;
      audioRef.current?.pause();
    };
  }, [stop]);

  // A stalled media download may never reject play() or fire an error. Let the screen use its text fallback.
  useEffect(() => {
    if (status !== "loading") return;
    const timer = window.setTimeout(() => {
      stop();
      setStatus("error");
    }, 20_000);
    return () => window.clearTimeout(timer);
  }, [src, status, stop]);

  const resume = useCallback(async () => {
    const a = element();
    const mine = turns.current.current;
    setStatus("loading");
    try {
      await a.play();
      // Another clip may already be playing on the same element.
      if (!turns.current.isCurrent(mine) || a.paused) return;
      setStatus("playing");
    } catch (error) {
      if (!turns.current.isCurrent(mine)) return;
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus(error instanceof DOMException && error.name === "NotAllowedError" ? "blocked" : "error");
    }
  }, [element]);

  /** A turn for a sound that is still being fetched. Pass it to `play`; it plays only if nothing has happened since. */
  const claim = useCallback(() => turns.current.claim(), []);
  const isCurrent = useCallback((turn: number) => turns.current.isCurrent(turn), []);

  /**
   * Start a clip from `fromMs`. `onEnd` runs once when it finishes on its own.
   * With `turn`, it plays only if that turn is still current, and resolves false when it did not.
   */
  const play = useCallback(
    async (url: string, opts: { fromMs?: number; onEnd?: () => void; turn?: number } = {}): Promise<boolean> => {
      if (opts.turn !== undefined && !turns.current.isCurrent(opts.turn)) return false;
      if (opts.turn === undefined) turns.current.claim();
      const a = element();
      endRef.current = opts.onEnd ?? null;
      if (a.error || a.getAttribute("src") !== url) {
        a.src = url;
        setSrc(url);
        setDurationMs(null);
      }
      try {
        a.currentTime = (opts.fromMs ?? 0) / 1000;
      } catch {
        // Not seekable yet; it starts from the beginning.
      }
      await resume();
      return true;
    },
    [element, resume],
  );

  const pause = useCallback(() => {
    audioRef.current?.pause();
    setStatus((s) => (s === "playing" || s === "loading" ? "paused" : s));
  }, []);

  /** Where the current clip is, in ms. Cheap; call it every frame. */
  const currentMs = useCallback(() => (audioRef.current ? audioRef.current.currentTime * 1000 : 0), []);

  const problem = status === "error" ? "The voice did not play. Try again." : null;
  return { play, pause, resume, stop, claim, isCurrent, status, problem, durationMs, src, currentMs };
}

export type AudioPlayer = ReturnType<typeof useAudio>;
