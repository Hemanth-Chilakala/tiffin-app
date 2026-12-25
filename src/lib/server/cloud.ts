import type { Firestore } from "@google-cloud/firestore";
import type { Storage } from "@google-cloud/storage";
import { config } from "./config";

let firestore: Firestore | undefined;
let storage: Storage | undefined;

/** Loaded on first use, so local mode never pulls in the Google libraries. */
export async function getFirestore(): Promise<Firestore> {
  if (!firestore) {
    const { Firestore } = await import("@google-cloud/firestore");
    const { project, firestoreDatabase } = config().cloud;
    firestore = new Firestore({
      projectId: project || undefined,
      databaseId: firestoreDatabase || undefined,
      ignoreUndefinedProperties: true,
    });
  }
  return firestore;
}

/** For tests: forget the client so a changed configuration is read again. */
export function resetCloudClients(): void {
  firestore = undefined;
  storage = undefined;
}

export async function getStorage(): Promise<Storage> {
  if (!storage) {
    const { Storage } = await import("@google-cloud/storage");
    storage = new Storage({ projectId: config().cloud.project || undefined });
  }
  return storage;
}
