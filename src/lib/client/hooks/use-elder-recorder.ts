"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ApiError, approve, putAudio } from "../api";
import { ClipRecorder, MicError, openMic, stopStream } from "../capture";
import { ELDER_LIMIT_MS, ELDER_MIN_MS, ELDER_WARN_MS, elderReducer, initialElder } from "../elder-machine";
import { tokenFromHash } from "../links";

/**
 * Everything the elder's recording page does, with no markup.
 * token: undefined while reading the link, null when the link has no token.
 */
export function useElderRecorder(storyId: string) {
  const [state, dispatch] = useReducer(elderReducer, initialElder);
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [clip, setClip] = useState<{ blob: Blob; url: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<ClipRecorder | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => setToken(tokenFromHash(window.location.hash)), []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      recRef.current?.dispose();
      stopStream(streamRef.current);
    };
  }, []);

  useEffect(() => () => void (clip && URL.revokeObjectURL(clip.url)), [clip]);

  const stop = useCallback(async (capped = false) => {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    const { blob, durationMs } = await rec.stop();
    rec.dispose();
    stopStream(streamRef.current);
    streamRef.current = null;
    const tooShort = durationMs < ELDER_MIN_MS;
    if (!tooShort) setClip({ blob, url: URL.createObjectURL(blob) });
    dispatch({ type: "stop", capped, tooShort });
  }, []);

  useEffect(() => {
    if (state.phase !== "recording") return;
    const timer = window.setInterval(() => {
      const ms = recRef.current?.elapsedMs() ?? 0;
      setElapsedMs(ms);
      if (ms >= ELDER_LIMIT_MS) void stop(true);
    }, 250);
    return () => window.clearInterval(timer);
  }, [state.phase, stop]);

  const pausePlayback = () => {
    audioRef.current?.pause();
    setPlaying(false);
  };

  /** Starts a recording, or records again from the review. */
  const start = async () => {
    pausePlayback();
    setClip(null);
    setElapsedMs(0);
    dispatch({ type: state.phase === "review" ? "record_again" : "start" });
    try {
      const stream = await openMic("default");
      if (!aliveRef.current) return stopStream(stream);
      streamRef.current = stream;
      const rec = new ClipRecorder(stream);
      recRef.current = rec;
      rec.start();
      dispatch({ type: "mic_ready" });
    } catch (error) {
      dispatch({ type: error instanceof MicError && error.kind === "denied" ? "mic_denied" : "mic_error" });
    }
  };

  /** Uploads, then approves: processing starts only once she has sent it. */
  const send = async (family: boolean) => {
    if (!clip || !token) return;
    pausePlayback();
    dispatch({ type: "send" });
    try {
      await putAudio(storyId, token, clip.blob);
      await approve(storyId, token, family);
      dispatch({ type: "sent" });
    } catch (error) {
      const used = error instanceof ApiError && (error.code === "unauthorised" || error.code === "conflict" || error.code === "not_found");
      dispatch({ type: "send_failed", linkUsed: used });
    }
  };

  const togglePlay = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play().then(() => setPlaying(true), () => setPlaying(false));
    else pausePlayback();
  };

  return {
    state,
    token,
    elapsedMs,
    /** Seconds left once the 15 second warning starts, otherwise null. */
    secondsLeft: elapsedMs >= ELDER_WARN_MS ? Math.max(0, Math.ceil((ELDER_LIMIT_MS - elapsedMs) / 1000)) : null,
    clipUrl: clip?.url ?? null,
    playing,
    /** Attach to the <audio> element that plays her recording back. */
    audioRef,
    onPlaybackEnded: () => setPlaying(false),
    start,
    stop: () => void stop(false),
    /** Her loudness 0 to 1 while recording; call it inside a frame. */
    level: () => recRef.current?.level() ?? 0,
    send,
    togglePlay,
  };
}
