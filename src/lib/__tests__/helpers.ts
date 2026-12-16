import { emptyLedger } from "../defaults";
import type { Ledger, Payment, Tx } from "../types";

export function ledger(): Ledger {
  const l = emptyLedger();
  return l;
}

export const cash = (l: Ledger) => l.wallets.find((w) => w.type === "cash")!;
export const bkash = (l: Ledger) => l.wallets.find((w) => w.type === "bkash")!;
export const expCat = (l: Ledger) => l.categories.find((c) => c.kind === "expense")!;
export const incCat = (l: Ledger) => l.categories.find((c) => c.kind === "income")!;

let n = 0;
export function tx(l: Ledger, o: Partial<Tx> & { amount: number }): Tx {
  const t: Tx = {
    id: `tx-${++n}`, kind: "expense", title: "বাজার", categoryId: expCat(l).id, walletId: null,
    date: "2025-03-10", dueDirection: null, createdAt: 1000 + n, updatedAt: 1000 + n, deletedAt: null, ...o,
  };
  l.transactions.push(t);
  return t;
}

export function pay(l: Ledger, txId: string, amount: number, walletId: string, o: Partial<Payment> = {}): Payment {
  const p: Payment = { id: `pay-${++n}`, txId, walletId, amount, date: "2025-03-11", createdAt: 2000 + n, updatedAt: 2000 + n, deletedAt: null, ...o };
  l.payments.push(p);
  return p;
}
