import { promises as fs } from "node:fs";
import path from "node:path";

const STALE_MS = 15_000;

/**
 * A cross-process lock: whoever creates the lock file exclusively holds it.
 * A holder that died leaves a stale file, which is taken over after STALE_MS.
 */
export async function withFileLock<T>(target: string, fn: () => Promise<T>, waitMs = 20_000): Promise<T> {
  const lockPath = `${target}.lock`;
  await fs.mkdir(path.dirname(lockPath), { recursive: true });
  const deadline = Date.now() + waitMs;
  let delay = 5;
  for (;;) {
    try {
      const handle = await fs.open(lockPath, "wx");
      await handle.writeFile(`${process.pid} ${new Date().toISOString()}`);
      await handle.close();
      break;
    } catch (err) {
      // On Windows a lock file that is being deleted refuses to open with EPERM: it is still held.
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EEXIST" && code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") throw err;
      await removeIfStale(lockPath);
      if (Date.now() > deadline) throw new Error(`timed out waiting for lock ${path.basename(lockPath)}`);
      await sleep(delay + Math.random() * delay);
      delay = Math.min(delay * 2, 100);
    }
  }
  try {
    return await fn();
  } finally {
    await fs.rm(lockPath, { force: true });
  }
}

async function removeIfStale(lockPath: string): Promise<void> {
  try {
    const stat = await fs.stat(lockPath);
    if (Date.now() - stat.mtimeMs > STALE_MS) await fs.rm(lockPath, { force: true });
  } catch {
    // Gone already.
  }
}

/** Writes through a temporary file and a rename, so readers never see half a file. */
export async function writeFileAtomic(file: string, data: string | Uint8Array): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  await fs.writeFile(tmp, data);
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, file);
      return;
    } catch (err) {
      // Windows refuses a rename while another process has the target open for reading.
      const code = (err as NodeJS.ErrnoException).code;
      if (attempt < 20 && (code === "EPERM" || code === "EACCES" || code === "EBUSY")) {
        await sleep(10 + attempt * 10);
        continue;
      }
      await fs.rm(tmp, { force: true });
      throw err;
    }
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
