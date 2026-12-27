/**
 * Renders src/content/demo-script.json as labelled synthetic speech with Bulbul v4 Flash, transcribes each clip back
 * with Saaras v4 and writes MP3s plus a manifest of real durations, line times and word times.
 *
 *   SPEND_ACTOR=C STORE=local node --env-file=.env scripts/run-ts.mjs scripts/demo-audio.ts [--audition] [--yes]
 *
 * --audition renders one line in each candidate voice instead, so a person can choose by ear.
 * Without --yes it prints the cost estimate and stops before spending.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { charCost, charCount, PRICE, sttCost } from "../src/lib/server/sarvam/pricing";
import { transcribeClip, type Word } from "../src/lib/server/sarvam/stt";
import { cer, missingWords, normalise } from "../eval/lib/text";
import { assertAllowance, actorSpent } from "./budget";
import { VOICES, synthesise } from "./voice";
import { concat, msOf, silence, writeWav, type Pcm } from "../src/lib/wav";

const ALLOWANCE = 40;
const OUT_DIR = ".scratch/C/demo-audio";
const SAMPLE_RATE = 24000;
const EDGE_MS = 400;
const GAP_MS = 500;
/** Saaras REST takes at most 30 s; longer clips are transcribed in pieces split between lines. */
const STT_CHUNK_MS = 28_000;

const AUDITION_VOICES = (process.env.AUDITION_VOICES || "lavanya_te_narration,mounika_te_narration,kavitha_te_narration,sravani_te_companion").split(",");

const Line = z.object({ id: z.string(), te: z.string(), roman: z.string(), en: z.string() });
const Clip = z.object({ file: z.string(), voice: z.enum(["ammamma", "learner"]), lines: z.array(Line).min(1) });
const Script = z.object({ clips: z.array(Clip).min(1) });

function toMp3(wavPath: string, mp3Path: string): number {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wavPath, "-ac", "1", "-ar", "44100", "-codec:a", "libmp3lame", "-q:a", "4",
    "-metadata", "comment=Synthetic speech (Bulbul v4 Flash), stand-in until the real family recording", mp3Path]);
  const seconds = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3Path], { encoding: "utf8" });
  return Math.round(Number(seconds) * 1000);
}

interface PlacedLine {
  id: string;
  te: string;
  startMs: number;
  endMs: number;
  startSample: number;
  endSample: number;
}

/** Groups lines into pieces of at most STT_CHUNK_MS, cut in the middle of the silence between lines. */
function chunks(lines: PlacedLine[], totalSamples: number, sampleRate: number): Array<{ start: number; end: number }> {
  const cutAfter = (i: number) =>
    i === lines.length - 1 ? totalSamples : Math.round((lines[i]!.endSample + lines[i + 1]!.startSample) / 2);
  const out: Array<{ start: number; end: number }> = [];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const end = cutAfter(i);
    const last = i === lines.length - 1;
    if (last || msOf(sampleRate, cutAfter(i + 1) - start) > STT_CHUNK_MS) {
      out.push({ start, end });
      start = end;
    }
  }
  return out;
}

