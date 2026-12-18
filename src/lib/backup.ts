import { tr } from "./i18n";
import { isValidDate } from "./dates";
import type { Ledger } from "./types";

export interface BackupFile {
  app: "hishab";
  schema: 1;
  exportedAt: string;
  ledger: Ledger;
}

export function makeBackup(ledger: Ledger): BackupFile {
  return { app: "hishab", schema: 1, exportedAt: new Date().toISOString(), ledger };
}

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n);
const isStr = (s: unknown): s is string => typeof s === "string" && s.length > 0;

/** Strict structural + referential validation. Returns a list of problems (empty = valid). */
export function validateLedger(input: unknown): string[] {
  const errors: string[] = [];
  const fail = (m: string) => {
    if (errors.length < 8) errors.push(m);
  };
  if (!input || typeof input !== "object") return [tr("ফাইলের গঠন সঠিক নয়")];
  const l = input as Partial<Ledger>;
  const arrays = ["wallets", "categories", "transactions", "payments", "transfers", "todos", "budgets", "categoryBudgets"] as const;
  for (const k of arrays) if (!Array.isArray(l[k])) fail(tr("\"{0}\" তালিকা পাওয়া যায়নি", k));
  if (errors.length) return errors;
  const L = l as Ledger;

  const unique = (name: string, ids: string[]) => {
    if (new Set(ids).size !== ids.length) fail(tr("{0}-এ ডুপ্লিকেট id আছে", name));
  };
  const walletIds = new Set<string>();
  const catIds = new Map<string, string>();
  for (const w of L.wallets) {
    if (!isStr(w?.id) || !isStr(w.name) || !isInt(w.openingPoisha)) fail(tr("ওয়ালেটের তথ্য অসম্পূর্ণ"));
    else walletIds.add(w.id);
  }
  for (const c of L.categories) {
    if (!isStr(c?.id) || !isStr(c.name) || (c.kind !== "income" && c.kind !== "expense")) fail(tr("ক্যাটাগরির তথ্য অসম্পূর্ণ"));
    else catIds.set(c.id, c.kind);
  }
  unique(tr("ওয়ালেট"), L.wallets.map((w) => w?.id));
  unique(tr("ক্যাটাগরি"), L.categories.map((c) => c?.id));
  unique(tr("লেনদেন"), L.transactions.map((t) => t?.id));

  const txAmount = new Map<string, number>();
  for (const t of L.transactions) {
    if (!isStr(t?.id) || typeof t.title !== "string") fail(tr("লেনদেনের শিরোনাম নেই"));
    else if (!isInt(t.amount) || t.amount <= 0) fail(tr("লেনদেন \"{0}\": পরিমাণ সঠিক নয়", t.title));
    else if (!isValidDate(t.date)) fail(tr("লেনদেন \"{0}\": তারিখ সঠিক নয়", t.title));
    else if (!catIds.has(t.categoryId)) fail(tr("লেনদেন \"{0}\": ক্যাটাগরি পাওয়া যায়নি", t.title));
    else if (t.kind !== catIds.get(t.categoryId)) fail(tr("লেনদেন \"{0}\": ক্যাটাগরির ধরন মেলেনি", t.title));
    else if (t.dueDate && !isValidDate(t.dueDate)) fail(tr("লেনদেন \"{0}\": শেষ তারিখ সঠিক নয়", t.title));
    else txAmount.set(t.id, t.amount);
  }
  for (const p of L.payments) {
    if (!isStr(p?.id) || !isInt(p.amount) || p.amount <= 0) fail(tr("পরিশোধের পরিমাণ সঠিক নয়"));
    else if (!isValidDate(p.date)) fail(tr("পরিশোধের তারিখ সঠিক নয়"));
    else if (!txAmount.has(p.txId)) fail(tr("পরিশোধ এমন লেনদেনের সাথে যুক্ত যা নেই"));
    else if (!walletIds.has(p.walletId)) fail(tr("পরিশোধ এমন ওয়ালেটের সাথে যুক্ত যা নেই"));
  }
  // NOTE: "paid > amount" is deliberately NOT an error. Two devices can each record the
  // last instalment and later be merged through a backup file; that is a real (if odd) state.
  // Rejecting it would make the ledger unloadable. `findOverpaid` reports it instead and
  // accounting clamps the displayed paid/remaining values.
  for (const t of L.transfers) {
    if (!isStr(t?.id) || !isInt(t.amount) || t.amount <= 0 || !isValidDate(t.date)) fail(tr("স্থানান্তরের তথ্য সঠিক নয়"));
    else if (!walletIds.has(t.fromWalletId) || !walletIds.has(t.toWalletId) || t.fromWalletId === t.toWalletId) fail(tr("স্থানান্তরের ওয়ালেট সঠিক নয়"));
  }
  for (const t of L.todos) {
    if (!isStr(t?.id) || typeof t.title !== "string" || !catIds.has(t.categoryId)) fail(tr("কেনার তালিকার তথ্য সঠিক নয়"));
  }
  for (const b of L.budgets) if (!/^\d{4}-\d{2}$/.test(b?.monthKey ?? "") || !isInt(b.limit) || b.limit < 0) fail(tr("বাজেটের তথ্য সঠিক নয়"));
  for (const b of L.categoryBudgets) {
    if (!/^\d{4}-\d{2}$/.test(b?.monthKey ?? "") || !isInt(b.limit) || b.limit < 0 || !catIds.has(b.categoryId)) fail(tr("ক্যাটাগরি বাজেটের তথ্য সঠিক নয়"));
  }
  return errors;
}

