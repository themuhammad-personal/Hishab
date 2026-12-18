import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { derive } from "../accounting";
import { parseAssistant } from "../assistant";
import { forecast, readEnvOverrides, solarTime, stageOf } from "../clock";
import { illuminate } from "../daylight";
import { emptyLedger } from "../defaults";
import { converse, reviseWaitingDraft, type DialogueState } from "../dialogue";
import { displayCatName, displayWalletName, setLang } from "../i18n";
import { lightFor } from "@/scene/palette";

const TODAY = "2026-12-17";

describe("Hishab v3.5 — Bilingual, Banglish coverage, todo-edit, category insight, draft revision & pure watercolor-SVG assets", () => {
  it("edits an existing shopping list item via Bangla and Banglish", () => {
    const l = emptyLedger();
    const cat = l.categories.find((c) => c.kind === "expense")!;
    l.todos.push({
      id: "todo-chal",
      title: "চাল",
      qtyMilli: 1000,
      unit: "কেজি",
      estimate: 10000,
      categoryId: cat.id,
      priority: "normal",
      dueDate: null,
      done: false,
      convertedTxId: null,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    });
    const d = derive(l);

    const r1 = parseAssistant("তালিকায় চালের দাম ৩৫০ টাকা করো", l, d, TODAY);
    expect(r1.draft?.type).toBe("todo-edit");
    if (r1.draft?.type === "todo-edit") {
      expect(r1.draft.todoId).toBe("todo-chal");
      expect(r1.draft.patch.estimate).toBe(35000);
    }

    const r2 = parseAssistant("shopping list e চাল 2 kg জরুরি koro", l, d, TODAY);
    expect(r2.draft?.type).toBe("todo-edit");
    if (r2.draft?.type === "todo-edit") {
      expect(r2.draft.patch.qtyMilli).toBe(2000);
      expect(r2.draft.patch.unit).toBe("কেজি");
      expect(r2.draft.patch.priority).toBe("high");
    }
  });

  it("opens category item insight sheet from Bangla and Banglish", () => {
    const l = emptyLedger();
    const d = derive(l);
    const r = parseAssistant("বাজার খাতের বিস্তারিত দেখাও", l, d, TODAY);
    expect(r.draft?.type).toBe("action");
    if (r.draft?.type === "action") {
      expect(r.draft.action.k).toBe("sheet");
      if (r.draft.action.k === "sheet") expect(r.draft.action.sheet).toBe("insight");
    }
  });

  it("understands Banglish navigation, queries, theme, language & backup commands", () => {
    const l = emptyLedger();
    const d = derive(l);

    const navReport = parseAssistant("report dekhao", l, d, TODAY);
    expect(navReport.draft?.type).toBe("navigate");
    if (navReport.draft?.type === "navigate") expect(navReport.draft.path).toBe("/reports");

    const navBaki = parseAssistant("baki khata kholo", l, d, TODAY);
    expect(navBaki.draft?.type).toBe("navigate");
    if (navBaki.draft?.type === "navigate") expect(navBaki.draft.path).toBe("/dues");

    const themeDark = parseAssistant("dark mode chalu koro", l, d, TODAY);
    expect(themeDark.draft?.type).toBe("settings");
    if (themeDark.draft?.type === "settings") expect(themeDark.draft.patch.theme).toBe("dark");

    const digitsEn = parseAssistant("english digit koro", l, d, TODAY);
    expect(digitsEn.draft?.type).toBe("settings");
    if (digitsEn.draft?.type === "settings") expect(digitsEn.draft.patch.digits).toBe("en");

    const backupDl = parseAssistant("backup download koro", l, d, TODAY);
    expect(backupDl.draft?.type).toBe("action");
    if (backupDl.draft?.type === "action") expect(backupDl.draft.action).toEqual({ k: "export", what: "backup" });

    const todayExp = parseAssistant("ajke koto khoroch holo", l, d, TODAY);
    expect(todayExp.answer).toBe(true);
    expect(todayExp.text).toContain("আজ খরচ");

    const savings = parseAssistant("e mashe koto bachlo", l, d, TODAY);
    expect(savings.answer).toBe(true);
    expect(savings.text).toMatch(/উদ্বৃত্ত|ঘাটতি/);

    const limits = parseAssistant("tomar shima ki", l, d, TODAY);
    expect(limits.text).toContain("মুনশি");
    expect(limits.text).toContain("ইন্টারনেট");
  });

  it("revises an open waiting voucher in place without re-typing", () => {
    const l = emptyLedger();
    const base = "আজ বাজারে ৫০০ টাকা খরচ";

    const rAmt = reviseWaitingDraft("না, ৫৫০ হবে", base, l);
    expect(rAmt).toContain("550 টাকা");

    const rWallet = reviseWaitingDraft("বিকাশ থেকে", base, l);
    expect(rWallet).toContain("বিকাশ থেকে");

    const rDate = reviseWaitingDraft("গতকাল ছিল", base, l);
    expect(rDate).toContain("গতকাল");
  });

  it("handles Banglish multi-turn follow-ups cleanly", () => {
    const l = emptyLedger();
    const d = derive(l);
    const s0: DialogueState = {};
    const t1 = converse("এই মাসে কত খরচ হলো", l, d, s0, TODAY);
    expect(t1.reply.answer).toBe(true);
    const t2 = converse("ar goto mashe?", l, d, t1.state, TODAY);
    expect(t2.said).toContain("গত মাসে");
    expect(t2.reply.answer).toBe(true);
  });

  it("maps built-in category and wallet names cleanly between Bangla and English without mutating stored data", () => {
    expect(displayCatName("বাজার সদাই", "en")).toBe("Groceries & Bazar");
    expect(displayCatName("বাজার সদাই", "bn")).toBe("বাজার সদাই");
    expect(displayWalletName("নগদ টাকা", "en")).toBe("Cash in Hand");
    expect(displayWalletName("আমার সঞ্চয়", "en")).toBe("আমার সঞ্চয়");
    setLang("bn");
  });

  it("computes Dhaka solar/lunar arcs, deterministic seasonal weather, hidden query params & 4 theme modes", () => {
    const ov1 = readEnvOverrides({ search: "?time=06:00&weather=mist&speed=600", hash: "" });
    expect(ov1).toEqual({ timeMinutes: 360, weather: "mist", speed: 600 });

    const ov2 = readEnvOverrides({ search: "", hash: "#/?time=18:30&weather=rain" });
    expect(ov2).toEqual({ timeMinutes: 1110, weather: "rain", speed: 1 });

    // Solar stages across 24h cycle
    expect(stageOf(5.8)).toBe("dawn");
    expect(stageOf(9.5)).toBe("morning");
    expect(stageOf(12.5)).toBe("noon");
    expect(stageOf(15.5)).toBe("afternoon");
    expect(stageOf(17.4)).toBe("golden");
    expect(stageOf(18.6)).toBe("dusk");
    expect(stageOf(23.0)).toBe("night");

    // Deterministic offline weather produces identical output for the same date
    const sampleDate = new Date(Date.UTC(2026, 6, 15, 10, 0));
    expect(forecast(sampleDate)).toEqual(forecast(sampleDate));

    // Dhaka sunrise/sunset solarTime produces valid skyHour and lunar phase
    const midday = solarTime(new Date(Date.UTC(2026, 11, 17, 12, 0)));
    expect(midday.skyHour).toBeGreaterThan(10);
    expect(midday.skyHour).toBeLessThan(14);
    expect(midday.moon).toBe(-1);

    const midnight = solarTime(new Date(Date.UTC(2026, 11, 17, 23, 0)));
    expect(midnight.moon).toBeGreaterThan(0);

    // Light blending & 4-mode illuminate polarity
    const dayLight = lightFor(12.0, -1, { now: "clear", next: "clear", fraction: 0 });
    const nightLight = lightFor(23.0, 0.5, { now: "rain", next: "rain", fraction: 0 });
    expect(dayLight.day).toBeGreaterThan(0.9);
    expect(nightLight.night).toBeGreaterThan(0.9);
    expect(nightLight.rainfall).toBe(1);

    expect(illuminate(dayLight, "time", false)).toBe(false);
    expect(illuminate(nightLight, "time", false)).toBe(true);
    expect(illuminate(nightLight, "light", true)).toBe(false);
    expect(illuminate(dayLight, "dark", false)).toBe(true);
    expect(illuminate(dayLight, "system", true)).toBe(true);
  });

  it("ships all 8 watercolor/gouache sub-page scenes, offline Bengali & English fonts, and PWA icons locally", () => {
    const mustExist = [
      "src/type/fn-kothakoli-24.woff2",
      "src/type/cormorant-garamond-18.woff2",
      "src/type/cormorant-garamond-19.woff2",
      "src/type/hind-siliguri-4.woff2",
      "src/type/hind-siliguri-5.woff2",
      "src/type/hind-siliguri-8.woff2",
      "src/type/hind-siliguri-9.woff2",
      "src/type/hadi-rounded-27.woff2",
      "src/type/tiro-bangla-1.woff2",
      "src/type/noto-serif-bengali-17.woff2",
      "public/scenes/transactions.webp",
      "public/scenes/dues.webp",
      "public/scenes/wallets.webp",
      "public/scenes/shopping.webp",
      "public/scenes/budget.webp",
      "public/scenes/reports.webp",
      "public/scenes/categories.webp",
      "public/scenes/settings.webp",
      "public/icon-192.png",
      "public/icon-512.png",
      "public/maskable-512.png",
      "public/apple-touch-icon.png",
      "public/favicon.svg",
      "public/manifest.webmanifest",
    ];
    for (const rel of mustExist) {
      expect(existsSync(resolve(process.cwd(), rel)), `missing ${rel}`).toBe(true);
    }
  });
});
