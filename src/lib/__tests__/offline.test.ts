import { describe, expect, it } from "vitest";
import { derive } from "../accounting";
import { backupDue, makeBackup, parseBackup } from "../backup";
import { mergeCsvRows, parseCsv, parseTransactionsCsv, transactionsCsv } from "../csv";
import { banglaDate } from "../dates";
import { listDaily, mirrorLedger, readMirror, requestPersistence } from "../vault";
import { bkash, cash, incCat, ledger, pay, tx } from "./helpers";

/** A ledger that uses every collection, so a round-trip proves nothing is dropped. */
function fullLedger() {
  const l = ledger();
  const paid = tx(l, { amount: 125050, title: "মাসের বাজার", note: "চাল, ডাল", walletId: cash(l).id });
  pay(l, paid.id, 125050, cash(l).id, { date: "2025-03-10" });
  const due = tx(l, { amount: 80000, title: "মুদি", party: "রহিম স্টোর", dueDirection: "payable", dueDate: "2025-03-20" });
  pay(l, due.id, 30000, bkash(l).id);
  const salary = tx(l, { kind: "income", amount: 3500000, title: "বেতন", categoryId: incCat(l).id, walletId: bkash(l).id, date: "2025-03-01" });
  pay(l, salary.id, 3500000, bkash(l).id, { date: "2025-03-01" });
  l.transfers.push({ id: "tr-1", fromWalletId: bkash(l).id, toWalletId: cash(l).id, amount: 500000, date: "2025-03-02", createdAt: 9, updatedAt: 9, deletedAt: null });
  l.todos.push({ id: "td-1", title: "সাবান", categoryId: l.categories.find((c) => c.kind === "expense")!.id, priority: "high", done: false, qtyMilli: 2000, unit: "পিস", estimate: 12000, createdAt: 3, updatedAt: 3 });
  l.budgets.push({ monthKey: "2025-03", limit: 3000000, updatedAt: 4 });
  l.categoryBudgets.push({ monthKey: "2025-03", categoryId: l.categories.find((c) => c.kind === "expense")!.id, limit: 800000, updatedAt: 4 });
  return l;
}

describe("backup file round-trip (the only way data moves between devices)", () => {
  it("JSON export → import returns the identical ledger: every record, balance and due", () => {
    const l = fullLedger();
    const file = JSON.stringify(makeBackup(l), null, 2);
    const back = parseBackup(file);
    expect(back.errors).toEqual([]);
    expect(back.ledger).toEqual(l);
    const a = derive(l);
    const b = derive(back.ledger!);
    expect([...b.balances.entries()]).toEqual([...a.balances.entries()]);
    expect([...b.paidByTx.entries()]).toEqual([...a.paidByTx.entries()]);
  });

  it("a file with a BOM, or exported by an older version without the optional fields, still opens", () => {
    const l = fullLedger();
    for (const p of l.payments) { delete p.updatedAt; delete p.deletedAt; }
    const back = parseBackup("\uFEFF" + JSON.stringify(makeBackup(l)));
    expect(back.errors).toEqual([]);
    expect(back.ledger?.payments.length).toBe(l.payments.length);
  });

  it("a damaged or foreign file is refused whole — nothing is half-imported", () => {
    expect(parseBackup("{not json").ledger).toBeUndefined();
    expect(parseBackup(JSON.stringify({ app: "other", schema: 1, ledger: fullLedger() })).ledger).toBeUndefined();
    const broken = makeBackup(fullLedger());
    broken.ledger.payments[0].txId = "missing";
    const r = parseBackup(JSON.stringify(broken));
    expect(r.ledger).toBeUndefined();
    expect(r.errors.length).toBeGreaterThan(0);
  });
});

