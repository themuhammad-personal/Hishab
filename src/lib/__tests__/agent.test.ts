import { describe, expect, it } from "vitest";
import { derive } from "../accounting";
import { parseAssistant, type Draft } from "../assistant";
import { bkash, cash, ledger, pay, tx } from "./helpers";

const TODAY = "2025-03-10";
const ask = (text: string, l = ledger()) => parseAssistant(text, l, derive(l), TODAY);
const first = (text: string, l = ledger()): Draft | undefined => ask(text, l).draft;

describe("agent — navigation & views run on their own", () => {
  it("opens a page without asking for confirmation", () => {
    const d = first("রিপোর্ট দেখাও");
    expect(d?.type).toBe("navigate");
    expect(d?.auto).toBe(true);
    if (d?.type === "navigate") expect(d.path).toBe("/reports");
  });
  it("switches to last month's report", () => {
    const d = first("গত মাসের রিপোর্ট দেখাও");
    expect(d?.type).toBe("action");
    if (d?.type === "action" && d.action.k === "month") {
      expect(d.action.monthKey).toBe("2025-02");
      expect(d.action.path).toBe("/reports");
    } else throw new Error("expected month action");
  });
  it("a named month resolves to the most recent one", () => {
    const d = first("ডিসেম্বর মাসের হিসাব দেখাও");
    if (d?.type === "action" && d.action.k === "month") expect(d.action.monthKey).toBe("2024-12");
    else throw new Error("expected month action");
  });
  it("search goes to the transactions page with the term", () => {
    const d = first("চাল খুঁজে দাও");
    if (d?.type === "navigate") expect(decodeURIComponent(d.path)).toContain("q=চাল");
    else throw new Error("expected navigate");
  });
  it("questions are not mistaken for navigation", () => {
    const r = ask("এই মাসে কত খরচ হলো");
    expect(r.draft?.type).not.toBe("navigate");
  });
});

describe("agent — everything the UI can do", () => {
  it("restores the latest deleted transaction (draft, needs confirm)", () => {
    const l = ledger();
    const t = tx(l, { amount: 50000, title: "চাল" });
    t.deletedAt = 5000;
    const d = first("মোছা হিসাবটা ফিরিয়ে আনো", l);
    expect(d?.type).toBe("action");
    if (d?.type === "action" && d.action.k === "restore-tx") expect(d.action.txId).toBe(t.id);
    else throw new Error("expected restore");
    expect(d.auto).toBeFalsy();
  });
  it("cancels a payment by the due's name", () => {
    const l = ledger();
    const t = tx(l, { amount: 100000, title: "মুদি", party: "রহিম স্টোর", dueDirection: "payable" });
    const p = pay(l, t.id, 40000, cash(l).id);
    const d = first("রহিম স্টোরের পরিশোধটা বাতিল করো", l);
    if (d?.type === "action" && d.action.k === "delete-payment") expect(d.action.paymentId).toBe(p.id);
    else throw new Error("expected delete-payment");
  });
  it("cancels the latest transfer", () => {
    const l = ledger();
    const id = "tr1";
    l.transfers.push({ id, fromWalletId: cash(l).id, toWalletId: bkash(l).id, amount: 500000, date: TODAY, createdAt: 1 });
    const d = first("বিকাশের ট্রান্সফারটা বাতিল করো", l);
    if (d?.type === "action" && d.action.k === "delete-transfer") expect(d.action.transferId).toBe(id);
    else throw new Error("expected delete-transfer");
  });
  it("turns a shopping item into an expense", () => {
    const l = ledger();
    const cat = l.categories.find((c) => c.kind === "expense")!;
    l.todos.push({ id: "td1", title: "সাবান", categoryId: cat.id, priority: "normal", done: false, createdAt: 1, updatedAt: 1 });
    const d = first("সাবান খরচে তোলো ১২০ টাকা", l);
    if (d?.type === "action" && d.action.k === "todo-convert") {
      expect(d.action.amount).toBe(12000);
      expect(d.action.paid).toBe(true);
    } else throw new Error("expected todo-convert");
  });
  it("fixes a wallet balance by adjusting the opening balance, not by inventing a transaction", () => {
    const l = ledger();
    const w = bkash(l);
    const d = first("বিকাশের ব্যালান্স ৫০০০ টাকা ঠিক করো", l);
    expect(d?.type).toBe("wallet-save");
    if (d?.type === "wallet-save") {
      expect(d.walletId).toBe(w.id);
      expect(d.openingPoisha).toBe(w.openingPoisha + 500000 - (derive(l).balances.get(w.id) ?? 0));
    }
  });
  it("removing a budget is a limit-0 draft", () => {
    const d = first("এই মাসের বাজেট তুলে দাও");
    expect(d?.type).toBe("budget");
    if (d?.type === "budget") expect(d.limit).toBe(0);
  });
  it("exports are automatic, reset is never automatic", () => {
    const b = first("ব্যাকআপ ডাউনলোড করো");
    const r = first("সব ডেটা মুছে ফেলো");
    expect(b?.auto).toBe(true);
    expect(r?.type).toBe("action");
    expect(r?.auto).toBeFalsy();
  });
  it("cloud sync is gone: asking for it explains the backup file instead of pretending", () => {
    const s = ask("এখনই সিঙ্ক করো");
    expect(s.draft).toBeUndefined();
    expect(s.text).toMatch(/সিঙ্ক.*নেই/);
    expect(s.text).toContain("ব্যাকআপ");
  });
  it("theme and digits", () => {
    const t = first("ডার্ক মোড চালু করো");
    expect(t?.type).toBe("settings");
    if (t?.type === "settings") expect(t.patch.theme).toBe("dark");
    const n = first("ইংরেজি সংখ্যা চালু করো");
    if (n?.type === "settings") expect(n.patch.digits).toBe("en");
    else throw new Error("expected settings");
  });
  it("opens the detailed form", () => {
    const d = first("বিস্তারিত ফর্ম খোলো");
    if (d?.type === "action" && d.action.k === "sheet") expect(d.action.sheet).toBe("entry");
    else throw new Error("expected sheet");
  });
  it("answers capability questions", () => {
    expect(ask("তুমি কী কী করতে পারো").text).toContain("পারি");
  });
  it("lists recent transactions", () => {
    const l = ledger();
    tx(l, { amount: 10000, title: "চা" });
    expect(ask("সর্বশেষ ৫টি লেনদেন দেখাও", l).text).toContain("চা");
  });
});

