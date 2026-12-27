"use client";

import { useEffect, useRef, useState } from "react";
import type { TalkPhone } from "@/components/talk/phone";
import { useFrame } from "../frame-loop";
import { initialPhone, phaseOf, talkReducer, troubleOf } from "./machine";
import { talkSession } from "./session";
import { limits } from "./wav";

export function useTalk({ talkId, token }: { talkId: string; token: string | null }): TalkPhone {
  const ref = useRef<ReturnType<typeof talkSession> | null>(null);
  const voiceLevel = useRef(0);
  const [snapshot, set] = useState({ talkId, token, phone: initialPhone });
  const p = snapshot.talkId === talkId && snapshot.token === token ? snapshot.phone : initialPhone;

  useEffect(() => {
    if (!talkId || !token) {
      set({ talkId, token, phone: talkReducer(initialPhone, { type: "gone", reason: "invalid" }) });
      return;
    }
    set({ talkId, token, phone: initialPhone });
    const session = ref.current = talkSession({ talkId, token }, phone => set({ talkId, token, phone }));
    return () => {
      ref.current = null;
      session.dispose();
    };
  }, [talkId, token]);

  useFrame(() => { voiceLevel.current = ref.current?.voiceLevel() ?? 0; });
  const limit = p.recording && limits[p.recording];
  return {
    state: p.state, connection: p.connection, endedHere: p.gone === "left", doing: phaseOf(p), trouble: troubleOf(p), message: p.message,
    playing: p.playing?.kind === "line" ? null : p.playing,
    tapToHear: p.tapToHear,
    secondsLeft: limit && p.elapsedMs >= limit.warnMs ? Math.ceil((limit.ms - p.elapsedMs) / 1000) : null,
    level: () => ref.current?.level() ?? 0, voiceLevel,
    startReading: () => ref.current?.startReading(), stopReading: () => ref.current?.stopReading(),
    playLine: () => ref.current?.playLine(),
    press: () => ref.current?.press(), release: () => ref.current?.release(), cancel: () => ref.current?.cancel(),
    resume: () => ref.current?.resume(), replay: (id, kind) => ref.current?.replay(id, kind),
    end: () => ref.current?.end(), canRetry: p.canRetry, retry: () => ref.current?.retry(),
  };
}
