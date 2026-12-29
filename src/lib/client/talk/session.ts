import { ApiError } from "../api";
import { silenceAll } from "../turns";
import { endTalk, failureCode, retryable, sendClip, type TalkAccess, type Upload } from "./api";
import { elderToken, forgetTalk, rememberElder, savedTalk } from "./links";
import { canRecord, goneReason, initialPhone, talkReducer, type ClipKind, type Gone, type Phone, type PhoneEvent, type TalkTrouble } from "./machine";
import { record } from "./mic";
import { playback } from "./playback";
import { pollTalk } from "./poll";
import { unlock } from "./speaker";

function turnKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
}

/** A synchronous reducer lets a press take the speaker away before the next render or fetch completion. */
export function talkSession(access: TalkAccess, render: (phone: Phone) => void) {
  let phone = initialPhone;
  let disposed = false;
  let mic: ReturnType<typeof record> | null = null;
  let pending: AbortController | null = null;
  let retryItem: Upload | null = null;
  let submittedKey: string | null = null;
  let expiry: ReturnType<typeof setTimeout>;
  let deletion: AbortController | null = null;

  function dispatch(e: PhoneEvent) {
    if (disposed) return;
    phone = talkReducer(phone, e);
    render(phone);
  }

  const sound = playback(access, () => phone, dispatch);
  function checkExpiry() {
    if (disposed || !phone.state) return;
    const remaining = Date.parse(phone.state.expiresAt) - Date.now();
    if (!Number.isFinite(remaining)) return;
    clearTimeout(expiry);
    if (remaining <= 0) return finish("expired");
    expiry = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
  }
  const watch = () => pollTalk(access, {
    update(state) {
      dispatch({ type: "poll", state });
      if (state) checkExpiry();
      if (disposed) return;
      // A ready turn can precede its POST response by the whole wait for a question or answer.
      if (state && submittedKey && state.turns.some(t => t.from === state.you && t.key === submittedKey && t.status !== "working")) {
        // Let go of the request without ending it: the server is still working on the question or the answer inside it.
        pending = null;
        retryItem = null;
        submittedKey = null;
        dispatch({ type: "sent" });
      }
      if (state && state[state.you].voiceReady && (phone.sending === "line" || retryItem?.clip === "line")) {
        pending = null;
        retryItem = null;
        dispatch({ type: "sent" });
      }
      sound.pump();
    },
    offline: () => dispatch({ type: "offline" }),
    gone: () => finish(goneReason(phone.state, Date.now())),
  });
  let poll = watch();

  function finish(reason?: Gone) {
    if (reason) {
      dispatch({ type: "gone", reason });
      if (phone.state || savedTalk()?.youngToken === access.token) forgetTalk(access.talkId);
      if (phone.state || elderToken(access.talkId) === access.token) rememberElder(access.talkId, null);
    }
    if (disposed) return;
    disposed = true;
    clearTimeout(expiry);
    poll.stop();
    mic?.close();
    mic = null;
    pending?.abort();
    retryItem = null;
    sound.close(!!reason);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", hide);
    window.removeEventListener("pageshow", checkExpiry);
    window.removeEventListener("focus", checkExpiry);
  }

  function cancel(trouble?: TalkTrouble, playNext = true) {
    if (!mic) return;
    mic.close();
    mic = null;
    dispatch({ type: "cancel", trouble });
    if (playNext) sound.pump();
  }

  function hide() {
    sound.stop();
    cancel("interrupted", false);
  }

  function visibility() {
    if (document.hidden) hide();
    else checkExpiry();
  }
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", checkExpiry);
  window.addEventListener("focus", checkExpiry);

  function begin(clip: ClipKind) {
    if (disposed || document.hidden) return;
    // A press that cannot record leaves what is playing alone.
    if (!canRecord(phone, clip)) return;
    if (phone.playing) sound.interrupt();
    silenceAll();
    unlock();
    retryItem = null;
    submittedKey = null;
    dispatch({ type: "open", clip });
    mic = record(clip, {
      tick: elapsedMs => dispatch({ type: "clock", elapsedMs }),
      failed: cancel,
      release: () => void release(clip),
    });
    void mic.start();
  }

  async function send(item: Upload) {
    const controller = pending = new AbortController();
    submittedKey = item.clip === "turn" ? item.key : null;
    retryItem = null;
    const settled = () => controller.signal.aborted || pending !== controller;
    try {
      const result = await sendClip(access, item, controller.signal);
      if (settled()) return;
      await poll.refresh();
      if (settled()) return;
      const trouble = result && !result.ok ? result.reason ?? "not_clear" : undefined;
      submittedKey = null;
      dispatch({ type: "sent", trouble });
    } catch (err) {
      if (settled()) return;
      const trouble = failureCode(err);
      if (retryable(err)) retryItem = item;
      else submittedKey = null;
      const message = err instanceof ApiError && err.status && trouble !== "upstream" ? err.message : undefined;
      dispatch({ type: "sent", trouble, message, canRetry: !!retryItem });
      void poll.refresh();
    } finally {
      if (pending === controller) pending = null;
    }
  }

  async function release(clip: ClipKind) {
    if (!mic || phone.recording !== clip) return;
    if (document.hidden || phone.opening) return cancel();
    const ending = mic;
    dispatch({ type: "send", clip });
    try {
      const audio = await ending.finish();
      if (ending !== mic) return;
      if (typeof audio === "string") return dispatch({ type: "sent", trouble: audio });
      if (document.hidden) return dispatch({ type: "sent", trouble: "interrupted" });
      void send(clip === "line" ? { clip, audio } : { clip, audio, key: turnKey() });
    } catch {
      if (ending !== mic) return;
      dispatch({ type: "sent", trouble: "unsupported" });
    } finally {
      if (ending === mic) mic = null;
      if (!disposed) sound.pump();
    }
  }

  function retry() {
    if (!retryItem || disposed || pending || phone.ending || mic) return;
    const item = retryItem;
    dispatch({ type: "send", clip: item.clip });
    void send(item);
  }

  async function end() {
    if (deletion || disposed) return;
    const controller = deletion = new AbortController();
    dispatch({ type: "end" });
    poll.stop();
    mic?.close();
    mic = null;
    retryItem = null;
    submittedKey = null;
    pending?.abort();
    sound.stop();
    try {
      await endTalk(access, controller.signal);
      finish("left");
    } catch {
      deletion = null;
      dispatch({ type: "end_failed" });
      if (!disposed) poll = watch();
    }
  }

  return {
    startReading: () => begin("line"), stopReading: () => void release("line"),
    press: () => begin("turn"), release: () => void release("turn"), cancel: () => cancel(),
    playLine: () => sound.play({ kind: "line" }),
    replay: (turnId: string, kind: "voice" | "original") => sound.play({ turnId, kind }),
    resume: sound.resume, level: () => mic?.level() ?? 0, voiceLevel: sound.level,
    retry, end: () => void end(), dispose: () => finish(),
  };
}
