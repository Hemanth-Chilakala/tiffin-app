"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { Answer, Demo } from "../../contracts";
import { getStatus } from "../api";
import { activeSegmentIndex } from "../captions";
import { demoReducer, initialDemo, nextQuestionFor, SCENE } from "../demo-flow";
import { envelopeAt, loadEnvelope, type Envelope } from "../envelope";
import { useFrame } from "../frame-loop";
import { useAudio } from "../use-audio";

/**
 * The judge demo with no markup. One audio element, the step machine, captions that follow the real audio clock,
 * and her loudness for the drawing. It never needs sound, the microphone or the API to reach the end:
 * if her voice cannot play, the captions run on a clock of their own and the way on stays visible.
 */
export function useDemo(demo: Demo) {
  const [state, dispatch] = useReducer(demoReducer, initialDemo);
  const audio = useAudio();
  const [live, setLive] = useState(false);
  const [line, setLine] = useState(0);
  const [slowWord, setSlowWord] = useState(-1);
  const envelopes = useRef<Record<string, Envelope | null>>({});
  /** Her loudness this frame, 0 to 1. */
  const levelRef = useRef(0);
  /** When her voice failed to play, captions run from this moment instead. */
  const fallbackFrom = useRef<number | null>(null);
  const finished = useRef(false);

  const question = demo.story.questions.find((q) => q.id === state.questionId) ?? null;
  const answer = question?.answer ?? null;
  const scene = SCENE[state.step];
  const clip: Answer | null = state.step === "opening" ? demo.opening : state.step === "answer" ? answer : null;

  useEffect(() => {
    let cancelled = false;
    getStatus().then(
      (s) => !cancelled && setLive(s.live),
      () => !cancelled && setLive(false),
    );
    for (const c of [demo.opening, ...demo.story.questions.map((q) => q.answer)]) {
      if (!c) continue;
      void loadEnvelope(c.audioUrl).then((env) => {
        envelopes.current[c.audioUrl] = env;
      });
    }
    return () => {
      cancelled = true;
    };
  }, [demo]);

  const finishClip = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    dispatch({ type: state.step === "opening" ? "opening_done" : "answer_done" });
  }, [state.step]);

  const finishRef = useRef(finishClip);
  finishRef.current = finishClip;

  const startClip = useCallback(
    (c: Answer, fromMs = 0) => {
      finished.current = false;
      fallbackFrom.current = null;
      setLine(Math.max(0, activeSegmentIndex(c.segments, fromMs)));
      void audio.play(c.audioUrl, { fromMs, onEnd: () => finishRef.current() });
    },
    [audio],
  );

  // If her voice errors, keep the words moving on their own clock so nobody is stuck.
  useEffect(() => {
    if (clip && audio.status === "error" && fallbackFrom.current === null) fallbackFrom.current = performance.now() - audio.currentMs();
  }, [audio, clip]);

  useFrame(() => {
    let ms: number | null = null;
    if (clip && audio.src === clip.audioUrl && audio.status === "playing") ms = audio.currentMs();
    else if (clip && fallbackFrom.current !== null) ms = performance.now() - fallbackFrom.current;
    levelRef.current = clip && ms !== null && audio.status === "playing" ? envelopeAt(envelopes.current[clip.audioUrl] ?? null, ms) : 0;
    if (clip && ms !== null) {
      const i = Math.max(0, activeSegmentIndex(clip.segments, ms));
      setLine((old) => (old === i ? old : i));
      if (fallbackFrom.current !== null && ms >= clip.durationMs) finishRef.current();
    }
    // The slow reading lights the words in turn, spread evenly over the clip.
    if (state.step === "say" && question?.slowAudioUrl && audio.src === question.slowAudioUrl && audio.status === "playing") {
      const total = audio.durationMs ?? 1;
      const words = question.roman.split(/\s+/).length;
      const w = Math.min(words - 1, Math.floor((audio.currentMs() / total) * words));
      setSlowWord((old) => (old === w ? old : w));
    } else setSlowWord((old) => (old === -1 ? old : -1));
  }, clip !== null || state.step === "say");

  const other = demo.story.questions.find((q) => q.id !== state.questionId && !state.heard.includes(q.id)) ?? null;

  return {
    /** step: closed | opening | choose | say | answer | end */
    state,
    /** The design's name for this screen: open | hear | pick | say | ans | next */
    scene,
    /** status and the controls of the one shared audio element. */
    audio,
    /** Whether saying it aloud can be checked right now. */
    live,
    question,
    answer,
    /** The clip playing on this screen and the caption line it is on. */
    clip,
    line: clip ? (clip.segments[line] ?? clip.segments[0] ?? null) : null,
    /** Her loudness this frame, for her mouth, brow and steam. */
    levelRef,
    /** Which word of the question is being read slowly, or -1. */
    slowWord,
    next: nextQuestionFor(demo, state.questionId),
    /** The question not yet heard, for "ask the other one" at the end. */
    other,
    /** Her voice could not start by itself (the browser wants a tap), or could not load. */
    voiceBlocked: clip !== null && audio.src === clip.audioUrl && (audio.status === "blocked" || audio.status === "paused"),
    voiceFailed: clip !== null && audio.status === "error",
    open: () => {
      dispatch({ type: "open" });
      startClip(demo.opening);
    },
    resumeVoice: () => void audio.resume(),
    skipOpening: () => {
      audio.stop();
      finished.current = true;
      dispatch({ type: "opening_done" });
    },
    /** Moves on when her voice failed: the words have been shown, nothing else is needed. */
    goOn: () => {
      audio.stop();
      finishRef.current();
    },
    choose: (questionId: string) => {
      audio.stop();
      dispatch({ type: "choose", questionId });
    },
    playSlow: () => {
      if (question?.slowAudioUrl) void audio.play(question.slowAudioUrl);
    },
    hearAnswer: () => {
      if (!answer) return;
      dispatch({ type: "hear_answer" });
      startClip(answer);
    },
    tryOther: () => other && dispatch({ type: "try_other", questionId: other.id }),
  };
}
