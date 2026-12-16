/**
 * Second on-device copy of the ledger, in IndexedDB.
 *
 * The live ledger stays in localStorage (synchronous, so nothing can be lost between a tap
 * and a reload, and every older install keeps working untouched). This vault mirrors it:
 *   - `ledger`      the latest state, used to recover if localStorage is cleared or unreadable;
 *   - `day:<date>`  one copy per day the ledger changed, the last 7 kept, so yesterday's books
 *                   can be brought back after a mistake.
 * Nothing here ever leaves the device. Every function is best-effort and never throws:
 * a browser without IndexedDB (or private mode) simply has no mirror.
 */
const DB = "hishab-vault";
const STORE = "kv";
const KEEP_DAYS = 7;

export interface VaultCopy {
  /** `ledger` or `day:YYYY-MM-DD` */
  key: string;
  at: number;
  /** Raw JSON text of the ledger. */
  raw: string;
}

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> {
  return open().then((db) => new Promise<T | null>((resolve) => {
    if (!db) return resolve(null);
    try {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => { resolve(req ? req.result : null); db.close(); };
      tx.onerror = tx.onabort = () => { resolve(null); db.close(); };
    } catch {
      resolve(null);
      db.close();
    }
  }));
}

/** Mirrors the ledger and keeps one copy per day (the newest state of that day). */
export async function mirrorLedger(raw: string, day: string): Promise<void> {
  const at = Date.now();
  await run("readwrite", (s) => {
    s.put({ key: "ledger", at, raw } satisfies VaultCopy);
    s.put({ key: `day:${day}`, at, raw } satisfies VaultCopy);
  });
  const all = await listDaily();
  const stale = all.slice(KEEP_DAYS);
  if (stale.length) await run("readwrite", (s) => { for (const c of stale) s.delete(c.key); });
}

export function readMirror(): Promise<VaultCopy | null> {
  return run<VaultCopy | undefined>("readonly", (s) => s.get("ledger")).then((v) => (v && typeof v.raw === "string" ? v : null));
}

/** Daily copies, newest first. */
export async function listDaily(): Promise<VaultCopy[]> {
  const all = await run<VaultCopy[]>("readonly", (s) => s.getAll());
  return (all ?? [])
    .filter((c) => typeof c?.key === "string" && c.key.startsWith("day:") && typeof c.raw === "string")
    .sort((a, b) => b.key.localeCompare(a.key));
}

/**
 * Asks the browser not to evict this origin's storage under disk pressure. Installed PWAs
 * and frequently used sites are normally granted this silently.
 */
export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}
