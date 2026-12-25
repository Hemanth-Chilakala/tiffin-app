import { config } from "../config";
import type { StoryRecord } from "./record";
import { CloudStoryStore } from "./store-cloud";
import { LocalStoryStore } from "./store-local";

export interface Blob {
  bytes: Uint8Array;
  mime: string;
}

/** Stories and their files. Local mode keeps them in .data/; cloud mode in Firestore and a private bucket. */
export interface StoryStore {
  create(record: StoryRecord): Promise<void>;
  get(id: string): Promise<StoryRecord | null>;
  /**
   * Changes a story atomically. `fn` must be quick and pure: it may run more than once, and it must never make a paid call.
   * Returns null when the story no longer exists.
   */
  update(id: string, fn: (record: StoryRecord) => StoryRecord): Promise<StoryRecord | null>;
  /** Removes the story and every file derived from it. */
  remove(id: string): Promise<void>;
  putFile(id: string, name: string, file: Blob): Promise<void>;
  getFile(id: string, name: string): Promise<Blob | null>;
  /** Removes one file. A missing file is fine. */
  removeFile(id: string, name: string): Promise<void>;
}

let store: StoryStore | undefined;

export function getStore(): StoryStore {
  store ??= config().store === "cloud" ? new CloudStoryStore() : new LocalStoryStore();
  return store;
}

export function setStore(next: StoryStore | undefined): void {
  store = next;
}

/**
 * Writes a derived file, then confirms the story still exists. If it was deleted meanwhile,
 * the file is removed again so nothing outlives the recording.
 */
export async function putDerivedFile(s: StoryStore, id: string, name: string, file: Blob): Promise<boolean> {
  await s.putFile(id, name, file);
  if (await s.get(id)) return true;
  await s.remove(id);
  return false;
}
