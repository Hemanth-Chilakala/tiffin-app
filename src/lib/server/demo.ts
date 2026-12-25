import { promises as fs } from "node:fs";
import path from "node:path";
import { Demo, type Phrase } from "../contracts";

let cached: Demo | null = null;

/** The public demo, kept by the interface in src/content/demo.json. */
export async function loadDemo(): Promise<Demo | null> {
  if (cached) return cached;
  try {
    const text = await fs.readFile(path.join(process.cwd(), "src", "content", "demo.json"), "utf8");
    cached = Demo.parse(JSON.parse(text));
    return cached;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function demoQuestion(id: string): Promise<Phrase | null> {
  const demo = await loadDemo();
  if (!demo) return null;
  const found = [...demo.story.questions, demo.next].find((q) => q.id === id);
  return found ? { te: found.te, roman: found.roman, en: found.en } : null;
}
