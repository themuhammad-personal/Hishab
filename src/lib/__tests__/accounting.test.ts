import { describe, expect, it } from "vitest";
import { budgetState, categorySpend, derive, largestRemainder, monthSummary, openDueTotals, dueItems, paidOf, remainingOf, statusOf, totalBalance } from "../accounting";
import { bkash, cash, ledger, pay, tx } from "./helpers";

describe("wallet balances", () => {
  it("income adds, expense subtracts, only by what was actually paid", () => {
    const l = ledger();
    cash(l).openingPoisha = 100000;
    const e = tx(l, { amount: 30000 });
    pay(l, e.id, 10000, cash(l).id); // partial
    const d = derive(l);
    expect(d.balances.get(cash(l).id)).toBe(90000);
    expect(statusOf(d, e)).toBe("partial");
    expect(remainingOf(d, e)).toBe(20000);
  });

  it("wallet transfers move money but are neither income nor expense", () => {
    const l = ledger();
    cash(l).openingPoisha = 50000;
    l.transfers.push({ id: "t1", fromWalletId: cash(l).id, toWalletId: bkash(l).id, amount: 20000, date: "2025-03-10", createdAt: 1 });
    const d = derive(l);
    expect(d.balances.get(cash(l).id)).toBe(30000);
    expect(d.balances.get(bkash(l).id)).toBe(20000);
    expect(totalBalance(l, d)).toBe(50000); // total unchanged
    const s = monthSummary(d, "2025-03");
    expect(s.expenseTotal + s.incomeTotal).toBe(0);
  });

  it("a cancelled transfer is ignored", () => {
    const l = ledger();
    l.transfers.push({ id: "t1", fromWalletId: cash(l).id, toWalletId: bkash(l).id, amount: 20000, date: "2025-03-10", createdAt: 1, deletedAt: 5 });
    expect(derive(l).balances.get(bkash(l).id)).toBe(0);
  });
});

describe("dues, partial payment and undo", () => {
  it("unpaid expense is a payable and does not touch wallets", () => {
    const l = ledger();
    const e = tx(l, { amount: 50000, dueDirection: "payable" });
    const d = derive(l);
    expect(d.balances.get(cash(l).id)).toBe(0);
    expect(openDueTotals(dueItems(d))).toMatchObject({ payable: 50000, payableCount: 1, receivable: 0 });
    expect(statusOf(d, e)).toBe("unpaid");
    expect(monthSummary(d, "2025-03").expenseUnpaid).toBe(50000); // counted in month spend, still unpaid
  });

  it("cancelling a payment (tombstone) restores the due and the wallet exactly", () => {
    const l = ledger();
    cash(l).openingPoisha = 100000;
    const e = tx(l, { amount: 50000, dueDirection: "payable" });
    const p1 = pay(l, e.id, 20000, cash(l).id);
    pay(l, e.id, 30000, cash(l).id);
    expect(statusOf(derive(l), e)).toBe("paid");
    p1.deletedAt = 9999;
    const d = derive(l);
    expect(remainingOf(d, e)).toBe(20000);
    expect(d.balances.get(cash(l).id)).toBe(100000 - 30000);
    expect(statusOf(d, e)).toBe("partial");
  });

  it("receivable payments add to the wallet", () => {
    const l = ledger();
    const i = tx(l, { kind: "income", categoryId: l.categories.find((c) => c.kind === "income")!.id, amount: 80000, dueDirection: "receivable" });
    pay(l, i.id, 30000, bkash(l).id);
    expect(derive(l).balances.get(bkash(l).id)).toBe(30000);
  });

  it("deleting a transaction removes its effect from wallets, dues and the month", () => {
    const l = ledger();
    const e = tx(l, { amount: 40000 });
    pay(l, e.id, 40000, cash(l).id);
    e.deletedAt = 5;
    const d = derive(l);
    expect(d.balances.get(cash(l).id)).toBe(0);
    expect(monthSummary(d, "2025-03").expenseTotal).toBe(0);
  });

  it("clamps over-payment (possible after a two-device merge) in displayed values", () => {
    const l = ledger();
    const e = tx(l, { amount: 10000, dueDirection: "payable" });
    pay(l, e.id, 10000, cash(l).id);
    pay(l, e.id, 10000, cash(l).id);
    const d = derive(l);
    expect(paidOf(d, e)).toBe(10000);
    expect(remainingOf(d, e)).toBe(0);
    expect(d.balances.get(cash(l).id)).toBe(-20000); // the money really left twice
  });
});

describe("reports", () => {
  it("category spend sums to the month total", () => {
    const l = ledger();
    const [c1, c2] = l.categories.filter((c) => c.kind === "expense");
    tx(l, { amount: 10001, categoryId: c1.id });
    tx(l, { amount: 20002, categoryId: c2.id });
    tx(l, { amount: 5, categoryId: c2.id, date: "2025-04-01" });
    const d = derive(l);
    const rows = categorySpend(d, "2025-03");
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(monthSummary(d, "2025-03").expenseTotal);
  });
  it("largestRemainder always totals exactly 100", () => {
    for (const v of [[1, 1, 1], [33, 33, 34], [1, 2, 3, 4, 5, 6, 7], [999999, 1]]) expect(largestRemainder(v).reduce((a, b) => a + b, 0)).toBe(100);
    expect(largestRemainder([0, 0])).toEqual([0, 0]);
  });
  it("budget warnings trigger at 80% and 100% on integers", () => {
    expect(budgetState(10000, 7999).warning).toBe("none");
    expect(budgetState(10000, 8000).warning).toBe("eighty");
    expect(budgetState(10000, 10000).warning).toBe("full");
    expect(budgetState(0, 500).warning).toBe("none");
  });
});
