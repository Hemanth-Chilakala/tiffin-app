import type { Firestore } from "@google-cloud/firestore";
import type { Storage } from "@google-cloud/storage";
import { config } from "./config";

let firestore: Firestore | undefined;
let storage: Storage | undefined;

/** Loaded on first use, so local mode never pulls in the Google libraries. */
export async function getFirestore(): Promise<Firestore> {
  if (!firestore) {
    const { Firestore } = await import("@google-cloud/firestore");
    firestore = new Firestore({ projectId: config().cloud.project || undefined, ignoreUndefinedProperties: true });
  }
  return firestore;
}

export async function getStorage(): Promise<Storage> {
  if (!storage) {
    const { Storage } = await import("@google-cloud/storage");
    storage = new Storage({ projectId: config().cloud.project || undefined });
  }
  return storage;
}
