import { describe, expect, it } from "vitest";
import { derive } from "../accounting";
import { extractAmount, extractDate, parseAssistant, splitPartial, type Draft } from "../assistant";
import { converse, resolveTurn, yesNo, type DialogueState } from "../dialogue";
import { bkash, cash, expCat, ledger, pay, tx } from "./helpers";

const TODAY = "2025-03-10";
const ask = (text: string, l = ledger(), ctx: DialogueState = {}) => parseAssistant(text, l, derive(l), TODAY, ctx);
const first = (text: string, l = ledger()): Draft | undefined => ask(text, l).draft;

/**
 * Coverage of “everything the UI can do”: each test below is an action that had no
 * natural-language path before v2 (see docs/AUDIT.md §5 for the full table).
 */
describe("মুনশি — gaps closed in v2", () => {
  it("entry with a part-payment: “১০০০ টাকার বাজার, ৬০০ দিলাম”", () => {
    expect(splitPartial("১০০০ টাকার বাজার, ৬০০ দিলাম")).toMatchObject({ total: 100000, paid: 60000 });
    const d = first("১০০০ টাকার বাজার, ৬০০ দিলাম");
    if (d?.type !== "add") throw new Error("expected add");
    expect(d.amount).toBe(100000);
    expect(d.paidAmount).toBe(60000);
    expect(d.walletId).toBeTruthy();
    expect(d.lines.some(([k, v]) => k === "বাকি থাকবে" && v.includes("৪০০"))).toBe(true);
    // two unrelated numbers are still a question, never a guess
    expect(splitPartial("বাজার ৫০০ টাকা আর ২০০ টাকা")).toBeNull();
  });

  it("quantities, counts and dates are never read as money", () => {
    expect(extractAmount("২ কেজি চাল ১৬০ টাকা").poisha).toBe(16000);
    expect(extractAmount("কেনার তালিকায় ২ কেজি চাল").poisha).toBeNull();
    expect(extractAmount("সর্বশেষ ৫টি লেনদেন দেখাও").poisha).toBeNull();
    expect(extractAmount("৫ মার্চ বাজার ৮০০ টাকা").poisha).toBe(80000);
    expect(extractAmount("১৫ তারিখে বাজার ৫০০").poisha).toBe(50000);
    const d = first("২ কেজি চাল ১৬০ টাকা (বাজার সদাই)");
    if (d?.type !== "add") throw new Error("expected add");
    expect(d.qtyMilli).toBe(2000);
    expect(d.unit).toBe("কেজি");
    expect(d.title).toBe("চাল");
  });

  it("explicit dates: “৫ মার্চ”, “মার্চের ৫ তারিখ”, “৮ তারিখে” — the most recent such day, never the future", () => {
    expect(extractDate("৫ মার্চ বাজার ৮০০ টাকা", TODAY)).toBe("2025-03-05");
    expect(extractDate("মার্চের ৫ তারিখ বাজার", TODAY)).toBe("2025-03-05");
    expect(extractDate("২৮ ডিসেম্বর বাজার ৮০০ টাকা", TODAY)).toBe("2024-12-28");
    expect(extractDate("৮ তারিখে বাজার", TODAY)).toBe("2025-03-08");
    expect(extractDate("২৫ তারিখে বাজার", TODAY)).toBe("2025-02-25");
    expect(extractDate("নামে ৫০০ টাকা", TODAY)).toBe(TODAY); // “মে” inside a word is not May
  });

  it("renames a wallet, a category and an entry", () => {
    const l = ledger();
    const w = first("বিকাশ ওয়ালেটের নাম বদলে বিকাশ পার্সোনাল করো", l);
    if (w?.type !== "wallet-save") throw new Error("expected wallet-save");
    expect(w.walletId).toBe(bkash(l).id);
    expect(w.name).toBe("বিকাশ পার্সোনাল");
    expect(w.openingPoisha).toBe(bkash(l).openingPoisha);

    const c = first("বিনোদন ক্যাটাগরির নাম বদলে ঘোরাঘুরি করো", l);
    if (c?.type !== "category-save") throw new Error("expected category-save");
    expect(c.categoryId).toBe(l.categories.find((x) => x.name === "বিনোদন")!.id);
    expect(c.name).toBe("ঘোরাঘুরি");

    const t = tx(l, { amount: 50000, title: "চাল" });
    const e = first("চালের হিসাবের নাম বদলে মিনিকেট চাল করো", l);
    if (e?.type !== "edit") throw new Error("expected edit");
    expect(e.txId).toBe(t.id);
    expect(e.patch.title).toBe("মিনিকেট চাল");
    // creating by name is not a rename
    expect(first("নতুন ওয়ালেট বানাও রকেট নামে", l)?.type).toBe("wallet-save");
  });

  it("changes and clears the last date of a due; adds a note to an entry", () => {
    const l = ledger();
    const t = tx(l, { amount: 100000, title: "মুদি", party: "রহিম স্টোর", dueDirection: "payable", dueDate: "2025-03-12" });
    const d = first("রহিম স্টোরের শেষ তারিখ ২০ তারিখ করো", l);
    if (d?.type !== "edit") throw new Error("expected edit");
    expect(d.txId).toBe(t.id);
    expect(d.patch.dueDate).toBe("2025-03-20");
    const c = first("রহিম স্টোরের শেষ তারিখ তুলে দাও", l);
    if (c?.type !== "edit") throw new Error("expected edit");
    expect(c.patch.dueDate).toBeNull();
    const n = first("মুদির হিসাবে নোট লেখো: মাস শেষে দেব", l);
    if (n?.type !== "edit") throw new Error("expected edit");
    expect(n.patch.note).toBe("মাস শেষে দেব");
  });

  it("shopping list: quantity, remove, untick, read aloud", () => {
    const l = ledger();
    const add = first("কেনার তালিকায় ২ কেজি চিনি যোগ করো", l);
    if (add?.type !== "todo-add") throw new Error("expected todo-add, got " + JSON.stringify(add));
    expect(add.qtyMilli).toBe(2000);
    expect(add.unit).toBe("কেজি");
    expect(add.estimate).toBeNull();

    l.todos.push({ id: "a", title: "সাবান", categoryId: expCat(l).id, priority: "normal", done: false, estimate: 12000, createdAt: 1, updatedAt: 1 });
    l.todos.push({ id: "b", title: "ডিম", categoryId: expCat(l).id, priority: "normal", done: true, createdAt: 2, updatedAt: 2 });
    const del = first("কেনার তালিকা থেকে সাবান বাদ দাও", l);
    if (del?.type !== "todo-delete") throw new Error("expected todo-delete");
    expect(del.todoId).toBe("a");
    const un = first("ডিম আবার কিনতে হবে", l);
    if (un?.type !== "todo-toggle") throw new Error("expected todo-toggle");
    expect(un.done).toBe(false);
    const list = ask("কেনার তালিকায় কী কী আছে", l);
    expect(list.draft).toBeUndefined();
    expect(list.text).toContain("সাবান");
    expect(list.text).not.toContain("ডিম");
  });

  it("copies last month's budget (a draft, never automatic)", () => {
    const l = ledger();
    expect(ask("গত মাসের বাজেট কপি করো", l).draft).toBeUndefined();
    l.budgets.push({ monthKey: "2025-02", limit: 3000000, updatedAt: 1 });
    const d = first("গত মাসের বাজেট কপি করো", l);
    if (d?.type === "action" && d.action.k === "copy-budget") {
      expect(d.action.from).toBe("2025-02");
      expect(d.action.to).toBe("2025-03");
      expect(d.auto).toBeFalsy();
    } else throw new Error("expected copy-budget");
  });

  it("opens the history of a due, an edit form with its record, and filtered transactions", () => {
    const l = ledger();
    const t = tx(l, { amount: 100000, title: "মুদি", party: "রহিম স্টোর", dueDirection: "payable" });
    pay(l, t.id, 40000, cash(l).id);
    const h = first("রহিম স্টোরের পরিশোধের ইতিহাস দেখাও", l);
    if (h?.type === "action" && h.action.k === "sheet") {
      expect(h.action.sheet).toBe("history");
      expect(h.action.id).toBe(t.id);
      expect(h.auto).toBe(true);
    } else throw new Error("expected history sheet");
    const f = first("বিকাশ ওয়ালেটের ফর্ম খোলো", l);
    if (f?.type === "action" && f.action.k === "sheet") {
      expect(f.action.sheet).toBe("wallet");
      expect(f.action.id).toBe(bkash(l).id);
    } else throw new Error("expected wallet form");
    const n = first("বিকাশের লেনদেন দেখাও", l);
    if (n?.type !== "navigate") throw new Error("expected navigate");
    expect(n.path).toContain(`wallet=${bkash(l).id}`);
  });

  it("brings an archived wallet back", () => {
    const l = ledger();
    bkash(l).archived = true;
    const d = first("বিকাশ ওয়ালেট ফিরিয়ে আনো", l);
    if (d?.type !== "wallet-archive") throw new Error("expected wallet-archive");
    expect(d.archived).toBe(false);
  });

  it("file import is a guided hand-off, and chat can be cleared without touching the books", () => {
    const imp = first("ব্যাকআপ থেকে রিস্টোর করব");
    if (imp?.type !== "navigate") throw new Error("expected navigate");
    expect(imp.path).toBe("/settings?do=import");
    expect(ask("ব্যাকআপ থেকে রিস্টোর করব").text).toMatch(/ফাইল.*আপনাকেই/);
    const c = first("চ্যাট মুছে দাও");
    expect(c?.type === "action" && c.action.k === "clear-chat" && c.auto).toBe(true);
  });
});

