"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { Phrase } from "../../contracts";
import { describeFailure, practice } from "../api";
import { ClipRecorder, MicError, openMic, SILENCE_PEAK, stopStream } from "../capture";
import { PRACTICE_LIMIT_MS, practiceReducer } from "../practice-machine";

export type PracticeTarget = { demoQuestionId: string } | { target: Phrase };

/**
 * Saying a question aloud and hearing whether the words came through.
 * Tap to start, tap to stop; it stops itself at 15 s. Silent clips are not sent.
 * `onMatch` runs 1.4 s after a match, so the verdict can be read first.
 */
export function usePractice(target: PracticeTarget, onMatch?: () => void) {
  const [state, dispatch] = useReducer(practiceReducer, { phase: "idle" });
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<ClipRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const targetRef = useRef(target);
  targetRef.current = target;

  const cleanup = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    recRef.current?.dispose();
    recRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
  }, []);
  useEffect(() => cleanup, [cleanup]);

  useEffect(() => {
    if (state.phase !== "result" || state.verdict !== "match" || !onMatch) return;
    const t = window.setTimeout(onMatch, 1400);
    return () => window.clearTimeout(t);
  }, [state, onMatch]);

  const stop = useCallback(async () => {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    dispatch({ type: "stop" });
    const { blob, durationMs } = await rec.stop();
    const peak = rec.peak();
    cleanup();
    if (durationMs < 500 || (peak !== null && peak < SILENCE_PEAK)) {
      dispatch({ type: "checked", response: { heardTe: "", verdict: "not_heard" } });
      return;
    }
    try {
      const response = await practice({ audio: blob, ...targetRef.current });
      dispatch({ type: "checked", response });
    } catch (error) {
      const f = describeFailure(error);
      dispatch({ type: "failed", message: f.message, unavailable: f.unavailable });
    }
  }, [cleanup]);

  const start = useCallback(async () => {
    dispatch({ type: "start" });
    try {
      const stream = await openMic("default");
      streamRef.current = stream;
      const rec = new ClipRecorder(stream);
      recRef.current = rec;
      rec.start();
      dispatch({ type: "mic_ready" });
      timerRef.current = window.setTimeout(() => void stop(), PRACTICE_LIMIT_MS);
    } catch (error) {
      const denied = error instanceof MicError && error.kind === "denied";
      dispatch({ type: "mic_problem", problem: denied ? "denied" : "no_mic", message: error instanceof Error ? error.message : "" });
      cleanup();
    }
  }, [cleanup, stop]);

  const recording = state.phase === "recording";
  return {
    /** idle | asking | recording | checking | result (verdict) | problem */
    state,
    recording,
    busy: state.phase === "asking" || state.phase === "checking",
    toggle: () => void (recording ? stop() : start()),
  };
}
