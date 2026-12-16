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
  if (!input || typeof input !== "object") return ["ফাইলের গঠন সঠিক নয়"];
  const l = input as Partial<Ledger>;
  const arrays = ["wallets", "categories", "transactions", "payments", "transfers", "todos", "budgets", "categoryBudgets"] as const;
  for (const k of arrays) if (!Array.isArray(l[k])) fail(`"${k}" তালিকা পাওয়া যায়নি`);
  if (errors.length) return errors;
  const L = l as Ledger;

  const unique = (name: string, ids: string[]) => {
    if (new Set(ids).size !== ids.length) fail(`${name}-এ ডুপ্লিকেট id আছে`);
  };
  const walletIds = new Set<string>();
  const catIds = new Map<string, string>();
  for (const w of L.wallets) {
    if (!isStr(w?.id) || !isStr(w.name) || !isInt(w.openingPoisha)) fail("ওয়ালেটের তথ্য অসম্পূর্ণ");
    else walletIds.add(w.id);
  }
  for (const c of L.categories) {
    if (!isStr(c?.id) || !isStr(c.name) || (c.kind !== "income" && c.kind !== "expense")) fail("ক্যাটাগরির তথ্য অসম্পূর্ণ");
    else catIds.set(c.id, c.kind);
  }
  unique("ওয়ালেট", L.wallets.map((w) => w?.id));
  unique("ক্যাটাগরি", L.categories.map((c) => c?.id));
  unique("লেনদেন", L.transactions.map((t) => t?.id));

  const txAmount = new Map<string, number>();
  for (const t of L.transactions) {
    if (!isStr(t?.id) || typeof t.title !== "string") fail("লেনদেনের শিরোনাম নেই");
    else if (!isInt(t.amount) || t.amount <= 0) fail(`লেনদেন "${t.title}": পরিমাণ সঠিক নয়`);
    else if (!isValidDate(t.date)) fail(`লেনদেন "${t.title}": তারিখ সঠিক নয়`);
    else if (!catIds.has(t.categoryId)) fail(`লেনদেন "${t.title}": ক্যাটাগরি পাওয়া যায়নি`);
    else if (t.kind !== catIds.get(t.categoryId)) fail(`লেনদেন "${t.title}": ক্যাটাগরির ধরন মেলেনি`);
    else if (t.dueDate && !isValidDate(t.dueDate)) fail(`লেনদেন "${t.title}": শেষ তারিখ সঠিক নয়`);
    else txAmount.set(t.id, t.amount);
  }
  const paid = new Map<string, number>();
  for (const p of L.payments) {
    if (!isStr(p?.id) || !isInt(p.amount) || p.amount <= 0) fail("পরিশোধের পরিমাণ সঠিক নয়");
    else if (!isValidDate(p.date)) fail("পরিশোধের তারিখ সঠিক নয়");
    else if (!txAmount.has(p.txId)) fail("পরিশোধ এমন লেনদেনের সাথে যুক্ত যা নেই");
    else if (!walletIds.has(p.walletId)) fail("পরিশোধ এমন ওয়ালেটের সাথে যুক্ত যা নেই");
    else paid.set(p.txId, (paid.get(p.txId) ?? 0) + p.amount);
  }
  for (const [id, sum] of paid) if (sum > (txAmount.get(id) ?? 0)) fail("কোনো লেনদেনে পরিশোধ মূল পরিমাণের বেশি");
  for (const t of L.transfers) {
    if (!isStr(t?.id) || !isInt(t.amount) || t.amount <= 0 || !isValidDate(t.date)) fail("স্থানান্তরের তথ্য সঠিক নয়");
    else if (!walletIds.has(t.fromWalletId) || !walletIds.has(t.toWalletId) || t.fromWalletId === t.toWalletId) fail("স্থানান্তরের ওয়ালেট সঠিক নয়");
  }
  for (const t of L.todos) {
    if (!isStr(t?.id) || typeof t.title !== "string" || !catIds.has(t.categoryId)) fail("কেনার তালিকার তথ্য সঠিক নয়");
  }
  for (const b of L.budgets) if (!/^\d{4}-\d{2}$/.test(b?.monthKey ?? "") || !isInt(b.limit) || b.limit < 0) fail("বাজেটের তথ্য সঠিক নয়");
  for (const b of L.categoryBudgets) {
    if (!/^\d{4}-\d{2}$/.test(b?.monthKey ?? "") || !isInt(b.limit) || b.limit < 0 || !catIds.has(b.categoryId)) fail("ক্যাটাগরি বাজেটের তথ্য সঠিক নয়");
  }
  return errors;
}

