import { getFirestore, getStorage } from "../cloud";
import { config } from "../config";
import type { Blob } from "../story/store";
import { isTalkId, type TalkRecord } from "./record";
import type { TalkStore } from "./store";

const FILE_NAME = /^[a-z0-9_-]{1,60}$/;

/** Records in Firestore ("talks"), files in the private bucket under talks/<id>/. */
export class CloudTalkStore implements TalkStore {
  private async doc(id: string) {
    if (!isTalkId(id)) throw new Error("bad talk id");
    return (await getFirestore()).collection("talks").doc(id);
  }

  private async bucket() {
    const name = config().cloud.bucket;
    if (!name) throw new Error("STORAGE_BUCKET is not set");
    return (await getStorage()).bucket(name);
  }

  private objectName(id: string, name: string): string {
    if (!isTalkId(id) || !FILE_NAME.test(name)) throw new Error("bad file name");
    return `talks/${id}/${name}`;
  }

  async create(record: TalkRecord): Promise<void> {
    await (await this.doc(record.id)).create(record);
  }

  async get(id: string): Promise<TalkRecord | null> {
    const snap = await (await this.doc(id)).get();
    return snap.exists ? (snap.data() as TalkRecord) : null;
  }

  async update(id: string, fn: (record: TalkRecord) => TalkRecord): Promise<TalkRecord | null> {
    const ref = await this.doc(id);
    const db = await getFirestore();
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const next = { ...fn(snap.data() as TalkRecord), updatedAt: new Date().toISOString() };
      tx.set(ref, next);
      return next;
    });
  }

  async remove(id: string): Promise<void> {
    if (!isTalkId(id)) throw new Error("bad talk id");
    const bucket = await this.bucket();
    const files = { prefix: `talks/${id}/`, force: true };
    // If this fails, the record is still there, marked closed, and the next attempt finishes the job.
    await bucket.deleteFiles(files);
    await (await this.doc(id)).delete();
    // A turn may have saved a file in between; any later one finds the record gone and removes its own.
    await bucket.deleteFiles(files);
  }

  async putFile(id: string, name: string, file: Blob): Promise<void> {
    await (await this.bucket()).file(this.objectName(id, name)).save(Buffer.from(file.bytes), {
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
