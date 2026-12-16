/**
 * Agent layer — everything the app can do by hand, the assistant can do by
 * words. The classifier in assistant.ts understands entries (খরচ/আয়/বাকি…);
 * this module adds deterministic commands for the rest: navigation, month
 * switching, search/filters, forms, undo, cancelling payments/transfers,
 * shopping → expense, exports, sync, theme, reset, install and live queries.
 *
 * Rules: money/dates are parsed exactly (never guessed); destructive work is
 * always a draft that needs a confirm tap; harmless work is `auto`.
 */
import { addDays, currentMonthKey, formatDate, isValidDate, monthKeyOf, monthLabel, shiftMonth } from "./dates";
import { budgetState, dueItems, monthSummary, openDueTotals, totalBalance, type Derived } from "./accounting";
import { uid } from "./defaults";
import { formatMoney, formatNumber, normalizeDigits } from "./money";
import {
  extractAmount, extractDate, findTx, mentionedWallets, pickCategory, pickWallet, scoreName, tokenize,
  type AgentAction, type AssistantContext, type Draft, type DraftLine, type Reply,
} from "./assistant";
import type { Ledger } from "./types";

const act = (action: AgentAction, summary: string, lines: DraftLine[], auto = false): Draft =>
  ({ type: "action", id: uid(), action, summary, lines, auto });

const nav = (path: string, label: string): Draft =>
  ({ type: "navigate", id: uid(), path, summary: "পেজে যাওয়া", lines: [["পেজ", label]], auto: true });

const PAGES: [RegExp, string, string][] = [
  [/রিপোর্ট|report|বিশ্লেষণ/, "/reports", "রিপোর্ট"],
  [/বাকির খাতা|বাকির পেজ|বাকি|dues?\b/, "/dues", "বাকির খাতা"],
  [/ওয়ালেট|wallets?\b/, "/wallets", "ওয়ালেট"],
  [/বাজেট|budget/, "/budget", "বাজেট"],
  [/কেনার তালিকা|শপিং|shopping|বাজারের তালিকা|কেনাকাটা/, "/shopping", "কেনার তালিকা"],
  [/লেনদেন|transactions?\b|হিসাবের তালিকা/, "/transactions", "লেনদেন"],
  [/ক্যাটাগরি|categor/, "/categories", "ক্যাটাগরি"],
  [/সেটিংস|settings?\b|সেটিং/, "/settings", "সেটিংস"],
  [/হোম|home\b|প্রথম পাতা|ড্যাশবোর্ড/, "/", "হোম"],
];

const MONTH_ALIASES: string[][] = [
  ["জানুয়ারি", "জানুয়ারী", "january", "jan"], ["ফেব্রুয়ারি", "ফেব্রুয়ারী", "february", "feb"],
  ["মার্চ", "march", "mar"], ["এপ্রিল", "april", "apr"], ["মে", "may"], ["জুন", "june", "jun"],
  ["জুলাই", "july", "jul"], ["আগস্ট", "আগষ্ট", "august", "aug"], ["সেপ্টেম্বর", "september", "sep"],
  ["অক্টোবর", "october", "oct"], ["নভেম্বর", "november", "nov"], ["ডিসেম্বর", "december", "dec"],
];

const asDate = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Parses “গত মাস / আগামী মাস / এই মাস / মার্চ মাস” into a month key, or null. */
function monthFromText(lower: string, today: string): string | null {
  const cur = monthKeyOf(today);
  if (/গত\s*মাস|আগের\s*মাস|last month|previous month/.test(lower)) return shiftMonth(cur, -1);
  if (/আগামী\s*মাস|পরের\s*মাস|next month/.test(lower)) return shiftMonth(cur, 1);
  if (/এই\s*মাস|চলতি\s*মাস|এখনকার\s*মাস|this month/.test(lower)) return cur;
  const toks = tokenize(lower);
  for (let i = 0; i < MONTH_ALIASES.length; i++) {
    if (!MONTH_ALIASES[i].some((a) => toks.includes(a))) continue;
    if (i === 4 && !/মে\s*মাস|\bmay\b/.test(lower)) continue; // "মে" is also a common word
    const year = Number(cur.slice(0, 4));
    const curM = Number(cur.slice(5, 7));
    const y = i + 1 > curM ? year - 1 : year; // the most recent such month
    return `${y}-${String(i + 1).padStart(2, "0")}`;
  }
  return null;
}

