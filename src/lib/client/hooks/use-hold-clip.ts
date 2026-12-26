"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ClipRecorder, MicError, openMic, SILENCE_PEAK, stopStream } from "../capture";

export type HoldClipPhase = "idle" | "asking" | "recording";
export type HoldClipProblem = "denied" | "no_mic" | "silent" | "mic_allowed";

/**
 * Hold to record one short clip, let go to get it. It stops itself at the limit, and silence never leaves the page.
 * Nothing is recorded once the page has moved on.
 */
export function useHoldClip({ limitMs, onClip, onProblem }: { limitMs: number; onClip: (clip: Blob) => void; onProblem: (p: HoldClipProblem) => void }) {
  const [phase, setPhase] = useState<HoldClipPhase>("idle");
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<ClipRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const holding = useRef(false);
  const opening = useRef(false);
  const alive = useRef(true);
  const handlers = useRef({ onClip, onProblem });
  handlers.current = { onClip, onProblem };

  const close = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    recorder.current?.dispose();
    recorder.current = null;
    stopStream(stream.current);
    stream.current = null;
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      holding.current = false;
      close();
    };
  }, [close]);

  const stop = useCallback(async () => {
    const rec = recorder.current;
    if (!rec) return;
    recorder.current = null;
    const { blob, durationMs } = await rec.stop();
    const peak = rec.peak();
    rec.dispose();
    if (!alive.current) return;
    close();
    setPhase("idle");
    if (durationMs < 500 || (peak !== null && peak < SILENCE_PEAK)) handlers.current.onProblem("silent");
    else handlers.current.onClip(blob);
  }, [close]);

  const press = useCallback(async () => {
    holding.current = true;
    if (opening.current || recorder.current) return;
    opening.current = true;
    setPhase("asking");
    try {
      const s = await openMic("default");
      if (!alive.current) return stopStream(s);
      stream.current = s;
      if (!holding.current) {
        // Let go while the browser was asking: the microphone is allowed now, but nothing was said into it.
        close();
        setPhase("idle");
        return handlers.current.onProblem("mic_allowed");
      }
      const rec = new ClipRecorder(s);
      recorder.current = rec;
      rec.start();
      setPhase("recording");
      timer.current = window.setTimeout(() => void stop(), limitMs);
    } catch (error) {
      if (!alive.current) return;
      close();
      setPhase("idle");
      handlers.current.onProblem(error instanceof MicError && error.kind === "denied" ? "denied" : "no_mic");
    } finally {
      opening.current = false;
    }
  }, [close, limitMs, stop]);

  return {
    phase,
    press: () => void press(),
    release: () => {
      holding.current = false;
      if (recorder.current) void stop();
    },
    /** Loudness 0 to 1 while recording; call it inside a frame. */
    level: () => recorder.current?.level() ?? 0,
  };
}
