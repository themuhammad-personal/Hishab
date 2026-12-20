/**
 * Hishab assistant (মুনশি) — three layers, fully on-device:
 *  1. A tiny trained intent classifier (intent-model.ts) understands WHAT
 *     the user wants, in Bengali / Banglish / English.
 *  2. Deterministic slot extraction reads amounts, dates, wallets,
 *     categories and names exactly — money is never guessed by a model.
 *  3. Safety: every change is a draft with before → after lines; nothing
 *     applies until the user confirms, and low confidence asks instead.
 */
import { tb, tr } from "./i18n";
import { uid } from "./defaults";
import { suggestIcon } from "./iconmap";
import {
  categorySpend, dueItems, monthSummary, openDueTotals, remainingOf, totalBalance,
  type Derived,
} from "./accounting";
import { addDays, currentMonthKey, formatDate, isValidDate, monthKeyOf, monthLabel, shiftMonth, todayISO } from "./dates";
import { formatMoney, formatQuantity, normalizeDigits, parseQuantity, scaleToPoisha } from "./money";
import { classifyIntent, learnedIntent, type Intent, type IntentGuess } from "./intent-model";
import { chatReply, knowledgeAnswer } from "./brain";
import { attachExtras, monthFromText, parseAgent, pullExtras } from "./agent";
import type { Category, Direction, Kind, Ledger, Priority, Settings, Todo, Tx, Wallet, WalletType } from "./types";

export type DraftLine = [label: string, value: string];

/** Everything the app can do by hand that is not a plain ledger edit (see agent.ts). */
export type AgentAction =
  | { k: "month"; monthKey: string; path: string }
  | { k: "sheet"; sheet: "entry" | "transfer" | "wallet" | "category" | "todo" | "history" | "pay" | "insight" | "budget";
      kind?: Kind; direction?: Direction; /** the record to open (edit forms, history, pay, insight) */ id?: string; monthKey?: string }
  | { k: "copy-budget"; from: string; to: string }
  | { k: "restore-tx"; txId: string }
  | { k: "delete-payment"; paymentId: string }
  | { k: "delete-transfer"; transferId: string }
  | { k: "todo-convert"; todoId: string; walletId: string | null; amount: number; paid: boolean; date: string }
  | { k: "export"; what: "backup" | "csv-month" | "csv-all" }
  | { k: "reminder"; txId: string }
  | { k: "reset" }
  | { k: "install" }
  | { k: "clear-chat" };

type DraftBase =
  | { type: "action"; id: string; action: AgentAction; summary: string; lines: DraftLine[] }
  | { type: "add"; id: string; kind: Kind; title: string; amount: number; categoryId: string;
      walletId: string | null; date: string; paid: boolean; party?: string | null;
      dueDate?: string | null; note?: string | null;
      /** Part-payment at entry time ("১০০০ টাকার বাজার, ৬০০ দিলাম"); the rest stays due. */
      paidAmount?: number;
      qtyMilli?: number | null; unit?: string | null;
      summary: string; lines: DraftLine[] }
  | { type: "pay"; id: string; txId: string; walletId: string; amount: number; date: string;
      summary: string; lines: DraftLine[] }
  | { type: "delete"; id: string; txId: string; summary: string; lines: DraftLine[] }
  | { type: "edit"; id: string; txId: string;
      patch: { title?: string; amount?: number; date?: string; categoryId?: string; walletId?: string | null; party?: string | null;
        note?: string | null; dueDate?: string | null };
      summary: string; lines: DraftLine[] }
  | { type: "transfer"; id: string; fromWalletId: string; toWalletId: string; amount: number; date: string;
      summary: string; lines: DraftLine[] }
  | { type: "budget"; id: string; monthKey: string; categoryId: string | null; limit: number;
      summary: string; lines: DraftLine[] }
  | { type: "todo-add"; id: string; title: string; categoryId: string; estimate: number | null; priority?: Priority;
      qtyMilli?: number | null; unit?: string | null;
      summary: string; lines: DraftLine[] }
  | { type: "todo-toggle"; id: string; todoId: string; done: boolean; summary: string; lines: DraftLine[] }
  | { type: "todo-delete"; id: string; todoId: string; summary: string; lines: DraftLine[] }
  | { type: "wallet-save"; id: string; walletId?: string; name: string; walletType: WalletType;
      openingPoisha: number; color: string; summary: string; lines: DraftLine[] }
  | { type: "wallet-archive"; id: string; walletId: string; archived: boolean; summary: string; lines: DraftLine[] }
  | { type: "category-save"; id: string; categoryId?: string; name: string; kind: Kind;
      color: string; icon: string; summary: string; lines: DraftLine[] }
  | { type: "category-archive"; id: string; categoryId: string; archived: boolean; summary: string; lines: DraftLine[] }
  | { type: "settings"; id: string; patch: Partial<Settings>; summary: string; lines: DraftLine[] }
  | { type: "navigate"; id: string; path: string; summary: string; lines: DraftLine[] };

/** `auto` drafts are harmless/reversible (navigation, exports, theme…) and run without a confirm tap. */
export type Draft = DraftBase & { auto?: boolean };

export interface Reply {
  text: string;
  draft?: Draft;
  /** Multiple drafts when one message held several commands. */
  drafts?: Draft[];
  suggest?: string[];
  /** What the classifier understood — shown for transparency/debugging. */
  intent?: Intent;
  confidence?: number;
  /** The reply is a question to the user; the next short message fills this slot. */
  ask?: "amount" | "wallet" | "category";
  /** The reply answered a question about the books (so “আর গত মাসে?” can follow it up). */
  answer?: boolean;
}

export interface AssistantContext {
  /** Last transaction the assistant drafted/applied, for "ওটার পরিমাণ বদলাও". */
  lastTxId?: string | null;
  /** Where the user is in the app (route path) and which month they are looking at. */
  page?: string;
  month?: string;
  /** When a full backup file was last saved from this device (0 = never). */
  lastBackupAt?: number;
}

// ---------------------------------------------------------------------------
// Lexicon & token helpers
// ---------------------------------------------------------------------------

export const tokenize = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

const PAY_WORDS = new Set(["পরিশোধ", "শোধ", "শোধে", "পেমেন্ট", "paid", "pay", "repay", "পরিশোধিত", "মিটিয়ে", "মেটালাম", "porishodh", "shodh"]);
const DELETE_WORDS = new Set(["মুছে", "মুছুন", "মুছো", "মুছ", "মুছতে", "delete", "remove", "বাদ", "সরিয়ে", "সরাও", "ফেলে", "muche", "mucho", "bad"]);
const INCOME_WORDS = new Set(["আয়", "আয়ের", "income", "বেতন", "salary", "মাইনে", "পেলাম", "পেয়েছি", "received", "পাইলাম", "pelam", "peyechi", "uparjon", "ঢুকেছে", "এসেছে"]);
const DUE_WORDS = new Set(["বাকি", "বাকিতে", "due", "unpaid", "ধার", "ধারে", "হাওলাত", "baki", "dhar", "haolat"]);
const STOP = new Set([
  "ও", "এবং", "আজ", "আজকে", "গতকাল", "আগামীকাল", "টাকা", "টাকার", "tk", "taka", "খরচ", "খরচের", "করলাম", "করেছি",
  "দিলাম", "দিয়েছি", "কিনলাম", "কিনেছি", "জন্য", "থেকে", "এ", "যোগ", "করুন", "লিখুন", "আয়", "আয়ের", "বাকি", "বাকিতে",
  "yesterday", "today", "tomorrow", "paid", "pay", "delete", "remove", "income", "expense", "হাজার", "লাখ", "লক্ষ", "k",
  "করো", "কর", "দাও", "দিন", "হলো", "হয়েছে", "আমার", "আমি", "একটা", "একটি", "করে", "korlam", "korechi", "dilam",
  "kinlam", "kinechi", "khoroch", "aj", "ajke", "gotokal", "theke", "koro", "dao", "amar", "ami", "ekta",
]);
const ALIASES: Record<string, string[]> = {
  বাজার: ["সবজি", "চাল", "ডাল", "তেল", "বাজারে", "মুদি", "আলু", "পেঁয়াজ", "বাদাম", "চিনি", "লবণ", "আটা", "ময়দা", "bazar", "sobji", "chal", "dal", "tel", "badam"],
  মাছ: ["মাংস", "মুরগি", "গরু", "ইলিশ", "ডিম", "mach", "mangsho", "dim"],
  যাতায়াত: ["রিকশা", "বাস", "সিএনজি", "উবার", "ভাড়া", "পাঠাও", "ট্রেন", "পেট্রোল", "rickshaw", "bus", "vara", "jatayat"],
  বিল: ["বিদ্যুৎ", "গ্যাস", "পানি", "ওয়াসা", "bill", "biddut", "gas"],
  মোবাইল: ["রিচার্জ", "ইন্টারনেট", "ডাটা", "ব্রডব্যান্ড", "recharge", "internet", "mobile"],
  স্বাস্থ্য: ["ওষুধ", "ঔষধ", "ডাক্তার", "হাসপাতাল", "osud", "oshud", "doctor", "shastho"],
  শিক্ষা: ["স্কুল", "টিউশন", "কলেজ", "বই", "ফি", "school", "tuition", "boi", "shikkha"],
  পোশাক: ["জামা", "শার্ট", "প্যান্ট", "শাড়ি", "জুতা", "jama", "shirt", "poshak"],
  বিনোদন: ["সিনেমা", "ঘোরাঘুরি", "নাটক", "cinema", "binodon"],
  বেতন: ["স্যালারি", "মাইনে", "salary", "beton", "maine"],
  খাবার: ["নাস্তা", "চা", "ভাত", "রেস্টুরেন্ট", "khabar", "nasta", "cha"],
};

