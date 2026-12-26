"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Question, Story } from "../../contracts";
import { approve, closeFamily, deleteStory, describeFailure, getAudioBlob, getStatus, getStory, openFamily, putAudio, questionAudioPath } from "../api";
import { activeSegmentIndex, seekTimeFor, type Timed } from "../captions";
import { familyAfter, familyFailed, type FamilyAction, type FamilyControl } from "../family-control";
import { useFrame } from "../frame-loop";
import { familyLink, forgetStory, ownerTokenFor, saveStory, telHref, tokenFromHash, whatsappNumber } from "../links";
import { useAudio } from "../use-audio";

export const WORKING_STATUSES: Story["status"][] = ["queued", "transcribing", "translating", "checking"];
const POLL_MS = 4000;
/** Waiting for someone to record can take hours, so the page looks less often. */
const WAIT_POLL_MS = 8000;

/**
 * The owner's story page with no markup: reads the token from the link (or this browser),
 * loads the story, looks again every few seconds while it is being processed, and deletes it.
 * token: undefined while reading, null when there is none.
 */
export function useStory(storyId: string) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [story, setStory] = useState<Story | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [familyUrl, setFamilyUrl] = useState<string | null>(null);
  const [family, setFamily] = useState<FamilyControl>({ state: "idle" });
  // A slow poll may finish after a newer answer, a sharing change or even deletion.
  const requested = useRef(0);
  const applied = useRef(0);
  const familyBusy = useRef(false);

  useEffect(() => {
    setToken(tokenFromHash(window.location.hash) ?? ownerTokenFor(storyId));
    return () => void (applied.current = ++requested.current);
  }, [storyId]);

  const reload = useCallback(async () => {
    if (!token) return;
    const mine = ++requested.current;
    try {
      const s = await getStory(storyId, token);
      if (mine < applied.current) return;
      applied.current = mine;
      setStory(s);
      setError(null);
      saveStory({ id: storyId, ownerToken: token, elder: s.elder, savedAt: s.createdAt });
    } catch (err) {
      if (mine >= applied.current) setError(describeFailure(err).message);
    }
  }, [storyId, token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Looks again until the story is ready or has failed. A failed look, or a hidden page, does not end it.
  const status = story?.status;
  useEffect(() => {
    if (!status || status === "ready" || status === "failed" || deleted) return;
    const look = () => document.visibilityState === "visible" && void reload();
    const t = window.setInterval(look, WORKING_STATUSES.includes(status) ? POLL_MS : WAIT_POLL_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", look);
    };
  }, [status, deleted, reload]);

  const changeFamily = async (action: FamilyAction): Promise<boolean> => {
    // A ref, not state: a second tap before the next render must not send a second request.
    if (!token || familyBusy.current) return false;
    familyBusy.current = true;
    setFamily({ state: "pending", action });
    try {
      if (action === "open") setFamilyUrl(familyLink(window.location.origin, storyId, await openFamily(storyId, token)));
      else {
        await closeFamily(storyId, token);
        setFamilyUrl(null);
      }
      applied.current = ++requested.current;
      setStory((old) => (old ? familyAfter(old, action) : old));
      setFamily({ state: "done", action });
      return true;
    } catch (err) {
      setFamily(familyFailed(action, err));
      return false;
    } finally {
      familyBusy.current = false;
    }
  };

  const run = async (work: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (err) {
      setError(describeFailure(err).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const waiting = story?.status === "awaiting_approval";
  return {
    token,
    story,
    /**
     * The server lets only whoever added the recording send it (contracts: `Story.uploadedBy`). The owner can send their
     * own upload, or one from before uploads were marked; never the elder's.
     */
    ownerCanSend: waiting && story?.uploadedBy !== "elder",
    /** Only the owner's own marked upload may be opened to the family by the owner's checkbox. */
    ownerCanAllowFamily: waiting && story?.uploadedBy === "owner",
    /** Plain words for the last failure, or null. */
    error,
    deleted,
    /** Upload, send or delete running. The family link has its own `family.state`. */
    busy,
    reload,
    /** Adds a voice note the family already has. Processing starts only after `sendForProcessing`. */
    upload: (file: File) => token && run(async () => {
      await putAudio(storyId, token, file);
      await reload();
    }),
    sendForProcessing: (family: boolean) => token && run(async () => {
      await approve(storyId, token, family);
      await reload();
    }),
    /** A fresh link for relatives. It is shown once: Tiffin keeps only enough to recognise it. */
    familyUrl,
    /**
     * The family link control on its own: pending, done or failed (with words to show beside it). `story.family` is
     * updated from the server's answer at once. When `uncertain`, offer `checkFamily`.
     */
    family,
    shareWithFamily: () => changeFamily("open"),
    stopSharing: () => changeFamily("close"),
    /** Looks at the story again after an uncertain family change, then clears the message if the look worked. */
    checkFamily: async () => {
      if (!token) return;
      const mine = ++requested.current;
      try {
        const s = await getStory(storyId, token);
        if (mine < applied.current) return;
        applied.current = mine;
        setStory(s);
        setFamily({ state: "idle" });
      } catch (err) {
        if (mine === requested.current) setFamily((f) => (f.state === "failed" ? { ...f, message: describeFailure(err).message } : f));
      }
    },
    /** Removes the story from Tiffin and forgets it in this browser. Resolves true when done. */
    remove: async () => {
      if (!token) return false;
      const ok = await run(() => deleteStory(storyId, token));
      if (ok) {
        applied.current = ++requested.current;
        forgetStory(storyId);
        setDeleted(true);
      }
      return ok;
    },
  };
}

type Playable = { id: string; segments: Timed[]; durationMs: number | null; audioPath: string };

/**
 * Playing a ready story: her original audio (fetched with the token, played from a local URL),
 * captions in step, tap a line to hear it, and the slow reading of a question.
 * A slow reading that arrives late never plays over a recording, another question or another page; `stop()` silences
 * everything, for the moment a recording starts. Every URL made here is released when the page closes.
 */
export function useStoryPlayback(story: Playable, token: string) {
  const audio = useAudio();
  const [storyUrl, setStoryUrl] = useState<string | null>(null);
  /** loading | ready | failed, for her recording only. When failed, offer `retryAudio`. */
  const [audioState, setAudioState] = useState<"loading" | "ready" | "failed">("loading");
  const [audioProblem, setAudioProblem] = useState<string | null>(null);
  const [slowProblem, setSlowProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [live, setLive] = useState(false);
  /** Slow readings by question: fetched once, turned into a URL only when first played. */
  const slow = useRef(new Map<string, Promise<Blob>>());
  const slowUrls = useRef(new Map<string, string>());
  const [slowId, setSlowId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    setAudioState("loading");
    setAudioProblem(null);
    getAudioBlob(story.audioPath, token).then(
      (blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setStoryUrl(url);
        setAudioState("ready");
      },
      (err) => {
        if (cancelled) return;
        setAudioProblem(describeFailure(err).message);
        setAudioState("failed");
      },
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setStoryUrl(null);
    };
  }, [story.audioPath, token, attempt]);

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

  useEffect(() => {
    const urls = slowUrls.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  /** Fetched once per question, ahead of the tap: some phones only play sound that starts in the tap itself. */
  const loadSlow = useCallback(
    (q: Question): Promise<Blob> => {
      const known = slow.current.get(q.id);
      if (known) return known;
      const loading = getAudioBlob(questionAudioPath(story.id, q.id), token);
      slow.current.set(q.id, loading);
      loading.catch(() => slow.current.delete(q.id));
      return loading;
    },
    [story.id, token],
  );

  const isStory = storyUrl !== null && audio.src === storyUrl;
  const storyError = audioProblem ?? (isStory ? audio.problem : null);
  const readingError = slowProblem ?? (!isStory ? audio.problem : null);
  const playing = isStory && audio.status === "playing";
  const [line, setLine] = useState(-1);
  /** Attach to an element whose width shows how far through her story we are. */
  const progressRef = useRef<HTMLElement | null>(null);

  useFrame(() => {
    const ms = audio.currentMs();
    const i = activeSegmentIndex(story.segments, ms);
    setLine((old) => (old === i ? old : i));
    const total = audio.durationMs ?? story.durationMs ?? 0;
    if (progressRef.current && total) progressRef.current.style.width = `${Math.min(100, (ms / total) * 100)}%`;
  }, playing);

  return {
    ready: storyUrl !== null && !storyError,
    audioState: storyError ? "failed" : audioState,
    /** Plain words when her recording did not load. */
    audioProblem: storyError,
    retryAudio: () => {
      audio.stop();
      setAttempt((n) => n + 1);
    },
    playing,
    /** The line she is saying now, or -1. Changes only when the line does. */
    line: isStory ? line : -1,
    progressRef,
    /** Either problem, for screens that show one message. Prefer `audioProblem` and `slowProblem`. */
    problem: storyError ?? readingError,
    /** Plain words when a slow reading did not load; cleared by the next tap and by `stop()`. */
    slowProblem: readingError,
    live,
    toggle: () => {
      if (!storyUrl) return;
      if (playing) audio.pause();
      else if (isStory && audio.status === "paused") void audio.resume();
      else void audio.play(storyUrl);
    },
    /** Does nothing until her recording has loaded. */
    seek: (s: Timed) => storyUrl && void audio.play(storyUrl, { fromMs: seekTimeFor(s) }),
    prepareSlow: (q: Question) => void (q.slowAudioUrl && loadSlow(q).catch(() => {})),
    /** The browser wants one more tap before it plays this question. */
    slowBlocked: slowId !== null && !isStory && audio.status === "blocked",
    playSlow: async (q: Question) => {
      const turn = audio.claim();
      setSlowId(q.id);
      setSlowProblem(null);
      try {
        const blob = await loadSlow(q);
        if (!audio.isCurrent(turn)) return;
        let url = slowUrls.current.get(q.id);
        if (!url) {
          url = URL.createObjectURL(blob);
          slowUrls.current.set(q.id, url);
        }
        void audio.play(url, { turn });
      } catch (err) {
        if (audio.isCurrent(turn)) setSlowProblem(describeFailure(err).message);
      }
    },
    /** Silences her story and any reading, including one still on its way. Call it when a recording starts or the question changes. */
    stop: () => {
      audio.stop();
      setSlowProblem(null);
    },
  };
}

const PHONE_KEY = "tiffin.phone.";

/** Her number, kept only in this browser, and the call links built from it (null when the number is not usable). */
export function useCallLinks(storyId: string) {
  const [phone, setPhoneState] = useState("");
  useEffect(() => {
    try {
      setPhoneState(localStorage.getItem(PHONE_KEY + storyId) ?? "");
    } catch {
      // Storage unavailable: the number is just not remembered.
    }
  }, [storyId]);
  const wa = whatsappNumber(phone);
  return {
    phone,
    setPhone: (v: string) => {
      setPhoneState(v);
      try {
        localStorage.setItem(PHONE_KEY + storyId, v);
      } catch {
        // Not remembered; still works for this visit.
      }
    },
    telHref: telHref(phone),
    whatsappHref: wa ? `https://wa.me/${wa}` : null,
  };
}
