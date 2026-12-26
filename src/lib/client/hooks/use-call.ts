"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { CALL_OPENING } from "../../../content/call";
import type { CallLine, CallVoiceResponse, Ticketed } from "../../contracts";
import { callNext, callSay, callVoice, describeFailure, getStatus } from "../api";
import { callReducer, initialCall, MAX_TURNS, SAY_LIMIT_MS, type Suggestion } from "../call-machine";
import { MicError, openMic, SILENCE_PEAK, startClip, stopStream, type ClipRecorder } from "../capture";
import { envelopeAt, loadEnvelope, type Envelope } from "../envelope";
import { useFrame } from "../frame-loop";
import { silenceAll } from "../turns";
import { useAudio } from "../use-audio";
import { voiceUrl } from "./use-slow-voice";

const OK = { status: "ok" as const, reasons: [] };

/**
 * A live call with the made-up Ammamma, with no markup. She answers what you really said; while she talks,
 * the same pipeline as a real call works out the meaning and the next question.
 */
export function useCall() {
  const [state, dispatch] = useReducer(callReducer, initialCall);
  const [live, setLive] = useState<boolean | null>(null);
  const [slowBusy, setSlowBusy] = useState(false);
  const audio = useAudio();
  const history = useRef<CallLine[]>([]);
  const recent = useRef<string[]>([]);
  const asked = useRef<string[]>([]);
  const envelope = useRef<Envelope | null>(null);
  const speaking = useRef(false);
  const levelRef = useRef(0);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<ClipRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const holding = useRef(false);
  const opening = useRef<symbol | null>(null);
  const urls = useRef<string[]>([]);
  /** The slow reading of the current suggestion. Its URL is made only when it is first played. */
  const slow = useRef<{ te: string; voice: CallVoiceResponse; url: string | null } | null>(null);
  /** Grows with every call and hang-up, so an answer to an earlier call is dropped. */
  const session = useRef(0);
  /** The request on its way to her; hanging up or leaving aborts it. */
  const pending = useRef<AbortController | null>(null);
  const slowRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    getStatus().then((s) => setLive(s.live), () => setLive(false));
  }, []);

  const closeMic = useCallback(() => {
    opening.current = null;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    recorder.current?.dispose();
    recorder.current = null;
    stopStream(stream.current);
    stream.current = null;
  }, []);
  useEffect(
    () => () => {
      session.current++;
      holding.current = false;
      pending.current?.abort();
      slowRequest.current?.abort();
      closeMic();
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    },
    [closeMic],
  );

  useFrame(() => {
    levelRef.current = speaking.current && audio.status === "playing" ? envelopeAt(envelope.current, audio.currentMs()) : 0;
  }, state.phase === "her");

  // Her voice failed or the browser refused to start it: leave time to read, then go on.
  useEffect(() => {
    if (state.phase !== "her" || state.spoken || (audio.status !== "error" && audio.status !== "blocked")) return;
    // Her very first words wait for a tap: that tap is also what lets a phone play the rest of the call.
    if (audio.status === "blocked" && state.turns === 0) return;
    const t = window.setTimeout(() => dispatch({ type: "spoken" }), 3500);
    return () => window.clearTimeout(t);
  }, [state.phase, state.spoken, state.turns, audio.status]);

  const speakHer = useCallback(
    (url: string, env: Envelope | null) => {
      envelope.current = env;
      speaking.current = true;
      void audio.play(url, {
        onEnd: () => {
          speaking.current = false;
          dispatch({ type: "spoken" });
        },
      });
    },
    [audio],
  );

  const start = useCallback(() => {
    session.current++;
    const { her, suggestion } = CALL_OPENING;
    history.current = [{ who: "her", te: her.te, day: Math.floor(Math.random() * 1000) }];
    recent.current = [her.en];
    asked.current = [];
    dispatch({ type: "call", line: { te: her.te, roman: her.roman, en: her.en, support: OK }, suggestion });
    speakHer(her.audioUrl, null);
    void loadEnvelope(her.audioUrl).then((env) => {
      if (envelope.current === null) envelope.current = env;
    });
  }, [speakHer]);

  const turn = useCallback(
    async (input: { audio: Blob } | { say: Ticketed }) => {
      if (pending.current || stream.current) return;
      holding.current = false;
      opening.current = null;
      const mine = session.current;
      const last = state.turns + 1 >= MAX_TURNS;
      audio.stop();
      dispatch({ type: "send" });
      slowRequest.current?.abort();
      const abort = new AbortController();
      pending.current = abort;
      try {
        const r = await callSay({ ...input, history: history.current.slice(-16), suggested: state.suggestion?.te ?? null, last, signal: abort.signal });
        if (session.current !== mine) return;
        if (!r.reply) return dispatch({ type: "nothing_heard" });
        const reply = r.reply;
        history.current.push({ who: "you", te: r.heardTe }, { who: "her", te: reply.te });
        asked.current.push(r.heardTe.slice(0, 300));
        dispatch({ type: "reply", heard: "say" in input ? (state.suggestion?.roman ?? r.heardRoman) : r.heardRoman, english: r.heardEnglish, reply, closing: last });

        const following = callNext(reply, recent.current, asked.current, abort.signal).then(
          (n) => {
            if (session.current !== mine) return;
            if (n.heardEn) recent.current.push(n.heardEn);
            dispatch({ type: "next", for: reply.te, en: n.heardEn, support: n.support, suggestion: n.question });
          },
          () => session.current === mine && dispatch({ type: "next", for: reply.te, en: null, support: OK, suggestion: null }),
        );
        try {
          const v = await callVoice(reply, "her", abort.signal);
          if (session.current !== mine) return;
          const url = voiceUrl(v);
          urls.current.push(url);
          speakHer(url, v.envelope);
        } catch {
          // Without her voice, the words stay up long enough to read.
          window.setTimeout(() => session.current === mine && dispatch({ type: "spoken" }), 4500);
        }
        await following;
      } catch (error) {
        if (session.current === mine) dispatch({ type: "failed", message: describeFailure(error).message });
      } finally {
        if (pending.current === abort) pending.current = null;
      }
    },
    [audio, speakHer, state.suggestion, state.turns],
  );

  const stop = useCallback(async () => {
    const rec = recorder.current;
    if (!rec) return;
    const mine = session.current;
    recorder.current = null;
    dispatch({ type: "send" });
    const { blob, durationMs } = await rec.stop();
    const peak = rec.peak();
    rec.dispose();
    // Hung up while the recorder was finishing: the clip goes nowhere.
    if (session.current !== mine) return;
    closeMic();
    if (durationMs < 500 || (peak !== null && peak < SILENCE_PEAK)) return dispatch({ type: "nothing_heard" });
    await turn({ audio: blob });
  }, [closeMic, turn]);
  const stopRef = useRef(stop);
  stopRef.current = stop;

  const press = useCallback(async () => {
    if (pending.current || stream.current) return;
    holding.current = true;
    if (opening.current || recorder.current) return;
    const request = Symbol();
    opening.current = request;
    const mine = session.current;
    audio.stop();
    try {
      const s = await openMic("default");
      // Hung up, or left the page, while the browser was asking.
      if (session.current !== mine || opening.current !== request) return stopStream(s);
      stream.current = s;
      if (!holding.current) {
        closeMic();
        return dispatch({ type: "mic_allowed" });
      }
      silenceAll();
      recorder.current = startClip(s);
      dispatch({ type: "record" });
      timer.current = window.setTimeout(() => void stopRef.current(), SAY_LIMIT_MS);
    } catch (error) {
      if (session.current !== mine || opening.current !== request) return;
      closeMic();
      dispatch({ type: "record" });
      const denied = error instanceof MicError && error.kind === "denied";
      dispatch({ type: "failed", message: denied ? "The microphone is blocked. You can still press Say it for me." : "The microphone did not start. You can still press Say it for me." });
    } finally {
      if (opening.current === request) opening.current = null;
    }
  }, [audio, closeMic]);

  const release = useCallback(() => {
    holding.current = false;
    if (recorder.current) void stopRef.current();
  }, []);

  /** The touch was taken away (a phone call, a system gesture): what was recorded so far goes nowhere. */
  const cancel = useCallback(() => {
    holding.current = false;
    if (!recorder.current) return;
    closeMic();
    dispatch({ type: "failed", message: "The recording stopped. Hold the lid and say it again." });
  }, [closeMic]);

  const playSlow = useCallback(
    (turn: number) => {
      const known = slow.current;
      if (!known || !audio.isCurrent(turn)) return;
      if (!known.url) {
        known.url = voiceUrl(known.voice);
        urls.current.push(known.url);
      }
      void audio.play(known.url, { turn });
    },
    [audio],
  );

  const hearSlowly = useCallback(async () => {
    const s = state.suggestion;
    if (!s || slowRequest.current || pending.current || stream.current) return;
    // Anything that takes the speaker or the turn after this (her voice, a recording, hanging up) keeps it silent.
    const turn = audio.claim();
    if (slow.current?.te === s.te) return playSlow(turn);
    const abort = new AbortController();
    slowRequest.current = abort;
    setSlowBusy(true);
    try {
      const voice = await callVoice({ te: s.te, ticket: s.ticket }, "slow", abort.signal);
      if (abort.signal.aborted) return;
      slow.current = { te: s.te, voice, url: null };
      playSlow(turn);
    } catch {
      // The words are on screen; hearing them is a help, not a step.
    } finally {
      if (slowRequest.current === abort) {
        slowRequest.current = null;
        setSlowBusy(false);
      }
    }
  }, [audio, playSlow, state.suggestion]);

  // Leaving the page mid-recording throws the clip away: nothing is recorded in the background.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== "hidden" || (!recorder.current && !opening.current)) return;
      session.current++;
      holding.current = false;
      closeMic();
      dispatch({ type: "failed", message: "The recording stopped when the page was hidden. Hold the lid and say it again." });
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [closeMic]);

  return {
    state,
    /** Null until known. */
    live,
    levelRef,
    /** The browser wants a tap before it will play her. */
    voiceBlocked: state.phase === "her" && audio.status === "blocked",
    resumeVoice: () => void audio.resume(),
    slowBusy,
    start,
    press: () => void press(),
    release,
    cancel,
    /** Loudness 0 to 1 while recording; call it inside a frame. */
    level: () => recorder.current?.level() ?? 0,
    sayForMe: () => state.suggestion && void turn({ say: { te: state.suggestion.te, ticket: state.suggestion.ticket } }),
    hearSlowly: () => void hearSlowly(),
    /** Their own words, already in Telugu, take the place of the suggestion. */
    sayOwn: (phrase: Suggestion) => dispatch({ type: "own", suggestion: phrase }),
    quiet: audio.stop,
    /** The same as `quiet`: stops every sound from this call and keeps any still on its way silent. */
    stop: audio.stop,
    hangUp: () => {
      session.current++;
      holding.current = false;
      pending.current?.abort();
      pending.current = null;
      slowRequest.current?.abort();
      slowRequest.current = null;
      setSlowBusy(false);
      audio.stop();
      closeMic();
      dispatch({ type: "hang_up" });
    },
  };
}