const hit = (tok: string, key: string) => tok === key || (key.length >= 3 && tok.startsWith(key));

export function nameTokens(name: string): string[] {
  return tokenize(name).filter((t) => t.length >= 2 && !STOP.has(t));
}

export function scoreName(textTokens: string[], name: string): number {
  let score = 0;
  for (const nt of nameTokens(name)) {
    const keys = [nt, ...(ALIASES[nt] ?? [])];
    if (textTokens.some((t) => keys.some((k) => hit(t, k)))) score++;
  }
  return score;
}

// ---------------------------------------------------------------------------
// Slot extraction: amount (digits + Bengali number words), date, wallet, category
// ---------------------------------------------------------------------------

const BN_NUMBERS: Record<string, number> = {
  এক: 1, দুই: 2, তিন: 3, চার: 4, পাঁচ: 5, ছয়: 6, সাত: 7, আট: 8, নয়: 9, দশ: 10,
  এগারো: 11, বারো: 12, তেরো: 13, চৌদ্দ: 14, পনেরো: 15, ষোলো: 16, সতেরো: 17, আঠারো: 18, উনিশ: 19, বিশ: 20,
  ত্রিশ: 30, চল্লিশ: 40, পঞ্চাশ: 50, ষাট: 60, সত্তর: 70, আশি: 80, নব্বই: 90,
  একশো: 100, দুইশো: 200, তিনশো: 300, চারশো: 400, পাঁচশো: 500, ছয়শো: 600, সাতশো: 700, আটশো: 800, নয়শো: 900,
  হাজার: 1000, দেড়: 1.5, আড়াই: 2.5, সাড়ে: 0, // সাড়ে X = X + 0.5, handled below
  ek: 1, dui: 2, tin: 3, char: 4, pach: 5, panch: 5, choy: 6, sat: 7, aat: 8, noy: 9, dosh: 10,
  bish: 20, trish: 30, challish: 40, panchash: 50, shat: 60, shottor: 70, ashi: 80, nobboi: 90,
  eksho: 100, duisho: 200, pachsho: 500, hajar: 1000,
};

interface AmountResult { poisha: number | null; multiple: boolean; tokensUsed: Set<string> }

const MONTH_WORDS = "জানুয়ারি|জানুয়ারী|ফেব্রুয়ারি|ফেব্রুয়ারী|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|আগষ্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর";
const MONTH_INDEX: Record<string, number> = {
  জানুয়ারি: 1, জানুয়ারী: 1, ফেব্রুয়ারি: 2, ফেব্রুয়ারী: 2, মার্চ: 3, এপ্রিল: 4, মে: 5, জুন: 6,
  জুলাই: 7, আগস্ট: 8, আগষ্ট: 8, সেপ্টেম্বর: 9, অক্টোবর: 10, নভেম্বর: 11, ডিসেম্বর: 12,
};
const UNIT_WORDS: Record<string, string> = {
  কেজি: "কেজি", কিলো: "কেজি", kg: "কেজি", kilo: "কেজি", গ্রাম: "গ্রাম", gm: "গ্রাম", gram: "গ্রাম",
  লিটার: "লিটার", litre: "লিটার", liter: "লিটার", পিস: "পিস", pcs: "পিস", pc: "পিস", হালি: "হালি",
  ডজন: "ডজন", dozen: "ডজন", প্যাকেট: "প্যাকেট", packet: "প্যাকেট", বোতল: "বোতল",
};
const UNIT_RX = Object.keys(UNIT_WORDS).join("|");
/** A number followed by one of these is a date, a quantity or a count — never money. */
const NOT_MONEY_AFTER = new RegExp(
  `^(?:(?:ই|শে|রা|ঠা|লা)?\\s*(?:তারিখ|(?:${MONTH_WORDS})(?:ের|ে|র|তে)?(?![\\p{L}\\p{M}]))|(?:${UNIT_RX})(?![a-z])|(?:টি|টা|খানা)(?![\\p{L}\\p{M}])|দিন(?![\\p{L}\\p{M}]))`, "iu");
const MONTH_BEFORE = new RegExp(`(?:^|[^\\p{L}\\p{M}])(?:${MONTH_WORDS})(?:ের|র)?\\s*$`, "u");

interface Found { value: number; marked: boolean; raw: string; start: number; end: number }

/** Every money amount written in digits, in order. Dates (“১৫ তারিখ”), quantities (“২ কেজি”) and counts (“৫টি”) are skipped. */
export function scanAmounts(text: string): Found[] {
  const norm = normalizeDigits(text);
  const re = /(৳\s*)?(\d[\d,]*(?:\.\d+)?)\s*(হাজার|লাখ|লক্ষ|hajar|k\b)?\s*(টাকা|tk\b|taka\b|৳|\/-)?/giu;
  const found: Found[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(norm))) {
    const [whole, frac = ""] = m[2].replace(/,/g, "").split(".");
    const mult = m[3] ? (/হাজার|hajar|k/i.test(m[3]) ? 1000 : 100000) : 1;
    const poisha = scaleToPoisha(whole, frac, mult);
    if (poisha == null || poisha <= 0) continue;
    const marked = Boolean(m[1] || m[4]);
    if (!marked && !m[3] && (NOT_MONEY_AFTER.test(norm.slice(re.lastIndex)) || MONTH_BEFORE.test(norm.slice(0, m.index)))) continue;
    found.push({ value: poisha, marked, raw: m[0], start: m.index, end: re.lastIndex });
  }
  return found;
}

