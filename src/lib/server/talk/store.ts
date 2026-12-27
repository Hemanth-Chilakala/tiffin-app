import { config } from "../config";
import type { Blob } from "../story/store";
import type { TalkRecord } from "./record";
import { CloudTalkStore } from "./store-cloud";
import { LocalTalkStore } from "./store-local";

/** Talks and their files, kept as stories are: .data/talks/ locally; Firestore ("talks") and the private bucket under talks/<id>/ in the cloud. */
export interface TalkStore {
  create(record: TalkRecord): Promise<void>;
  /** One read, nothing else: the phones poll this. */
  get(id: string): Promise<TalkRecord | null>;
  /**
   * Changes a talk atomically. `fn` must be quick and pure: it may run more than once, and it must never make a paid call.
   * Returns null when the talk no longer exists.
   */
  update(id: string, fn: (record: TalkRecord) => TalkRecord): Promise<TalkRecord | null>;
  /** Removes the talk and every file of it. */
  remove(id: string): Promise<void>;
  putFile(id: string, name: string, file: Blob): Promise<void>;
  getFile(id: string, name: string): Promise<Blob | null>;
  /** A missing file is fine. */
  removeFile(id: string, name: string): Promise<void>;
}

let store: TalkStore | undefined;
let sweeping: NodeJS.Timeout | undefined;
const SWEEP_EVERY_MS = 10 * 60 * 1000;

export function getTalkStore(): TalkStore {
  if (!store) {
    if (config().store === "cloud") store = new CloudTalkStore();
    else {
      const local = new LocalTalkStore();
      store = local;
      // Talks left over from a process that stopped before their time was up go now.
      void local.sweep().catch(() => {});
      sweeping ??= setInterval(() => {
        if (store instanceof LocalTalkStore) void store.sweep().catch(() => {});
      }, SWEEP_EVERY_MS).unref();
    }
  }
  return store;
}

export function setTalkStore(next: TalkStore | undefined): void {
  store = next;
}
