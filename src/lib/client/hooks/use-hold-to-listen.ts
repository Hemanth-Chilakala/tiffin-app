"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { ListenResponse, Story } from "../../contracts";
import { describeFailure, listen } from "../api";
import {
  appliedSettings,
  ClipRecorder,
  describeSettings,
  MicError,
  openMic,
  SILENCE_PEAK,
  stopStream,
  type AppliedAudio,
  type ProcessingMode,
} from "../capture";
import { holdReducer, initialHold, LISTEN_LIMIT_MS, LISTEN_WARN_MS, MIN_TURN_MS, type HoldOutcome } from "../hold-machine";
import { useFrame } from "../frame-loop";
import type { TurnLog } from "../test-log";

type Elder = Story["elder"];

const ELDER_KEY = "tiffin.elder";
const MODE_KEY = "tiffin.listen.mode";
const LOG_KEY = "tiffin.listen.log";
const TOLD_KEY = "tiffin.listen.told";

export const MODE_NAMES: Record<ProcessingMode, string> = {
  default: "Browser default",
  off: "Processing off (phone on speaker)",
};

type Pending = { releasedAt: number; clipMs: number; peak: number | null; settings: string; mode: ProcessingMode };

type Options = {
  /** Called every frame while recording with her loudness, 0 to 1. Use it to draw a level, without re-rendering. */
  onLevel?: (level: number) => void;
  /** Called once a result is on screen, for example to move focus to it. */
  onResult?: () => void;
};