export function parseBackup(text: string): { ledger?: Ledger; errors: string[] } {
  if (text.length > 20_000_000) return { errors: [tr("ফাইল অতিরিক্ত বড়")] };
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { errors: [tr("এটি বৈধ JSON ফাইল নয়")] };
  }
  const b = json as Partial<BackupFile>;
  if (!b || b.app !== "hishab") return { errors: [tr("এটি হিসাব অ্যাপের ব্যাকআপ ফাইল নয়")] };
  if (b.schema !== 1) return { errors: [tr("ব্যাকআপের সংস্করণ সমর্থিত নয়")] };
  const errors = validateLedger(b.ledger);
  if (errors.length) return { errors };
  return { ledger: { ...(b.ledger as Ledger), schema: 1 }, errors: [] };
}

export function ledgerCounts(l: Ledger) {
  return {
    transactions: l.transactions.filter((t) => !t.deletedAt).length,
    wallets: l.wallets.length,
    categories: l.categories.length,
    payments: l.payments.filter((p) => !p.deletedAt).length,
    todos: l.todos.filter((t) => !t.deletedAt).length,
  };
}

/** Transactions whose live payments add up to more than the transaction amount. */
export function findOverpaid(l: Ledger): { txId: string; title: string; excess: number }[] {
  const paid = new Map<string, number>();
  for (const p of l.payments) if (!p.deletedAt) paid.set(p.txId, (paid.get(p.txId) ?? 0) + p.amount);
  const out: { txId: string; title: string; excess: number }[] = [];
  for (const t of l.transactions) {
    const sum = paid.get(t.id) ?? 0;
    if (!t.deletedAt && sum > t.amount) out.push({ txId: t.id, title: t.title, excess: sum - t.amount });
  }
  return out;
}

type Stamped = { id: string; createdAt?: number; updatedAt?: number; deletedAt?: number | null };
const effective = (x: Stamped) => x.updatedAt ?? x.createdAt ?? 0;

/**
 * Last-writer-wins by effective timestamp. On an exact tie a tombstone wins, so a
 * cancellation can never be silently undone by a stale copy of the same record.
 */
function pick<T extends Stamped>(cur: T, next: T): T {
  const a = effective(cur);
  const b = effective(next);
  if (b > a) return next;
  if (b === a && next.deletedAt && !cur.deletedAt) return next;
  return cur;
}

function mergeById<T extends Stamped>(a: T[], b: T[]): T[] {
  const map = new Map(a.map((x) => [x.id, x]));
  for (const x of b) {
    const cur = map.get(x.id);
    map.set(x.id, cur ? pick(cur, x) : x);
  }
  return [...map.values()];
}

/**
 * Merge `incoming` into `base`. Every collection is last-writer-wins per id, using
 * tombstones (`deletedAt`) for deletions — including payments and transfers — so that
 * "undo" and "restore" survive merging a backup made on another device. Records that exist on only one
 * side are always kept (nothing is ever dropped by a merge).
 */
export function mergeLedgers(base: Ledger, incoming: Ledger): Ledger {
  const bud = new Map(base.budgets.map((x) => [x.monthKey, x]));
  for (const x of incoming.budgets) {
    const cur = bud.get(x.monthKey);
    if (!cur || x.updatedAt > cur.updatedAt) bud.set(x.monthKey, x);
  }
  const cb = new Map(base.categoryBudgets.map((x) => [x.monthKey + "|" + x.categoryId, x]));
  for (const x of incoming.categoryBudgets) {
    const k = x.monthKey + "|" + x.categoryId;
    const cur = cb.get(k);
    if (!cur || x.updatedAt > cur.updatedAt) cb.set(k, x);
  }
  return {
    schema: 1,
    wallets: mergeById(base.wallets, incoming.wallets),
    categories: mergeById(base.categories, incoming.categories),
    transactions: mergeById(base.transactions, incoming.transactions),
    payments: mergeById(base.payments, incoming.payments),
    transfers: mergeById(base.transfers, incoming.transfers),
    todos: mergeById(base.todos, incoming.todos),
    budgets: [...bud.values()],
    categoryBudgets: [...cb.values()],
    updatedAt: Math.max(base.updatedAt ?? 0, incoming.updatedAt ?? 0, Date.now()),
  };
}

/** Whole days since the last backup file was saved from this device; null = never. */
export function backupAgeDays(lastBackupAt: number, now = Date.now()): number | null {
  return lastBackupAt > 0 ? Math.max(0, Math.floor((now - lastBackupAt) / 86400000)) : null;
}

/**
 * The ledger lives on one device only, so a stale backup is the single real risk to it.
 * A reminder is due when there is something to lose and either no file was ever saved, or
 * the last one is two weeks old and the books have changed since.
 */
export function backupDue(l: Ledger, lastBackupAt: number, now = Date.now()): boolean {
  const records = l.transactions.length + l.transfers.length + l.todos.length;
  if (!records) return false;
  const age = backupAgeDays(lastBackupAt, now);
  if (age == null) return records >= 5;
  return age >= 14 && (l.updatedAt ?? 0) > lastBackupAt;
}
