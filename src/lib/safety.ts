/**
 * Safety snapshots: before any operation that can discard the ledger on this device
 * (restore/replace, reset, connecting another sync key, an unreadable stored ledger) the
 * previous raw JSON is parked in localStorage so the user can always get it back.
 */
const KEY = "hishab:safety";
const MAX = 3;

export interface Snapshot {
  at: number;
  reason: string;
  /** Raw JSON text of the ledger exactly as it was stored. */
  raw: string;
}

export function listSnapshots(): Snapshot[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v)
      ? v.filter((x): x is Snapshot => x && typeof x.raw === "string" && typeof x.at === "number")
      : [];
  } catch {
    return [];
  }
}

export function pushSnapshot(reason: string, raw: string | null | undefined): boolean {
  if (!raw) return false;
  let list = [{ at: Date.now(), reason, raw }, ...listSnapshots()].slice(0, MAX);
  // Quota problems must never block the real operation: shrink the history and retry.
  while (list.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
      return true;
    } catch {
      list = list.slice(0, -1);
    }
  }
  return false;
}

export function removeSnapshot(at: number) {
  try {
    localStorage.setItem(KEY, JSON.stringify(listSnapshots().filter((s) => s.at !== at)));
  } catch {
    /* ignore */
  }
}