const VIEW_VERB = /(খোল|খুল|যাও|যান\b|চলো|নিয়ে\s*যাও|নিয়ে\s*চল|দেখাও|দেখান|দেখি|দেখতে|দেখব|open|show|go\s*to|goto|switch|বদল|সুইচ)/;
const QUERYISH = /(কত|কয়টি|কয়টা|কতগুলো|কেমন|how much|how many)/;
const CREATE = /(নতুন|যোগ\s*কর|বানা|তৈরি|add\b|create|লিখ)/;
const SEARCH_STOP = new Set([
  "খুঁজে", "খুঁজো", "খুঁজুন", "খুঁজ", "খোঁজো", "খোঁজ", "সার্চ", "search", "find", "দাও", "দিন", "দেখাও", "দেখান", "করো", "কর", "করুন",
  "লেনদেন", "হিসাব", "হিসাবে", "আমার", "এন্ট্রি", "টা", "টি", "একটু", "আমাকে", "আমায়", "বের", "জন্য", "সব", "থেকে", "নামে",
  "লেনদেনগুলো", "হিসাবগুলো", "related", "me", "for", "show", "the", "my", "কি", "কী", "কোথায়", "আছে",
]);

const CAPABILITIES =
  "আমি অ্যাপের প্রায় সব কাজই লিখে করে দিতে পারি:\n" +
  "• হিসাব — খরচ/আয়/বাকি যোগ, এডিট, মোছা, মোছা ফিরিয়ে আনা\n" +
  "• বাকি — শোধ দেওয়া, শোধ বাতিল, শেষ তারিখ ও ক্যালেন্ডার রিমাইন্ডার\n" +
  "• ওয়ালেট — নতুন, ব্যালান্স ঠিক, আর্কাইভ, ট্রান্সফার ও ট্রান্সফার বাতিল\n" +
  "• ক্যাটাগরি, কেনার তালিকা (যোগ, কেনা, খরচে তোলা), বাজেট (সেট/তোলা)\n" +
  "• খোঁজা ও ফিল্টার, মাস বদল, যেকোনো পেজ বা ফর্ম খোলা\n" +
  "• প্রশ্ন — ব্যালান্স, আজ/সপ্তাহ/মাসের খরচ, বাজেটের অবস্থা, সাম্প্রতিক লেনদেন\n" +
  "• ব্যাকআপ/CSV ডাউনলোড, সিঙ্ক, ডার্ক মোড, সংখ্যার ধরন, অ্যাপ ইনস্টল, সব মুছে ফেলা";

