import { getSound, type TalkAccess } from "./api";
import { deadline } from "../api";
import type { Sound } from "./machine";
import { wavBlob } from "./wav";

// A tap to join and the talk that follows must use the same media element.
let speaker: HTMLAudioElement | null = null;
let unlocked = false;

function element() {
  return speaker ??= new Audio();
}

export function unlock() {
  if (unlocked || typeof Audio === "undefined") return;
  const audio = element();
  if (audio.src) return;
  const url = URL.createObjectURL(wavBlob(new Float32Array(800), 16_000));
  audio.src = url;
  void audio.play().then(() => { unlocked = true; }, () => {}).finally(() => {
    if (audio.src === url) {
      audio.pause();
      audio.removeAttribute("src");
    }
    URL.revokeObjectURL(url);
  });
}

export function makeSpeaker(access: TalkAccess, events: {
  started: (sound: Sound) => void;
  finished: () => void;
  blocked: () => void;
  failed: () => void;
}) {
  const audio = element();
  let current: AbortController | null = null;
  let url: string | null = null;
  let timer: ReturnType<typeof setTimeout>;
  let paused: (() => void) | null = null;

  function stop() {
    current?.abort();
    current = null;
    paused = null;
    clearTimeout(timer);
    audio.onended = audio.onerror = audio.onpause = null;
    audio.pause();
    if (url) {
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      url = null;
    }
  }

  async function play(sound: Sound) {
    stop();
    const controller = current = new AbortController();
    const { signal } = controller;
    function fail() {
      if (signal.aborted) return;
      stop();
      events.failed();
    }

    function block() {
      if (signal.aborted || paused) return;
      clearTimeout(timer);
      paused = run;
      events.blocked();
    }

    async function run() {
      paused = null;
      timer = setTimeout(fail, 15_000);
      try {
        await audio.play();
        if (signal.aborted || paused) return;
        clearTimeout(timer);
        unlocked = true;
        events.started(sound);
      } catch (err) {
        if (err instanceof DOMException && err.name === "NotAllowedError") block();
        else fail();
      }
    }

    const limit = deadline(15_000, signal);
    try {
      const blob = await getSound(access, sound, limit.signal);
      limit.done();
      if (signal.aborted) return;
      url = URL.createObjectURL(blob);
      audio.src = url;
      audio.onerror = fail;
      audio.onended = () => {
        if (!audio.ended || signal.aborted) return;
        stop();
        events.finished();
      };
      audio.onpause = () => {
        if (!audio.ended && audio.paused) block();
      };
      await run();
    } catch {
      limit.done();
      fail();
    }
  }

  return { play, stop, resume: () => paused?.(), currentMs: () => audio.paused ? -1 : audio.currentTime * 1000 };
}
