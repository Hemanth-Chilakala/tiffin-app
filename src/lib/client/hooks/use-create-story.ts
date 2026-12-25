"use client";

import { useEffect, useState } from "react";
import type { Story } from "../../contracts";
import { ApiError, createStory, describeFailure } from "../api";
import { recordLink, savedStories, saveStory, storyLink, type SavedStory } from "../links";

type Elder = Story["elder"];
export type CreatedStory = { storyId: string; ownerToken: string; recordToken: string; elder: Elder };

/** Telugu here needs a fluent check. The WhatsApp message that carries her recording link. */
export const elderMessage = (elder: Elder, link: string) => `${elder.te}, మీకు గుర్తున్న ఒక కథ మీ గొంతులో రికార్డ్ చేసి పంపండి. ఒక్క బటన్ చాలు.\n${link}`;

/**
 * Starting a private story with an invite code. On success the owner token is saved in this browser,
 * and the two links are ready: hers (records and approves only) and yours (reads and deletes).
 */
export function useCreateStory() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedStory | null>(null);
  const [mine, setMine] = useState<SavedStory[]>([]);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    setMine(savedStories());
  }, []);

  const create = async (inviteCode: string, elder: Elder) => {
    if (!inviteCode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await createStory({ inviteCode: inviteCode.trim(), elder });
      saveStory({ id: res.storyId, ownerToken: res.ownerToken, elder, savedAt: new Date().toISOString() });
      setCreated({ ...res, elder });
    } catch (err) {
      if (err instanceof ApiError && (err.code === "unauthorised" || err.code === "bad_request")) setError("That invite code did not work. Check it and try again.");
      else setError(describeFailure(err).message);
    } finally {
      setBusy(false);
    }
  };

  const elderUrl = created ? recordLink(origin, created.storyId, created.recordToken) : null;
  return {
    busy,
    error,
    created,
    /** Stories this browser has an owner token for. */
    mine,
    create,
    elderUrl,
    ownerUrl: created ? storyLink(origin, created.storyId, created.ownerToken) : null,
    /** Same-site path to the story page, token after #. */
    ownerPath: created ? `/story/${encodeURIComponent(created.storyId)}#${created.ownerToken}` : null,
    whatsappHref: created && elderUrl ? `https://wa.me/?text=${encodeURIComponent(elderMessage(created.elder, elderUrl))}` : null,
  };
}