describe("মুনশি — new questions about the books", () => {
  const book = () => {
    const l = ledger();
    const bazar = l.categories.find((c) => c.name === "বাজার সদাই")!;
    const ride = l.categories.find((c) => c.name === "যাতায়াত ও ভাড়া")!;
    tx(l, { amount: 300000, title: "চাল", categoryId: bazar.id, date: "2025-03-03" });
    tx(l, { amount: 100000, title: "রিকশা", categoryId: ride.id, date: "2025-03-04" });
    tx(l, { amount: 50000, title: "বাস", categoryId: ride.id, date: "2025-02-10" });
    tx(l, { kind: "income", amount: 1000000, title: "বেতন", categoryId: l.categories.find((c) => c.kind === "income")!.id, date: "2025-03-01" });
    tx(l, { amount: 80000, title: "মুদি", party: "করিম স্টোর", dueDirection: "payable", dueDate: "2025-03-05", date: "2025-03-02" });
    return l;
  };
  it("where the money goes, with shares that add up", () => {
    const r = ask("কোন খাতে সবচেয়ে বেশি খরচ", book());
    expect(r.draft).toBeUndefined();
    expect(r.text).toContain("বাজার সদাই");
    expect(r.answer).toBe(true);
  });
  it("what is left this month", () => {
    const r = ask("এই মাসে কত বাঁচল", book());
    expect(r.text).toContain("উদ্বৃত্ত");
    expect(r.text).toMatch(/৫,২০০/);
  });
  it("which dues are late", () => {
    const r = ask("কোন বাকির তারিখ পেরিয়ে গেছে", book());
    expect(r.text).toContain("করিম স্টোর");
    expect(r.text).toContain("৫ দিন দেরি");
  });
  it("the last backup, from context — honest when there is none", () => {
    expect(ask("শেষ ব্যাকআপ কবে নিয়েছি", ledger(), { lastBackupAt: 0 }).text).toContain("এখনো কোনো ব্যাকআপ");
    expect(ask("শেষ ব্যাকআপ কবে নিয়েছি", ledger(), { lastBackupAt: Date.now() - 3 * 86400000 }).text).toContain("৩ দিন আগে");
  });
  it("help for the page in front of the user", () => {
    expect(ask("এই পেজে কী করা যায়", ledger(), { page: "/dues" }).text).toContain("বাকির খাতা");
    expect(ask("এই পেজে কী করা যায়", ledger(), { page: "/budget" }).text).toContain("সীমা");
  });
});

