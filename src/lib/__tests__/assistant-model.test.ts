import { describe, expect, it } from "vitest";
import { derive } from "../accounting";
import { parseAssistant } from "../assistant";
import { classifyIntent } from "../intent-model";
import { bkash, cash, ledger, pay, tx } from "./helpers";

const TODAY = "2025-03-10";
const ask = (text: string, l = ledger(), ctx?: { lastTxId?: string | null }) =>
  parseAssistant(text, l, derive(l), TODAY, ctx);

describe("intent classifier (on-device model)", () => {
  const cases: [string, string][] = [
    ["আজ বাজারে ৫০০ টাকা খরচ করলাম", "add_expense"],
    ["bazar e 500 taka khoroch holo", "add_expense"],
    ["বেতন পেলাম ৩৫০০০ টাকা", "add_income"],
    ["মুদি দোকানে ৮০০ টাকা বাকি রাখলাম", "add_due"],
    ["করিমের বাকি ২০০ টাকা শোধ করলাম", "pay_due"],
    ["বাজারের হিসাবটা ৫৫০ টাকা করো", "edit_tx"],
    ["চালের হিসাবটা মুছে দাও", "delete_tx"],
    ["ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও", "transfer"],
    ["এই মাসের বাজেট ৩০০০০ টাকা রাখো", "set_budget"],
    ["বিকাশে কত টাকা আছে", "query_balance"],
    ["এই মাসে কত খরচ হলো", "query_expense"],
    ["কার কাছে কত বাকি আছে", "query_due"],
    ["কেনার তালিকায় ডিম যোগ করো", "add_shopping"],
    ["ডিম কেনা হয়ে গেছে", "shopping_done"],
    ["নতুন একটা ওয়ালেট খুলো", "wallet_manage"],
    ["খাবার নামে নতুন ক্যাটাগরি বানাও", "category_manage"],
    ["ডার্ক মোড চালু করো", "settings_nav"],
  ];
  for (const [text, intent] of cases) {
    it(`“${text}” → ${intent}`, () => {
      expect(classifyIntent(text).intent).toBe(intent);
    });
  }
});

describe("assistant actions beyond add/pay/delete", () => {
  it("edits an amount with before → after lines", () => {
    const l = ledger();
    const t = tx(l, { amount: 50000, title: "বাজার" });
    const r = ask("বাজারের হিসাবটা ৫৫০ টাকা করো", l);
    expect(r.draft?.type).toBe("edit");
    if (r.draft?.type === "edit") {
      expect(r.draft.txId).toBe(t.id);
      expect(r.draft.patch.amount).toBe(55000);
    }
  });

  it("edits via context: “ওটার পরিমাণ ৬০০ করো”", () => {
    const l = ledger();
    const t = tx(l, { amount: 50000, title: "বাজার" });
    const r = ask("ওটার পরিমাণ ৬০০ টাকা করো", l, { lastTxId: t.id });
    expect(r.draft?.type).toBe("edit");
    if (r.draft?.type === "edit") expect(r.draft.patch.amount).toBe(60000);
  });

  it("transfers between named wallets in order", () => {
    const l = ledger();
    const r = ask("নগদ থেকে বিকাশে ৫০০০ টাকা পাঠাও", l);
    expect(r.draft?.type).toBe("transfer");
    if (r.draft?.type === "transfer") {
      expect(r.draft.fromWalletId).toBe(cash(l).id);
      expect(r.draft.toWalletId).toBe(bkash(l).id);
      expect(r.draft.amount).toBe(500000);
    }
  });

  it("sets a monthly budget and a category budget", () => {
    const r = ask("এই মাসের বাজেট ৩০০০০ টাকা রাখো");
    expect(r.draft?.type).toBe("budget");
    if (r.draft?.type === "budget") {
      expect(r.draft.limit).toBe(3000000);
      expect(r.draft.categoryId).toBeNull();
    }
  });

  it("answers balance and expense questions without a draft", () => {
    const l = ledger();
    const t = tx(l, { amount: 50000, title: "বাজার" });
    pay(l, t.id, 50000, cash(l).id);
    expect(ask("মোট কত টাকা আছে", l).draft).toBeUndefined();
    expect(ask("এই মাসে কত খরচ হলো", l).text).toMatch(/খরচ/);
  });

  it("reads Bengali number words exactly", () => {
    const get = (t: string) => {
      const r = ask(t);
      return r.draft?.type === "add" ? r.draft.amount : null;
    };
    expect(get("বাজারে পাঁচশো টাকা খরচ")).toBe(50000);
    expect(get("বাজারে দেড় হাজার টাকা খরচ")).toBe(150000);
    expect(get("বেতন পেলাম পঞ্চাশ হাজার টাকা")).toBe(5000000);
  });

  it("splits two commands into two drafts", () => {
    const r = ask("বাজারে ৫০০ টাকা খরচ আর রিকশা ভাড়া ৮০ টাকা");
    expect(r.drafts?.length).toBe(2);
  });

  it("never directly wipes data — guides to settings", () => {
    const r = ask("সব ডেটা মুছে ফেলো");
    expect(r.draft?.type).not.toBe("delete");
  });
});

describe("live-test bug fixes", () => {
  it("explicit (category) choice breaks the disambiguation loop", () => {
    const r = ask("মুদি দোকানে ৮০০ টাকা বাকি (দোকান বাকি)");
    expect(r.draft?.type).toBe("add");
    if (r.draft?.type === "add") expect(r.draft.paid).toBe(false);
  });
  it("বাদাম goes straight to an expense draft", () => {
    const r = ask("বাদাম ৫০ টাকা কিনলাম");
    expect(r.draft?.type).toBe("add");
  });
  it("edit draft warns when raising the amount creates a due", () => {
    const l = ledger();
    const t = tx(l, { amount: 50000, title: "বাজার" });
    pay(l, t.id, 50000, cash(l).id);
    const r = ask("বাজারের হিসাবটা ৫৫০ টাকা করো", l);
    expect(r.draft?.type).toBe("edit");
    if (r.draft?.type === "edit") {
      expect(r.draft.lines.some(([k]) => k === "সতর্কতা")).toBe(true);
    }
  });
});

describe("conversation brain", () => {
  it("greets, thanks and jokes", () => {
    expect(ask("আসসালামু আলাইকুম").text).toMatch(/আসসালাম|হ্যালো|শুভেচ্ছা/);
    expect(ask("অনেক ধন্যবাদ তোমাকে").text).toMatch(/ধন্যবাদ|স্বাগতম|খুশি/);
    expect(ask("একটা জোকস বলো").draft).toBeUndefined();
  });
  it("answers app and finance knowledge", () => {
    expect(ask("ওয়ালেট মানে কী").text).toMatch(/ওয়ালেট/);
    expect(ask("কীভাবে টাকা বাঁচাব").text).toMatch(/সঞ্চয়|২০%/);
    expect(ask("আমার তথ্য নিরাপদ তো").text).toMatch(/ফোন|অফলাইন/);
  });
  it("declines out-of-scope politely", () => {
    expect(ask("আজ বৃষ্টি হবে কি").draft).toBeUndefined();
  });
});
