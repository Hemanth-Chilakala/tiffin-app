/**
 * Her loudness over time, made ahead from each demo clip by scripts/voice-envelope.mjs.
 * The audio element is never routed through Web Audio, because that can silence playback on some iPhones.
 */
export type Envelope = { fps: number; values: number[] };

export function isEnvelope(value: unknown): value is Envelope {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<Envelope>;
  return typeof v.fps === "number" && v.fps > 0 && Array.isArray(v.values) && v.values.every((x) => typeof x === "number");
}

/** Loudness 0 to 1 at `timeMs`, blending neighbouring frames so the mouth does not step. No envelope: 0, mouth closed. */
export function envelopeAt(env: Envelope | null, timeMs: number): number {
  if (!env || env.values.length === 0 || !(timeMs >= 0)) return 0;
  const pos = (timeMs / 1000) * env.fps;
  const i = Math.floor(pos);
  if (i >= env.values.length - 1) return i === env.values.length - 1 ? clamp(env.values[i]!) : 0;
  const a = env.values[i]!;
  const b = env.values[i + 1]!;
  return clamp(a + (b - a) * (pos - i));
}

/** Where the envelope for a clip lives: /demo/opening.mp3 -> /demo/envelope/opening.json */
export function envelopeUrl(audioUrl: string): string | null {
  const m = /^(.*\/)([^/]+?)\.[a-z0-9]+$/i.exec(audioUrl);
  return m ? `${m[1]}envelope/${m[2]}.json` : null;
}

export async function loadEnvelope(audioUrl: string): Promise<Envelope | null> {
  const url = envelopeUrl(audioUrl);
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isEnvelope(body) ? body : null;
  } catch {
    return null;
  }
}

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
