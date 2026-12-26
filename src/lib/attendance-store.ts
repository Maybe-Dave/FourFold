import type { Draft } from "./attendance-draft";

const DATABASE = "fourfold";
const LISTS = "attendance-lists";

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(LISTS, { keyPath: "listId" });
    };
    request.onsuccess = () => {
      // Lets another tab delete or upgrade the database.
      request.result.onversionchange = () => {
        request.result.close();
        opening = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const database = await open();
  return new Promise<T>((resolve, reject) => {
    // "strict" waits until the ticks are really on the disk, so they survive
    // the phone switching off straight afterwards.
    const transaction = database.transaction(LISTS, mode, {
      durability: "strict",
    });
    const request = action(transaction.objectStore(LISTS));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function readDraft(listId: string): Promise<Draft | null> {
  return (
    (await run<Draft | undefined>("readonly", (store) => store.get(listId))) ??
    null
  );
}

export async function readDrafts(): Promise<Draft[]> {
  return run<Draft[]>("readonly", (store) => store.getAll());
}

export async function saveDraft(draft: Draft): Promise<void> {
  await run("readwrite", (store) => store.put(draft));
}

// Reads and writes in one step, so a tick made in between is never lost.
// The change returns the new draft, or null to delete it.
export async function updateDraft(
  listId: string,
  change: (draft: Draft) => Draft | null
): Promise<void> {
  await run("readwrite", (store) => {
    const reading = store.get(listId) as IDBRequest<Draft | undefined>;
    reading.onsuccess = () => {
      if (!reading.result) return;
      const next = change(reading.result);
      if (next) store.put(next);
      else store.delete(listId);
    };
    return reading;
  });
}

export async function deleteDraft(listId: string): Promise<void> {
  await run("readwrite", (store) => store.delete(listId));
}

export async function deleteAllDrafts(): Promise<void> {
  await run("readwrite", (store) => store.clear());
}
