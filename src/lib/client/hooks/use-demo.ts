"use client";

import { useCallback, useEffect, useReducer, useState } from "react";
import type { Answer, Demo, Segment } from "../../contracts";
import { getStatus } from "../api";
import { seekTimeFor } from "../captions";
import { demoReducer, initialDemo, nextRevealMs, STEP_ORDER } from "../demo-flow";
import { useAudio } from "../use-audio";

/**
 * The judge demo with no markup: one audio element, the step machine, and whether live practice is available.
 * The demo never needs the microphone or the API: `hearAnswer` always reaches her recorded answer.
 */
export function useDemo(demo: Demo) {
  const [state, dispatch] = useReducer(demoReducer, initialDemo);
  const audio = useAudio();
  const [live, setLive] = useState(false);
  const question = demo.story.questions.find((q) => q.id === state.questionId) ?? null;
  const answer = question?.answer ?? null;

  useEffect(() => {
    let cancelled = false;
    getStatus().then(
      (s) => !cancelled && setLive(s.live),
      () => !cancelled && setLive(false),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const playOpening = useCallback(
    (fromMs = 0) => void audio.play(demo.opening.audioUrl, { fromMs, onEnd: () => dispatch({ type: "opening_done" }) }),
    [audio, demo.opening.audioUrl],
  );

  const playAnswer = useCallback(
    (clip: Answer, fromMs = 0) => void audio.play(clip.audioUrl, { fromMs, onEnd: () => dispatch({ type: "answer_done" }) }),
    [audio],
  );

  const hearAnswer = useCallback(() => {
    if (!answer) return;
    dispatch({ type: "hear_answer" });
    playAnswer(answer);
  }, [answer, playAnswer]);

  // The next question appears while her answer is still finishing, so the last thing heard is her voice.
  useEffect(() => {
    if (state.step !== "answer" || state.nextShown || !answer || audio.src !== answer.audioUrl) return;
    const total = audio.durationMs ?? answer.durationMs;
    if (audio.timeMs >= nextRevealMs(total)) dispatch({ type: "answer_tail" });
  }, [state.step, state.nextShown, answer, audio.src, audio.timeMs, audio.durationMs]);

  const other = demo.story.questions.find((q) => q.id !== state.questionId && !state.heard.includes(q.id)) ?? null;

  return {
    /** step: closed | opening | choose | say | answer | end. nextShown: the last tier is open. */
    state,
    /** status, timeMs, src, resume(), stop() of the one shared audio element. */
    audio,
    /** Whether saying it aloud can be checked right now. */
    live,
    question,
    answer,
    /** The question not yet heard, for "ask the other one" at the end. */
    other,
    /** How many of the five tiers are open. */
    reachedCount: Math.max(0, STEP_ORDER.indexOf(state.step === "end" ? "answer" : state.step)) + (state.nextShown ? 1 : 0),
    /** Where a clip is up to, or null when another clip is playing. Feed this to the captions. */
    clipTime: (clip: Answer) => (audio.src === clip.audioUrl ? audio.timeMs : null),
    open: () => {
      dispatch({ type: "open" });
      playOpening();
    },
    skipOpening: () => {
      audio.stop();
      dispatch({ type: "opening_done" });
    },
    seekOpening: (s: Segment) => playOpening(seekTimeFor(s)),
    choose: (questionId: string) => {
      audio.stop();
      dispatch({ type: "choose", questionId });
    },
    playSlow: () => question?.slowAudioUrl && void audio.play(question.slowAudioUrl),
    hearAnswer,
    seekAnswer: (s: Segment) => answer && playAnswer(answer, seekTimeFor(s)),
    tryOther: () => other && dispatch({ type: "try_other", questionId: other.id }),
  };
}
