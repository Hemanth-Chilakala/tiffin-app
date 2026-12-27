"use client";

import { useEffect, useState } from "react";
import type { JoinPhone } from "@/components/talk/phone";
import { failureCode, join, look } from "./api";
import { elderClaim, elderToken, rememberElder } from "./links";
import { unlock } from "./speaker";

type JoinState = Omit<JoinPhone, "join"> & { token: string | null };
const initial: JoinState = { status: "looking", names: null, token: null };

export function joinFailure(error: unknown): JoinPhone["status"] {
  switch (failureCode(error)) {
    case "not_found": return "closed";
    case "conflict": return "used";
    case "bad_request": case "unauthorised": return "broken";
    default: return "offline";
  }
}

/** Save before POST. A timeout or a reload must never start a second claim. */
export function beginClaim(talkId: string) {
  const previous = elderClaim(talkId);
  if (previous) return previous.token;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  rememberElder(talkId, token, true);
  return token;
}

export async function openInvite(talkId: string, invite: string | null, signal: AbortSignal): Promise<JoinState> {
  const saved = elderClaim(talkId);
  if (saved && !saved.pending) return { ...initial, status: "joined", token: saved.token };
  if (!invite || !talkId || !/^[\w-]+$/.test(invite)) return { ...initial, status: "broken" };
  const access = { talkId, token: invite };
  try {
    if (!saved) {
      const names = await look(access, signal);
      return { ...initial, status: names.open ? "ready" : "used", names };
    }
    await join(access, saved.token, signal);
    rememberElder(talkId, saved.token);
    return { ...initial, status: "joined", token: saved.token };
  } catch (error) {
    const token = elderToken(talkId);
    if (token) return { ...initial, status: "joined", token };
    const status = joinFailure(error);
    if (saved && status === "used" && elderClaim(talkId)?.token === saved.token) rememberElder(talkId, null);
    return { ...initial, status };
  }
}

export function useJoin({ talkId, invite }: { talkId: string; invite: string | null }): JoinPhone & {
  token: string | null; retry: () => void;
} {
  const [snapshot, setSnapshot] = useState({ talkId, invite, state: initial });
  const state = snapshot.talkId === talkId && snapshot.invite === invite ? snapshot.state : initial;
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt(n => n + 1);

  useEffect(() => {
    const controller = new AbortController();
    void openInvite(talkId, invite, controller.signal).then(next => {
      if (!controller.signal.aborted) setSnapshot({ talkId, invite, state: next });
    });
    return () => controller.abort();
  }, [talkId, invite, attempt]);

  function accept() {
    if (state.status !== "ready" || !invite) return;
    unlock();
    beginClaim(talkId);
    setSnapshot({ talkId, invite, state: { ...state, status: "joining" } });
    retry();
  }

  return { ...state, join: accept, retry };
}
