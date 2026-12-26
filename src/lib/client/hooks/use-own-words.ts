"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SayResponse } from "../../contracts";
import { describeFailure, sayYourWay } from "../api";
import type { Elder } from "../saved-elder";
import { useHoldClip, type HoldClipProblem } from "./use-hold-clip";

export const OWN_WORDS_MAX = 200;
export type OwnPhrase = NonNullable<SayResponse["phrase"]>;

const PROBLEM: Record<HoldClipProblem, string> = {
  denied: "The microphone is blocked. You can type it instead.",
  no_mic: "The microphone did not start. You can type it instead.",
  silent: "Nothing came through. Hold the lid while you speak, or type it.",
  mic_allowed: "The microphone is ready. Hold the lid again and speak.",
};

const REFUSED = {
  not_heard: "Tiffin could not make that out. Try again, or type it.",
  not_sure: "The Telugu did not pass its checks, so Tiffin will not show it. Try shorter, plainer words.",
  unkind: "Tiffin will not put those words in Telugu.",
} as const;

/**
 * The grandchild's own words, typed or spoken in English, turned into Telugu they can say. `onPhrase` gets each one that passes.
 * `cancel()`, a hidden page and leaving all end everything together: the request, the time limit, a pending permission
 * and the recording. The draft stays.
 */
export function useOwnWords(elder: Elder | null, onPhrase: (p: OwnPhrase) => void) {
  const [text, setText] = useState("");
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Grows with every request and when the page moves on, so a late answer is dropped. */
  const turn = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const done = useRef(onPhrase);
  done.current = onPhrase;

  const send = useCallback(
    async (input: { text: string } | { audio: Blob }) => {
      if (!elder) return;
      const mine = ++turn.current;
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      setWorking(true);
      setProblem(null);
      try {
        const r = await sayYourWay(input, elder, controller.signal);
        if (turn.current !== mine) return;
        // What was heard goes into the box, so a slip can be corrected instead of said again.
        if (r.heardEn) setText(r.heardEn.slice(0, OWN_WORDS_MAX));
        if (r.phrase) done.current(r.phrase);
        else setProblem(REFUSED[r.reason ?? "not_sure"]);
      } catch (error) {
        if (turn.current === mine) setProblem(describeFailure(error).message);
      } finally {
        if (turn.current === mine) setWorking(false);
        if (abort.current === controller) abort.current = null;
      }
    },
    [elder],
  );

  const hold = useHoldClip({ limitMs: 14_000, onClip: (audio) => void send({ audio }), onProblem: (p) => setProblem(PROBLEM[p]) });
  const holdCancel = hold.cancel;

  /** Stops waiting for an answer and stops any recording; nothing already said is sent. */
  const cancel = useCallback(() => {
    turn.current++;
    abort.current?.abort();
    abort.current = null;
    holdCancel();
    setWorking(false);
    setProblem(null);
  }, [holdCancel]);
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && cancelRef.current();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      turn.current++;
      abort.current?.abort();
    };
  }, []);

  return {
    text,
    setText: (v: string) => {
      setText(v.slice(0, OWN_WORDS_MAX));
      setProblem(null);
    },
    working,
    problem,
    submit: () => {
      if (working || !text.trim()) return;
      holdCancel();
      void send({ text: text.trim() });
    },
    hold,
    /** For Back, Hang up and anything else that leaves the composer: no answer, recording or clip survives it. */
    cancel,
  };
}