export function parseBackup(text: string): { ledger?: Ledger; errors: string[] } {
  if (text.length > 20_000_000) return { errors: ["ফাইল অতিরিক্ত বড়"] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { errors: ["এটি বৈধ JSON ফাইল নয়"] };
  }
  const b = json as Partial<BackupFile>;
  if (!b || b.app !== "hishab") return { errors: ["এটি হিসাব অ্যাপের ব্যাকআপ ফাইল নয়"] };
  if (b.schema !== 1) return { errors: ["ব্যাকআপের সংস্করণ সমর্থিত নয়"] };
  const errors = validateLedger(b.ledger);
  if (errors.length) return { errors };
  return { ledger: { ...(b.ledger as Ledger), schema: 1 }, errors: [] };
}

export function ledgerCounts(l: Ledger) {
  return {
    transactions: l.transactions.filter((t) => !t.deletedAt).length,
    wallets: l.wallets.length,
    categories: l.categories.length,
    payments: l.payments.length,
    todos: l.todos.filter((t) => !t.deletedAt).length,
  };
}

/** Merge `incoming` into `base`. Same id → newer updatedAt wins; payments/transfers are append-only. */
export function mergeLedgers(base: Ledger, incoming: Ledger): Ledger {
  const mergeBy = <T extends { id: string; updatedAt?: number }>(a: T[], b: T[]) => {
    const map = new Map(a.map((x) => [x.id, x]));
    for (const x of b) {
      const cur = map.get(x.id);
      if (!cur || (x.updatedAt ?? 0) > (cur.updatedAt ?? 0)) map.set(x.id, x);
    }
    return [...map.values()];
  };
  const appendOnly = <T extends { id: string }>(a: T[], b: T[]) => {
    const map = new Map(a.map((x) => [x.id, x]));
    for (const x of b) if (!map.has(x.id)) map.set(x.id, x);
    return [...map.values()];
  };
  const bud = new Map(base.budgets.map((x) => [x.monthKey, x]));
  for (const x of incoming.budgets) if (!bud.has(x.monthKey) || x.updatedAt > bud.get(x.monthKey)!.updatedAt) bud.set(x.monthKey, x);
  const cb = new Map(base.categoryBudgets.map((x) => [x.monthKey + "|" + x.categoryId, x]));
  for (const x of incoming.categoryBudgets) {
    const k = x.monthKey + "|" + x.categoryId;
    if (!cb.has(k) || x.updatedAt > cb.get(k)!.updatedAt) cb.set(k, x);
  }
  return {
    schema: 1,
    wallets: mergeBy(base.wallets, incoming.wallets),
    categories: mergeBy(base.categories, incoming.categories),
    transactions: mergeBy(base.transactions, incoming.transactions),
    payments: appendOnly(base.payments, incoming.payments),
    transfers: appendOnly(base.transfers, incoming.transfers).map((t) => {
      const other = incoming.transfers.find((x) => x.id === t.id);
      return other?.deletedAt && !t.deletedAt ? other : t;
    }),
    todos: mergeBy(base.todos, incoming.todos),
    budgets: [...bud.values()],
    categoryBudgets: [...cb.values()],
    updatedAt: Date.now(),
  };
}
