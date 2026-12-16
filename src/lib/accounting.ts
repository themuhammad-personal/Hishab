import { addDays, monthKeyOf } from "./dates";
import type { Category, Direction, Ledger, Payment, Tx } from "./types";

export interface Derived {
  active: Tx[];
  txById: Map<string, Tx>;
  paymentsByTx: Map<string, Payment[]>;
  paidByTx: Map<string, number>;
  balances: Map<string, number>;
  catById: Map<string, Category>;
}

export function derive(l: Ledger): Derived {
  const active = l.transactions.filter((t) => !t.deletedAt);
  const txById = new Map(l.transactions.map((t) => [t.id, t]));
  const paymentsByTx = new Map<string, Payment[]>();
  const paidByTx = new Map<string, number>();
  for (const p of l.payments) {
    if (p.deletedAt) continue; // cancelled payment (tombstone)
    const arr = paymentsByTx.get(p.txId) ?? [];
    arr.push(p);
    paymentsByTx.set(p.txId, arr);
    paidByTx.set(p.txId, (paidByTx.get(p.txId) ?? 0) + p.amount);
  }
  const balances = new Map<string, number>();
  for (const w of l.wallets) balances.set(w.id, w.openingPoisha);
  for (const p of l.payments) {
    if (p.deletedAt) continue;
    const tx = txById.get(p.txId);
    if (!tx || tx.deletedAt) continue;
    const cur = balances.get(p.walletId);
    if (cur === undefined) continue;
    balances.set(p.walletId, cur + (tx.kind === "income" ? p.amount : -p.amount));
  }
  for (const t of l.transfers) {
    if (t.deletedAt) continue;
    if (balances.has(t.fromWalletId)) balances.set(t.fromWalletId, balances.get(t.fromWalletId)! - t.amount);
    if (balances.has(t.toWalletId)) balances.set(t.toWalletId, balances.get(t.toWalletId)! + t.amount);
  }
  return {
    active,
    txById,
    paymentsByTx,
    paidByTx,
    balances,
    catById: new Map(l.categories.map((c) => [c.id, c])),
  };
}

export const paidOf = (d: Derived, tx: Tx) => Math.min(d.paidByTx.get(tx.id) ?? 0, tx.amount);
export const remainingOf = (d: Derived, tx: Tx) => Math.max(tx.amount - (d.paidByTx.get(tx.id) ?? 0), 0);

export type PayStatus = "paid" | "partial" | "unpaid";
export function statusOf(d: Derived, tx: Tx): PayStatus {
  const paid = paidOf(d, tx);
  if (paid <= 0) return "unpaid";
  if (paid >= tx.amount) return "paid";
  return "partial";
}

export function totalBalance(l: Ledger, d: Derived): number {
  return l.wallets.filter((w) => !w.archived).reduce((s, w) => s + (d.balances.get(w.id) ?? 0), 0);
}

export interface MonthSummary {
  monthKey: string;
  expenseTotal: number;
  expensePaid: number;
  expenseUnpaid: number;
  incomeTotal: number;
  incomeReceived: number;
  incomeUnreceived: number;
  count: number;
}

export function monthSummary(d: Derived, monthKey: string): MonthSummary {
  const s: MonthSummary = {
    monthKey, expenseTotal: 0, expensePaid: 0, expenseUnpaid: 0,
    incomeTotal: 0, incomeReceived: 0, incomeUnreceived: 0, count: 0,
  };
  for (const t of d.active) {
    if (monthKeyOf(t.date) !== monthKey) continue;
    s.count++;
    const paid = paidOf(d, t);
    if (t.kind === "expense") {
      s.expenseTotal += t.amount;
      s.expensePaid += paid;
    } else {
      s.incomeTotal += t.amount;
      s.incomeReceived += paid;
    }
  }
  s.expenseUnpaid = s.expenseTotal - s.expensePaid;
  s.incomeUnreceived = s.incomeTotal - s.incomeReceived;
  return s;
}

