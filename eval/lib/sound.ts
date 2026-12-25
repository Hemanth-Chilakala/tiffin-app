import { execFileSync } from "node:child_process";

/**
 * What the microphone would hear on a real call: her voice through a phone network codec (AMR narrowband, 12.2 kbit/s),
 * out of a small loudspeaker, across a room with a little echo, into a laptop, with steady household noise.
 * It is still a synthetic voice; only the sound is made harder.
 */
export const SOUNDS = {
  clean: { label: "clean", noiseDb: null },
  phone: { label: "phone call on speaker, quiet room", noiseDb: 20 },
  noisy: { label: "phone call on speaker, noisy room", noiseDb: 8 },
} as const;
export type Sound = keyof typeof SOUNDS;

const run = (args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);

export function throughPhone(wavIn: string, wavOut: string, sound: Exclude<Sound, "clean">): void {
  const amr = `${wavOut}.amr`;
  run(["-i", wavIn, "-ar", "8000", "-ac", "1", "-c:a", "libopencore_amrnb", "-b:a", "12.2k", amr]);
  // Speech is levelled to -20 LUFS first, so the noise sits a known distance below it.
  const noise = -20 - SOUNDS[sound].noiseDb;
  run([
    "-i", amr,
    "-f", "lavfi", "-i", `anoisesrc=color=pink:sample_rate=16000:seed=7,loudnorm=I=${Math.max(-70, noise)}:TP=-2`,
    "-filter_complex",
    "[0:a]aresample=16000,highpass=f=350,lowpass=f=3400,aecho=0.8:0.6:23|47:0.28|0.16,loudnorm=I=-20:TP=-2,aresample=16000[v];[1:a]aresample=16000[n];[v][n]amix=inputs=2:duration=first:normalize=0[out]",
    "-map", "[out]", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wavOut,
  ]);
}
