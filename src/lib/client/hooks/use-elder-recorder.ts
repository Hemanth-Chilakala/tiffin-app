"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ApiError, approve, checkRecordLink, putAudio } from "../api";
import { MicError, openMic, startClip, stopStream, type ClipRecorder } from "../capture";
import { ELDER_LIMIT_MS, ELDER_MIN_MS, ELDER_WARN_MS, elderReducer, initialElder } from "../elder-machine";
import { tokenFromHash } from "../links";
import { silenceAll, Turns } from "../turns";

const linkUsed = (error: unknown) =>
  error instanceof ApiError && (error.code === "unauthorised" || error.code === "conflict" || error.code === "not_found");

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
  const [closed, setClosed] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<ClipRecorder | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const session = useRef(new Turns());
  /** Blocks a second tap on send before React has caught up. */
  const sendingRef = useRef(false);

  useEffect(() => setToken(tokenFromHash(window.location.hash)), []);

  const cancel = useCallback(() => {
    session.current.cancel();
    recRef.current?.dispose();
    recRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
  }, []);

  // The answer may arrive after she has already opened the microphone.
  useEffect(() => {
    if (!token) return;
    let current = true;
    checkRecordLink(storyId, token).catch((error: unknown) => {
      if (!current || !linkUsed(error)) return;
      cancel();
      dispatch({ type: "cancel" });
      setClosed(true);
    });
    return () => void (current = false);
  }, [storyId, token, cancel]);

  useEffect(() => () => void (clip && URL.revokeObjectURL(clip.url)), [clip]);

  const stop = useCallback(async (capped = false) => {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    const mine = session.current.current;
    const finished = rec.stop();
    rec.dispose();
    stopStream(streamRef.current);
    streamRef.current = null;
    const { blob, durationMs } = await finished;
    if (!session.current.isCurrent(mine)) return;
    const tooShort = durationMs < ELDER_MIN_MS;
    if (!tooShort) setClip({ blob, url: URL.createObjectURL(blob) });
    dispatch({ type: "stop", capped, tooShort });
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      audioRef.current?.pause();
      setPlaying(false);
      if (recRef.current) void stop();
      else if (state.phase === "asking") {
        cancel();
        dispatch({ type: "cancel" });
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [cancel, state.phase, stop]);
  useEffect(() => cancel, [cancel]);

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
    const mine = session.current.claim();
    pausePlayback();
    setClip(null);
    setElapsedMs(0);
    dispatch({ type: state.phase === "review" ? "record_again" : "start" });
    try {
      const stream = await openMic("default");
      if (!session.current.isCurrent(mine)) return stopStream(stream);
      silenceAll();
      // startClip stops the stream itself if recording cannot start, so no microphone is left on behind the message.
      recRef.current = startClip(stream);
      streamRef.current = stream;
      dispatch({ type: "mic_ready" });
    } catch (error) {
      if (!session.current.isCurrent(mine)) return;
      dispatch({ type: error instanceof MicError && error.kind === "denied" ? "mic_denied" : "mic_error" });
    }
  };

  const approveNow = async (family: boolean) => {
    await approve(storyId, token!, family);
    dispatch({ type: "sent" });
  };

  /** Uploads, then approves: processing starts only once she has sent it. Her choice is kept if the approval fails. */
  const send = async (family: boolean) => {
    if (!clip || !token || sendingRef.current) return;
    sendingRef.current = true;
    pausePlayback();
    dispatch({ type: "send", family });
    try {
      if (!state.uploaded) {
        await putAudio(storyId, token, clip.blob);
        dispatch({ type: "uploaded" });
      }
      await approveNow(family);
    } catch (error) {
      dispatch({ type: "send_failed", linkUsed: linkUsed(error) });
    } finally {
      sendingRef.current = false;
    }
  };

  /** After `approve_failed`: sends the recording already uploaded on again, with the choice she made. No new upload. */
  const retrySend = async () => {
    if (!token || sendingRef.current || state.problem !== "approve_failed" || state.family === null) return;
    sendingRef.current = true;
    dispatch({ type: "retry_send" });
    try {
      await approveNow(state.family);
    } catch (error) {
      dispatch({ type: "send_failed", linkUsed: linkUsed(error) });
    } finally {
      sendingRef.current = false;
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
    /** The link stopped working before she recorded anything. */
    closed: closed && (state.phase === "intro" || state.phase === "asking"),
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
    /** Shown with `state.problem === "approve_failed"`: one button that tries the sending again. Her choice is `state.family`. */
    retrySend: () => void retrySend(),
    togglePlay,
  };
}
