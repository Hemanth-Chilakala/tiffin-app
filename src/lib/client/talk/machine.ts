import type { Doing, Trouble } from "@/components/talk/phone";
import type { TalkState, TalkVoiceResponse } from "../../contracts";
import type { ApiFailure } from "../api";
import type { MicError } from "../capture";

export type TalkTrouble = ApiFailure | MicError["kind"] | NonNullable<TalkVoiceResponse["reason"]>
  | "silent" | "interrupted" | "play_failed" | "end_failed";
export type Gone = "ended" | "expired" | "invalid" | "left";
export type ClipKind = "line" | "turn";
export type Sound = { turnId: string; kind: "voice" | "original" } | { kind: "line" };

export type Phone = {
  state: TalkState | null;
  connection: "ok" | "trying" | "ended" | "expired" | "invalid";
  gone: Gone | null;
  trouble: TalkTrouble | null;
  message: string | null;
  recording: ClipKind | null;
  opening: boolean;
  elapsedMs: number;
  sending: ClipKind | null;
  canRetry: boolean;
  playing: Sound | null;
  tapToHear: boolean;
  ending: boolean;
};

export const initialPhone: Phone = {
  state: null, connection: "trying", gone: null, trouble: null, message: null,
  recording: null, opening: false, elapsedMs: 0, sending: null, canRetry: false, playing: null, tapToHear: false, ending: false,
};

export function phaseOf(p: Phone): Doing {
  if (p.opening) return "asking_mic";
  if (p.recording) return p.recording === "line" ? "reading" : "recording";
  if (p.playing && p.playing.kind !== "line") return "playing";
  if (p.sending === "line") return "checking_voice";
  const s = p.state;
  if (!s || !s[s.you].voiceReady) return "needs_voice";
  if (s.mode === "together" && !(s.young.voiceReady && s.elder.voiceReady)) return "waiting_for_them";
  if (s.mode === "alone" && s.turns.some(t => t.from === "elder" && t.status === "working")) return "waiting_for_them";
  if (p.sending) return "sending";
  return s.turns.some(t => t.from === s.you && t.status === "working") ? "sending" : "ready";
}

export function troubleOf(p: Phone): Trouble | null {
  if (p.connection === "trying" && p.state && !p.trouble) return "offline";
  switch (p.trouble) {
    case null: return null;
    case "denied": case "too_short": case "line_not_heard": case "not_clear": return p.trouble;
    case "no_mic": case "unsupported": return "no_mic";
    case "silent": return "no_speech";
    case "network": case "timeout": return "offline";
    case "conflict": case "rate_limited": return "busy";
    case "budget": case "paused": return "budget";
    default: return "failed";
  }
}

export function canRecord(p: Phone, clip: ClipKind) {
  if (!p.state || p.gone || p.recording || p.sending || p.ending) return false;
  return phaseOf({ ...p, playing: null }) === (clip === "line" ? "needs_voice" : "ready");
}

export function goneReason(state: TalkState | null, now: number): Gone {
  if (!state) return "invalid";
  return Date.parse(state.expiresAt) <= now ? "expired" : "ended";
}

/** Server order wins. An unfinished earlier voice holds the queue even if a later one is ready. */
export function nextVoice(p: Phone, heard: ReadonlySet<string>): string | null {
  const s = p.state;
  if (!s || p.playing || p.recording || p.ending || p.connection !== "ok") return null;
  for (const t of s.turns) {
    if ((s.mode !== "alone" && t.from === s.you) || heard.has(t.id)) continue;
    if (t.status === "working") break;
    if (t.status === "ready") return t.id;
  }
  return null;
}

export type PhoneEvent =
  | { type: "poll"; state: TalkState | null }
  | { type: "offline" }
  | { type: "gone"; reason: Gone }
  | { type: "open"; clip: ClipKind }
  | { type: "clock"; elapsedMs: number }
  | { type: "cancel"; trouble?: TalkTrouble }
  | { type: "send"; clip: ClipKind }
  | { type: "sent"; trouble?: TalkTrouble; canRetry?: boolean; message?: string }
  | { type: "play"; sound: Sound }
  | { type: "blocked" | "started" }
  | { type: "stop"; trouble?: TalkTrouble }
  | { type: "end" | "end_failed" };

export function talkReducer(p: Phone, e: PhoneEvent): Phone {
  if (p.gone) return p;
  switch (e.type) {
    case "poll": {
      const state = e.state && e.state.rev >= (p.state?.rev ?? 0) ? e.state : p.state;
      const trouble = !p.state && p.trouble === "network" ? null : p.trouble;
      return state === p.state && p.connection === "ok" ? p : { ...p, state, trouble, connection: "ok" };
    }
    case "offline": return { ...p, connection: "trying", trouble: p.state ? p.trouble : "network" };
    case "gone": {
      // The closing screen counts turns. It no longer needs the words or voice data.
      const state = p.state && {
        ...p.state, line: null,
        turns: p.state.turns.map(t => ({
          ...t, heard: null, said: null, backEn: null, question: null, envelope: null, voiceMs: null,
        })),
      };
      const connection = e.reason === "left" ? "ended" : e.reason;
      return { ...initialPhone, state: connection === "ended" ? state : null, connection, gone: e.reason };
    }
    case "open":
      return canRecord(p, e.clip)
        ? { ...p, recording: e.clip, opening: true, elapsedMs: 0, playing: null, trouble: null, message: null, canRetry: false } : p;
    case "clock": return p.recording ? { ...p, opening: false, elapsedMs: e.elapsedMs } : p;
    case "cancel": return { ...p, recording: null, sending: null, opening: false, elapsedMs: 0, trouble: e.trouble ?? null };
    case "send":
      return { ...p, recording: null, opening: false, elapsedMs: 0, sending: e.clip, trouble: null, message: null, canRetry: false };
    case "sent": return { ...p, sending: null, trouble: e.trouble ?? null, canRetry: !!e.canRetry, message: e.message ?? null };
    case "play": return p.recording || p.ending ? p : {
      ...p, playing: e.sound, tapToHear: false, trouble: p.trouble === "play_failed" ? null : p.trouble,
    };
    case "blocked": return { ...p, tapToHear: true };
    case "started": return { ...p, tapToHear: false };
    case "stop": return { ...p, playing: null, tapToHear: false, trouble: e.trouble ?? p.trouble };
    case "end": return { ...initialPhone, state: p.state, connection: p.connection, ending: true };
    case "end_failed": return { ...p, ending: false, trouble: "end_failed" };
  }
}