/** Everything /listen does, with no markup: the hold-to-listen button, the 30 s limit, the test log. */
export function useHoldToListen(options: Options = {}) {
  const [state, dispatch] = useReducer(holdReducer, initialHold);
  const [elder, setElder] = useState<Elder | null>(null);
  const [editingElder, setEditingElder] = useState(false);
  const [mode, setMode] = useState<ProcessingMode>("default");
  const [applied, setApplied] = useState<AppliedAudio | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [testMode, setTestMode] = useState(false);
  const [turns, setTurns] = useState<TurnLog[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [told, setTold] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<ClipRecorder | null>(null);
  const holdingRef = useRef(false);
  const lastClipRef = useRef<Blob | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const recentRef = useRef<string[]>([]);
  const askedRef = useRef<string[]>([]);
  const onLevelRef = useRef(options.onLevel);
  onLevelRef.current = options.onLevel;
  const onResultRef = useRef(options.onResult);
  onResultRef.current = options.onResult;
  const turnCount = useRef(0);
  /** Grows when the microphone is closed or the person changes, so late permission or a late answer is dropped. */
  const callRef = useRef(0);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(ELDER_KEY) ?? "null") as Elder | null;
      if (saved?.roman && saved.te) setElder(saved);
      const savedMode = localStorage.getItem(MODE_KEY);
      if (savedMode === "default" || savedMode === "off") setMode(savedMode);
      setTold(sessionStorage.getItem(TOLD_KEY) === "yes");
      const isTest = new URLSearchParams(window.location.search).get("test") === "1";
      setTestMode(isTest);
      if (isTest) {
        const log = JSON.parse(sessionStorage.getItem(LOG_KEY) ?? "[]") as TurnLog[];
        setTurns(log);
        turnCount.current = log.reduce((m, t) => Math.max(m, t.n), 0);
      }
    } catch {
      // Storage can be unavailable in private windows; defaults are fine.
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (testMode && loaded) sessionStorage.setItem(LOG_KEY, JSON.stringify(turns));
  }, [turns, testMode, loaded]);

  const closeMic = useCallback(() => {
    callRef.current++;
    holdingRef.current = false;
    recRef.current?.dispose();
    recRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    setApplied(null);
    dispatch({ type: "turn_off" });
  }, []);

  const logTurn = useCallback((pending: Pending, outcome: HoldOutcome, shownMs: number | null) => {
    const response = outcome.kind === "question" || outcome.kind === "no_question" ? outcome.response : null;
    turnCount.current += 1;
    const turn: TurnLog = {
      n: turnCount.current,
      at: new Date().toLocaleTimeString(),
      releaseToShownMs: shownMs,
      serverMs: response?.timingsMs ?? null,
      clipMs: pending.clipMs,
      mode: MODE_NAMES[pending.mode],
      settings: pending.settings,
      peak: pending.peak,
      outcome: outcome.kind === "failed" ? `failed: ${outcome.message}` : outcome.kind,
      heardTe: response?.heardTe ?? "",
      heardEn: response?.heardEn ?? "",
      questionRoman: response?.question?.roman ?? "",
      questionEn: response?.question?.en ?? "",
      meaning: null,
      question: null,
    };
    setTurns((t) => [...t, turn]);
  }, []);

  // Time to screen: measured after the browser has painted the result, two frames after the update.
  useEffect(() => {
    const pending = pendingRef.current;
    const outcome = state.outcome;
    if (!pending || state.phase !== "ready" || !outcome) return;
    pendingRef.current = null;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const shown = performance.now() - pending.releasedAt;
        const sent = outcome.kind !== "too_short" && outcome.kind !== "no_speech";
        if (testMode) logTurn(pending, outcome, sent ? shown : null);
      }),
    );
    if (outcome.kind === "question" || outcome.kind === "no_question") {
      const en = outcome.response.heardEn;
      if (en) recentRef.current = [...recentRef.current, en].slice(-4);
      const te = outcome.response.question?.te;
      if (te) askedRef.current = [...askedRef.current, te].slice(-12);
    }
    onResultRef.current?.();
  }, [state.phase, state.outcome, testMode, logTurn]);

  // Release the microphone whenever the page is hidden: no listening in the background.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && stateRef.current.phase !== "sending") {
        holdingRef.current = false;
        closeMic();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      callRef.current++;
      recRef.current?.dispose();
      stopStream(streamRef.current);
    };
  }, [closeMic]);

  const sendClip = useCallback(
    async (blob: Blob) => {
      if (!elder) return;
      try {
        const response: ListenResponse = await listen({ audio: blob, elder, recent: recentRef.current, asked: askedRef.current });
        dispatch({ type: "reply", response });
      } catch (error) {
        const f = describeFailure(error);
        dispatch({ type: "fail", message: f.message, retryable: f.retryable });
      }
    },
    [elder],
  );

  const startRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    try {
      const rec = new ClipRecorder(stream);
      recRef.current = rec;
      rec.start();
      setElapsed(0);
      dispatch({ type: "press" });
    } catch {
      dispatch({ type: "mic_error", message: "Recording could not start in this browser." });
    }
  }, []);

  const release = useCallback(
    async (capped = false) => {
      holdingRef.current = false;
      const rec = recRef.current;
      if (stateRef.current.phase !== "recording" || !rec) return;
      const releasedAt = performance.now();
      // Block a second release (pointer up, then blur, or the next frame) before React has caught up.
      stateRef.current = { ...stateRef.current, phase: "sending" };
      dispatch({ type: "release", capped });
      const mine = callRef.current;
      const { blob, durationMs } = await rec.stop();
      const peak = rec.peak();
      rec.dispose();
      if (recRef.current === rec) recRef.current = null;
      if (callRef.current !== mine) return;
      pendingRef.current = { releasedAt, clipMs: durationMs, peak, settings: describeSettings(applied), mode };
      if (durationMs < MIN_TURN_MS) return dispatch({ type: "discard", reason: "too_short" });
      if (peak !== null && peak < SILENCE_PEAK) return dispatch({ type: "discard", reason: "no_speech" });
      lastClipRef.current = blob;
      await sendClip(blob);
    },
    [applied, mode, sendClip],
  );

  const press = useCallback(async () => {
    holdingRef.current = true;
    const phase = stateRef.current.phase;
    if (phase === "ready") return startRecording();
    if (phase !== "off") return;
    dispatch({ type: "press" });
    const mine = callRef.current;
    try {
      const stream = await openMic(mode);
      if (callRef.current !== mine) return stopStream(stream);
      streamRef.current = stream;
      setApplied(appliedSettings(stream));
      stream.getAudioTracks()[0]?.addEventListener("ended", closeMic);
      dispatch({ type: "mic_ready" });
      // Permission was already given and the button is still held: start at once.
      if (holdingRef.current) {
        stateRef.current = { ...stateRef.current, phase: "ready" };
        startRecording();
      }
    } catch (error) {
      if (error instanceof MicError && error.kind === "denied") dispatch({ type: "mic_denied" });
      else dispatch({ type: "mic_error", message: error instanceof Error ? error.message : "The microphone could not start." });
    }
  }, [closeMic, mode, startRecording]);

  // While recording: the timer, the time limit and the loudness, on the page's one animation frame.
  const recording = state.phase === "recording";
  useEffect(() => {
    if (!recording) onLevelRef.current?.(0);
  }, [recording]);
  useFrame(() => {
    const rec = recRef.current;
    if (!rec || stateRef.current.phase !== "recording") return;
    onLevelRef.current?.(rec.level());
    const ms = rec.elapsedMs();
    setElapsed(Math.floor(ms / 250) * 250);
    if (ms >= LISTEN_LIMIT_MS) void release(true);
  }, recording);

  const retry = () => {
    const blob = lastClipRef.current;
    if (!blob) return;
    pendingRef.current = { releasedAt: performance.now(), clipMs: 0, peak: null, settings: describeSettings(applied), mode };
    dispatch({ type: "retry" });
    void sendClip(blob);
  };

  const changeMode = (next: ProcessingMode) => {
    setMode(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // Not saved; it still applies to this visit.
    }
    if (streamRef.current) closeMic();
  };

  const saveElder = (next: Elder) => {
    if (elder && elder.te !== next.te) {
      closeMic();
      recentRef.current = [];
      askedRef.current = [];
      lastClipRef.current = null;
      pendingRef.current = null;
      dispatch({ type: "new_call" });
      // Someone else is on the line, and they have not been told yet.
      setTold(false);
    }
    setElder(next);
    setEditingElder(false);
    try {
      localStorage.setItem(ELDER_KEY, JSON.stringify(next));
    } catch {
      // Not saved; it still applies to this visit.
    }
  };

  const mark = (n: number, key: "meaning" | "question", value: TurnLog["meaning"] | TurnLog["question"]) =>
    setTurns((all) => all.map((t) => (t.n === n ? { ...t, [key]: value } : t)));

  return {
    /** False until saved settings are read; render nothing interactive before that. */
    loaded,
    /** phase: off | asking | ready | recording | sending. outcome: the last result. capped: stopped at 30 s. */
    state,
    elder,
    editingElder,
    startEditingElder: () => setEditingElder(true),
    saveElder,
    /** Whether the grandchild has confirmed telling the person on the call about Sarvam. */
    told,
    confirmTold: () => {
      setTold(true);
      try {
        sessionStorage.setItem(TOLD_KEY, "yes");
      } catch {
        // Not remembered; asked again next visit.
      }
    },
    mode,
    changeMode,
    applied,
    appliedText: describeSettings(applied),
    modeName: MODE_NAMES[mode],
    elapsedMs: elapsed,
    /** Seconds left once the 25 s warning starts, otherwise null. */
    secondsLeft: elapsed >= LISTEN_WARN_MS ? Math.max(0, Math.ceil((LISTEN_LIMIT_MS - elapsed) / 1000)) : null,
    press: () => void press(),
    release: () => void release(false),
    retry,
    closeMic,
    testMode,
    turns,
    mark,
    clearTurns: () => setTurns([]),
  };
}
