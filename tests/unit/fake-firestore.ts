import type { Firestore } from "@google-cloud/firestore";

/**
 * Just enough of Firestore for the ledger, with real transaction semantics: reads are recorded with
 * the document's version, and a commit whose reads have changed since is thrown away and retried.
 * Reads wait a random moment, so transactions from two "instances" really interleave.
 */
export class FakeFirestore {
  private docs = new Map<string, { data: unknown; version: number }>();
  /** Transactions currently running; a paid request must never happen while this is above zero. */
  open = 0;
  commits = 0;
  retries = 0;

  collection(name: string) {
    return new FakeCollection(this, name);
  }

  snapshot(path: string) {
    const doc = this.docs.get(path);
    return { exists: doc !== undefined, data: () => structuredClone(doc?.data), version: doc?.version ?? 0 };
  }

  async runTransaction<T>(fn: (tx: FakeTransaction) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 50; attempt++) {
      const tx = new FakeTransaction(this);
      this.open++;
      let result: T;
      try {
        result = await fn(tx);
        // The commit travels over the network too, which is where another instance can get in first.
        await new Promise((r) => setTimeout(r, Math.random() * 3));
      } finally {
        this.open--;
      }
      // Commit check and apply run without awaiting, so they are atomic in this single thread.
      if ([...tx.reads].every(([path, version]) => (this.docs.get(path)?.version ?? 0) === version)) {
        for (const [path, data] of tx.writes) this.docs.set(path, { data: structuredClone(data), version: (this.docs.get(path)?.version ?? 0) + 1 });
        this.commits++;
        return result;
      }
      this.retries++;
    }
    throw new Error("transaction kept conflicting");
  }

  asFirestore(): Firestore {
    return this as unknown as Firestore;
  }
}

class FakeCollection {
  constructor(private db: FakeFirestore, private path: string) {}
  doc(id: string) {
    return new FakeDoc(this.db, `${this.path}/${id}`);
  }
}

class FakeDoc {
  constructor(private db: FakeFirestore, readonly path: string) {}
  collection(name: string) {
    return new FakeCollection(this.db, `${this.path}/${name}`);
  }
  async get() {
    return this.db.snapshot(this.path);
  }
}

class FakeTransaction {
  reads = new Map<string, number>();
  writes = new Map<string, unknown>();
  constructor(private db: FakeFirestore) {}
  async get(ref: FakeDoc) {
    await new Promise((r) => setTimeout(r, Math.random() * 3));
    const snap = this.db.snapshot(ref.path);
    if (!this.reads.has(ref.path)) this.reads.set(ref.path, snap.version);
    return snap;
  }
  set(ref: FakeDoc, data: unknown) {
    this.writes.set(ref.path, data);
  }
}
