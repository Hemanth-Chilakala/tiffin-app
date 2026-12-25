// Turns each demo clip into a loudness envelope, so her mouth, brow and steam can follow her voice
// without routing the audio element through Web Audio.
//
//   node scripts/voice-envelope.mjs [folder]        (default: public/demo)
//
// Needs ffmpeg on the PATH. Writes <folder>/envelope/<clip>.json as { fps, values }, about 30 values a second,
// each 0 to 1, normalised per clip. Safe to run again whenever the audio files are replaced.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const FPS = 30;
const RATE = 16000;
const folder = path.resolve(process.argv[2] ?? "public/demo");
const out = path.join(folder, "envelope");

function samples(file) {
  try {
    const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], {
      maxBuffer: 1 << 28,
    });
    return new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
  } catch (error) {
    if (error.code === "ENOENT") throw new Error("ffmpeg was not found on the PATH. Install it, then run this again.");
    throw error;
  }
}

function envelope(pcm) {
  const rms = [];
  for (let k = 0; ; k++) {
    const i = Math.round((k * RATE) / FPS);
    if (i >= pcm.length) break;
    const end = Math.min(pcm.length, Math.round(((k + 1) * RATE) / FPS));
    let sum = 0;
    for (let j = i; j < end; j++) sum += (pcm[j] / 32768) ** 2;
    rms.push(Math.sqrt(sum / Math.max(1, end - i)));
  }
  // Normalise to a loud moment of this clip, not the single loudest frame, so one peak does not flatten the rest.
  const voiced = rms.filter((v) => v > 0.004).sort((a, b) => a - b);
  const ref = voiced.length ? voiced[Math.floor(voiced.length * 0.95)] : 0;
  let level = 0;
  return rms.map((v) => {
    const target = ref > 0 ? Math.min(1, Math.max(0, (v - 0.004) / (ref - 0.004))) : 0;
    // Quick to open, slower to close, like a mouth.
    level += (target - level) * (target > level ? 0.7 : 0.35);
    return Math.round(level * 100) / 100;
  });
}

fs.mkdirSync(out, { recursive: true });
const clips = fs.readdirSync(folder).filter((f) => /\.(mp3|wav|m4a|ogg|webm)$/i.test(f));
if (!clips.length) console.log(`No audio files in ${folder}.`);
for (const file of clips) {
  const values = envelope(samples(path.join(folder, file)));
  const name = file.replace(/\.[^.]+$/, ".json");
  fs.writeFileSync(path.join(out, name), JSON.stringify({ fps: FPS, values }) + "\n");
  const open = values.filter((v) => v > 0.2).length;
  console.log(`${file}: ${values.length} values (${(values.length / FPS).toFixed(1)} s), voiced ${Math.round((open / values.length) * 100)}%`);
}
