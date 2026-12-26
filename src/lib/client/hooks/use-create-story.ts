"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Story } from "../../contracts";
import { approve, createStory, describeFailure, getSample, putAudio } from "../api";
import { recordLink, savedStories, saveStory, storyLink, type SavedStory } from "../links";

type Elder = Story["elder"];
export type CreatedStory = { storyId: string; ownerToken: string; recordToken: string; elder: Elder };

/** Telugu here needs a fluent check. The WhatsApp message that carries her recording link. */
export const elderMessage = (elder: Elder, link: string) => `${elder.te}, మీకు గుర్తున్న ఓ కథ చెప్తారా? ఈ లింక్ తెరిచి మీ మాటల్లో చెప్పి పంపండి.\n${link}`;

/** The made-up story of the demo, for seeing the whole thing work without a recording of your own. */
const SAMPLE = { elder: { te: "అమ్మమ్మ", roman: "Ammamma" }, audioUrl: "/demo/story.mp3" };

/**
 * Starting a private story. On success the owner token is saved in this browser,
 * and the two links are ready: hers (records and approves only) and yours (reads and deletes).
 */
export function useCreateStory() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The live sample could not run: the page offers the finished one instead. */
  const [sampleFailed, setSampleFailed] = useState(false);
  const [created, setCreated] = useState<CreatedStory | null>(null);
  const [mine, setMine] = useState<SavedStory[]>([]);
  const [origin, setOrigin] = useState("");
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
    setMine(savedStories());
    return () => pending.current?.abort();
  }, []);

  const run = async (work: (signal: AbortSignal) => Promise<void>) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(null);
    setSampleFailed(false);
    try {
      await work(controller.signal);
    } catch (err) {
      setError(describeFailure(err).message);
    } finally {
      pending.current = null;
      setBusy(false);
    }
  };

  const start = async (elder: Elder, signal: AbortSignal) => {
    const res = await createStory({ elder }, signal);
    saveStory({ id: res.storyId, ownerToken: res.ownerToken, elder, savedAt: new Date().toISOString() });
    return res;
  };

  const create = (elder: Elder) =>
    run(async (signal) => {
      setCreated({ ...(await start(elder, signal)), elder });
    });

  /** Sends the demo recording through the same steps as a real one, then opens its page. */
  const createSample = () =>
    run(async (signal) => {
      try {
        const recording = await getSample(SAMPLE.audioUrl, signal);
        const { storyId, ownerToken } = await start(SAMPLE.elder, signal);
        await putAudio(storyId, ownerToken, recording, signal);
        await approve(storyId, ownerToken, true, signal);
        if (signal.aborted) return;
        router.push(`/story/${encodeURIComponent(storyId)}#${ownerToken}`);
      } catch (error) {
        setSampleFailed(true);
        throw error;
      }
    });

  const elderUrl = created ? recordLink(origin, created.storyId, created.recordToken) : null;
  return {
    busy,
    error,
    sampleFailed,
    created,
    /** Stories this browser has an owner token for. */
    mine,
    create,
    createSample,
    elderUrl,
    ownerUrl: created ? storyLink(origin, created.storyId, created.ownerToken) : null,
    /** Same-site path to the story page, token after #. */
    ownerPath: created ? `/story/${encodeURIComponent(created.storyId)}#${created.ownerToken}` : null,
    whatsappHref: created && elderUrl ? `https://wa.me/?text=${encodeURIComponent(elderMessage(created.elder, elderUrl))}` : null,
  };
}