describe("মুনশি — honest about being a small offline model", () => {
  it("says what it is and what it cannot do", () => {
    for (const q of ["তুমি কে", "তোমার সীমাবদ্ধতা কী", "তুমি কি chatgpt"]) {
      const r = ask(q);
      expect(r.draft).toBeUndefined();
      expect(r.text).toMatch(/ছোট|অফলাইন/);
      expect(r.text).toContain("পারি না");
    }
    expect(ask("তুমি কী কী করতে পারো").text).toContain("পারি");
  });
  it("never pretends to sync, and never drafts from gibberish", () => {
    expect(ask("আমার খাতা অন্য ফোনে নেব কীভাবে").text).toContain("ব্যাকআপ ফাইল");
    expect(ask("asdf qwer zxcv").draft).toBeUndefined();
    expect(ask("আজকের আবহাওয়া কেমন").draft).toBeUndefined();
  });
});

describe("conversation — one turn of memory", () => {
  it("yes / no", () => {
    expect(yesNo("হ্যাঁ")).toBe("yes");
    expect(yesNo("ঠিক আছে।")).toBe("yes");
    expect(yesNo("না")).toBe("no");
    expect(yesNo("বাতিল")).toBe("no");
    expect(yesNo("বাজারে ৫০০ টাকা")).toBeNull();
  });
  it("a bare amount completes the command that was missing one", () => {
    const l = ledger();
    const a = converse("রিকশা ভাড়া দিলাম", l, derive(l), {}, TODAY);
    expect(a.reply.ask).toBe("amount");
    const b = converse("৬০", l, derive(l), a.state, TODAY);
    expect(b.reply.draft?.type).toBe("add");
    if (b.reply.draft?.type === "add") expect(b.reply.draft.amount).toBe(6000);
    expect(b.state.pending).toBeNull();
  });
  it("“আর গত মাসে?” and “আর ব্যাংকে?” re-ask the last question with the new scope", () => {
    const l = ledger();
    tx(l, { amount: 70000, title: "বাজার", date: "2025-02-11" });
    const a = converse("এই মাসে কত খরচ হলো", l, derive(l), {}, TODAY);
    expect(a.state.lastQuery).toBeTruthy();
    expect(resolveTurn("আর গত মাসে?", a.state, l)).toBe("গত মাসে কত খরচ হলো");
    const w = converse("বিকাশে কত টাকা আছে", l, derive(l), {}, TODAY);
    const w2 = converse("আর ব্যাংকে?", l, derive(l), w.state, TODAY);
    expect(w2.reply.text).toContain("ব্যাংক হিসাব");
    // an unrelated short message is not twisted into a follow-up
    expect(resolveTurn("ধন্যবাদ", w.state, l)).toBe("ধন্যবাদ");
  });
  it("“আবার” repeats the last confirmed entry", () => {
    const l = ledger();
    expect(resolveTurn("আবার", { lastEntry: "রিকশা ভাড়া ৬০ টাকা" }, l)).toBe("রিকশা ভাড়া ৬০ টাকা");
    expect(resolveTurn("আবার", {}, l)).toBe("আবার");
  });
});
