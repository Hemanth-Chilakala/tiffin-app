"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Question, Story } from "../../contracts";
import { approve, closeFamily, deleteStory, describeFailure, getAudioBlob, getStatus, getStory, openFamily, putAudio, questionAudioPath } from "../api";
import { activeSegmentIndex, seekTimeFor, type Timed } from "../captions";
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

  useEffect(() => {
    setToken(tokenFromHash(window.location.hash) ?? ownerTokenFor(storyId));
  }, [storyId]);

  const reload = useCallback(async () => {
    if (!token) return;
    try {
      const s = await getStory(storyId, token);
      setStory(s);
      setError(null);
      saveStory({ id: storyId, ownerToken: token, elder: s.elder, savedAt: s.createdAt });
    } catch (err) {
      setError(describeFailure(err).message);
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

  return {
    token,
    story,
    /** Plain words for the last failure, or null. */
    error,
    deleted,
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
    shareWithFamily: () => token && run(async () => {
      setFamilyUrl(familyLink(window.location.origin, storyId, await openFamily(storyId, token)));
      await reload();
    }),
    stopSharing: () => token && run(async () => {
      await closeFamily(storyId, token);
      setFamilyUrl(null);
      await reload();
    }),
    /** Removes the story from Tiffin and forgets it in this browser. Resolves true when done. */
    remove: async () => {
      if (!token) return false;
      const ok = await run(() => deleteStory(storyId, token));
      if (ok) {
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
 */
export function useStoryPlayback(story: Playable, token: string) {
  const audio = useAudio();
  const [storyUrl, setStoryUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const urls = useRef<string[]>([]);
  const slow = useRef(new Map<string, Promise<string>>());
  const [slowId, setSlowId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAudioBlob(story.audioPath, token).then(
      (blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        setStoryUrl(url);
      },
      (err) => !cancelled && setProblem(describeFailure(err).message),
    );
    getStatus().then(
      (s) => !cancelled && setLive(s.live),
      () => !cancelled && setLive(false),
    );
    return () => {
      cancelled = true;
    };
  }, [story.audioPath, token]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  /** Fetched once per question, ahead of the tap: some phones only play sound that starts in the tap itself. */
  const loadSlow = useCallback(
    (q: Question): Promise<string> => {
      const known = slow.current.get(q.id);
      if (known) return known;
      const loading = getAudioBlob(questionAudioPath(story.id, q.id), token).then((blob) => {
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        return url;
      });
      slow.current.set(q.id, loading);
      loading.catch(() => slow.current.delete(q.id));
      return loading;
    },
    [story.id, token],
  );

  const isStory = storyUrl !== null && audio.src === storyUrl;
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
    ready: storyUrl !== null,
    playing,
    /** The line she is saying now, or -1. Changes only when the line does. */
    line: isStory ? line : -1,
    progressRef,
    problem,
    live,
    toggle: () => {
      if (!storyUrl) return;
      if (playing) audio.pause();
      else if (isStory && audio.status === "paused") void audio.resume();
      else void audio.play(storyUrl);
    },
    seek: (s: Timed) => storyUrl && void audio.play(storyUrl, { fromMs: seekTimeFor(s) }),
    prepareSlow: (q: Question) => void (q.slowAudioUrl && loadSlow(q).catch(() => {})),
    /** The browser wants one more tap before it plays this question. */
    slowBlocked: slowId !== null && !isStory && audio.status === "blocked",
    playSlow: async (q: Question) => {
      setSlowId(q.id);
      try {
        void audio.play(await loadSlow(q));
      } catch (err) {
        setProblem(describeFailure(err).message);
      }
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
