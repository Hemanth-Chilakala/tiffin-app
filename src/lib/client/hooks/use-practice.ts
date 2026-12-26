"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { Phrase } from "../../contracts";
import { describeFailure, practice } from "../api";
import { MicError, openMic, SILENCE_PEAK, startClip, stopStream, type ClipRecorder } from "../capture";
import { PRACTICE_LIMIT_MS, practiceReducer } from "../practice-machine";
import { silenceAll, Turns } from "../turns";

export type PracticeTarget = { demoQuestionId: string } | { target: Phrase };

/**
 * Saying a question aloud and hearing whether the words came through.
 * Hold to speak, let go to check; it stops itself at 15 s. Silent clips are not sent.
 * Letting go before the microphone is ready records nothing.
 * `onMatch` runs 1.4 s after a match, so the verdict can be read first.
 * Starting to record silences every player on the page. A hidden page or leaving drops a recording in progress.
 */
export function usePractice(target: PracticeTarget, onMatch?: () => void) {
  const [state, dispatch] = useReducer(practiceReducer, { phase: "idle" });
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<ClipRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const holdingRef = useRef(false);
  const busyRef = useRef(false);
  /** False once the page has moved on: nothing may be recorded or sent after that. */
  const aliveRef = useRef(true);
  const targetRef = useRef(target);
  targetRef.current = target;
  /** Grows when a recording is dropped, so its permission or clip, arriving late, goes nowhere. */
  const session = useRef(new Turns());

  const cleanup = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    recRef.current?.dispose();
    recRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
  }, []);
  const cancel = useCallback(() => {
    if (!recRef.current && !busyRef.current) return;
    session.current.cancel();
    holdingRef.current = false;
    busyRef.current = false;
    cleanup();
    dispatch({ type: "cancel" });
  }, [cleanup]);

  useEffect(() => {
    aliveRef.current = true;
    const all = session.current;
    const onHide = () => document.visibilityState === "hidden" && cancel();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      aliveRef.current = false;
      holdingRef.current = false;
      all.cancel();
      cleanup();
    };
  }, [cancel, cleanup]);

  useEffect(() => {
    if (state.phase !== "result" || state.verdict !== "match" || !onMatch) return;
    const t = window.setTimeout(onMatch, 1400);
    return () => window.clearTimeout(t);
  }, [state, onMatch]);

  const stop = useCallback(async () => {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    const mine = session.current.current;
    dispatch({ type: "stop" });
    const { blob, durationMs } = await rec.stop();
    const peak = rec.peak();
    rec.dispose();
    if (!aliveRef.current || !session.current.isCurrent(mine)) return;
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

  const press = useCallback(async () => {
    holdingRef.current = true;
    if (busyRef.current || recRef.current) return;
    busyRef.current = true;
    const mine = session.current.current;
    dispatch({ type: "start" });
    try {
      const stream = await openMic("default");
      if (!aliveRef.current || !session.current.isCurrent(mine)) return stopStream(stream);
      streamRef.current = stream;
      if (!holdingRef.current) {
        // Let go while the browser was asking for the microphone.
        cleanup();
        dispatch({ type: "cancel" });
        return;
      }
      silenceAll();
      recRef.current = startClip(stream);
      dispatch({ type: "mic_ready" });
      timerRef.current = window.setTimeout(() => void stop(), PRACTICE_LIMIT_MS);
    } catch (error) {
      if (!session.current.isCurrent(mine)) return;
      const denied = error instanceof MicError && error.kind === "denied";
      dispatch({ type: "mic_problem", problem: denied ? "denied" : "no_mic", message: error instanceof Error ? error.message : "" });
      cleanup();
    } finally {
      if (session.current.isCurrent(mine)) busyRef.current = false;
    }
  }, [cleanup, stop]);

  const release = useCallback(() => {
    holdingRef.current = false;
    if (recRef.current) void stop();
  }, [stop]);

  return {
    /** idle | asking | recording | checking | result (verdict) | problem */
    state,
    recording: state.phase === "recording",
    busy: state.phase === "asking" || state.phase === "checking",
    press: () => void press(),
    release,
    cancel,
    /** Loudness 0 to 1 while recording; call it inside a frame. */
    level: () => recRef.current?.level() ?? 0,
  };
}
