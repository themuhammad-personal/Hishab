import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { derive } from "../accounting";
import { parseAssistant } from "../assistant";
import { banglaDate, dueLabel, formatDate, greeting, monthLabel, relativeDate, todayISO } from "../dates";
import { hasEnglish, setLang, tb, tn, tr } from "../i18n";
import { formatCompact, formatMoney, setDigitMode } from "../money";
import { ledger, tx } from "./helpers";

afterEach(() => { setLang("bn"); setDigitMode("bn"); });

/** Every `tr("…")` in the source, read straight from the files. */
function sentences(): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "__tests__") walk(p); continue; }
      if (!/\.tsx?$/.test(e.name) || e.name === "i18n-en.ts") continue;
      const src = fs.readFileSync(p, "utf8");
      for (const m of src.matchAll(/\btr\(\s*("(?:[^"\\]|\\.)*")/g)) out.push({ file: e.name, text: JSON.parse(m[1]) as string });
    }
  };
  walk(path.resolve(__dirname, "../.."));
  return out;
}

describe("two languages", () => {
  it("every Bangla sentence shown through tr() has an English counterpart", () => {
    const all = sentences();
    expect(all.length).toBeGreaterThan(700);
    const missing = all.filter((s) => /[\u0980-\u09FF]/.test(s.text) && !hasEnglish(s.text));
    expect(missing.map((m) => `${m.file}: ${m.text}`)).toEqual([]);
  });

  it("Bangla is the default and is returned untouched; placeholders are filled in both languages", () => {
    expect(tr("{0}টি এন্ট্রি", 5)).toBe("5টি এন্ট্রি");
    expect(tb("হোম", "Home")).toBe("হোম");
    expect(tn("বাজার সদাই")).toBe("বাজার সদাই");
    setLang("en");
    expect(tr("{0}টি এন্ট্রি", 5)).toBe("5 entries");
    expect(tb("হোম", "Home")).toBe("Home");
    expect(tn("বাজার সদাই")).toBe("Groceries");
    expect(tn("আমার নিজের খাত")).toBe("আমার নিজের খাত"); // a user's own names are never touched
    expect(tr("অনুবাদ নেই এমন বাক্য")).toBe("অনুবাদ নেই এমন বাক্য");
  });

  it("dates, money and greetings follow the language", () => {
    setLang("en"); setDigitMode("en");
    expect(monthLabel("2026-12")).toBe("December 2026");
    expect(formatDate("2026-12-16", true)).toBe("16 December 2026");
    expect(relativeDate(todayISO())).toBe("Today");
    expect(dueLabel(todayISO()).text).toBe("Due today");
    expect(banglaDate("2026-12-16").text).toBe("1 Poush 1433 BS");
    expect(formatCompact(3500000)).toBe("৳35K");
    expect(formatMoney(125050)).toBe("৳1,250.50");
    expect(greeting()).toMatch(/^Good /);
  });

  it("মুনশি drafts and answers in English when the app is in English — the parsing is unchanged", () => {
    const l = ledger();
    tx(l, { amount: 50000, title: "চাল" });
    setLang("en");
    const r = parseAssistant("আজ বাজারে ৫০০ টাকা খরচ", l, derive(l), "2025-03-10");
    expect(r.draft?.type).toBe("add");
    expect(r.draft?.summary).toBe("New expense");
    expect(r.draft?.lines.map(([k]) => k)).toContain("Amount");
    if (r.draft?.type === "add") expect(r.draft.amount).toBe(50000);
    expect(parseAssistant("রিকশা ভাড়া দিলাম", l, derive(l), "2025-03-10").text).toMatch(/^How much/);
    const lang = parseAssistant("অ্যাপ বাংলা ভাষায় করো", l, derive(l), "2025-03-10").draft;
    expect(lang?.type === "settings" && lang.patch.lang).toBe("bn");
    setLang("bn");
    const en = parseAssistant("switch the app to english language", l, derive(l), "2025-03-10").draft;
    expect(en?.type === "settings" && en.patch.lang).toBe("en");
  });
});