export function extractAmount(text: string): AmountResult {
  const norm = normalizeDigits(text);
  const found = scanAmounts(norm);
  const used = new Set<string>();
  found.forEach((f) => tokenize(f.raw).forEach((t) => used.add(t)));
  const marked = found.filter((f) => f.marked);
  if (marked.length === 1) return { poisha: marked[0].value, multiple: false, tokensUsed: used };
  if (found.length === 1) return { poisha: found[0].value, multiple: false, tokensUsed: used };
  if (found.length > 1) return { poisha: null, multiple: true, tokensUsed: used };

  // Bengali number words: "পাঁচশো টাকা", "দেড় হাজার", "সাড়ে তিন হাজার", "পঞ্চাশ হাজার"
  const tokens = tokenize(text);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "সাড়ে" && BN_NUMBERS[tokens[i + 1]] !== undefined) {
      let v = BN_NUMBERS[tokens[i + 1]] + 0.5;
      let j = i + 2;
      if (tokens[j] === "হাজার" || tokens[j] === "hajar") { v *= 1000; j++; }
      else if (tokens[j] === "লাখ") { v *= 100000; j++; }
      tokens.slice(i, j).forEach((x) => used.add(x));
      return { poisha: Math.round(v * 100), multiple: false, tokensUsed: used };
    }
    if (BN_NUMBERS[t] !== undefined && t !== "সাড়ে") {
      let v = BN_NUMBERS[t];
      let j = i + 1;
      if ((tokens[j] === "হাজার" || tokens[j] === "hajar") && v !== 1000) { v *= 1000; j++; }
      else if (tokens[j] === "লাখ" || tokens[j] === "লক্ষ") { v *= 100000; j++; }
      else if (BN_NUMBERS[tokens[j]] !== undefined && v >= 100 && BN_NUMBERS[tokens[j]] < 100) {
        v += BN_NUMBERS[tokens[j]]; j++;
      }
      // only accept word-numbers near money context or with a multiplier, to
      // avoid reading "একটা" style counts as amounts
      const moneyCtx = tokens[j] === "টাকা" || tokens[j] === "taka" || j > i + 1 || v >= 100;
      if (moneyCtx && v > 0) {
        tokens.slice(i, j).forEach((x) => used.add(x));
        return { poisha: Math.round(v * 100), multiple: false, tokensUsed: used };
      }
    }
  }
  return { poisha: null, multiple: false, tokensUsed: used };
}

const ymdText = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/**
 * The date an entry happened on. Understands আজ/গতকাল/পরশু/“৩ দিন আগে”, a day of the month
 * (“৫ তারিখে” — the most recent such day) and a named date (“৫ মার্চ”, “মার্চের ৫ তারিখ” — the
 * most recent one, never a guess into the future). Anything else is today.
 */
export function extractDate(text: string, today: string): string {
  const lower = normalizeDigits(text).toLowerCase();
  if (/গতকাল|yesterday|gotokal/.test(lower)) return addDays(today, -1);
  if (/আগামীকাল|tomorrow|agamikal/.test(lower)) return addDays(today, 1);
  if (/পরশু|porshu/.test(lower)) return addDays(today, -2);
  const daysAgo = lower.match(/(\d+)\s*(দিন আগে|din age)/);
  if (daysAgo) return addDays(today, -parseInt(daysAgo[1], 10));
  if (/গত সপ্তাহ|goto soptah/.test(lower)) return addDays(today, -7);
  const year = Number(today.slice(0, 4));
  const dm = lower.match(new RegExp(`(?:^|[^\\d.,])(\\d{1,2})\\s*(?:ই|শে|রা|ঠা|লা)?\\s*(${MONTH_WORDS})(?:ের|ে|র|তে)?(?![\\p{L}\\p{M}])`, "u"));
  const md = dm ? null : lower.match(new RegExp(`(?:^|[^\\p{L}\\p{M}])(${MONTH_WORDS})(?:ের|র)?\\s*(\\d{1,2})\\s*(?:ই|শে|রা|ঠা|লা)?\\s*তারিখ`, "u"));
  const named = dm ? { day: Number(dm[1]), month: MONTH_INDEX[dm[2]] } : md ? { day: Number(md[2]), month: MONTH_INDEX[md[1]] } : null;
  if (named) {
    let cand = ymdText(year, named.month, named.day);
    if (isValidDate(cand) && cand > addDays(today, 1)) cand = ymdText(year - 1, named.month, named.day);
    if (isValidDate(cand)) return cand;
  }
  const dayOnly = lower.match(/(?:^|[^\d.,])(\d{1,2})\s*(?:ই|শে|রা|ঠা|লা)?\s*তারিখ/);
  if (dayOnly) {
    const day = Number(dayOnly[1]);
    let cand = ymdText(year, Number(today.slice(5, 7)), day);
    if (!isValidDate(cand) || cand > today) {
      const prev = shiftMonth(today.slice(0, 7), -1);
      cand = ymdText(Number(prev.slice(0, 4)), Number(prev.slice(5, 7)), day);
    }
    if (isValidDate(cand)) return cand;
  }
  return today;
}

/** “২ কেজি”, “১.৫ লিটার”, “১ ডজন” → exact thousandths + the app's unit name. */
export function extractQty(text: string): { qtyMilli: number; unit: string; raw: string } | null {
  const m = normalizeDigits(text).match(new RegExp(`(\\d+(?:\\.\\d{1,3})?)\\s*(${UNIT_RX})(?![a-z])`, "i"));
  if (!m) return null;
  const qtyMilli = parseQuantity(m[1]);
  return qtyMilli ? { qtyMilli, unit: UNIT_WORDS[m[2].toLowerCase()] ?? m[2], raw: m[0] } : null;
}

const PAID_VERB = /^\s*(?:নগদ\s*|এখন\s*|আপাতত\s*)?(দিয়ে\s*দিলাম|দিয়ে\s*দিয়েছি|দিলাম|দিয়েছি|দিছি|পেলাম|পেয়েছি|পাইছি|dilam|diyechi|pelam|peyechi)/i;

/**
 * “১০০০ টাকার বাজার, ৬০০ দিলাম” — an entry with a part-payment. Returns the entry text without
 * the paid clause, or null when the sentence is anything else (two unrelated numbers still ask).
 */
export function splitPartial(text: string): { rest: string; total: number; paid: number } | null {
  const norm = normalizeDigits(text);
  const list = scanAmounts(norm);
  if (list.length !== 2) return null;
  const [a, b] = list;
  const after = norm.slice(b.end);
  const verb = PAID_VERB.exec(after);
  if (!verb || b.value >= a.value) return null;
  const before = norm.slice(0, b.start).replace(/[\s,;।]*(?:আর|এবং|তার\s*মধ্যে|এর\s*মধ্যে|যার\s*মধ্যে)?\s*$/u, "");
  const rest = `${before} ${after.slice(verb[0].length)}`.replace(/\s{2,}/g, " ").trim();
  return rest ? { rest, total: a.value, paid: b.value } : null;
}

export function pickWallet(tokens: string[], wallets: Wallet[]): { wallet: Wallet | null; ambiguous: Wallet[] } {
  const scored = wallets
    .map((w) => {
      let s = scoreName(tokens, w.name);
      const alias: Record<string, string[]> = { bkash: ["বিকাশ", "bkash"], nagad: ["নগদ", "nagad", "nogod"], rocket: ["রকেট", "rocket"], bank: ["ব্যাংক", "bank"], cash: ["ক্যাশ", "cash", "নগদ", "nogod"] };
      if (alias[w.type]?.some((a) => tokens.includes(a))) s += 1;
      return { w, s };
    })
    .filter((x) => x.s > 0);
  if (!scored.length) return { wallet: wallets.length === 1 ? wallets[0] : null, ambiguous: [] };
  const best = Math.max(...scored.map((x) => x.s));
  const top = scored.filter((x) => x.s === best).map((x) => x.w);
  if (top.length === 1) return { wallet: top[0], ambiguous: [] };
  return { wallet: null, ambiguous: top };
}

/** All wallets mentioned, in order of appearance (for transfers). */
export function mentionedWallets(text: string, wallets: Wallet[]): Wallet[] {
  const lower = text.toLowerCase();
  const hits: { w: Wallet; at: number }[] = [];
  const alias: Record<string, string[]> = { bkash: ["বিকাশ", "bkash"], nagad: ["নগদ", "nagad", "nogod"], rocket: ["রকেট", "rocket"], bank: ["ব্যাংক", "bank"], cash: ["ক্যাশ", "cash", "নগদ টাকা", "নগদ", "পকেট", "nogod"] };
  for (const w of wallets) {
    const names = [w.name.toLowerCase(), ...(alias[w.type] ?? [])];
    let at = -1;
    for (const n of names) {
      const i = lower.indexOf(n);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    }
    if (at >= 0) hits.push({ w, at });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.w);
}

