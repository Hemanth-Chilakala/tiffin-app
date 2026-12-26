"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CallVoiceResponse, Ticketed } from "../../contracts";
import { callVoice, describeFailure } from "../api";
import { useAudio } from "../use-audio";

export function voiceUrl(v: CallVoiceResponse): string {
  const bytes = Uint8Array.from(atob(v.audio), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

/**
 * A slow reading of one line at a time, to copy. Each line is fetched once, and its URL is made only when it plays.
 * A reading that arrives after `stop()`, another line, a recording starting anywhere on the page or leaving the page stays silent.
 */
export function useSlowVoice() {
  const audio = useAudio();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Fetched readings by line, and the URL of each once it has been played. */
  const known = useRef(new Map<string, { voice: CallVoiceResponse; url: string | null }>());
  useEffect(() => {
    const all = known.current;
    return () => {
      all.forEach((k) => k.url && URL.revokeObjectURL(k.url));
      all.clear();
    };
  }, []);

  const play = useCallback(
    async (line: Ticketed) => {
      const turn = audio.claim();
      setProblem(null);
      let entry = known.current.get(line.te);
      if (!entry) {
        setBusy(true);
        try {
          entry = { voice: await callVoice({ te: line.te, ticket: line.ticket }, "slow"), url: null };
          known.current.set(line.te, entry);
        } catch (error) {
          if (audio.isCurrent(turn)) setProblem(describeFailure(error).message);
          return;
        } finally {
          setBusy(false);
        }
      }
      if (!audio.isCurrent(turn)) return;
      entry.url ??= voiceUrl(entry.voice);
      void audio.play(entry.url, { turn });
    },
    [audio],
  );

  const stop = useCallback(() => {
    audio.stop();
    setProblem(null);
  }, [audio]);

  return {
    play: (line: Ticketed) => void play(line),
    busy,
    /** Plain words when the reading could not be fetched. Cleared by `stop()` and by the next tap. */
    problem: problem ?? audio.problem,
    /** The browser wants one more tap before it plays. */
    blocked: audio.status === "blocked",
    /** For the moment someone starts speaking: the reading must not be recorded. */
    stop,
  };
}
