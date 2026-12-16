import { describe, expect, it } from "vitest";
import { derive, remainingOf } from "../accounting";
import { findOverpaid, makeBackup, mergeLedgers, parseBackup, validateLedger } from "../backup";
import { transactionsCsv } from "../csv";
import { bkash, cash, ledger, pay, tx } from "./helpers";
import type { Ledger } from "../types";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe("backup import", () => {
  it("round-trips an export", () => {
    const l = ledger();
    const e = tx(l, { amount: 12345 });
    pay(l, e.id, 12345, cash(l).id);
    const parsed = parseBackup(JSON.stringify(makeBackup(l)));
    expect(parsed.errors).toEqual([]);
    expect(parsed.ledger?.transactions).toHaveLength(1);
  });

  it("accepts a file with a UTF-8 BOM and a legacy ledger without payment tombstone fields", () => {
    const l = ledger();
    const e = tx(l, { amount: 500 });
    const p = pay(l, e.id, 500, cash(l).id);
    const legacy = clone(makeBackup(l));
    delete (legacy.ledger.payments[0] as Partial<typeof p>).updatedAt;
    delete (legacy.ledger.payments[0] as Partial<typeof p>).deletedAt;
    const r = parseBackup("\uFEFF" + JSON.stringify(legacy));
    expect(r.errors).toEqual([]);
    const d = derive(r.ledger!);
    expect(remainingOf(d, d.active[0])).toBe(0);
  });

  it("rejects broken / foreign / tampered files with a Bengali message, never throwing", () => {
    expect(parseBackup("{not json").errors[0]).toMatch(/JSON/);
    expect(parseBackup("[]").errors).not.toEqual([]);
    expect(parseBackup(JSON.stringify({ app: "other" })).errors).not.toEqual([]);
    expect(parseBackup(JSON.stringify({ app: "hishab", schema: 99, ledger: {} })).errors[0]).toMatch(/সংস্করণ/);
    const l = ledger();
    tx(l, { amount: 100 });
    const b = clone(makeBackup(l));
    b.ledger.transactions[0].amount = 1.5; // float money must never get in
    expect(parseBackup(JSON.stringify(b)).errors).not.toEqual([]);
    const c = clone(makeBackup(l));
    c.ledger.transactions[0].categoryId = "ghost";
    expect(parseBackup(JSON.stringify(c)).errors).not.toEqual([]);
    const n = clone(makeBackup(l));
    (n.ledger.wallets as unknown[])[0] = null;
    expect(() => parseBackup(JSON.stringify(n))).not.toThrow();
    expect(parseBackup(JSON.stringify(n)).errors).not.toEqual([]);
  });

  it("does not reject an over-paid ledger (it can legitimately arise from a merge)", () => {
    const l = ledger();
    const e = tx(l, { amount: 1000 });
    pay(l, e.id, 1000, cash(l).id);
    pay(l, e.id, 1000, cash(l).id);
    expect(validateLedger(l)).toEqual([]);
    expect(findOverpaid(l)).toEqual([{ txId: e.id, title: e.title, excess: 1000 }]);
  });
});

describe("sync merge", () => {
  const two = () => {
    const base = ledger();
    const e = tx(base, { amount: 50000, dueDirection: "payable" });
    const p = pay(base, e.id, 20000, cash(base).id, { createdAt: 10, updatedAt: 10 });
    return { a: clone(base), b: clone(base), e, p };
  };

  it("a cancelled payment stays cancelled after merging with a stale device (was resurrected before)", () => {
    const { a, b, p } = two();
    const pa = a.payments.find((x) => x.id === p.id)!;
    pa.deletedAt = 500;
    pa.updatedAt = 500;
    for (const merged of [mergeLedgers(a, b), mergeLedgers(b, a)]) {
      const d = derive(merged);
      expect(d.paidByTx.get(p.txId) ?? 0).toBe(0);
      expect(d.balances.get(cash(merged).id)).toBe(0);
    }
  });

  it("an undo of the cancellation (restore) wins over the older tombstone", () => {
    const { a, b, p } = two();
    const pb = b.payments.find((x) => x.id === p.id)!;
    pb.deletedAt = 500; pb.updatedAt = 500;
    const pa = a.payments.find((x) => x.id === p.id)!;
    pa.deletedAt = null; pa.updatedAt = 900; // restored later on device A
    expect(derive(mergeLedgers(b, a)).paidByTx.get(p.txId)).toBe(20000);
  });

  it("legacy payments without updatedAt merge by createdAt and are never dropped", () => {
    const { a, b } = two();
    const extra = pay(a, a.transactions[0].id, 5000, bkash(a).id);
    delete (extra as Partial<typeof extra>).updatedAt;
    const merged = mergeLedgers(b, a);
    expect(merged.payments.map((x) => x.id)).toContain(extra.id);
  });

  it("a restored transfer propagates; a cancelled one stays cancelled", () => {
    const base = ledger();
    base.transfers.push({ id: "t", fromWalletId: cash(base).id, toWalletId: bkash(base).id, amount: 100, date: "2025-03-01", createdAt: 1, updatedAt: 1, deletedAt: null });
    const a = clone(base), b = clone(base);
    a.transfers[0].deletedAt = 10; a.transfers[0].updatedAt = 10;
    expect(mergeLedgers(b, a).transfers[0].deletedAt).toBe(10);
    expect(mergeLedgers(a, b).transfers[0].deletedAt).toBe(10);
    b.transfers[0].deletedAt = null; b.transfers[0].updatedAt = 20; // undo on the other device, later
    expect(mergeLedgers(a, b).transfers[0].deletedAt).toBeNull();
  });

  it("two offline devices both settle the last instalment: merge keeps both, stays valid, clamps display", () => {
    const { a, b, e } = two();
    pay(a, e.id, 30000, cash(a).id);
    pay(b, e.id, 30000, bkash(b).id);
    const merged = mergeLedgers(a, b);
    expect(validateLedger(merged)).toEqual([]);
    const d = derive(merged);
    expect(remainingOf(d, d.txById.get(e.id)!)).toBe(0);
    expect(findOverpaid(merged)).toHaveLength(1);
  });

  it("budget removal (limit 0 tombstone) beats an older limit", () => {
    const a = ledger(), b = ledger();
    b.budgets.push({ monthKey: "2025-03", limit: 100000, updatedAt: 5 });
    a.budgets.push({ monthKey: "2025-03", limit: 0, updatedAt: 9 });
    expect(mergeLedgers(b, a).budgets[0].limit).toBe(0);
  });

  it("merging is idempotent and loses nothing", () => {
    const { a, b } = two();
    tx(a, { amount: 111 });
    tx(b, { amount: 222 });
    const m1 = mergeLedgers(a, b);
    const m2 = mergeLedgers(m1, b);
    expect(m2.transactions.length).toBe(m1.transactions.length);
    expect(m1.transactions.length).toBe(3);
    expect(m2.payments.length).toBe(m1.payments.length);
  });
});

describe("CSV export", () => {
  it("prints exact amounts, quotes commas/newlines and defuses formula injection", () => {
    const l: Ledger = ledger();
    const e = tx(l, { amount: 12345678901, title: '=HYPERLINK("x"),বাজার', note: "line1\nline2" });
    pay(l, e.id, 5, cash(l).id);
    const csv = transactionsCsv(l, derive(l));
    expect(csv).toContain("123456789.01");
    expect(csv).toContain("0.05");
    expect(csv).toContain("\"'=HYPERLINK(\"\"x\"\"),বাজার\"");
    expect(csv).toContain('"line1\nline2"');
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });
});