/** Returns a reply when the text is an agent command; null lets the classifier handle it. */
export function parseAgent(text: string, ledger: Ledger, d: Derived, today: string, ctx?: AssistantContext): Reply | null {
  const lower = text.toLowerCase();
  const tokens = tokenize(text);
  const amount = extractAmount(text);
  const wallets = ledger.wallets.filter((w) => !w.archived);
  const cats = ledger.categories.filter((c) => !c.archived);
  const has = (re: RegExp) => re.test(lower);

  /* ---- what can you do ---- */
  if (has(/(কী|কি)\s*(কী|কি)?\s*(কাজ\s*)?(করতে\s*)?পার|ক্ষমতা|সাহায্য\s*কর|what can you do|\bhelp\b|কিভাবে ব্যবহার|কীভাবে ব্যবহার/)
    && !has(/টাকা|খরচ করলাম/)) {
    return {
      text: CAPABILITIES,
      suggest: ["আজ বাজারে ৫০০ টাকা খরচ", "গত মাসের রিপোর্ট দেখাও", "ব্যাকআপ ডাউনলোড করো", "ডার্ক মোড চালু করো"],
    };
  }

  /* ---- reset everything ---- */
  if (has(/রিসেট|\breset\b|(সব|পুরো|সমস্ত)\s*(ডেটা|ডাটা|হিসাব|তথ্য|খাতা)\s*(মুছ|ডিলিট|পরিষ্কার|খালি)|খাতা\s*খালি\s*কর/)) {
    return {
      text: "সব ডেটা মোছা বিপজ্জনক। নিশ্চিত করলে আরেকটি ধাপে শব্দ লিখে নিশ্চিত করতে হবে; মোছার আগে একটি নিরাপত্তা কপি রাখা হবে।",
      draft: act({ k: "reset" }, "সব ডেটা মোছা", [["কী হবে", "খাতা সম্পূর্ণ খালি হবে"], ["নিরাপত্তা কপি", "স্বয়ংক্রিয়ভাবে রাখা হবে"]]),
    };
  }

  /* ---- theme & digits (reversible → auto) ---- */
  if (!has(QUERYISH) && has(/(ডার্ক|\bdark\b|রাতের\s*মোড|রাত\s*মোড|অন্ধকার)/)) {
    const off = has(/বন্ধ|\boff\b|লাইট|\blight\b/);
    return { text: off ? "হালকা থিম করে দিচ্ছি।" : "গাঢ় (ডার্ক) থিম করে দিচ্ছি।",
      draft: { type: "settings", id: uid(), auto: true, patch: { theme: off ? "light" : "dark" }, summary: "থিম", lines: [["থিম", off ? "হালকা" : "গাঢ়"]] } };
  }
  if (!has(QUERYISH) && has(/(লাইট|\blight\b)\s*(মোড|থিম|mode|theme)|দিনের\s*(মোড|থিম)|আলোর\s*মোড/)) {
    return { text: "হালকা থিম করে দিচ্ছি।",
      draft: { type: "settings", id: uid(), auto: true, patch: { theme: "light" }, summary: "থিম", lines: [["থিম", "হালকা"]] } };
  }
  if (has(/(ফোনের\s*মতো|সিস্টেম|অটো|\bauto\b)\s*(থিম|মোড|theme)/)) {
    return { text: "ফোনের সেটিং অনুযায়ী থিম করে দিচ্ছি।",
      draft: { type: "settings", id: uid(), auto: true, patch: { theme: "system" }, summary: "থিম", lines: [["থিম", "ফোনের মতো"]] } };
  }
  if (has(/(ইংরেজি|ইংলিশ|english)\s*(সংখ্যা|ডিজিট|digit|নম্বর)|(সংখ্যা|ডিজিট|নম্বর)\s*(ইংরেজি|ইংলিশ|english)/)) {
    return { text: "সংখ্যা ইংরেজিতে (123) দেখাচ্ছি।",
      draft: { type: "settings", id: uid(), auto: true, patch: { digits: "en" }, summary: "সংখ্যার ধরন", lines: [["সংখ্যা", "English (123)"]] } };
  }
  if (has(/বাংলা\s*(সংখ্যা|ডিজিট|digit|নম্বর)|(সংখ্যা|ডিজিট|নম্বর)\s*বাংলা/)) {
    return { text: "সংখ্যা বাংলায় (১২৩) দেখাচ্ছি।",
      draft: { type: "settings", id: uid(), auto: true, patch: { digits: "bn" }, summary: "সংখ্যার ধরন", lines: [["সংখ্যা", "বাংলা (১২৩)"]] } };
  }

  /* ---- sync / key / install / export ---- */
  if (has(/সিঙ্ক\s*কী|sync\s*key/) && has(/কপি|copy|দেখা/)) {
    return { text: "সিঙ্ক কী কপি করছি — এটি পাসওয়ার্ডের মতো গোপন রাখবেন।", draft: act({ k: "copy-key" }, "সিঙ্ক কী কপি", [["কী", "ক্লিপবোর্ডে"]], true) };
  }
  if (has(/সিঙ্ক|\bsync\b/) && has(/(করো|কর\b|করুন|চালাও|চালু|দাও|এখনই|এখন|\bnow\b)/) && !has(/কী|\bkey\b|বন্ধ/)) {
    return { text: "এখনই সিঙ্ক করছি।", draft: act({ k: "sync" }, "সিঙ্ক", [["কাজ", "সার্ভারে ব্যাকআপ ও মিলিয়ে নেওয়া"]], true) };
  }
  if (has(/(ইনস্টল|\binstall\b)/) && has(/অ্যাপ|\bapp\b|হোম\s*স্ক্রিন|ফোনে|করো|করুন/)) {
    return { text: "ইনস্টল প্রম্পট খুলছি।", draft: act({ k: "install" }, "অ্যাপ ইনস্টল", [["কাজ", "হোম স্ক্রিনে যোগ"]], true) };
  }
  if (has(/csv|সিএসভি|এক্সেল|excel|স্প্রেডশিট/)) {
    const all = has(/(সব|সম্পূর্ণ|পুরো|\ball\b)/);
    return { text: all ? "সব লেনদেনের CSV নামাচ্ছি।" : "নির্বাচিত মাসের লেনদেনের CSV নামাচ্ছি।",
      draft: act({ k: "export", what: all ? "csv-all" : "csv-month" }, "CSV এক্সপোর্ট", [["পরিধি", all ? "সব সময়" : "নির্বাচিত মাস"]], true) };
  }
  if (has(/ব্যাকআপ|backup|এক্সপোর্ট|export/) && has(/(ডাউনলোড|নামাও|নাও|নিন|করো|করুন|দাও|সেভ|পাঠাও)/)) {
    return { text: "পূর্ণ ব্যাকআপ ফাইল (JSON) ডাউনলোড করছি।", draft: act({ k: "export", what: "backup" }, "পূর্ণ ব্যাকআপ", [["ফাইল", "hishab-backup.json"]], true) };
  }

  /* ---- calendar reminder for a due ---- */
  if (has(/রিমাইন্ডার|reminder|ক্যালেন্ডার|calendar/)) {
    const open = dueItems(d).filter((i) => i.remaining > 0 && i.tx.dueDate);
    const named = findTx(tokens, d, null);
    let cands = open.filter((i) => named.some((t) => t.id === i.tx.id));
    if (!cands.length && open.length === 1) cands = open;
    if (cands.length === 1) {
      const t = cands[0].tx;
      return { text: "ক্যালেন্ডার ফাইল (.ics) বানাচ্ছি — খুললেই রিমাইন্ডার যোগ হবে।",
        draft: act({ k: "reminder", txId: t.id }, "ক্যালেন্ডার রিমাইন্ডার", [["বাকি", t.party || t.title], ["শেষ তারিখ", formatDate(t.dueDate!)]], true) };
    }
    return {
      text: open.length ? "কোন বাকির রিমাইন্ডার চান? নাম লিখে বলুন।" : "শেষ তারিখসহ কোনো খোলা বাকি নেই, তাই রিমাইন্ডার বানানোর কিছু নেই।",
      suggest: open.slice(0, 4).map((i) => `${i.tx.party || i.tx.title}-এর রিমাইন্ডার দাও`),
    };
  }

  /* ---- undo a delete ---- */
  if ((has(/\bundo\b|আনডু|রিস্টোর|\brestore\b/) || (has(/(ফিরিয়ে\s*আন|ফিরিয়ে\s*দাও|ফেরাও|পূর্বাবস্থা)/) && has(/(মুছ|ডিলিট|\bdelete\b|মোছা)/)))
    && !has(/পরিশোধ|পেমেন্ট|ট্রান্সফার|স্থানান্তর/)) {
    const deleted = ledger.transactions.filter((t) => t.deletedAt).sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
    const named = deleted.filter((t) => scoreName(tokens, t.title) > 0 || (t.party ? scoreName(tokens, t.party) > 0 : false));
    const pick = named[0] ?? deleted[0];
    if (!pick) return { text: "ফিরিয়ে আনার মতো মোছা লেনদেন এখন নেই।" };
    return {
      text: "মোছা লেনদেনটি ফিরিয়ে আনার খসড়া করেছি।",
      draft: act({ k: "restore-tx", txId: pick.id }, "মোছা ফিরিয়ে আনা", [["শিরোনাম", pick.title], ["পরিমাণ", formatMoney(pick.amount)], ["তারিখ", formatDate(pick.date)]]),
    };
  }

  /* ---- cancel a payment ---- */
  if (has(/(পরিশোধ|পেমেন্ট|শোধ)/) && has(/(বাতিল|মুছ|ডিলিট|\bcancel\b|ফেরত\s*নি|তুলে\s*নাও|উঠিয়ে|ভুল)/) && !has(/ফেরত\s*(দিলাম|দিয়েছি)/)) {
    const txs = findTx(tokens, d, null, ctx);
    let pays = txs.flatMap((t) => d.paymentsByTx.get(t.id) ?? []);
    if (!txs.length && has(/শেষ|সর্বশেষ|\blast\b/)) pays = [...d.paymentsByTx.values()].flat();
    if (amount.poisha != null) pays = pays.filter((p) => p.amount === amount.poisha);
    pays.sort((a, b) => b.createdAt - a.createdAt);
    if (!pays.length) return { text: "কোন পরিশোধ বাতিল করব বুঝিনি। বাকির নাম বা পরিশোধের পরিমাণ লিখুন।", suggest: ["শেষ পরিশোধটা বাতিল করো"] };
    const p = pays[0];
    const tx = d.txById.get(p.txId);
    return {
      text: pays.length > 1 ? `${formatNumber(pays.length)}টি পরিশোধ মিলেছে — সবচেয়ে সাম্প্রতিকটির খসড়া করেছি।` : "পরিশোধ বাতিলের খসড়া করেছি।",
      draft: act({ k: "delete-payment", paymentId: p.id }, "পরিশোধ বাতিল",
        [["বাকি", tx?.party || tx?.title || "—"], ["পরিশোধ", formatMoney(p.amount)], ["তারিখ", formatDate(p.date)]]),
    };
  }

  /* ---- cancel a transfer ---- */
  if (has(/(ট্রান্সফার|স্থানান্তর|\btransfer\b)/) && has(/(মুছ|বাতিল|ডিলিট|\bdelete\b|\bcancel\b|ফিরিয়ে নাও)/)) {
    let list = ledger.transfers.filter((t) => !t.deletedAt);
    if (amount.poisha != null) list = list.filter((t) => t.amount === amount.poisha);
    const named = mentionedWallets(text, ledger.wallets);
    if (named.length) list = list.filter((t) => named.some((w) => w.id === t.fromWalletId || w.id === t.toWalletId));
    list.sort((a, b) => b.createdAt - a.createdAt);
    if (!list.length) return { text: "মেলে এমন কোনো ট্রান্সফার পাইনি।" };
    const t = list[0];
    const name = (id: string) => ledger.wallets.find((w) => w.id === id)?.name ?? "—";
    return {
      text: "ট্রান্সফার বাতিলের খসড়া করেছি।",
      draft: act({ k: "delete-transfer", transferId: t.id }, "ট্রান্সফার বাতিল",
        [["থেকে", name(t.fromWalletId)], ["যাচ্ছে", name(t.toWalletId)], ["পরিমাণ", formatMoney(t.amount)], ["তারিখ", formatDate(t.date)]]),
    };
  }

  /* ---- shopping item → real expense ---- */
  if (has(/(খরচে|খরচ\s*হিসে?বে|খরচ\s*হিসাবে|হিসাবে\s*তোল|খাতায়\s*তোল)/) && ledger.todos.length) {
    const todos = ledger.todos.filter((t) => !t.deletedAt && !t.convertedTxId && scoreName(tokens, t.title) > 0);
    if (todos.length === 1) {
      const todo = todos[0];
      const cost = amount.poisha ?? todo.estimate ?? null;
      if (cost == null) return { text: `“${todo.title}” কত টাকায় কিনলেন? সংখ্যাটা লিখুন।`, suggest: [`${todo.title} খরচে তোলো ৫০০ টাকা`] };
      const w = pickWallet(tokens, wallets).wallet ?? wallets.find((x) => x.type === "cash") ?? wallets[0] ?? null;
      const paid = !has(/বাকি|ধারে|ধার\b/);
      if (paid && !w) return { text: "কোন ওয়ালেট থেকে দিলেন? ওয়ালেটের নাম লিখুন।" };
      const date = extractDate(text, today);
      return {
        text: "কেনার তালিকার আইটেমটি খরচে তোলার খসড়া করেছি।",
        draft: act({ k: "todo-convert", todoId: todo.id, walletId: paid ? w!.id : null, amount: cost, paid, date }, "তালিকা থেকে খরচ",
          [["আইটেম", todo.title], ["পরিমাণ", formatMoney(cost)], ["পরিশোধ", paid ? `${w!.name} থেকে` : "বাকি"], ["তারিখ", formatDate(date)]]),
      };
    }
    if (todos.length > 1) return { text: "একাধিক আইটেম মিলেছে — নাম আরেকটু স্পষ্ট করুন।", suggest: todos.slice(0, 4).map((t) => `${t.title} খরচে তোলো`) };
  }

  /* ---- remove a budget ---- */
  if (has(/বাজেট|budget/) && has(/(তুলে|বাতিল|মুছ|বন্ধ|সরিয়ে|\bremove\b|ডিলিট)/) && amount.poisha == null) {
    const monthKey = monthFromText(lower, today) ?? currentMonthKey();
    const pick = pickCategory(tokens, cats.filter((c) => c.kind === "expense"));
    const cat = pick.category && scoreName(tokens, pick.category.name) > 0 ? pick.category : null;
    return {
      text: "বাজেট তুলে দেওয়ার খসড়া করেছি।",
      draft: { type: "budget", id: uid(), monthKey, categoryId: cat?.id ?? null, limit: 0, summary: "বাজেট তোলা",
        lines: [["মাস", monthLabel(monthKey)], ["খাত", cat?.name ?? "মাসের মোট বাজেট"], ["নতুন সীমা", "নেই"]] },
    };
  }

  /* ---- adjust a wallet balance ---- */
  if (has(/(ব্যালান্স|ব্যালেন্স|\bbalance\b)/) && has(/(ঠিক\s*কর|সেট|বদলে|বদলাও|করে\s*দাও|আপডেট|মিলিয়ে)/)
    && amount.poisha != null && mentionedWallets(text, wallets).length === 1) {
    const w = mentionedWallets(text, wallets)[0];
    const current = d.balances.get(w.id) ?? 0;
    const opening = w.openingPoisha + (amount.poisha - current);
    if (amount.poisha === current) return { text: `${w.name}-এ এখনই ${formatMoney(current)} আছে — বদলানোর কিছু নেই।` };
    return {
      text: "ওয়ালেটের ব্যালান্স মেলানোর খসড়া করেছি (প্রারম্ভিক ব্যালান্স সমন্বয় হবে, কোনো লেনদেন মুছবে না)।",
      draft: { type: "wallet-save", id: uid(), walletId: w.id, name: w.name, walletType: w.type, openingPoisha: opening, color: w.color,
        summary: "ব্যালান্স ঠিক করা", lines: [["ওয়ালেট", w.name], ["এখন", formatMoney(current)], ["হবে", formatMoney(amount.poisha)]] },
    };
  }

  /* ---- live questions ---- */
  if (has(/(আজ|আজকে|\btoday\b|এই\s*সপ্তাহ|সপ্তাহে|সাত\s*দিন|৭\s*দিন|গত\s*সপ্তাহ|গতকাল)/) && has(QUERYISH) && has(/খরচ|ব্যয়|আয়|income|expense/)
    && !has(/এই\s*মাস|গত\s*মাস/)) {
    let from = today; let to = today; let label = "আজ";
    if (has(/গতকাল|yesterday/)) { from = to = addDays(today, -1); label = "গতকাল"; }
    else if (has(/গত\s*সপ্তাহ/)) { from = addDays(today, -13); to = addDays(today, -7); label = "গত সপ্তাহে"; }
    else if (has(/এই\s*সপ্তাহ|সপ্তাহে|সাত\s*দিন|৭\s*দিন/)) { from = addDays(today, -6); label = "গত ৭ দিনে"; }
    const inRange = d.active.filter((t) => t.date >= from && t.date <= to);
    const out = inRange.filter((t) => t.kind === "expense").reduce((s, t) => s + t.amount, 0);
    const inc = inRange.filter((t) => t.kind === "income").reduce((s, t) => s + t.amount, 0);
    return { text: `${label} খরচ ${formatMoney(out)}, আয় ${formatMoney(inc)} (${formatNumber(inRange.length)}টি এন্ট্রি, বাকিসহ)।`,
      suggest: ["এই মাসে কত খরচ হলো", "সর্বশেষ ৫টি লেনদেন দেখাও"] };
  }
  if (has(/(সর্বশেষ|সাম্প্রতিক|\blatest\b|\brecent\b|শেষ)/) && has(/(লেনদেন|হিসাব|এন্ট্রি|transactions?)/) && has(/(দেখাও|দেখান|বলো|\bবল\b|লিস্ট|তালিকা|\bshow\b)/) && !has(/মুছ|এডিট|বদল/)) {
    const n = Math.min(10, Math.max(1, Number(tokens.find((t) => /^\d+$/.test(t)) ?? 5)));
    const rows = [...d.active].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, n);
    if (!rows.length) return { text: "খাতায় এখনো কোনো লেনদেন নেই।" };
    return { text: `সর্বশেষ ${formatNumber(rows.length)}টি লেনদেন:\n` + rows.map((t) => `• ${formatDate(t.date)} — ${t.title}: ${t.kind === "expense" ? "−" : "+"}${formatMoney(t.amount)}`).join("\n"),
      suggest: ["সব লেনদেন দেখাও"] };
  }
  if (has(/বাজেট/) && has(/(অবস্থা|কেমন|কতটা|কতটুকু|স্ট্যাটাস|কত\s*(বাকি|আছে|খরচ))/) && amount.poisha == null && !has(/তুলে|বাতিল/)) {
    const mk = monthFromText(lower, today) ?? currentMonthKey();
    const limit = ledger.budgets.find((b) => b.monthKey === mk)?.limit ?? 0;
    if (!limit) return { text: `${monthLabel(mk)}-এর কোনো বাজেট ঠিক করা নেই। বলুন: “এই মাসের বাজেট ৩০০০০ টাকা”।` };
    const spent = monthSummary(d, mk).expenseTotal;
    const b = budgetState(limit, spent);
    return { text: `${monthLabel(mk)}: বাজেট ${formatMoney(limit)}, খরচ ${formatMoney(spent)} (${Math.round(b.percent)}%)। ` +
      (b.warning === "full" ? `সীমা ছাড়িয়েছে ${formatMoney(-b.remaining)}।` : `আর ${formatMoney(b.remaining)} খরচের সুযোগ আছে।`) };
  }
  if (has(/ওয়ালেট/) && has(/(কী\s*কী|কি\s*কি|তালিকা|লিস্ট|কয়টা|কয়টি)/) && !has(CREATE)) {
    return { text: `ওয়ালেট ${formatNumber(wallets.length)}টি:\n` + wallets.map((w) => `• ${w.name}: ${formatMoney(d.balances.get(w.id) ?? 0)}`).join("\n") + `\nমোট ${formatMoney(totalBalance(ledger, d))}।` };
  }
  if (amount.poisha == null && has(/বাকি|দেনা|পাওনা/) && has(/(কার\b|কাকে|কে\b|কত\s*বাকি|বাকি\s*কত|মোট\s*বাকি|কয়টা|কয়টি|তালিকা|লিস্ট)/) && !has(/শোধ|পরিশোধ|মুছ|বাতিল|নতুন|যোগ|খোল|খুল/)) {
    const items = dueItems(d).filter((i) => i.remaining > 0);
    if (!items.length) return { text: "এখন কোনো বাকি খোলা নেই।" };
    const t = openDueTotals(items);
    return {
      text: `পাবেন ${formatMoney(t.receivable)}, দিতে হবে ${formatMoney(t.payable)}।\n` +
        items.slice(0, 6).map((i) => `• ${i.tx.party || i.tx.title}: ${formatMoney(i.remaining)} (${i.tx.kind === "income" ? "পাবেন" : "দেবেন"})`).join("\n"),
      suggest: ["বাকির খাতা খোলো"],
    };
  }
  if (has(/(কত|মোট)/) && has(/(দেনা|দেব|দিতে হবে|পাব|পাওনা)/) && !has(/শোধ|পরিশোধ/)) {
    const t = openDueTotals(dueItems(d));
    return { text: `মোট পাবেন ${formatMoney(t.receivable)} (${formatNumber(t.receivableCount)}টি), দিতে হবে ${formatMoney(t.payable)} (${formatNumber(t.payableCount)}টি)।`, suggest: ["বাকির খাতা খোলো"] };
  }

  /* ---- search ---- */
  if (has(/(খুঁজ|খোঁজ|সার্চ|\bsearch\b|\bfind\b)/)) {
    const q = tokens.filter((t) => !SEARCH_STOP.has(t)).join(" ").trim();
    const path = q ? `/transactions?q=${encodeURIComponent(q)}&scope=all` : "/transactions";
    return { text: q ? `“${q}” দিয়ে সব লেনদেনে খুঁজছি।` : "লেনদেনের পেজ খুলছি — উপরে খোঁজার ঘর আছে।", draft: nav(path, q ? `খোঁজা: ${q}` : "লেনদেন") };
  }

  /* ---- month switch ---- */
  const month = monthFromText(lower, today);
  if (month && has(VIEW_VERB) && !has(QUERYISH) && amount.poisha == null) {
    const page = has(/রিপোর্ট|report/) ? ["/reports", "রিপোর্ট"] : has(/লেনদেন/) ? ["/transactions", "লেনদেন"] : has(/বাজেট/) ? ["/budget", "বাজেট"] : ["/", "হোম"];
    return { text: `${monthLabel(month)} মাসের ${page[1]} খুলছি।`,
      draft: act({ k: "month", monthKey: month, path: page[0] }, "মাস বদল", [["মাস", monthLabel(month)], ["পেজ", page[1]]], true) };
  }

  /* ---- manual forms ---- */
  if (has(/(ফর্ম|\bform\b|বিস্তারিত|ম্যানুয়াল|নিজে\s*লিখ)/) && has(/(খোল|খুল|\bopen\b|\bshow\b|লিখ|যোগ|দাও|এন্ট্রি|হিসাব|দেখ)/)) {
    let a: AgentAction; let label: string;
    if (has(/ট্রান্সফার|স্থানান্তর/)) { a = { k: "sheet", sheet: "transfer" }; label = "ট্রান্সফার ফর্ম"; }
    else if (has(/ওয়ালেট/)) { a = { k: "sheet", sheet: "wallet" }; label = "নতুন ওয়ালেট ফর্ম"; }
    else if (has(/ক্যাটাগরি/)) { a = { k: "sheet", sheet: "category" }; label = "নতুন ক্যাটাগরি ফর্ম"; }
    else if (has(/কেনার|তালিকা|শপিং/)) { a = { k: "sheet", sheet: "todo" }; label = "কেনার তালিকার ফর্ম"; }
    else if (has(/বাকি|ধার/)) { a = { k: "sheet", sheet: "entry", direction: has(/পাব|পাওনা|receiv/) ? "receivable" : "payable" }; label = "বাকির ফর্ম"; }
    else if (has(/আয়|income/)) { a = { k: "sheet", sheet: "entry", kind: "income" }; label = "আয়ের ফর্ম"; }
    else { a = { k: "sheet", sheet: "entry", kind: "expense" }; label = "নতুন হিসাবের ফর্ম"; }
    return { text: `${label} খুলছি।`, draft: act(a, label, [["ফর্ম", label]], true) };
  }

  /* ---- go to a page ---- */
  if (has(VIEW_VERB) && !has(QUERYISH) && !has(CREATE) && amount.poisha == null) {
    const page = PAGES.find(([re]) => re.test(lower));
    if (page) {
      let path = page[1];
      if (path === "/transactions") {
        const f = has(/আয়|income/) ? "income" : has(/খরচ|expense/) ? "expense" : has(/বাকি|\bdue\b/) ? "due" : "";
        const params = new URLSearchParams();
        if (f) params.set("filter", f);
        if (has(/(সব\s*সময়|সব\s*মাস|সবগুলো|all\s*time)/)) params.set("scope", "all");
        const qs = params.toString();
        if (qs) path += `?${qs}`;
      }
      return { text: `${page[2]} খুলছি।`, draft: nav(path, page[2]) };
    }
  }

  return null;
}

