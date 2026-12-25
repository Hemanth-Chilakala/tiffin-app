import { promises as fs } from "node:fs";
import path from "node:path";
import { config } from "../config";
import { withFileLock, writeFileAtomic } from "../lock";
import { isStoryId, type StoryRecord } from "./record";
import type { Blob, StoryStore } from "./store";

const FILE_NAME = /^[a-z0-9_-]{1,40}$/;

/** One folder per story under .data/stories/, so deleting a story is deleting its folder. */
export class LocalStoryStore implements StoryStore {
  private dir(id: string): string {
    if (!isStoryId(id)) throw new Error("bad story id");
    return path.join(config().dataDir, "stories", id);
  }

  private recordPath(id: string): string {
    return path.join(this.dir(id), "record.json");
  }

  async create(record: StoryRecord): Promise<void> {
    await writeFileAtomic(this.recordPath(record.id), JSON.stringify(record));
  }

  async get(id: string): Promise<StoryRecord | null> {
    try {
      return JSON.parse(await fs.readFile(this.recordPath(id), "utf8")) as StoryRecord;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async update(id: string, fn: (record: StoryRecord) => StoryRecord): Promise<StoryRecord | null> {
    const file = this.recordPath(id);
    try {
      await fs.access(path.dirname(file));
    } catch {
      return null;
    }
    const result = await withFileLock(file, async () => {
      const current = await this.get(id);
      if (!current) return null;
      const next = { ...fn(current), updatedAt: new Date().toISOString() };
      await writeFileAtomic(file, JSON.stringify(next));
      return next;
    });
    // Deleted while we waited for the lock: do not leave the empty folder behind.
    if (!result) await fs.rm(this.dir(id), { recursive: true, force: true });
    return result;
  }

  async remove(id: string): Promise<void> {
    await fs.rm(this.dir(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }

  async putFile(id: string, name: string, file: Blob): Promise<void> {
    if (!FILE_NAME.test(name)) throw new Error("bad file name");
    const target = path.join(this.dir(id), `${name}.bin`);
    await writeFileAtomic(target, file.bytes);
    await writeFileAtomic(`${target}.type`, file.mime);
  }

  async removeFile(id: string, name: string): Promise<void> {
    if (!FILE_NAME.test(name)) throw new Error("bad file name");
    const target = path.join(this.dir(id), `${name}.bin`);
    await Promise.all([target, `${target}.type`].map((f) => fs.rm(f, { force: true })));
  }

  async getFile(id: string, name: string): Promise<Blob | null> {
    if (!FILE_NAME.test(name)) throw new Error("bad file name");
    const target = path.join(this.dir(id), `${name}.bin`);
    try {
      const [bytes, mime] = await Promise.all([fs.readFile(target), fs.readFile(`${target}.type`, "utf8")]);
      return { bytes: new Uint8Array(bytes), mime };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }
}
