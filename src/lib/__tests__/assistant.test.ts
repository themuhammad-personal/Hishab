import { describe, expect, it } from "vitest";
import { derive } from "../accounting";
import { parseAssistant } from "../assistant";
import { cash, ledger, pay, tx } from "./helpers";

const TODAY = "2025-03-10";
const ask = (text: string, l = ledger()) => parseAssistant(text, l, derive(l), TODAY);

describe("intent — whole words only", () => {
  it("“বাদাম ৫০ টাকা” is an expense, not a delete (বাদ ⊂ বাদাম)", () => {
    const r = ask("বাদাম ৫০ টাকা কিনলাম");
    expect(r.draft?.type).not.toBe("delete");
  });
  it("“বাদ” as a whole word still means delete, and only drafts it", () => {
    const l = ledger();
    tx(l, { amount: 50000, title: "চাল" });
    const r = ask("চাল ৫০০ টাকা বাদ দিন", l);
    expect(r.draft?.type).toBe("delete");
  });
  it("“পাবনা”/“পাবলিক” does not make the entry a due", () => {
    const r = ask("পাবনা যাতায়াত ভাড়া ২০০ টাকা");
    if (r.draft?.type === "add") expect(r.draft.paid).toBe(true);
  });
  it("“আয়না” (mirror) is not income", () => {
    const r = ask("আয়না কিনলাম ৩০০ টাকা");
    if (r.draft?.type === "add") expect(r.draft.kind).toBe("expense");
  });
  it("“payload”/“paypal” don't trigger pay", () => {
    const r = ask("paypal ৫০০ টাকা");
    expect(r.draft?.type).not.toBe("pay");
  });
});

describe("amount reading", () => {
  it("reads Bengali digits, হাজার and decimals exactly", () => {
    const get = (t: string) => {
      const r = ask(t);
      return r.draft?.type === "add" ? r.draft.amount : null;
    };
    expect(get("বাজার ৫০০ টাকা")).toBe(50000);
    expect(get("বাজার ১.৫ হাজার টাকা")).toBe(150000);
    expect(get("বাজার ১,২৫০.৫০ টাকা")).toBe(125050);
    expect(get("বাজার ১.১৫ হাজার টাকা")).toBe(115000);
  });
  it("asks instead of guessing when there are several numbers or a sub-poisha fraction", () => {
    expect(ask("বাজার ৫০০ টাকা আর ২০০ টাকা").draft).toBeUndefined();
    expect(ask("বাজার ১২.৩৪৫ টাকা").draft).toBeUndefined();
  });
  it("says so when there is no amount", () => {
    const r = ask("বাজার করলাম");
    expect(r.draft).toBeUndefined();
    expect(r.text).toMatch(/পরিমাণ/);
  });
});

describe("ambiguity", () => {
  it("asks which due when two match", () => {
    const l = ledger();
    tx(l, { amount: 10000, title: "রহিম স্টোর", party: "রহিম", dueDirection: "payable" });
    tx(l, { amount: 20000, title: "রহিম ফার্মেসি", party: "রহিম", dueDirection: "payable" });
    const r = ask("রহিম পরিশোধ", l);
    expect(r.draft).toBeUndefined();
    expect(r.suggest?.length).toBeGreaterThan(0);
  });
  it("won't pay more than what is due", () => {
    const l = ledger();
    const e = tx(l, { amount: 10000, title: "করিম দোকান", party: "করিম", dueDirection: "payable" });
    pay(l, e.id, 4000, cash(l).id);
    const r = ask("করিম ৫০০ টাকা পরিশোধ", l);
    expect(r.draft).toBeUndefined();
    expect(r.text).toMatch(/বাকি/);
    const ok = ask("করিম ৬০ টাকা পরিশোধ", l);
    expect(ok.draft?.type).toBe("pay");
  });
});