async function transcribeWhole(pcm: Pcm, lines: PlacedLine[]): Promise<{ text: string; words: Word[] }> {
  const texts: string[] = [];
  const words: Word[] = [];
  for (const piece of chunks(lines, pcm.samples.length, pcm.sampleRate)) {
    const bytes = writeWav({ sampleRate: pcm.sampleRate, samples: pcm.samples.slice(piece.start, piece.end) });
    const offset = piece.start / pcm.sampleRate;
    const result = await transcribeClip(bytes, "audio/wav", msOf(pcm.sampleRate, piece.end - piece.start));
    texts.push(result.text);
    for (const w of result.words) {
      words.push({ text: w.text, start: w.start === null ? null : round3(w.start + offset), end: w.end === null ? null : round3(w.end + offset) });
    }
  }
  return { text: texts.join(" "), words };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

async function audition(script: z.infer<typeof Script>, confirmed: boolean) {
  const line = script.clips.find((c) => c.voice === "ammamma")!.lines[0]!;
  const estimate = AUDITION_VOICES.length * charCost(line.te, PRICE.ttsFlashPerThousandChars);
  await assertAllowance(ALLOWANCE, estimate);
  if (!confirmed) return console.log("Estimate only. Run again with --yes to render.");
  const dir = path.join(OUT_DIR, "audition");
  mkdirSync(dir, { recursive: true });
  for (const speaker of AUDITION_VOICES) {
    const pcm = await synthesise(line.te, { ...VOICES.ammamma, speaker }, SAMPLE_RATE);
    const wavPath = path.join(dir, `${speaker}_pitch${VOICES.ammamma.pitch}.wav`);
    writeFileSync(wavPath, writeWav(pcm));
    const ms = toMp3(wavPath, wavPath.replace(/\.wav$/, ".mp3"));
    console.log(`${speaker}: ${ms} ms for ${charCount(line.te)} characters`);
  }
}

async function render(script: z.infer<typeof Script>, confirmed: boolean) {
  const chars = script.clips.reduce((n, c) => n + c.lines.reduce((m, l) => m + charCount(l.te), 0), 0);
  // Worst case for transcription: every clip at 12 characters a second, plus one second of padding per piece.
  const sttSeconds = script.clips.reduce((n, c) => n + c.lines.reduce((m, l) => m + charCount(l.te) / 6, 0) + 2, 0);
  const estimate = (chars * PRICE.ttsFlashPerThousandChars) / 1000 + sttCost(sttSeconds) + script.clips.length * sttCost(1);
  console.log(`${script.clips.length} clips, ${chars} characters of speech, up to about ${Math.round(sttSeconds)} s to transcribe.`);
  await assertAllowance(ALLOWANCE, estimate);
  if (!confirmed) return console.log("Estimate only. Run again with --yes to render.");

  mkdirSync(OUT_DIR, { recursive: true });
  const before = await actorSpent();
  const manifest = [];
  for (const clip of script.clips) {
    const voice = VOICES[clip.voice];
    const parts: Int16Array[] = [silence(SAMPLE_RATE, EDGE_MS)];
    const placed: PlacedLine[] = [];
    let at = parts[0]!.length;
    for (const [i, line] of clip.lines.entries()) {
      if (i > 0) {
        parts.push(silence(SAMPLE_RATE, GAP_MS));
        at += msToSamples(GAP_MS);
      }
      const pcm = await synthesise(line.te, voice, SAMPLE_RATE);
      parts.push(pcm.samples);
      placed.push({ id: line.id, te: line.te, startSample: at, endSample: at + pcm.samples.length,
        startMs: msOf(SAMPLE_RATE, at), endMs: msOf(SAMPLE_RATE, at + pcm.samples.length) });
      at += pcm.samples.length;
    }
    parts.push(silence(SAMPLE_RATE, EDGE_MS));
    const whole: Pcm = { sampleRate: SAMPLE_RATE, samples: concat(parts) };
    const wavPath = path.join(OUT_DIR, clip.file.replace(/\.mp3$/, ".wav"));
    writeFileSync(wavPath, writeWav(whole));
    const durationMs = toMp3(wavPath, path.join(OUT_DIR, clip.file));
    rmSync(wavPath);

    const heard = await transcribeWhole(whole, placed);
    const scriptText = clip.lines.map((l) => l.te).join(" ");
    const lines = placed.map(({ startSample: _s, endSample: _e, ...line }) => {
      const words = heard.words.filter((w) => w.start !== null && w.start * 1000 >= line.startMs - 150 && w.start * 1000 < line.endMs + 150);
      const heardLine = words.map((w) => w.text).join(" ");
      return { ...line, heardTe: heardLine, cer: round3(cer(line.te, heardLine)), notHeard: missingWords(line.te, heardLine), words };
    });
    manifest.push({
      file: clip.file,
      voice: { role: clip.voice, model: "bulbul:v4-flash", speaker: voice.speaker, pace: voice.pace, pitch: voice.pitch, synthetic: true },
      durationMs,
      lines,
      transcript: { model: "saaras:v4", text: heard.text, cer: round3(cer(scriptText, heard.text)), exact: normalise(scriptText) === normalise(heard.text) },
    });
    console.log(`${clip.file}: ${durationMs} ms, CER ${(cer(scriptText, heard.text) * 100).toFixed(1)}%`);
  }
  const spent = (await actorSpent()) - before;
  writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify({
    note: "Synthetic speech, a stand-in until the real family recording. Times are milliseconds from the start of each MP3. " +
      "Line times come from where each synthesised line was placed; word times come from Saaras v4 transcribing the clip back. " +
      "The same company's models spoke and transcribed, so a close match shows consistency, not that the Telugu is right.",
    renderedAt: new Date().toISOString(),
    creditsSpent: round3(spent),
    clips: manifest,
  }, null, 2) + "\n");
  console.log(`Spent ${spent.toFixed(4)} credits. Manifest: ${OUT_DIR}/manifest.json`);
}

function msToSamples(ms: number): number {
  return Math.round((SAMPLE_RATE * ms) / 1000);
}

const script = Script.parse(JSON.parse(readFileSync("src/content/demo-script.json", "utf8")));
const confirmed = process.argv.includes("--yes");
if (process.argv.includes("--audition")) await audition(script, confirmed);
else await render(script, confirmed);
