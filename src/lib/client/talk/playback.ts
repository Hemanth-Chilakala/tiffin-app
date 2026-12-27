import type { TalkState } from "../../contracts";
import { envelopeAt } from "../envelope";
import { onSilence } from "../turns";
import type { TalkAccess } from "./api";
import { nextVoice, type Phone, type PhoneEvent, type Sound } from "./machine";
import { makeSpeaker, unlock } from "./speaker";

// Share only opaque IDs between tabs. The most recently opened tab owns the speaker.
export function listeningTab(s: TalkState, silence: () => void, opened = performance.timeOrigin + performance.now()) {
  const key = `tiffin.talk.${s.id}.${s.you}`;
  const owner = key + ".tab";
  const tab = `${opened}:${Math.random()}`;
  const heard = new Set<string>();
  let closed = false;
  function reloadHeard() {
    try {
      const ids = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(ids)) for (const id of ids) if (typeof id === "string") heard.add(id);
    } catch { /* The in-memory queue still works. */ }
  }
  reloadHeard();
  try {
    // A slower first poll must not let an older tab take the speaker back.
    const previous = Number(localStorage.getItem(owner)?.split(":")[0]);
    if (!(previous > opened)) localStorage.setItem(owner, tab);
  } catch {
    // The in-memory queue still works on this visit.
  }

  function owns() {
    if (closed) return false;
    try {
      const latest = localStorage.getItem(owner);
      if (latest) return latest === tab;
      if (document.hidden) return false;
      reloadHeard();
      localStorage.setItem(owner, tab);
      return true;
    } catch {
      return true;
    }
  }

  function changed(e: StorageEvent) {
    if (e.key === owner && !owns()) silence();
  }
  function release() {
    try {
      if (localStorage.getItem(owner) === tab) localStorage.removeItem(owner);
    } catch { /* Storage may be disabled. */ }
  }
  window.addEventListener("storage", changed);
  window.addEventListener("pagehide", release);
  window.addEventListener("focus", owns);

  return {
    heard, owns,
    mark(id: string) {
      heard.add(id);
      try { localStorage.setItem(key, JSON.stringify([...heard])); } catch { /* Memory only. */ }
    },
    close(ended: boolean) {
      closed = true;
      window.removeEventListener("storage", changed);
      window.removeEventListener("pagehide", release);
      window.removeEventListener("focus", owns);
      release();
      try {
        if (ended) localStorage.removeItem(key);
      } catch { /* Storage may be disabled. */ }
    },
  };
}

export function playback(access: TalkAccess, read: () => Phone, dispatch: (e: PhoneEvent) => void) {
  const opened = performance.timeOrigin + performance.now();
  let tab: ReturnType<typeof listeningTab> | null = null;
  const skipped = new Set<string>();
  let failedOnce: string | null = null;
  let audible: string | null = null;
  function heard() {
    if (audible && tab?.owns()) tab.mark(audible);
    audible = null;
  }
  const speaker = makeSpeaker(access, {
    started(sound) {
      if (!tab?.owns()) return stop();
      audible = sound.kind === "voice" ? sound.turnId : null;
      dispatch({ type: "started" });
    },
    blocked: () => dispatch({ type: "blocked" }),
    finished() {
      heard();
      dispatch({ type: "stop" });
      pump();
    },
    failed() {
      audible = null;
      const sound = read().playing;
      // A brief network loss can drop the audio but leave polling alive. Try on the next poll.
      if (sound?.kind === "voice" && !tab?.heard.has(sound.turnId) && failedOnce !== sound.turnId) {
        failedOnce = sound.turnId;
        dispatch({ type: "stop", trouble: "play_failed" });
        return;
      }
      if (sound?.kind === "voice") skipped.add(sound.turnId);
      dispatch({ type: "stop", trouble: "play_failed" });
      pump();
    },
  });

  function stop() {
    audible = null;
    speaker.stop();
    if (read().playing) dispatch({ type: "stop" });
  }
  const unsubscribe = onSilence(stop);

  function play(sound: Sound) {
    const p = read();
    if (!tab?.owns() || document.hidden || p.recording || p.ending || p.gone || !p.state) return;
    if (sound.kind === "line") {
      if (!p.state.line) return;
      if (p.playing?.kind === "line" && p.tapToHear) return speaker.resume();
    } else if (!p.state.turns.some(t => t.id === sound.turnId && t.status === "ready")) return;
    audible = null;
    dispatch({ type: "play", sound });
    void speaker.play(sound);
  }

  function pump() {
    const p = read();
    if (!p.state || p.gone) return;
    tab ??= listeningTab(p.state, stop, opened);
    if (document.hidden || !tab.owns()) return;
    const id = nextVoice(p, new Set([...tab.heard, ...skipped]));
    if (id) play({ turnId: id, kind: "voice" });
  }

  function level() {
    const p = read();
    const sound = p.playing;
    if (sound?.kind !== "voice") return 0;
    const turn = p.state?.turns.find(t => t.id === sound.turnId);
    return envelopeAt(turn?.envelope ?? null, speaker.currentMs());
  }

  function tap() {
    if (!read().playing && tab?.owns()) unlock();
  }
  document.addEventListener("click", tap, true);
  document.addEventListener("keydown", tap, true);

  return {
    stop, pump, play, level,
    interrupt() {
      heard();
      stop();
    },
    resume: () => { if (tab?.owns() && !document.hidden) speaker.resume(); },
    close(ended: boolean) {
      document.removeEventListener("click", tap, true);
      document.removeEventListener("keydown", tap, true);
      unsubscribe();
      stop();
      tab?.close(ended);
    },
  };
}