describe("CSV round-trip", () => {
  it("export → import into an empty ledger reproduces every transaction, paid amount and wallet", () => {
    const l = fullLedger();
    const csv = transactionsCsv(l, derive(l));
    const parsed = parseTransactionsCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows.length).toBe(3);

    const fresh = ledger();
    const out = mergeCsvRows(fresh, parsed.rows, 1000);
    expect(out.added).toBe(3);
    expect(out.skipped).toBe(0);
    const d = derive(out.ledger);
    const byTitle = (t: string) => out.ledger.transactions.find((x) => x.title === t)!;
    expect(byTitle("মাসের বাজার").amount).toBe(125050);
    expect(byTitle("মাসের বাজার").note).toBe("চাল, ডাল");
    expect(d.paidByTx.get(byTitle("মুদি").id)).toBe(30000);
    expect(byTitle("মুদি").dueDirection).toBe("payable");
    expect(byTitle("মুদি").party).toBe("রহিম স্টোর");
    expect(byTitle("বেতন").kind).toBe("income");
    // the same CSV exported again is byte-identical: nothing was lost on the way
    expect(transactionsCsv(out.ledger, d)).toBe(csv);
  });

  it("importing the same file twice never doubles the books", () => {
    const l = fullLedger();
    const rows = parseTransactionsCsv(transactionsCsv(l, derive(l))).rows;
    const again = mergeCsvRows(l, rows);
    expect(again.added).toBe(0);
    expect(again.skipped).toBe(3);
    expect(again.ledger.transactions.length).toBe(l.transactions.length);
  });

  it("unknown categories and wallets are created by name; quoted commas and formula guards survive", () => {
    const csv = 'তারিখ,ধরন,শিরোনাম,ক্যাটাগরি,মোট (৳),পরিশোধিত (৳),বাকি (৳),ওয়ালেট,দোকান/ব্যক্তি,নোট\r\n2025-04-02,খরচ,"চা, বিস্কুট",আড্ডা,45.50,45.50,0.00,পকেট,,\'=SUM(A1)\r\n';
    const parsed = parseTransactionsCsv(csv);
    expect(parsed.errors).toEqual([]);
    const out = mergeCsvRows(ledger(), parsed.rows);
    expect(out.newCategories).toBe(1);
    expect(out.newWallets).toBe(1);
    const t = out.ledger.transactions[0];
    expect(t.title).toBe("চা, বিস্কুট");
    expect(t.amount).toBe(4550);
    expect(t.note).toBe("=SUM(A1)");
  });

  it("a file with one bad row is refused whole, naming the line", () => {
    const r = parseTransactionsCsv("তারিখ,ধরন,শিরোনাম,মোট (৳)\n2025-04-02,খরচ,চা,20\n2025-13-40,খরচ,ভুল,10\n");
    expect(r.rows).toEqual([]);
    expect(r.errors[0]).toContain("সারি 3");
    expect(parseTransactionsCsv("a,b\n1,2\n").errors.length).toBe(1);
  });

  it("parseCsv handles quotes, doubled quotes and both line endings", () => {
    expect(parseCsv('a,"b ""x""",c\r\n1,"two\nlines",3\n')).toEqual([["a", 'b "x"', "c"], ["1", "two\nlines", "3"]]);
  });
});

describe("backup reminder", () => {
  const DAY = 86400000;
  it("is quiet for an empty book, due when there is data and no file, and again two weeks after the last one", () => {
    const now = 1_800_000_000_000;
    expect(backupDue(ledger(), 0, now)).toBe(false);
    const l = fullLedger();
    l.todos.push({ ...l.todos[0], id: "td-2" });
    l.updatedAt = now - DAY;
    expect(backupDue(l, 0, now)).toBe(true);
    expect(backupDue(l, now - 3 * DAY, now)).toBe(false);
    expect(backupDue(l, now - 20 * DAY, now)).toBe(true);
    l.updatedAt = now - 30 * DAY; // nothing changed since the last file
    expect(backupDue(l, now - 20 * DAY, now)).toBe(false);
  });
});

describe("second on-device copy", () => {
  it("is a silent no-op where IndexedDB does not exist — it can never break the app", async () => {
    await expect(mirrorLedger("{}", "2025-03-10")).resolves.toBeUndefined();
    await expect(readMirror()).resolves.toBeNull();
    await expect(listDaily()).resolves.toEqual([]);
    await expect(requestPersistence()).resolves.toBeNull();
  });
});

describe("বঙ্গাব্দ", () => {
  it("follows the Bangladesh calendar: ১ বৈশাখ on 14 April, ১ পৌষ on 16 December, ১ ফাল্গুন on 14 February", () => {
    expect(banglaDate("2026-04-14")).toMatchObject({ day: 1, month: "বৈশাখ", year: 1433 });
    expect(banglaDate("2026-04-13")).toMatchObject({ day: 30, month: "চৈত্র", year: 1432 });
    expect(banglaDate("2026-12-16")).toMatchObject({ day: 1, month: "পৌষ", year: 1433 });
    expect(banglaDate("2027-02-14")).toMatchObject({ day: 1, month: "ফাল্গুন", year: 1433 });
    expect(banglaDate("2028-03-14")).toMatchObject({ day: 30, month: "ফাল্গুন" }); // leap year
    expect(banglaDate("2027-03-15")).toMatchObject({ day: 1, month: "চৈত্র" });
  });
});
