// Stockage sur le téléphone (IndexedDB), séparé par agent : un téléphone partagé ne mélange pas les enquêtes.
import type { Answers, Definition, Point } from "./form";

import type { Captured } from "./geometry";
export type Downloaded = { formId: string; versionId: string; version: number; definition: Definition };
export type Draft = {
  clientUuid: string; formId: string; versionId: string; definition: Definition; answers: Answers; location?: Point | null; geometry?: Captured | null;
  collectedAt: string; updatedAt: string; state: "draft" | "ready"; correction?: string; error?: string;
};
export type Stored = { id: string; clientUuid: string; blob: Blob; name: string; mime: string };
type Store = "forms" | "drafts" | "files";

export function openStore(userId: string) {
  const opened = new Promise<IDBDatabase>((ok, ko) => {
    const r = indexedDB.open(`sen-collecte-${userId}`, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("forms", { keyPath: "formId" });
      r.result.createObjectStore("drafts", { keyPath: "clientUuid" });
      r.result.createObjectStore("files", { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  const run = async <T>(store: Store, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await opened;
    return new Promise<T>((ok, ko) => {
      const t = db.transaction(store, mode), r = op(t.objectStore(store));
      t.oncomplete = () => ok(r.result);
      t.onabort = t.onerror = () => ko(t.error);
    });
  };
  return {
    all: <T>(s: Store) => run<T[]>(s, "readonly", (x) => x.getAll()),
    put: (s: Store, v: unknown) => run(s, "readwrite", (x) => x.put(v)),
    remove: (s: Store, key: string) => run(s, "readwrite", (x) => x.delete(key)),
  };
}

/** Fonctionne aussi hors contexte sécurisé (accès par adresse IP en réseau local). */
export const uuid = () => globalThis.crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));
