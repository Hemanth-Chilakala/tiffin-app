"use client";

import { useEffect, useRef, useState } from "react";
import type { TalkCreateResponse } from "../../contracts";
import { describeFailure, type ApiFailure } from "../api";
import { createTalk, failureCode, type CreateInput } from "./api";
import { elderLink, savedTalk, saveTalk, youngLink } from "./links";
import { unlock } from "./speaker";

export function useCreateTalk() {
  const [created, setCreated] = useState<TalkCreateResponse | null>(null);
  const [saved, setSaved] = useState<TalkCreateResponse | null>(null);
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<ApiFailure | null>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
    setSaved(savedTalk());
    return () => pending.current?.abort();
  }, []);

  async function create(input: CreateInput) {
    if (pending.current) return null;
    unlock();
    const controller = pending.current = new AbortController();
    setBusy(true);
    setError(null);
    setTrouble(null);
    try {
      const talk = await createTalk(input, controller.signal);
      if (controller.signal.aborted) return null;
      saveTalk(talk);
      setCreated(talk);
      setSaved(talk);
      return talk;
    } catch (err) {
      if (!controller.signal.aborted) {
        setTrouble(failureCode(err));
        setError(describeFailure(err).message);
      }
      return null;
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const talk = created ?? saved;
  return { create, busy, error, trouble, created, saved, origin,
    youngLink: talk && youngLink(origin, talk), elderLink: talk && elderLink(origin, talk) };
}
