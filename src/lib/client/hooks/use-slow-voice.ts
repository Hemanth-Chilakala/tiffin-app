"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CallVoiceResponse, Ticketed } from "../../contracts";
import { callVoice, describeFailure } from "../api";
import { useAudio } from "../use-audio";

export function voiceUrl(v: CallVoiceResponse): string {
  const bytes = Uint8Array.from(atob(v.audio), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

/** A slow reading of one line at a time, to copy. Each line is fetched once. */
export function useSlowVoice() {
  const audio = useAudio();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const known = useRef(new Map<string, string>());
  const turn = useRef(0);
  useEffect(() => {
    const urls = known.current;
    return () => {
      turn.current++;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const play = useCallback(
    async (line: Ticketed) => {
      const mine = ++turn.current;
      setProblem(null);
      const url = known.current.get(line.te);
      if (url) return void audio.play(url);
      setBusy(true);
      try {
        const fresh = voiceUrl(await callVoice({ te: line.te, ticket: line.ticket }, "slow"));
        known.current.set(line.te, fresh);
        if (turn.current === mine) void audio.play(fresh);
      } catch (error) {
        if (turn.current === mine) setProblem(describeFailure(error).message);
      } finally {
        setBusy(false);
      }
    },
    [audio],
  );

  return {
    play: (line: Ticketed) => void play(line),
    busy,
    problem,
    /** The browser wants one more tap before it plays. */
    blocked: audio.status === "blocked",
    /** For the moment someone starts speaking: the reading must not be recorded. */
    stop: () => {
      turn.current++;
      audio.stop();
    },
  };
}