/* ------------------------------------------------------------------ */
/* Optional details on entries: due date and note                      */
/* ------------------------------------------------------------------ */

export interface Extras { text: string; dueDate: string | null; note: string | null; removed: string; priority: "high" | "low" | null }

/** Lifts “১৫ তারিখে দেব”, “৩ দিন পরে”, “নোট: …” out of the text so they don't pollute the title. */
export function pullExtras(text: string, today: string): Extras {
  let t = normalizeDigits(text);
  let note: string | null = null;
  let dueDate: string | null = null;
  const removed: string[] = [];
  let priority: "high" | "low" | null = null;
  if (/(কেনার\s*তালিকা|তালিকায়|লিস্টে|শপিং)/.test(t)) {
    if (/কম\s*জরুরি|গুরুত্ব\s*কম|পরে\s*কিনলেও\s*চলবে/.test(t)) { priority = "low"; t = t.replace(/কম\s*জরুরি|গুরুত্ব\s*কম|পরে\s*কিনলেও\s*চলবে/g, " "); }
    else if (/জরুরি|\burgent\b|খুব\s*দরকারি/i.test(t)) { priority = "high"; t = t.replace(/জরুরি(?:ভাবে)?|\burgent\b|খুব\s*দরকারি/gi, " "); }
  }
  const n = t.match(/(?:^|\s)(?:নোট|note)\s*[:：-]?\s*(.+)$/i);
  if (n && n.index != null) {
    note = n[1].trim().slice(0, 200) || null;
    if (note) removed.push(t.slice(n.index).trim());
    t = t.slice(0, n.index).trim();
  }
  if (/বাকি|ধার|baki|dhar|দেব|দিব|দেবো|শোধ|ফেরত|পাব/i.test(t)) {
    const inDays = t.match(/(\d{1,3})\s*দিন\s*(?:পরে|পর|মধ্যে|ভেতরে)/);
    const week = t.match(/(আগামী\s*সপ্তাহে?|এক\s*সপ্তাহ\s*(?:পরে|মধ্যে)?)/);
    const nextMonth = t.match(/আগামী\s*মাসে?/);
    const dayOf = t.match(/(\d{1,2})\s*তারিখ(?:ে|ের\s*মধ্যে)?/);
    if (inDays) { dueDate = addDays(today, Number(inDays[1])); removed.push(inDays[0]); t = t.replace(inDays[0], " "); }
    else if (week) { dueDate = addDays(today, 7); removed.push(week[0]); t = t.replace(week[0], " "); }
    else if (nextMonth) { dueDate = addDays(today, 30); removed.push(nextMonth[0]); t = t.replace(nextMonth[0], " "); }
    else if (dayOf) {
      const day = Number(dayOf[1]);
      const y = Number(today.slice(0, 4)); const m = Number(today.slice(5, 7));
      let cand = asDate(y, m, day);
      if (!isValidDate(cand) || cand < today) {
        const nk = shiftMonth(today.slice(0, 7), 1);
        cand = asDate(Number(nk.slice(0, 4)), Number(nk.slice(5, 7)), day);
      }
      if (isValidDate(cand)) { dueDate = cand; removed.push(dayOf[0]); t = t.replace(dayOf[0], " "); }
    }
  }
  return { text: t.replace(/\s{2,}/g, " ").trim() || text, dueDate, note, priority, removed: removed.join(" ") };
}

/** Attaches the lifted due date / note to drafted entries. */
export function attachExtras(reply: Reply, ex: Extras): Reply {
  // Suggestion chips re-run as new commands, so they must keep the lifted details.
  if (ex.removed && reply.suggest) reply.suggest = reply.suggest.map((x) => `${x} ${ex.removed}`);
  const list = reply.drafts ?? (reply.draft ? [reply.draft] : []);
  for (const dr of list) {
    if (dr.type === "todo-add" && ex.priority) {
      dr.priority = ex.priority;
      dr.lines.push(["অগ্রাধিকার", ex.priority === "high" ? "জরুরি" : "কম জরুরি"]);
      continue;
    }
    if (dr.type !== "add") continue;
    if (ex.dueDate && !dr.paid) { dr.dueDate = ex.dueDate; dr.lines.push(["শেষ তারিখ", formatDate(ex.dueDate)]); }
    if (ex.note) { dr.note = ex.note; dr.lines.push(["নোট", ex.note]); }
  }
  return reply;
}