export interface CategorySpend {
  categoryId: string;
  amount: number;
  paid: number;
  unpaid: number;
  count: number;
}

export function categorySpend(d: Derived, monthKey: string, kind: "expense" | "income" = "expense"): CategorySpend[] {
  const map = new Map<string, CategorySpend>();
  for (const t of d.active) {
    if (t.kind !== kind || monthKeyOf(t.date) !== monthKey) continue;
    const row = map.get(t.categoryId) ?? { categoryId: t.categoryId, amount: 0, paid: 0, unpaid: 0, count: 0 };
    row.amount += t.amount;
    row.paid += paidOf(d, t);
    row.count++;
    map.set(t.categoryId, row);
  }
  return [...map.values()]
    .map((r) => ({ ...r, unpaid: r.amount - r.paid }))
    .sort((a, b) => b.amount - a.amount);
}

export interface ItemInsight {
  title: string;
  count: number;
  amount: number;
  average: number;
}

export function itemInsights(d: Derived, categoryId: string, monthKey: string): ItemInsight[] {
  const map = new Map<string, { count: number; amount: number }>();
  for (const t of d.active) {
    if (t.categoryId !== categoryId || monthKeyOf(t.date) !== monthKey) continue;
    const key = t.title.trim() || "শিরোনামহীন";
    const r = map.get(key) ?? { count: 0, amount: 0 };
    r.count++;
    r.amount += t.amount;
    map.set(key, r);
  }
  return [...map.entries()]
    .map(([title, r]) => ({ title, count: r.count, amount: r.amount, average: Math.round(r.amount / r.count) }))
    .sort((a, b) => b.amount - a.amount);
}

export interface BudgetState {
  limit: number;
  spent: number;
  remaining: number;
  percent: number;
  warning: "none" | "eighty" | "full";
}

export function budgetState(limit: number, spent: number): BudgetState {
  const percent = limit <= 0 ? 0 : Math.max(0, Math.floor((spent * 100) / limit));
  const warning = limit <= 0 ? "none" : spent >= limit ? "full" : spent * 100 >= limit * 80 ? "eighty" : "none";
  return { limit, spent, remaining: limit - spent, percent, warning };
}

/**
 * Largest-remainder rounding so the shown percentages always add up to 100.
 */
export function largestRemainder(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((v) => (v * 100) / total);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - floors[i] })).sort((a, b) => b.rem - a.rem);
  for (const o of order) {
    if (left <= 0) break;
    floors[o.i]++;
    left--;
  }
  return floors;
}

export function dailyExpenses(d: Derived, endDate: string, days: number): { date: string; amount: number }[] {
  const out: { date: string; amount: number }[] = [];
  const idx = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(endDate, -i);
    idx.set(date, out.length);
    out.push({ date, amount: 0 });
  }
  for (const t of d.active) {
    if (t.kind !== "expense") continue;
    const i = idx.get(t.date);
    if (i !== undefined) out[i].amount += t.amount;
  }
  return out;
}

export interface DueItem {
  tx: Tx;
  direction: Direction;
  remaining: number;
  paid: number;
}

export function dueItems(d: Derived): DueItem[] {
  const out: DueItem[] = [];
  for (const tx of d.active) {
    if (!tx.dueDirection) continue;
    out.push({ tx, direction: tx.dueDirection, remaining: remainingOf(d, tx), paid: paidOf(d, tx) });
  }
  return out;
}

export function openDueTotals(items: DueItem[]) {
  const pay = items.filter((i) => i.direction === "payable" && i.remaining > 0);
  const rec = items.filter((i) => i.direction === "receivable" && i.remaining > 0);
  return {
    payable: pay.reduce((s, i) => s + i.remaining, 0),
    payableCount: pay.length,
    receivable: rec.reduce((s, i) => s + i.remaining, 0),
    receivableCount: rec.length,
  };
}