export function pickCategory(tokens: string[], cats: Category[], rawText = ""): { category: Category | null; ambiguous: Category[] } {
  const explicit = cats.find((c) => rawText.includes(`(${c.name})`));
  if (explicit) return { category: explicit, ambiguous: [] };
  const scored = cats.map((c) => ({ c, s: scoreName(tokens, c.name) })).filter((x) => x.s > 0);
  if (!scored.length) return { category: cats.length === 1 ? cats[0] : null, ambiguous: [] };
  const best = Math.max(...scored.map((x) => x.s));
  const top = scored.filter((x) => x.s === best).map((x) => x.c);
  if (top.length === 1) return { category: top[0], ambiguous: [] };
  return { category: null, ambiguous: top };
}

export function matchTx(tokens: string[], tx: Tx): boolean {
  const names = [...nameTokens(tx.title), ...nameTokens(tx.party ?? "")];
  return names.some((n) => tokens.some((t) => hit(t, n)));
}

export function findTx(tokens: string[], d: Derived, amount: number | null, ctx?: AssistantContext): Tx[] {
  let cands = d.active.filter((t) => matchTx(tokens, t) && (amount == null || t.amount === amount));
  if (!cands.length && ctx?.lastTxId) {
    const t = d.txById.get(ctx.lastTxId);
    if (t && !t.deletedAt && /ওটা|ওইটা|আগেরটা|সেটা|ota|oita|ager/.test(tokens.join(" "))) cands = [t];
  }
  if (!cands.length && /শেষ|শেষের|last|shesh/.test(tokens.join(" "))) {
    cands = [...d.active].sort((a, b) => b.createdAt - a.createdAt).slice(0, 1);
  }
  return cands.sort((a, b) => b.createdAt - a.createdAt);
}

