import { promises as fs } from "node:fs";
import path from "node:path";
import { config } from "../config";
import { withFileLock, writeFileAtomic } from "../lock";
import type { Blob } from "../story/store";
import { expired, isTalkId, type TalkRecord } from "./record";
import type { TalkStore } from "./store";

const FILE_NAME = /^[a-z0-9_-]{1,60}$/;

/**
 * One folder per talk under .data/talks/, so removing a talk is removing its folder. As for stories, every change and
 * the removal hold the talk's lock, kept outside the folder, and nothing is written into a talk that is gone.
 */
export class LocalTalkStore implements TalkStore {
  private dir(id: string): string {
    if (!isTalkId(id)) throw new Error("bad talk id");
    return path.join(config().dataDir, "talks", id);
  }

  private file(id: string, name: string): string {
    if (!FILE_NAME.test(name)) throw new Error("bad file name");
    return path.join(this.dir(id), `${name}.bin`);
  }

  private locked<T>(id: string, fn: () => Promise<T>): Promise<T> {
    if (!isTalkId(id)) throw new Error("bad talk id");
    return withFileLock(path.join(config().dataDir, "talk-locks", id), fn);
  }

  async create(record: TalkRecord): Promise<void> {
    await writeFileAtomic(path.join(this.dir(record.id), "record.json"), JSON.stringify(record));
  }

  async get(id: string): Promise<TalkRecord | null> {
    try {
      return JSON.parse(await fs.readFile(path.join(this.dir(id), "record.json"), "utf8")) as TalkRecord;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async update(id: string, fn: (record: TalkRecord) => TalkRecord): Promise<TalkRecord | null> {
    if (!(await this.get(id))) return null;
    return this.locked(id, async () => {
      const current = await this.get(id);
      if (!current) return null;
      const next = { ...fn(current), updatedAt: new Date().toISOString() };
      await writeFileAtomic(path.join(this.dir(id), "record.json"), JSON.stringify(next));
      return next;
    });
  }

  async remove(id: string): Promise<void> {
    await this.locked(id, () => fs.rm(this.dir(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  }

  /**
   * Removes every talk past its time, closed, or left without a record. The timers that remove talks live in the
   * process, so this runs when the store starts and every few minutes after.
   */
  async sweep(now = Date.now()): Promise<number> {
    let ids: string[];
    try {
      ids = (await fs.readdir(path.join(config().dataDir, "talks"))).filter(isTalkId);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return 0;
      throw err;
    }
    let removed = 0;
    for (const id of ids) {
      try {
        const r = await this.get(id);
        if (r && !expired(r, now)) continue;
        await this.remove(id);
        removed++;
      } catch {
        // A record being written or a folder held open: the next sweep tries again.
      }
    }
    return removed;
  }

  async putFile(id: string, name: string, file: Blob): Promise<void> {
    const target = this.file(id, name);
    await this.locked(id, async () => {
      if (!(await this.get(id))) return;
      await writeFileAtomic(target, file.bytes);
      await writeFileAtomic(`${target}.type`, file.mime);
    });
  }

  async removeFile(id: string, name: string): Promise<void> {
    const target = this.file(id, name);
    await Promise.all([target, `${target}.type`].map((f) => fs.rm(f, { force: true })));
  }

  async getFile(id: string, name: string): Promise<Blob | null> {
    const target = this.file(id, name);
    try {
      const [bytes, mime] = await Promise.all([fs.readFile(target), fs.readFile(`${target}.type`, "utf8")]);
      return { bytes: new Uint8Array(bytes), mime };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }
}
