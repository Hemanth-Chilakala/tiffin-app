"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { openMic, startClip } from "../capture";
import { ClipHold, type HoldClipPhase, type HoldClipProblem } from "../clip-hold";
import { silenceAll } from "../turns";

export type { HoldClipPhase, HoldClipProblem };

/**
 * Hold to record one short clip, let go to get it. It stops itself at the limit, and silence never leaves the page.
 * Nothing is recorded or sent once the page is hidden, `cancel()` is called or the component is gone.
 */
export function useHoldClip({ limitMs, onClip, onProblem }: { limitMs: number; onClip: (clip: Blob) => void; onProblem: (p: HoldClipProblem) => void }) {
  const [phase, setPhase] = useState<HoldClipPhase>("idle");
  const events = { phase: setPhase, clip: onClip, problem: onProblem };
  const hold = useRef<ClipHold | null>(null);
  if (!hold.current) hold.current = new ClipHold({ open: () => openMic("default"), start: startClip, silence: silenceAll }, limitMs, events);
  hold.current.listen(events);

  useEffect(() => {
    const h = hold.current!;
    const onHide = () => document.visibilityState === "hidden" && h.cancel();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      h.cancel();
    };
  }, []);

  const press = useCallback(() => void hold.current!.press(), []);
  const release = useCallback(() => hold.current!.release(), []);
  const cancel = useCallback(() => hold.current!.cancel(), []);
  const level = useCallback(() => hold.current?.level() ?? 0, []);

  return {
    phase,
    press,
    release,
    /** Stops a pending permission, the recording and the microphone, and drops the clip. */
    cancel,
    /** Loudness 0 to 1 while recording; call it inside a frame. */
    level,
  };
}