function titleFrom(text: string, skip: Set<string>, ownTokens: string[]): string {
  const rest = (text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => {
    const l = w.toLowerCase();
    return !STOP.has(l) && !skip.has(l) && !/^\d+$/.test(l) &&
      !PAY_WORDS.has(l) && !INCOME_WORDS.has(l) && !DUE_WORDS.has(l) && !DELETE_WORDS.has(l) &&
      !ownTokens.some((n) => hit(l, n));
  });
  return rest.join(" ").trim();
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

/** Varied, natural phrasing so replies don't feel canned. Deterministic per text. */
export function vary(text: string, options: string[]): string {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return options[h % options.length];
}
export const DRAFT_OK = [
  "খসড়া করে দিয়েছি — মিলিয়ে নিয়ে নিশ্চিত করুন।",
  "এই নিন খসড়া। ঠিক থাকলে নিশ্চিত করুন।",
  "বুঝেছি। খসড়াটা দেখে নিন, তারপর নিশ্চিত করুন।",
  "হয়ে গেছে প্রায় — খসড়া মিলিয়ে নিশ্চিত করুন।",
];

export const INTENT_LABEL: Record<Intent, string> = {
  add_expense: "খরচ যোগ", add_income: "আয় যোগ", add_due: "বাকি যোগ", pay_due: "বাকি পরিশোধ",
  edit_tx: "হিসাব এডিট", delete_tx: "হিসাব মোছা", transfer: "ওয়ালেট ট্রান্সফার", set_budget: "বাজেট",
  query_balance: "ব্যালান্স জানা", query_expense: "খরচ জানা", query_due: "বাকি জানা",
  add_shopping: "কেনার তালিকা", shopping_done: "কেনা সম্পন্ন", wallet_manage: "ওয়ালেট",
  category_manage: "ক্যাটাগরি", settings_nav: "সেটিংস/পেজ", help_other: "সাহায্য",
  chat_greet: "শুভেচ্ছা", chat_joke: "রসিকতা", chat_smalltalk: "কথাবার্তা", chat_factoid: "তথ্য",
  chat_maths: "গণিত", chat_datetime: "সময়", chat_oos: "অন্য বিষয়", chat_thanks: "ধন্যবাদ",
  chat_bye: "বিদায়", chat_mood: "মন", chat_praise: "প্রশংসা", chat_complaint: "অভিযোগ",
  finance_query: "বাজারের তথ্য", finance_advice: "আর্থিক পরামর্শ", app_chat: "অ্যাপ সম্পর্কে",
};

export function parseAssistant(
  input: string, ledger: Ledger, d: Derived, today = todayISO(), ctx?: AssistantContext,
  guessOverride?: IntentGuess,
): Reply {
  const text = normalizeDigits(input).trim();
  if (!text) return { text: tr("কী হিসাব করতে চান লিখুন। যেমন: “আজ বাজারে ৫০০ টাকা খরচ”।") };

  // “১০০০ টাকার বাজার, ৬০০ দিলাম”: one entry with a part-payment — not two commands.
  const partial = splitPartial(text);
  if (partial) {
    const r = parseSingle(partial.rest, ledger, d, today, ctx, guessOverride);
    const dr = r.draft;
    if (dr?.type === "add" && dr.amount === partial.total) {
      const wallets = ledger.wallets.filter((w) => !w.archived);
      const picked = pickWallet(tokenize(text), wallets);
      const wallet = wallets.find((w) => w.id === dr.walletId) ?? picked.wallet ?? wallets.find((w) => w.type === "cash") ?? wallets[0];
      if (wallet) {
        const income = dr.kind === "income";
        const due = pullExtras(`${partial.rest} বাকি`, today).dueDate;
        dr.paid = false;
        dr.paidAmount = partial.paid;
        dr.walletId = wallet.id;
        dr.dueDate = dr.dueDate ?? due;
        dr.summary = income ? tb("নতুন আয় (আংশিক পাওয়া)", "New income (part received)") : tb("নতুন খরচ (আংশিক পরিশোধ)", "New expense (part paid)");
        dr.lines = [
          ...dr.lines.filter(([k]) => k !== tr("ওয়ালেট") && k !== tr("অবস্থা") && k !== tr("শেষ তারিখ")),
          [income ? tr("এখন পেলাম") : tr("এখন দিলাম"), `${formatMoney(partial.paid)} · ${wallet.name}`],
          [tr("বাকি থাকবে"), formatMoney(partial.total - partial.paid)],
          ...(dr.dueDate ? [[tr("শেষ তারিখ"), formatDate(dr.dueDate)] as DraftLine] : []),
        ];
        return r;
      }
    }
  }

  // Several commands in one message: split on আর/এবং/কমা when each part
  // carries its own amount or verb. Keep it conservative.
  const parts = text.split(/\s+(?:আর|এবং|ar|ebong)\s+|[,;]\s*/i).filter((p) => p.trim().length > 2);
  if (!guessOverride && parts.length > 1 && parts.every((p) => extractAmount(p).poisha != null || classifyIntent(p).confidence > 0.45)) {
    const replies = parts.map((p) => parseSingle(p, ledger, d, today, ctx));
    const drafts = replies.flatMap((r) => (r.draft ? [r.draft] : []));
    if (drafts.length > 1) {
      return {
        text: tr("{0}টি কাজের খসড়া করেছি। প্রতিটি মিলিয়ে নিশ্চিত করুন।", drafts.length),
        draft: drafts[0], drafts,
      };
    }
  }
  return parseSingle(text, ledger, d, today, ctx, guessOverride);
}

function parseSingle(text: string, ledger: Ledger, d: Derived, today: string, ctx?: AssistantContext, guessOverride?: IntentGuess): Reply {
  // Agent layer first: deterministic commands for everything beyond plain entries.
  const agent = parseAgent(text, ledger, d, today, ctx);
  if (agent) return agent;
  const ex = pullExtras(text, today);
  return attachExtras(parseCore(ex.text, ledger, d, today, ctx, guessOverride), ex);
}

function parseCore(text: string, ledger: Ledger, d: Derived, today: string, ctx?: AssistantContext, guessOverride?: IntentGuess): Reply {
  const tokens = tokenize(text);
  const lower = text.toLowerCase();
  const has = (set: Set<string>) => tokens.some((t) => set.has(t));
  const guess = guessOverride ?? classifyIntent(text);
  let intent = guess.intent;
  // The user's own confirmed phrasings outrank the general model.
  const learned = learnedIntent(text);
  if (learned) intent = learned.intent;

  // Safety overrides: whole-word verbs beat the model for destructive/pay
  // actions, and protect look-alike words (বাদাম, পাবনা, আয়না, paypal).
  if (has(DELETE_WORDS) && intent !== "shopping_done" && intent !== "wallet_manage" && intent !== "category_manage") intent = "delete_tx";
  else if (has(PAY_WORDS) && (intent === "add_expense" || intent === "add_due" || intent === "query_due")
    && !/(শোধ|পরিশোধ|ফেরত)\s*(করতে|দিতে|দিব|দেবে|হবে|হইব|hobe|dite|dibo)/.test(lower)
    && !/(ferot|shodh)\s*(dite|hobe|dibo)/.test(lower)) intent = "pay_due";

  const wallets = ledger.wallets.filter((w) => !w.archived);
  const cats = ledger.categories.filter((c) => !c.archived);
  const amount = extractAmount(text);
  const date = extractDate(text, today);
  const defaultWallet = wallets.find((w) => w.type === "cash") ?? wallets[0] ?? null;
  const base = { intent, confidence: guess.confidence };

  const askAmount = (): Reply => ({
    ...base,
    ask: amount.multiple ? undefined : "amount",
    text: amount.multiple
      ? tr("একাধিক সংখ্যা পেয়েছি, কোনটি টাকার পরিমাণ বুঝতে পারিনি। টাকার পাশে “টাকা” বা “৳” লিখুন।")
      : tr("পরিমাণটা কত? শুধু সংখ্যাটা লিখলেই হবে, যেমন: ৫০০"),
  });

  // Low confidence on a mutating intent: ask, don't guess.
  const MUTATING: Intent[] = ["add_expense", "add_income", "add_due", "pay_due", "edit_tx", "delete_tx", "transfer", "set_budget", "wallet_manage", "category_manage"];
  const amountIntents: Intent[] = ["add_expense", "add_income", "add_due"];
  if (amount.poisha == null && !amount.multiple && (amountIntents.includes(intent) || amountIntents.includes(guess.second.intent))) {
    return { ...base, ask: "amount", text: tr("পরিমাণটা কত? শুধু সংখ্যাটা লিখলেই হবে, যেমন: ৫০০") };
  }
  // Honest about a small model: when it is not sure what was said, it says so instead of
  // answering with a confident-sounding line. Curated knowledge still answers if it matches.
  const CHATTY = /^(chat_|finance_|app_chat|help_other)/;
  if ((guess.smallConfidence ?? guess.confidence) < 0.32 && CHATTY.test(intent) && !learned) {
    const k = knowledgeAnswer(text);
    if (k) return { ...base, text: tr(k.answer), suggest: k.suggest };
    return {
      ...base,
      text: tr("কথাটা ঠিক ধরতে পারিনি। আমি ছোট একটা অফলাইন মডেল — হিসাবের কথা (খরচ, আয়, বাকি, বাজেট, ওয়ালেট) সবচেয়ে ভালো বুঝি। একটু অন্যভাবে লিখবেন?"),
      suggest: ["আজ বাজারে ৫০০ টাকা খরচ", "এই মাসে কত খরচ হলো", "তুমি কী কী করতে পারো"],
    };
  }
  if ((guess.smallConfidence ?? guess.confidence) < 0.3 && MUTATING.includes(intent) && !has(DELETE_WORDS) && !has(PAY_WORDS)) {
    return {
      ...base,
      text: tr("ঠিক বুঝতে পারিনি — আপনি কি “{0}” নাকি “{1}” করতে চাইছেন? আরেকটু স্পষ্ট করে লিখুন।", tr(INTENT_LABEL[intent]), tr(INTENT_LABEL[guess.second.intent])),
      suggest: ["আজ বাজারে ৫০০ টাকা খরচ", "বিকাশে কত টাকা আছে", "করিমের বাকি শোধ করলাম ২০০ টাকা"],
    };
  }

  switch (intent) {
    case "chat_greet": case "chat_thanks": case "chat_bye": case "chat_joke":
    case "chat_mood": case "chat_praise": case "chat_complaint": case "chat_smalltalk":
    case "chat_factoid": case "chat_oos": case "finance_query":
      return { ...base, text: chatReply(intent, text),
        suggest: ["আজ বাজারে ৫০০ টাকা খরচ", "মোট ব্যালান্স কত", "এই মাসে কত খরচ হলো"] };
    case "chat_datetime": {
      const now = new Date();
      return { ...base, text: tr("আজ {0}, এখন সময় {1}।", formatDate(todayISO()), now.toLocaleTimeString("bn-BD", { hour: "numeric", minute: "2-digit" })) };
    }
    case "chat_maths": {
      const m = text.match(/([\d.]+)\s*(?:গুণ|\*|x|×)\s*([\d.]+)/) || text.match(/([\d.]+)\s*(?:যোগ|\+)\s*([\d.]+)/) || text.match(/([\d.]+)\s*(?:বিয়োগ|-)\s*([\d.]+)/) || text.match(/([\d.]+)\s*(?:ভাগ|\/)\s*([\d.]+)/);
      if (m) {
        const a = parseFloat(m[1]), b = parseFloat(m[2]);
        const r = /গুণ|\*|x|×/.test(text) ? a * b : /যোগ|\+/.test(text) ? a + b : /বিয়োগ|-/.test(text) ? a - b : b !== 0 ? a / b : NaN;
        if (Number.isFinite(r)) return { ...base, text: tr("{0} আর {1}-এর হিসাব: {2}।", m[1], m[2], Number.isInteger(r) ? r : r.toFixed(2)) };
      }
      return { ...base, text: tr("গণিতটা আরেকটু স্পষ্ট করে লিখুন, যেমন: “সাত গুণ আট” বা “৫০০ + ৩০০”।") };
    }
    case "finance_advice": case "app_chat": {
      const k = knowledgeAnswer(text);
      if (k) return { ...base, text: tr(k.answer), suggest: k.suggest };
      return { ...base, text: chatReply("chat_smalltalk", text) };
    }
    case "help_other": {
      const k = knowledgeAnswer(text);
      if (k) return { ...base, text: tr(k.answer), suggest: k.suggest };
      return {
        ...base,
        text: tr("আমি খাতার সব কাজ লিখে করতে পারি: খরচ/আয় যোগ, বাকি ও পরিশোধ, এডিট, মোছা, ট্রান্সফার, বাজেট, কেনার তালিকা, ওয়ালেট/ক্যাটাগরি, আর হিসাব জানা। যেমন: “রিকশা ভাড়া ৮০ টাকা”, “ওই খরচটা ৬০০ করো”, “বিকাশে কত আছে”, “এই মাসে কত খরচ হলো”।"),
        suggest: ["আজ বাজারে ৫০০ টাকা খরচ", "এই মাসে কত খরচ হলো", "কার কাছে কত বাকি আছে"],
      };
    }
    case "query_balance": {
      const mentioned = mentionedWallets(text, wallets);
      if (mentioned.length === 1) {
        const w = mentioned[0];
        return { ...base, answer: true, text: tr("{0}-এ আছে {1}।", w.name, formatMoney(d.balances.get(w.id) ?? 0)) };
      }
      const lines = wallets.map((w) => `${w.name}: ${formatMoney(d.balances.get(w.id) ?? 0)}`).join(" · ");
      return { ...base, answer: true, text: tr("মোট ব্যালান্স {0}। {1}", formatMoney(totalBalance(ledger, d)), lines) };
    }

    case "query_expense": {
      const month = monthFromText(lower, today) ?? (/goto mash/.test(lower) ? shiftMonth(currentMonthKey(), -1) : currentMonthKey());
      const s = monthSummary(d, month);
      const catPick = pickCategory(tokens, cats.filter((c) => c.kind === "expense"));
      if (catPick.category && scoreName(tokens, catPick.category.name) > 0) {
        const spend = categorySpend(d, month).find((x) => x.categoryId === catPick.category!.id);
        return { ...base, answer: true, text: tr("{0}-এ {1}-এ খরচ হয়েছে {2}।", monthLabel(month), catPick.category.name, formatMoney(spend?.amount ?? 0)) };
      }
      if (/বড়|boro|biggest/.test(lower)) {
        const top = d.active.filter((t) => t.kind === "expense" && monthKeyOf(t.date) === month)
          .sort((a, b) => b.amount - a.amount)[0];
        return { ...base, answer: true, text: top ? tr("সবচেয়ে বড় খরচ: {0} — {1} ({2})।", top.title, formatMoney(top.amount), formatDate(top.date)) : tr("এই মাসে এখনো কোনো খরচ নেই।") };
      }
      const prev = monthSummary(d, shiftMonth(month, -1));
      const top = categorySpend(d, month)[0];
      const topName = top ? d.catById.get(top.categoryId)?.name : null;
      const diff = s.expenseTotal - prev.expenseTotal;
      const cmp = prev.expenseTotal > 0
        ? tb(` আগের মাসের তুলনায় ${formatMoney(Math.abs(diff))} ${diff > 0 ? "বেশি" : diff < 0 ? "কম" : "সমান"}।`,
            diff === 0 ? " The same as the month before." : ` ${formatMoney(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than the month before.`)
        : "";
      return {
        ...base, answer: true,
        text: tr("{0}-এ মোট খরচ {1}, আয় {2}।{3}{4}", monthLabel(month), formatMoney(s.expenseTotal), formatMoney(s.incomeTotal), cmp, topName ? tr(" সবচেয়ে বেশি গেছে {0}-এ ({1})।", topName, formatMoney(top.amount)) : ""),
        suggest: ["সবচেয়ে বড় খরচ কোনটা", "বিকাশে কত টাকা আছে", "কার কাছে কত বাকি আছে"],
      };
    }

    case "query_due": {
      const items = dueItems(d).filter((i) => i.remaining > 0);
      if (!items.length) return { ...base, text: tr("এখন কোনো বাকি খোলা নেই।") };
      const totals = openDueTotals(items);
      const top = items.slice(0, 5).map((i) => `${i.tx.party || i.tx.title}: ${formatMoney(i.remaining)}`).join(" · ");
      return {
        ...base, answer: true,
        text: tr("মোট পাবেন {0}, দিতে হবে {1}। {2}", formatMoney(totals.receivable), formatMoney(totals.payable), top),
      };
    }

    case "delete_tx": {
      if (!has(DELETE_WORDS) && guess.confidence < 0.5) {
        return { ...base, text: tr("মুছতে চাইলে স্পষ্ট করে লিখুন, যেমন: “চাল ৫০০ টাকা বাদ দিন”।") };
      }
      const cands = findTx(tokens, d, amount.poisha, ctx);
      if (cands.length !== 1) {
        return {
          ...base,
          text: cands.length === 0
            ? tr("কোন লেনদেন মুছব বুঝতে পারিনি। লেনদেনের নাম বা পরিমাণ লিখুন।")
            : tr("{0}টি লেনদেন মিলেছে। পরিমাণসহ লিখুন, যেমন “{1} {2} টাকা মুছুন”।", cands.length, cands[0].title, cands[0].amount / 100),
          suggest: cands.slice(0, 4).map((t) => `${t.title} ${t.amount / 100} টাকা মুছুন`),
        };
      }
      const tx = cands[0];
      return {
        ...base, text: tr("মুছে ফেলার খসড়া করেছি। নিশ্চিত না করলে কিছুই মুছবে না।"),
        draft: { type: "delete", id: uid(), txId: tx.id, summary: tr("লেনদেন মুছে ফেলা"),
          lines: [[tr("শিরোনাম"), tx.title], [tr("পরিমাণ"), formatMoney(tx.amount)], [tr("তারিখ"), formatDate(tx.date)]] },
      };
    }

    case "edit_tx": {
      const cands = findTx(tokens, d, null, ctx);
      if (cands.length !== 1) {
        return {
          ...base,
          text: cands.length === 0
            ? tr("কোন হিসাবটা এডিট করব বুঝতে পারিনি। নামসহ লিখুন, যেমন: “বাজারের হিসাবটা ৫৫০ টাকা করো”।")
            : tr("{0}টি হিসাব মিলেছে — কোনটা এডিট করব? নাম বা পরিমাণসহ লিখুন।", cands.length),
          suggest: cands.slice(0, 4).map((t) => `${t.title} হিসাবটা এডিট করো`),
        };
      }
      const tx = cands[0];
      const patch: Extract<Draft, { type: "edit" }>["patch"] = {};
      const lines: DraftLine[] = [[tr("হিসাব"), tx.title]];
      if (amount.poisha != null && amount.poisha !== tx.amount) {
        patch.amount = amount.poisha;
        lines.push([tr("পরিমাণ"), `${formatMoney(tx.amount)} → ${formatMoney(amount.poisha)}`]);
        const paidSoFar = d.paidByTx.get(tx.id) ?? 0;
        if (amount.poisha > paidSoFar && paidSoFar > 0) {
          lines.push([tr("সতর্কতা"), tr("পরিশোধ হয়েছে {0} — বাকি {1} বাকি হিসেবে থাকবে", formatMoney(paidSoFar), formatMoney(amount.poisha - paidSoFar))]);
        }
      }
      const catPick = pickCategory(tokens, cats.filter((c) => c.kind === tx.kind));
      if (catPick.category && catPick.category.id !== tx.categoryId && scoreName(tokens, catPick.category.name) > 0) {
        patch.categoryId = catPick.category.id;
        lines.push([tr("ক্যাটাগরি"), `${d.catById.get(tx.categoryId)?.name ?? "—"} → ${catPick.category.name}`]);
      }
      const walletPick = pickWallet(tokens, wallets);
      if (walletPick.wallet && walletPick.wallet.id !== tx.walletId && mentionedWallets(text, wallets).length) {
        patch.walletId = walletPick.wallet.id;
        lines.push([tr("ওয়ালেট"), walletPick.wallet.name]);
      }
      if (date !== today && date !== tx.date) {
        patch.date = date;
        lines.push([tr("তারিখ"), `${formatDate(tx.date)} → ${formatDate(date)}`]);
      }
      if (!Object.keys(patch).length) {
        return {
          ...base,
          text: tr("“{0}” হিসাবটা পেয়েছি। কী বদলাব — পরিমাণ, তারিখ, নাম, ক্যাটাগরি নাকি ওয়ালেট? যেমন: “{1} হিসাবটা ৫৫০ টাকা করো”। চাইলে পুরো ফর্মটাও খুলে দিতে পারি।", tx.title, tx.title),
          suggest: [`${tx.title} হিসাবের ফর্ম খোলো`],
        };
      }
      return {
        ...base, text: tr(vary(text, DRAFT_OK)),
        draft: { type: "edit", id: uid(), txId: tx.id, patch, summary: tr("হিসাব এডিট"), lines },
      };
    }

    case "pay_due": {
      const open = d.active.filter((t) => t.dueDirection && remainingOf(d, t) > 0);
      let cands = open.filter((t) => matchTx(tokens, t));
      if (!cands.length && open.length === 1) cands = open;
      if (cands.length !== 1) {
        const names = [...new Set(open.map((t) => t.party || t.title))].slice(0, 5);
        return {
          ...base,
          text: open.length === 0 ? tr("এখন কোনো বাকি খোলা নেই।") : tr("কোন বাকি পরিশোধ করব নিশ্চিত হতে পারিনি। দোকান বা ব্যক্তির নাম লিখুন।"),
          suggest: names.map((n) => `${n}-কে পরিশোধ`),
        };
      }
      if (amount.multiple) return askAmount();
      const tx = cands[0];
      const remaining = remainingOf(d, tx);
      const pay = amount.poisha ?? remaining;
      if (pay <= 0 || pay > remaining) return { ...base, text: tr("পরিশোধের পরিমাণ বাকির মধ্যে হতে হবে। বাকি আছে {0}।", formatMoney(remaining)) };
      const picked = pickWallet(tokens, wallets);
      const wallet = picked.wallet ?? (picked.ambiguous.length ? null : defaultWallet);
      if (!wallet) {
        return {
          ...base,
          ask: "wallet",
          text: picked.ambiguous.length ? tr("একাধিক ওয়ালেট মিলেছে: {0}। একটি বেছে নিন।", picked.ambiguous.map((w) => w.name).join(", ")) : tr("কোন ওয়ালেট থেকে পরিশোধ করব?"),
          suggest: (picked.ambiguous.length ? picked.ambiguous : wallets).map((w) => `${text} ${w.name} থেকে`),
        };
      }
      return {
        ...base, text: tr(vary(text, DRAFT_OK)),
        draft: { type: "pay", id: uid(), txId: tx.id, walletId: wallet.id, amount: pay, date, summary: tr("বাকি পরিশোধ"),
          lines: [[tr("দোকান/ব্যক্তি"), tx.party || tx.title], [tr("বাকি ছিল"), formatMoney(remaining)],
            [tr("এখন পরিশোধ"), formatMoney(pay)], [tr("ওয়ালেট"), wallet.name], [tr("পরে বাকি থাকবে"), formatMoney(remaining - pay)]] },
      };
    }

    case "transfer": {
      if (amount.poisha == null) return askAmount();
      const mentioned = mentionedWallets(text, wallets);
      if (mentioned.length < 2) {
        return {
          ...base,
          text: tr("কোন ওয়ালেট থেকে কোন ওয়ালেটে পাঠাবেন? যেমন: “ব্যাংক থেকে বিকাশে ৫০০০ টাকা”।"),
          suggest: wallets.slice(0, 3).map((w) => `${w.name} থেকে বিকাশে ${amount.poisha! / 100} টাকা`),
        };
      }
      const [from, to] = mentioned;
      return {
        ...base, text: tr(vary(text, DRAFT_OK)),
        draft: { type: "transfer", id: uid(), fromWalletId: from.id, toWalletId: to.id, amount: amount.poisha, date,
          summary: tr("ওয়ালেট ট্রান্সফার"),
          lines: [[tr("থেকে"), from.name], [tr("যাবে"), to.name], [tr("পরিমাণ"), formatMoney(amount.poisha)], [tr("তারিখ"), formatDate(date)]] },
      };
    }

    case "set_budget": {
      if (amount.poisha == null) return askAmount();
      const monthKey = /গত মাস|goto mash/.test(lower) ? shiftMonth(currentMonthKey(), -1) : currentMonthKey();
      const catPick = pickCategory(tokens, cats.filter((c) => c.kind === "expense"));
      const category = catPick.category && scoreName(tokens, catPick.category.name) > 0 ? catPick.category : null;
      return {
        ...base, text: tr("বাজেটের খসড়া করেছি। মিলিয়ে নিয়ে নিশ্চিত করুন।"),
        draft: { type: "budget", id: uid(), monthKey, categoryId: category?.id ?? null, limit: amount.poisha,
          summary: category ? tr("{0} বাজেট", category.name) : tr("মাসিক বাজেট"),
          lines: [[tr("মাস"), monthLabel(monthKey)], ...(category ? [[tr("ক্যাটাগরি"), category.name] as DraftLine] : []),
            [tr("সীমা"), formatMoney(amount.poisha)]] },
      };
    }

    case "add_shopping": {
      const catPick = pickCategory(tokens, cats.filter((c) => c.kind === "expense"));
      const category = catPick.category ?? cats.find((c) => c.kind === "expense")!;
      const qty = extractQty(text);
      const title = titleFrom(text, new Set([...amount.tokensUsed, ...(qty ? tokenize(qty.raw) : [])]), [...nameTokens(category.name), "তালিকা", "তালিকায়", "লিস্ট", "লিস্টে", "ফর্দ", "list", "কেনার", "কিনতে", "হবে", "লিখে", "রাখো", "যোগ"]) || category.name;
      return {
        ...base, text: tr("কেনার তালিকায় যোগের খসড়া করেছি।"),
        draft: { type: "todo-add", id: uid(), title, categoryId: category.id, estimate: amount.poisha,
          qtyMilli: qty?.qtyMilli ?? null, unit: qty?.unit ?? null,
          summary: tr("কেনার তালিকা"),
          lines: [[tr("জিনিস"), title], ...(qty ? [[tr("মাপ"), `${formatQuantity(qty.qtyMilli)} ${qty.unit}`] as DraftLine] : []), [tr("ক্যাটাগরি"), category.name],
            ...(amount.poisha ? [[tr("আনুমানিক দাম"), formatMoney(amount.poisha)] as DraftLine] : [])] },
      };
    }

    case "shopping_done": {
      const open = ledger.todos.filter((t) => !t.done && !t.deletedAt);
      const cands = open.filter((t) => nameTokens(t.title).some((n) => tokens.some((x) => hit(x, n))));
      if (cands.length !== 1) {
        return {
          ...base,
          text: open.length === 0 ? tr("কেনার তালিকায় বাকি কিছু নেই।") : tr("কোন জিনিসটা কেনা হয়েছে বুঝতে পারিনি। নামসহ লিখুন।"),
          suggest: open.slice(0, 4).map((t) => `${t.title} কেনা হয়ে গেছে`),
        };
      }
      const todo: Todo = cands[0];
      return {
        ...base, text: tr("কেনা সম্পন্নের খসড়া করেছি।"),
        draft: { type: "todo-toggle", id: uid(), todoId: todo.id, done: true, summary: tr("কেনা সম্পন্ন"),
          lines: [[tr("জিনিস"), todo.title], [tr("অবস্থা"), tr("বাকি → কেনা হয়েছে")]] },
      };
    }

    case "wallet_manage": {
      const mentioned = mentionedWallets(text, ledger.wallets);
      const archive = /আর্কাইভ|লুক|বন্ধ|archive|luk|bondho/.test(lower);
      if (archive && mentioned.length >= 1) {
        const w = mentioned[0];
        return {
          ...base, text: tr("ওয়ালেট আর্কাইভের খসড়া করেছি।"),
          draft: { type: "wallet-archive", id: uid(), walletId: w.id, archived: !w.archived,
            summary: w.archived ? tr("ওয়ালেট ফিরিয়ে আনা") : tr("ওয়ালেট আর্কাইভ"),
            lines: [[tr("ওয়ালেট"), w.name], [tr("অবস্থা"), w.archived ? tr("আর্কাইভ → সক্রিয়") : tr("সক্রিয় → আর্কাইভ")]] },
        };
      }
      const typeGuess: [RegExp, WalletType, string][] = [
        [/বিকাশ|bkash/, "bkash", "#A83E3E"], [/নগদ|nagad|nogod/, "nagad", "#C99B48"],
        [/রকেট|rocket/, "rocket", "#6B5B95"], [/ব্যাংক|bank/, "bank", "#2F628A"], [/ক্যাশ|cash|নগদ টাকা/, "cash", "#145443"],
      ];
      const found = typeGuess.find(([re]) => re.test(lower));
      const name = titleFrom(text, amount.tokensUsed, ["ওয়ালেট", "wallet", "নতুন", "বানাও", "খুলো", "যোগ", "নামে", "notun", "banao", "khulo"]) ||
        (found ? { bkash: "বিকাশ", nagad: "নগদ", rocket: "রকেট", bank: "ব্যাংক হিসাব", cash: "নগদ টাকা", custom: "নতুন ওয়ালেট" }[found[1]] : "নতুন ওয়ালেট");
      return {
        ...base, text: tr("নতুন ওয়ালেটের খসড়া করেছি।"),
        draft: { type: "wallet-save", id: uid(), name, walletType: found?.[1] ?? "custom",
          openingPoisha: amount.poisha ?? 0, color: found?.[2] ?? "#37474F", summary: tr("নতুন ওয়ালেট"),
          lines: [[tr("নাম"), name], [tr("শুরুর ব্যালান্স"), formatMoney(amount.poisha ?? 0)]] },
      };
    }

    case "category_manage": {
      const archive = /আর্কাইভ|বন্ধ|লুক|archive|bondho/.test(lower);
      const catPick = pickCategory(tokens, ledger.categories);
      if (archive && catPick.category) {
        const c = catPick.category;
        return {
          ...base, text: tr("ক্যাটাগরি আর্কাইভের খসড়া করেছি।"),
          draft: { type: "category-archive", id: uid(), categoryId: c.id, archived: !c.archived,
            summary: c.archived ? tr("ক্যাটাগরি ফিরিয়ে আনা") : tr("ক্যাটাগরি আর্কাইভ"),
            lines: [[tr("ক্যাটাগরি"), c.name], [tr("অবস্থা"), c.archived ? tr("আর্কাইভ → সক্রিয়") : tr("সক্রিয় → আর্কাইভ")]] },
        };
      }
      const kind: Kind = has(INCOME_WORDS) ? "income" : "expense";
      const name = titleFrom(text, amount.tokensUsed, ["ক্যাটাগরি", "category", "নতুন", "বানাও", "খুলো", "নামে", "ভাগ", "notun", "banao", "khulo"]) || "নতুন ক্যাটাগরি";
      return {
        ...base, text: tr("নতুন ক্যাটাগরির খসড়া করেছি।"),
        draft: { type: "category-save", id: uid(), name, kind, color: "#5B6B3A", icon: suggestIcon(name) ?? "tag",
          summary: tr("নতুন ক্যাটাগরি"), lines: [[tr("নাম"), name], [tr("ধরন"), kind === "income" ? tr("আয়") : tr("খরচ")]] },
      };
    }

    case "settings_nav": {
      if (/রিসেট|reset|সব মুছ|ডেটা মুছ/.test(lower)) {
        return {
          ...base,
          text: tr("সব ডেটা মোছার মতো বিপজ্জনক কাজ আমি সরাসরি করি না। সেটিংস পেজে গিয়ে সতর্কতা পড়ে নিজে নিশ্চিত করতে হবে।"),
          draft: { type: "navigate", id: uid(), path: "/settings", summary: tr("সেটিংসে যাওয়া"), lines: [[tr("পেজ"), tr("সেটিংস")]] },
        };
      }
      if (/ডার্ক|dark|রাতের মোড|অন্ধকার/.test(lower)) {
        const off = /বন্ধ|off|লাইট|light/.test(lower);
        return {
          ...base, text: tr("থিম বদলের খসড়া করেছি।"),
          draft: { type: "settings", id: uid(), patch: { theme: off ? "light" : "dark" },
            summary: tr("থিম"), lines: [[tr("থিম"), off ? tr("হালকা") : tr("গাঢ় (ডার্ক)")]] },
        };
      }
      if (/সংখ্যা|digit|ইংরেজি সংখ্যা|বাংলা সংখ্যা/.test(lower)) {
        const en = /ইংরেজি|english|en/.test(lower);
        return {
          ...base, text: tr("সংখ্যার ধরন বদলের খসড়া করেছি।"),
          draft: { type: "settings", id: uid(), patch: { digits: en ? "en" : "bn" },
            summary: tr("সংখ্যার ধরন"), lines: [[tr("সংখ্যা"), en ? "English (123)" : tr("বাংলা (১২৩)")]] },
        };
      }
      const pages: [RegExp, string, string][] = [
        [/রিপোর্ট|report/, "/reports", tr("রিপোর্ট")], [/বাকি|due/, "/dues", tr("বাকির খাতা")],
        [/ওয়ালেট|wallet/, "/wallets", tr("ওয়ালেট")], [/বাজেট|budget/, "/budget", tr("বাজেট")],
        [/কেনার|shopping|তালিকা/, "/shopping", tr("কেনার তালিকা")], [/লেনদেন|transaction/, "/transactions", tr("লেনদেন")],
        [/ক্যাটাগরি|category/, "/categories", tr("ক্যাটাগরি")], [/সেটিংস|settings|ব্যাকআপ|backup/, "/settings", tr("সেটিংস")],
        [/হোম|home/, "/", tr("হোম")],
      ];
      const page = pages.find(([re]) => re.test(lower));
      // No page was actually named: do not wander off to Settings on a guess.
      if (!page) {
        return {
          ...base,
          text: tr("কথাটা ঠিক ধরতে পারিনি। আমি ছোট একটা অফলাইন মডেল — হিসাবের কথা (খরচ, আয়, বাকি, বাজেট, ওয়ালেট) সবচেয়ে ভালো বুঝি। একটু অন্যভাবে লিখবেন?"),
          suggest: ["আজ বাজারে ৫০০ টাকা খরচ", "এই মাসে কত খরচ হলো", "তুমি কী কী করতে পারো"],
        };
      }
      return {
        ...base, text: tr("{0} পেজে যাওয়ার খসড়া করেছি।", page[2]),
        draft: { type: "navigate", auto: true, id: uid(), path: page[1], summary: tr("পেজে যাওয়া"), lines: [[tr("পেজ"), page[2]]] },
      };
    }

    case "add_expense":
    case "add_income":
    case "add_due": {
      if (amount.poisha == null) return askAmount();
      const kind: Kind = intent === "add_income" ? "income" : "expense";
      const isDue = intent === "add_due" || has(DUE_WORDS);
      const pool = cats.filter((c) => c.kind === kind);
      const catPick = pickCategory(tokens, pool, text);
      if (!catPick.category) {
        return {
          ...base, ask: "category",
          text: catPick.ambiguous.length
            ? tr("একাধিক ক্যাটাগরি মিলেছে: {0}।", catPick.ambiguous.map((c) => c.name).join(", "))
            : tr("ক্যাটাগরি বুঝতে পারিনি। ক্যাটাগরির নাম লিখুন।"),
          suggest: (catPick.ambiguous.length ? catPick.ambiguous : pool).slice(0, 6).map((c) => `${text} (${c.name})`),
        };
      }
      const category = catPick.category;
      let wallet: Wallet | null = null;
      if (!isDue) {
        const pick = pickWallet(tokens, wallets);
        wallet = pick.wallet ?? (pick.ambiguous.length ? null : defaultWallet);
        if (!wallet) {
          return {
            ...base, ask: "wallet",
            text: pick.ambiguous.length ? tr("একাধিক ওয়ালেট মিলেছে: {0}।", pick.ambiguous.map((w) => w.name).join(", ")) : tr("কোন ওয়ালেট ব্যবহার করব?"),
            suggest: (pick.ambiguous.length ? pick.ambiguous : wallets).map((w) => `${text} ${w.name}`),
          };
        }
      }
      const ownTokens = [...nameTokens(category.name), ...wallets.flatMap((w) => nameTokens(w.name))];
      const qty = extractQty(text);
      const skip = new Set([...amount.tokensUsed, ...(qty ? tokenize(qty.raw) : []), "তারিখ", "তারিখে", ...Object.keys(MONTH_INDEX)]);
      const title = titleFrom(text, skip, ownTokens) || category.name;
      return {
        ...base, text: tr(vary(text, DRAFT_OK)),
        draft: {
          type: "add", id: uid(), kind, title, amount: amount.poisha, categoryId: category.id,
          walletId: wallet?.id ?? null, date, paid: !isDue, party: isDue ? title : null,
          qtyMilli: qty?.qtyMilli ?? null, unit: qty?.unit ?? null,
          summary: isDue ? tr("নতুন বাকি") : kind === "expense" ? tr("নতুন খরচ") : tr("নতুন আয়"),
          lines: [
            [tr("ধরন"), isDue ? (kind === "expense" ? tr("বাকি (দিতে হবে)") : tr("বাকি (পাবেন)")) : kind === "expense" ? tr("খরচ") : tr("আয়")],
            [tr("শিরোনাম"), title], [tr("পরিমাণ"), formatMoney(amount.poisha)],
            ...(qty ? [[tr("মাপ"), `${formatQuantity(qty.qtyMilli)} ${qty.unit}`] as DraftLine] : []),
            [tr("ক্যাটাগরি"), category.name], [tr("তারিখ"), formatDate(date)],
            isDue ? [tr("অবস্থা"), tr("বাকি (এখনো মেটেনি)")] : [tr("ওয়ালেট"), wallet!.name],
          ],
        },
      };
    }
  }
}