describe("agent — ambiguity keeps the details", () => {
  it("category chips re-include the lifted due date", () => {
    const r = ask("মুদি দোকানে ৮০০ টাকা বাকি ১৫ তারিখে দেব");
    expect(r.suggest?.length).toBeGreaterThan(0);
    expect(r.suggest!.every((x) => x.includes("তারিখে"))).toBe(true);
  });
});

describe("agent — entries carry due date and note", () => {
  it("“১৫ তারিখে দেব” becomes a due date and leaves the title clean", () => {
    const r = ask("মুদি দোকানে ৮০০ টাকা বাকি ১৫ তারিখে দেব (বাজার সদাই)");
    expect(r.draft?.type).toBe("add");
    if (r.draft?.type === "add") {
      expect(r.draft.paid).toBe(false);
      expect(r.draft.dueDate).toBe("2025-03-15");
      expect(r.draft.amount).toBe(80000);
      expect(r.draft.title).not.toContain("তারিখ");
    }
  });
  it("a note is lifted out of the title", () => {
    const r = ask("বাজার ২০০০ টাকা নোট: মাসের বাজার");
    if (r.draft?.type === "add") {
      expect(r.draft.note).toBe("মাসের বাজার");
      expect(r.draft.amount).toBe(200000);
    } else throw new Error("expected add");
  });
  it("“১৫ তারিখে” on a plain paid expense is NOT a due date", () => {
    const r = ask("১৫ তারিখে বাজার ৫০০ টাকা খরচ");
    if (r.draft?.type === "add") expect(r.draft.dueDate ?? null).toBeNull();
  });
});

describe("agent — shopping list priority", () => {
  it("“জরুরি” on a list item sets high priority and stays out of the title", () => {
    const r = ask("কেনার তালিকায় সাবান জরুরি");
    if (r.draft?.type === "todo-add") {
      expect(r.draft.priority).toBe("high");
      expect(r.draft.title).not.toContain("জরুরি");
    } else throw new Error("expected todo-add, got " + JSON.stringify(r).slice(0, 200));
  });
});

describe("agent — due questions", () => {
  it("“কার কাছে কত বাকি আছে” lists dues instead of asking for an amount", () => {
    const l = ledger();
    tx(l, { amount: 50000, title: "মুদি", party: "রহিম স্টোর", dueDirection: "payable" });
    const r = ask("কার কাছে কত বাকি আছে", l);
    expect(r.text).toContain("রহিম স্টোর");
  });
});
