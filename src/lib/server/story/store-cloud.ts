import { getFirestore, getStorage } from "../cloud";
import { config } from "../config";
import { isStoryId, type StoryRecord } from "./record";
import type { Blob, StoryStore } from "./store";

const FILE_NAME = /^[a-z0-9_-]{1,40}$/;

/** Records in Firestore ("stories"), files in the private bucket under stories/<id>/. */
export class CloudStoryStore implements StoryStore {
  private async doc(id: string) {
    if (!isStoryId(id)) throw new Error("bad story id");
    return (await getFirestore()).collection("stories").doc(id);
  }

  private async bucket() {
    const name = config().cloud.bucket;
    if (!name) throw new Error("STORAGE_BUCKET is not set");
    return (await getStorage()).bucket(name);
  }

  private objectName(id: string, name: string): string {
    if (!isStoryId(id) || !FILE_NAME.test(name)) throw new Error("bad file name");
    return `stories/${id}/${name}`;
  }

  async create(record: StoryRecord): Promise<void> {
    await (await this.doc(record.id)).create(record);
  }

  async get(id: string): Promise<StoryRecord | null> {
    const snap = await (await this.doc(id)).get();
    return snap.exists ? (snap.data() as StoryRecord) : null;
  }

  async update(id: string, fn: (record: StoryRecord) => StoryRecord): Promise<StoryRecord | null> {
    const ref = await this.doc(id);
    const db = await getFirestore();
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const next = { ...fn(snap.data() as StoryRecord), updatedAt: new Date().toISOString() };
      tx.set(ref, next);
      return next;
    });
  }

  async remove(id: string): Promise<void> {
    const bucket = await this.bucket();
    const files = { prefix: `stories/${id}/`, force: true };
    // If this fails, the record is still there and deleting can be tried again.
    await bucket.deleteFiles(files);
    await (await this.doc(id)).delete();
    // A worker may have saved a file in between. Any later one sees that the record is gone and removes its own.
    await bucket.deleteFiles(files);
  }

  async putFile(id: string, name: string, file: Blob): Promise<void> {
    const bucket = await this.bucket();
    await bucket.file(this.objectName(id, name)).save(Buffer.from(file.bytes), {
      contentType: file.mime,
      resumable: false,
      metadata: { cacheControl: "private, no-store" },
    });
  }

  async removeFile(id: string, name: string): Promise<void> {
    await (await this.bucket()).file(this.objectName(id, name)).delete({ ignoreNotFound: true });
  }

  async getFile(id: string, name: string): Promise<Blob | null> {
    const file = (await this.bucket()).file(this.objectName(id, name));
    try {
      const [bytes] = await file.download();
      const [meta] = await file.getMetadata();
      return { bytes: new Uint8Array(bytes), mime: String(meta.contentType ?? "application/octet-stream") };
    } catch (err) {
      if ((err as { code?: number }).code === 404) return null;
      throw err;
    }
  }
}
