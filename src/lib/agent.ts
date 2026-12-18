/**
 * Agent layer — everything the app can do by hand, the assistant can do by
 * words. The classifier in assistant.ts understands entries (খরচ/আয়/বাকি…);
 * this module adds deterministic commands for the rest: navigation, month
 * switching, search/filters, forms, undo, cancelling payments/transfers,
 * shopping → expense, file exports/imports, theme, reset, install and live queries.
 *
 * Rules: money/dates are parsed exactly (never guessed); destructive work is
 * always a draft that needs a confirm tap; harmless work is `auto`.
 */
import { tb, tr } from "./i18n";
import { addDays, currentMonthKey, daysBetween, formatDate, isValidDate, monthKeyOf, monthLabel, shiftMonth } from "./dates";
import { budgetState, categorySpend, dueItems, itemInsights, largestRemainder, monthSummary, openDueTotals, totalBalance, type Derived } from "./accounting";
import { uid } from "./defaults";
import { formatMoney, formatNumber, formatQuantity, normalizeDigits } from "./money";
import {
  extractAmount, extractDate, findTx, matchTx, mentionedWallets, pickCategory, pickWallet, scoreName, tokenize,
  type AgentAction, type AssistantContext, type Draft, type DraftLine, type Reply,
} from "./assistant";
import type { Ledger } from "./types";

const act = (action: AgentAction, summary: string, lines: DraftLine[], auto = false): Draft =>
  ({ type: "action", id: uid(), action, summary, lines, auto });

const nav = (path: string, label: string): Draft =>
  ({ type: "navigate", id: uid(), path, summary: tr("পেজে যাওয়া"), lines: [[tr("পেজ"), label]], auto: true });

export const PAGES: [RegExp, string, string][] = [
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
export function monthFromText(lower: string, today: string): string | null {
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

export const CAPABILITIES =
  "অ্যাপে হাতে যা যা করা যায়, আমাকে লিখে বা বলে সবই করানো যায়:\n" +
  "• হিসাব — খরচ/আয়/বাকি লেখা (আংশিক পরিশোধ, মাপ, তারিখ, নোটসহ), বদলানো, মোছা, মোছা ফেরানো\n" +
  "• বাকি — শোধ, শোধ বাতিল, শেষ তারিখ বদল, ইতিহাস, ক্যালেন্ডার রিমাইন্ডার\n" +
  "• ওয়ালেট — নতুন, নাম বদল, ব্যালান্স মেলানো, আর্কাইভ/ফেরানো, ট্রান্সফার ও বাতিল\n" +
  "• ক্যাটাগরি, কেনার তালিকা (যোগ, কেনা, বাদ, খরচে তোলা), বাজেট (বসানো, তোলা, গত মাস থেকে কপি)\n" +
  "• খোঁজা ও ফিল্টার, মাস বদল, যেকোনো পেজ বা ফর্ম খোলা\n" +
  "• প্রশ্ন — ব্যালান্স, আজ/সপ্তাহ/মাসের খরচ, কোন খাতে বেশি, কত বাঁচল, বাকি, বাজেট, তালিকা\n" +
  "• ব্যাকআপ/CSV নামানো, ব্যাকআপ থেকে ফেরানো, থিম, সংখ্যার ধরন, ইনস্টল, সব মুছে ফেলা\n\n" +
  "আমি ছোট একটা অফলাইন মডেল — কী পারি না জানতে লিখুন: “তোমার সীমাবদ্ধতা কী”।";

export const LIMITS =
  "আমি মুনশি — এই খাতার লেখক। বড় কোনো ভাষা-মডেল নই: ফোনের ভেতরেই চলা ছোট্ট একটা মডেল আর কিছু নিয়ম দিয়ে আপনার কথা বুঝি।\n\n" +
  "যা পারি: অ্যাপে হাতে যা করা যায় তার সবই — হিসাব লেখা, বাকি, ওয়ালেট, বাজেট, তালিকা, রিপোর্ট, ব্যাকআপ।\n" +
  "যা পারি না: ইন্টারনেট ঘাঁটা, লাইভ দাম বা খবর, সাধারণ জ্ঞানের প্রশ্ন, লম্বা আলাপ মনে রাখা (শুধু শেষ কথাটুকুর সূত্র ধরতে পারি)। প্যাঁচানো বাক্যে ভুল বুঝতেও পারি।\n\n" +
  "তাই খাতা বদলায় এমন প্রতিটি কাজ আগে খসড়া করে দেখাই — আপনি নিশ্চিত না করলে কিছুই ওঠে না। আর আপনার কোনো কথা এই ডিভাইসের বাইরে যায় না।";

export const NO_SYNC =
  "হিসাবে কোনো সিঙ্ক, সার্ভার বা অ্যাকাউন্ট নেই — খাতা শুধু এই ডিভাইসেই থাকে, কোথাও যায় না।\n" +
  "অন্য ফোনে নিতে বা নিরাপদে রাখতে একটাই পথ: ব্যাকআপ ফাইল। এখান থেকে ফাইলটা নামিয়ে নিন, তারপর অন্য ডিভাইসের সেটিংস → ব্যাকআপ থেকে রিস্টোর করুন।";

export const PAGE_HELP: Record<string, { text: string; suggest: string[] }> = {
  "/": { text: "এটা হোম — হাতে কত টাকা, এ মাসের জমা-খরচ, খোলা বাকি, বাজেট আর সাম্প্রতিক লেখা এক পাতায়। নিচের ＋ দিয়ে নতুন হিসাব লিখুন, বা আমাকে বলুন।", suggest: ["আজ বাজারে ৫০০ টাকা খরচ", "এই মাসে কত খরচ হলো", "কোন খাতে সবচেয়ে বেশি খরচ"] },
  "/transactions": { text: "এখানে সব লেনদেন তারিখ ধরে সাজানো। উপরে খোঁজা যায়, খরচ/আয়/বাকি ছেঁকে দেখা যায়; কোনো সারি ছুঁলে বদলানো, শোধ বা মোছার পথ খোলে।", suggest: ["চাল খুঁজে দাও", "শেষ হিসাবটা মুছে দাও", "গত মাসের লেনদেন দেখাও"] },
  "/dues": { text: "এটা বাকির খাতা — কাকে দেবেন, কার কাছে পাবেন, কোনটার তারিখ পেরিয়েছে। প্রতিটি কার্ড থেকে আংশিক বা পুরো শোধ লেখা যায়।", suggest: ["কার কাছে কত বাকি আছে", "কোন বাকির তারিখ পেরিয়ে গেছে", "মুদি দোকানে ৮০০ টাকা বাকি ১৫ তারিখে দেব"] },
  "/wallets": { text: "এখানে টাকা কোথায় কত আছে — নগদ, বিকাশ, ব্যাংক। এক ওয়ালেট থেকে আরেকটায় সরালে সেটা স্থানান্তর; আয় বা খরচ নয়।", suggest: ["ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও", "নগদের ব্যালান্স ৩২০০ টাকা ঠিক করো", "নতুন ওয়ালেট বানাও রকেট নামে"] },
  "/shopping": { text: "এটা কেনার তালিকা (বাজারের ফর্দ)। কেনা হলে টিক দিন; “খরচে লিখুন” চাপলে সেটাই খরচের খাতায় ওঠে।", suggest: ["কেনার তালিকায় ২ কেজি চাল", "কেনার তালিকায় কী কী আছে", "সাবান খরচে তোলো ১২০ টাকা"] },
  "/budget": { text: "এখানে মাসের মোট খরচের সীমা আর খাত ধরে সীমা বসানো যায়। ৮০% ও ১০০%-এ জানানো হয়, খরচ আটকানো হয় না।", suggest: ["এই মাসের বাজেট ৩০০০০ টাকা", "গত মাসের বাজেট কপি করো", "বাজেটের অবস্থা কী"] },
  "/reports": { text: "রিপোর্টে মাসের আয়-খরচ, খাত অনুযায়ী ভাগ, শেষ ৭ দিনের খরচ আর বাকির অবস্থা। খাত ছুঁলে কোন জিনিসে কত গেছে দেখা যায়।", suggest: ["কোন খাতে সবচেয়ে বেশি খরচ", "গত মাসের রিপোর্ট দেখাও", "এই মাসে কত বাঁচল"] },
  "/categories": { text: "ক্যাটাগরি মানে আয়-খরচের খাত। এখানে নতুন খাত, নাম-রং-আইকন বদল আর আর্কাইভ করা যায়; পুরোনো হিসাব অক্ষত থাকে।", suggest: ["নতুন ক্যাটাগরি বানাও পড়াশোনা নামে", "বিনোদন ক্যাটাগরি আর্কাইভ করো"] },
  "/settings": { text: "সেটিংসে থিম, সংখ্যার ধরন, ব্যাকআপ ফাইল নামানো ও ফেরানো, নিরাপত্তা কপি আর সব মুছে নতুন শুরু। খাতা শুধু এই ডিভাইসে থাকে — তাই ব্যাকআপ এখান থেকেই।", suggest: ["ব্যাকআপ ডাউনলোড করো", "শেষ ব্যাকআপ কবে নিয়েছি", "ডার্ক মোড চালু করো"] },
};

/** What can be done on the screen the user is looking at. */
export function pageHelp(page?: string): { text: string; suggest: string[] } {
  const key = Object.keys(PAGE_HELP).filter((k) => k !== "/" && (page ?? "/").startsWith(k))[0] ?? "/";
  return PAGE_HELP[key];
}

const clip = (s: string) => s.replace(/^[\s"'“”‘’]+|[\s"'“”‘’।.!?]+$/gu, "").trim();
const LISTY = /(তালিকা|লিস্ট|ফর্দ|\blist\b|শপিং)/;

/** “৩ দিন পরে”, “আগামী সপ্তাহে”, “আগামীকাল”, “১৫ তারিখ” read as a coming due date. */
export function duePhrase(t: string, today: string): { date: string; raw: string } | null {
  const inDays = t.match(/(\d{1,3})\s*দিন\s*(?:পরে|পর|মধ্যে|ভেতরে)/);
  if (inDays) return { date: addDays(today, Number(inDays[1])), raw: inDays[0] };
  const week = t.match(/(আগামী\s*সপ্তাহে?|এক\s*সপ্তাহ\s*(?:পরে|মধ্যে)?)/);
  if (week) return { date: addDays(today, 7), raw: week[0] };
  const nextMonth = t.match(/আগামী\s*মাসে?/);
  if (nextMonth) return { date: addDays(today, 30), raw: nextMonth[0] };
  const dayOf = t.match(/(\d{1,2})\s*তারিখ(?:ে|ের\s*মধ্যে)?/);
  if (dayOf) {
    const day = Number(dayOf[1]);
    const y = Number(today.slice(0, 4)); const m = Number(today.slice(5, 7));
    let cand = asDate(y, m, day);
    if (!isValidDate(cand) || cand < today) {
      const nk = shiftMonth(today.slice(0, 7), 1);
      cand = asDate(Number(nk.slice(0, 4)), Number(nk.slice(5, 7)), day);
    }
    if (isValidDate(cand)) return { date: cand, raw: dayOf[0] };
  }
  return null;
}

/** Returns a reply when the text is an agent command; null lets the classifier handle it. */
export function parseAgent(text: string, ledger: Ledger, d: Derived, today: string, ctx?: AssistantContext): Reply | null {
  const lower = text.toLowerCase();
  const tokens = tokenize(text);
  const amount = extractAmount(text);
  const wallets = ledger.wallets.filter((w) => !w.archived);
  const cats = ledger.categories.filter((c) => !c.archived);
  const has = (re: RegExp) => re.test(lower);

  const allWallets = ledger.wallets;
  const noMoney = amount.poisha == null && !amount.multiple;
  const viewMonth = monthFromText(lower, today) ?? monthKeyOf(today);
  const liveTodos = ledger.todos.filter((t) => !t.deletedAt);

  /* ---- what the assistant is, and is not ---- */
  if (noMoney && has(/(তুমি|আপনি|তুই)\s*(আসলে\s*)?(কে(?![\p{L}\p{M}])|কি\s*মানুষ|কি\s*রোবট|কি\s*এআই|কি\s*ai|কী\s*ধরনের|কোন\s*মডেল)|তোমার\s*নাম|তোমাকে\s*কে\s*বানি|chatgpt|চ্যাটজিপিটি|\bgpt\b|gemini|এআই|\bai\b|কৃত্রিম\s*বুদ্ধি|সীমাবদ্ধতা|তোমার\s*সীমা|(কী|কি)\s*(কী\s*|কি\s*)?(পারো|পার|পারেন)\s*না|ভুল\s*কর(ো|তে\s*পার)/u)) {
    return { text: tr(LIMITS), suggest: ["তুমি কী কী করতে পারো", "আমার তথ্য নিরাপদ তো"] };
  }

  /* ---- help for the screen in front of the user ---- */
  if (noMoney && has(/এই\s*(পেজ|পাতা|স্ক্রিন|জায়গা)|এখানে\s*(কী|কি)/) && has(/(কী|কি|কীভাবে|কিভাবে|সাহায্য|বুঝ)/)) {
    const h = pageHelp(ctx?.page);
    return { text: tr(h.text), suggest: h.suggest };
  }

  /* ---- cloud sync does not exist: say so plainly, point to the backup file ---- */
  if (noMoney && has(/সিঙ্ক|\bsync\b|ক্লাউড|\bcloud\b|সার্ভার|অন্য\s*(ফোন|ডিভাইস|মোবাইল)|নতুন\s*(ফোন|ডিভাইস|মোবাইল)/)) {
    return { text: tr(NO_SYNC), suggest: ["ব্যাকআপ ডাউনলোড করো", "ব্যাকআপ থেকে রিস্টোর করব"] };
  }

  /* ---- start a fresh conversation ---- */
  if (noMoney && has(/(চ্যাট|কথোপকথন|আলাপ|কথাবার্তা|মেসেজ)/) && has(/(মুছ|পরিষ্কার|নতুন|\bclear\b|রিসেট|খালি)/)) {
    return { text: tr("আলাপের পাতা পরিষ্কার করছি — এতে খাতার কোনো হিসাব বদলায় না।"), draft: act({ k: "clear-chat" }, tr("নতুন আলাপ"), [[tr("কাজ"), tr("আগের কথাবার্তা মুছে নতুন শুরু")]], true) };
  }

  /* ---- what can you do ---- */
  if (has(/(কী|কি)\s*(কী|কি)?\s*(কাজ\s*)?(করতে\s*)?পার|ক্ষমতা|সাহায্য\s*কর|what can you do|\bhelp\b|কিভাবে ব্যবহার|কীভাবে ব্যবহার/)
    && !has(/টাকা|খরচ করলাম/)) {
    return {
      text: tr(CAPABILITIES),
      suggest: ["আজ বাজারে ৫০০ টাকা খরচ", "গত মাসের রিপোর্ট দেখাও", "ব্যাকআপ ডাউনলোড করো", "ডার্ক মোড চালু করো"],
    };
  }

  /* ---- reset everything ---- */
  if (has(/রিসেট|\breset\b|(সব|পুরো|সমস্ত)\s*(ডেটা|ডাটা|হিসাব|তথ্য|খাতা)\s*(মুছ|ডিলিট|পরিষ্কার|খালি)|খাতা\s*খালি\s*কর/)) {
    return {
      text: tr("সব ডেটা মোছা বিপজ্জনক। নিশ্চিত করলে আরেকটি ধাপে শব্দ লিখে নিশ্চিত করতে হবে; মোছার আগে একটি নিরাপত্তা কপি রাখা হবে।"),
      draft: act({ k: "reset" }, tr("সব ডেটা মোছা"), [[tr("কী হবে"), tr("খাতা সম্পূর্ণ খালি হবে")], [tr("নিরাপত্তা কপি"), tr("স্বয়ংক্রিয়ভাবে রাখা হবে")]]),
    };
  }

  /* ---- theme & digits (reversible → auto) ---- */
  if (!has(QUERYISH) && has(/(ডার্ক|\bdark\b|রাতের\s*মোড|রাত\s*মোড|অন্ধকার)/)) {
    const off = has(/বন্ধ|\boff\b|লাইট|\blight\b/);
    return { text: off ? tr("হালকা থিম করে দিচ্ছি।") : tr("গাঢ় (ডার্ক) থিম করে দিচ্ছি।"),
      draft: { type: "settings", id: uid(), auto: true, patch: { theme: off ? "light" : "dark" }, summary: tr("থিম"), lines: [[tr("থিম"), off ? tr("হালকা") : tr("গাঢ়")]] } };
  }
  if (!has(QUERYISH) && has(/(লাইট|\blight\b)\s*(মোড|থিম|mode|theme)|দিনের\s*(মোড|থিম)|আলোর\s*মোড/)) {
    return { text: tr("হালকা থিম করে দিচ্ছি।"),
      draft: { type: "settings", id: uid(), auto: true, patch: { theme: "light" }, summary: tr("থিম"), lines: [[tr("থিম"), tr("হালকা")]] } };
  }
  if (has(/(সময়|আবহাওয়া|লাইভ|\btime\b|\blive\b)\s*(অনুযায়ী|মতো|ভিত্তিক)?\s*(থিম|মোড|theme)/)) {
    return { text: tb("সময় ও আবহাওয়া অনুযায়ী থিম করে দিচ্ছি।", "Setting the theme to follow the hour and the weather."),
      draft: { type: "settings", id: uid(), auto: true, patch: { theme: "time" }, summary: tr("থিম"), lines: [[tr("থিম"), tb("সময় অনুযায়ী", "Follows the time")]] } };
  }
  if (has(/(ফোনের\s*মতো|সিস্টেম|অটো|\bauto\b)\s*(থিম|মোড|theme)/)) {
    return { text: tr("ফোনের সেটিং অনুযায়ী থিম করে দিচ্ছি।"),
      draft: { type: "settings", id: uid(), auto: true, patch: { theme: "system" }, summary: tr("থিম"), lines: [[tr("থিম"), tr("ফোনের মতো")]] } };
  }
  if (has(/(ইংরেজি|ইংলিশ|english)\s*(সংখ্যা|ডিজিট|digit|নম্বর)|(সংখ্যা|ডিজিট|নম্বর)\s*(ইংরেজি|ইংলিশ|english)/)) {
    return { text: tr("সংখ্যা ইংরেজিতে (123) দেখাচ্ছি।"),
      draft: { type: "settings", id: uid(), auto: true, patch: { digits: "en" }, summary: tr("সংখ্যার ধরন"), lines: [[tr("সংখ্যা"), "English (123)"]] } };
  }
  if (has(/বাংলা\s*(সংখ্যা|ডিজিট|digit|নম্বর)|(সংখ্যা|ডিজিট|নম্বর)\s*বাংলা/)) {
    return { text: tr("সংখ্যা বাংলায় (১২৩) দেখাচ্ছি।"),
      draft: { type: "settings", id: uid(), auto: true, patch: { digits: "bn" }, summary: tr("সংখ্যার ধরন"), lines: [[tr("সংখ্যা"), tr("বাংলা (১২৩)")]] } };
  }

  /* ---- interface language (reversible → auto) ---- */
  if (!has(/সংখ্যা|ডিজিট|নম্বর|digit/) && has(/ভাষা|language|\bapp\b|অ্যাপ/) && has(/ইংরেজি|ইংলিশ|english|বাংলা|bangla|bengali/)) {
    const en = has(/ইংরেজি|ইংলিশ|english/);
    return { text: en ? "Switching the app to English." : "অ্যাপ বাংলায় করে দিচ্ছি।",
      draft: { type: "settings", id: uid(), auto: true, patch: en ? { lang: "en", digits: "en" } : { lang: "bn", digits: "bn" }, summary: en ? "Language" : "ভাষা", lines: [[en ? "Language" : "ভাষা", en ? "English" : "বাংলা"]] } };
  }

  /* ---- files in: restore a backup / add a CSV (the user must pick the file) ---- */
  if (has(/ব্যাকআপ|backup|ফাইল|\bcsv\b|সিএসভি|\bjson\b/) && has(/(রিস্টোর|\brestore\b|ইমপোর্ট|\bimport\b|আমদানি|ফিরিয়ে\s*আন|থেকে\s*আন|ঢোকা|ঢুকা|আপলোড|\bupload\b)/)) {
    return {
      text: tr("সেটিংসের ব্যাকআপ অংশ খুলছি। ফাইলটা আপনাকেই বেছে দিতে হবে — ব্রাউজার আমাকে নিজে থেকে আপনার ফাইল খুলতে দেয় না। বাছার পর আগে প্রিভিউ দেখাবে, তারপর আপনার সম্মতিতে খাতায় উঠবে।"),
      draft: nav("/settings?do=import", tr("ব্যাকআপ থেকে ফেরানো")),
    };
  }
  if (has(/নিরাপত্তা\s*কপি|দৈনিক\s*কপি|স্বয়ংক্রিয়\s*কপি|safety\s*copy/)) {
    return { text: tr("সেটিংসের নিরাপত্তা কপির তালিকা খুলছি — ওখান থেকে আগের দিনের খাতা ফিরিয়ে আনা বা নামিয়ে রাখা যায়।"), draft: nav("/settings?do=safety", tr("নিরাপত্তা কপি")) };
  }

  /* ---- when was the last backup ---- */
  if (has(/ব্যাকআপ|backup/) && has(/(কবে|কখন|শেষ|সর্বশেষ|কত\s*দিন|নিয়েছি|নেওয়া\s*(আছে|হয়েছে))/) && !has(/(ডাউনলোড|নামাও|নামিয়ে\s*দাও|করো|করুন|সেভ)/)) {
    const at = ctx?.lastBackupAt ?? 0;
    const days = at ? Math.floor((Date.now() - at) / 86400000) : -1;
    return {
      answer: true,
      text: at
        ? tr("এই ডিভাইস থেকে শেষ ব্যাকআপ ফাইল নেওয়া হয়েছে {0}। এরপর যা লিখেছেন তা শুধু এই ডিভাইসেই আছে।", days <= 0 ? tr("আজ") : tr("{0} দিন আগে", formatNumber(days)))
        : tr("এই ডিভাইস থেকে এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি। খাতা শুধু এখানেই আছে — ফোন হারালে বা ব্রাউজারের ডেটা মুছে গেলে ফেরানোর একমাত্র উপায় ব্যাকআপ ফাইল।"),
      suggest: ["ব্যাকআপ ডাউনলোড করো"],
    };
  }

  /* ---- install / export ---- */
  if (has(/(ইনস্টল|\binstall\b)/) && has(/অ্যাপ|\bapp\b|হোম\s*স্ক্রিন|ফোনে|করো|করুন/)) {
    return { text: tr("ইনস্টল প্রম্পট খুলছি।"), draft: act({ k: "install" }, tr("অ্যাপ ইনস্টল"), [[tr("কাজ"), tr("হোম স্ক্রিনে যোগ")]], true) };
  }
  if (has(/csv|সিএসভি|এক্সেল|excel|স্প্রেডশিট/)) {
    const all = has(/(সব|সম্পূর্ণ|পুরো|\ball\b)/);
    return { text: all ? tr("সব লেনদেনের CSV নামাচ্ছি।") : tr("নির্বাচিত মাসের লেনদেনের CSV নামাচ্ছি।"),
      draft: act({ k: "export", what: all ? "csv-all" : "csv-month" }, tr("CSV এক্সপোর্ট"), [[tr("পরিধি"), all ? tr("সব সময়") : tr("নির্বাচিত মাস")]], true) };
  }
  if (has(/ব্যাকআপ|backup|এক্সপোর্ট|export/) && has(/(ডাউনলোড|নামাও|নাও|নিন|করো|করুন|দাও|সেভ|পাঠাও)/)) {
    return { text: tr("পূর্ণ ব্যাকআপ ফাইল (JSON) নামাচ্ছি। ফাইলটা ফোনের বাইরে কোথাও (ড্রাইভ, ইমেইল, পেনড্রাইভ) রেখে দিন — এটাই খাতার একমাত্র বাড়তি কপি।"), draft: act({ k: "export", what: "backup" }, tr("পূর্ণ ব্যাকআপ"), [[tr("ফাইল"), "hishab-backup.json"]], true) };
  }

  /* ---- calendar reminder for a due ---- */
  if (has(/রিমাইন্ডার|reminder|ক্যালেন্ডার|calendar/)) {
    const open = dueItems(d).filter((i) => i.remaining > 0 && i.tx.dueDate);
    const named = findTx(tokens, d, null);
    let cands = open.filter((i) => named.some((t) => t.id === i.tx.id));
    if (!cands.length && open.length === 1) cands = open;
    if (cands.length === 1) {
      const t = cands[0].tx;
      return { text: tr("ক্যালেন্ডার ফাইল (.ics) বানাচ্ছি — খুললেই রিমাইন্ডার যোগ হবে।"),
        draft: act({ k: "reminder", txId: t.id }, tr("ক্যালেন্ডার রিমাইন্ডার"), [[tr("বাকি"), t.party || t.title], [tr("শেষ তারিখ"), formatDate(t.dueDate!)]], true) };
    }
    return {
      text: open.length ? tr("কোন বাকির রিমাইন্ডার চান? নাম লিখে বলুন।") : tr("শেষ তারিখসহ কোনো খোলা বাকি নেই, তাই রিমাইন্ডার বানানোর কিছু নেই।"),
      suggest: open.slice(0, 4).map((i) => `${i.tx.party || i.tx.title}-এর রিমাইন্ডার দাও`),
    };
  }

  /* ---- bring an archived wallet / category back ---- */
  if (has(/(ওয়ালেট|ক্যাটাগরি|খাত)/) && has(/(ফিরিয়ে\s*আন|আবার\s*চালু|সক্রিয়\s*কর|আনআর্কাইভ|\bunarchive\b)/)) {
    const w = mentionedWallets(text, allWallets.filter((x) => x.archived));
    if (has(/ওয়ালেট/) && w.length === 1) {
      return { text: tr("ওয়ালেট ফিরিয়ে আনার খসড়া করেছি।"),
        draft: { type: "wallet-archive", id: uid(), walletId: w[0].id, archived: false, summary: tr("ওয়ালেট ফিরিয়ে আনা"), lines: [[tr("ওয়ালেট"), w[0].name], [tr("অবস্থা"), tr("আর্কাইভ → সক্রিয়")]] } };
    }
    const c = ledger.categories.filter((x) => x.archived && scoreName(tokens, x.name) > 0);
    if (c.length === 1) {
      return { text: tr("ক্যাটাগরি ফিরিয়ে আনার খসড়া করেছি।"),
        draft: { type: "category-archive", id: uid(), categoryId: c[0].id, archived: false, summary: tr("ক্যাটাগরি ফিরিয়ে আনা"), lines: [[tr("ক্যাটাগরি"), c[0].name], [tr("অবস্থা"), tr("আর্কাইভ → সক্রিয়")]] } };
    }
    return { text: tr("আর্কাইভে এই নামে কিছু পাইনি। ওয়ালেট বা ক্যাটাগরির পেজের নিচে “আর্কাইভ করা” তালিকায় দেখে নামটা লিখুন।") };
  }

  /* ---- rename a wallet, a category or an entry ---- */
  const rename = has(CREATE) || !has(/(বদল|পাল্ট|পরিবর্তন|\brename\b)/) ? null
    : text.match(/^(.*?)\s*(?:এর|ের|র)?\s*(?:নাম|শিরোনাম)(?!ে)\s*(?:টা\s*)?(?:বদলে|বদলিয়ে|পাল্টে|পরিবর্তন\s*করে)?\s+(.+?)\s*(?:করে\s*দাও|করে\s*দিন|করো|করুন|কর|রাখো|রাখুন|দাও|দিন)\s*[।.!]?$/u);
  if (rename) {
    const subject = rename[1];
    const next = clip(rename[2]).slice(0, 60);
    const st = tokenize(subject);
    const w = mentionedWallets(subject, allWallets);
    const catHit = ledger.categories.map((c) => ({ c, s: scoreName(st, c.name) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    const txs = findTx(st, d, null, ctx);
    const wantsWallet = /ওয়ালেট|wallet/i.test(subject);
    const wantsCat = /ক্যাটাগরি|খাত(?!া)|category/i.test(subject);
    if (next && (wantsWallet || (!wantsCat && !txs.length)) && w.length === 1) {
      return { text: tr("ওয়ালেটের নাম বদলের খসড়া করেছি। ব্যালান্স ও পুরোনো হিসাব একই থাকবে।"),
        draft: { type: "wallet-save", id: uid(), walletId: w[0].id, name: next, walletType: w[0].type, openingPoisha: w[0].openingPoisha, color: w[0].color,
          summary: tr("ওয়ালেটের নাম বদল"), lines: [[tr("নাম"), `${w[0].name} → ${next}`]] } };
    }
    if (next && (wantsCat || !txs.length) && catHit.length && (catHit.length === 1 || catHit[0].s > catHit[1].s)) {
      const c = catHit[0].c;
      return { text: tr("ক্যাটাগরির নাম বদলের খসড়া করেছি। পুরোনো হিসাব এই খাতেই থাকবে।"),
        draft: { type: "category-save", id: uid(), categoryId: c.id, name: next, kind: c.kind, color: c.color, icon: c.icon,
          summary: tr("ক্যাটাগরির নাম বদল"), lines: [[tr("নাম"), `${c.name} → ${next}`]] } };
    }
    if (next && !wantsWallet && !wantsCat && txs.length === 1) {
      return { text: tr("হিসাবের নাম বদলের খসড়া করেছি।"),
        draft: { type: "edit", id: uid(), txId: txs[0].id, patch: { title: next }, summary: tr("হিসাব এডিট"), lines: [[tr("হিসাব"), txs[0].title], [tr("নাম"), `${txs[0].title} → ${next}`]] } };
    }
    return { text: txs.length > 1 ? tr("একাধিক হিসাব মিলেছে — কোনটার নাম বদলাব? পরিমাণসহ লিখুন।") : tr("কোনটার নাম বদলাব বুঝিনি। যেমন: “বিকাশ ওয়ালেটের নাম বদলে বিকাশ পার্সোনাল করো”।") };
  }

  /* ---- change (or clear) the last date of a due ---- */
  if (has(/শেষ\s*তারিখ|সময়সীমা|ডেডলাইন|deadline|due\s*date|মেয়াদ/) && has(/(কর|বদল|পিছ|এগ|সেট|দাও|রাখ|বাড়া|তুলে|সরিয়ে|মুছ)/) && !has(QUERYISH)) {
    const open = dueItems(d).filter((i) => i.remaining > 0);
    const named = open.filter((i) => matchTx(tokens, i.tx));
    const cands = named.length ? named : open.length === 1 ? open : [];
    const clear = has(/(তুলে|সরিয়ে|মুছ|বাদ)/);
    const due = clear ? null : duePhrase(normalizeDigits(text), today);
    if (cands.length === 1 && (clear || due)) {
      const t = cands[0].tx;
      return { text: tr("শেষ তারিখ বদলের খসড়া করেছি।"),
        draft: { type: "edit", id: uid(), txId: t.id, patch: { dueDate: due?.date ?? null }, summary: tr("শেষ তারিখ"),
          lines: [[tr("বাকি"), t.party || t.title], [tr("শেষ তারিখ"), `${t.dueDate ? formatDate(t.dueDate) : tr("নেই")} → ${due ? formatDate(due.date) : tr("নেই")}`]] } };
    }
    return {
      text: !open.length ? tr("এখন কোনো বাকি খোলা নেই।") : cands.length !== 1 ? tr("কোন বাকির শেষ তারিখ বদলাব? দোকান বা ব্যক্তির নাম লিখুন।") : tr("নতুন শেষ তারিখটা কবে? যেমন: “১৫ তারিখ” বা “৭ দিন পরে”।"),
      suggest: open.slice(0, 3).map((i) => `${i.tx.party || i.tx.title}-এর শেষ তারিখ ১৫ তারিখ করো`),
    };
  }

  /* ---- put a note on an existing entry ---- */
  const noteM = text.match(/^(.*?)(?:নোট|note)\s*(?:লেখো|লিখো|লিখুন|দাও|যোগ\s*করো|রাখো)?\s*[:：-]?\s*(.+)$/iu);
  if (noteM && /(হিসাব|লেনদেন|ওটা|ওইটা|সেটা|শেষ|এন্ট্রি)/.test(noteM[1])) {
    const head = extractAmount(noteM[1]);
    const txs = head.poisha == null && !head.multiple ? findTx(tokenize(noteM[1]), d, null, ctx) : [];
    const note = clip(noteM[2]).slice(0, 300);
    if (txs.length === 1 && note) {
      return { text: tr("নোট যোগের খসড়া করেছি।"),
        draft: { type: "edit", id: uid(), txId: txs[0].id, patch: { note }, summary: tr("হিসাবে নোট"), lines: [[tr("হিসাব"), txs[0].title], [tr("নোট"), note]] } };
    }
  }

  /* ---- payment history of a due ---- */
  if (noMoney && has(/ইতিহাস|\bhistory\b|কিস্তি/) && !has(CREATE)) {
    const txs = findTx(tokens, d, null, ctx).filter((t) => t.dueDirection || (d.paymentsByTx.get(t.id)?.length ?? 0) > 0);
    if (txs.length === 1) {
      return { text: tr("“{0}”-এর পরিশোধের ইতিহাস খুলছি।", txs[0].party || txs[0].title),
        draft: act({ k: "sheet", sheet: "history", id: txs[0].id }, tr("পরিশোধের ইতিহাস"), [[tr("বাকি"), txs[0].party || txs[0].title]], true) };
    }
    if (txs.length > 1) return { text: tr("একাধিক হিসাব মিলেছে — কোনটার ইতিহাস দেখবেন?"), suggest: txs.slice(0, 4).map((t) => `${t.party || t.title} ${t.amount / 100} টাকার ইতিহাস দেখাও`) };
  }

  /* ---- undo a delete ---- */
  if ((has(/\bundo\b|আনডু|রিস্টোর|\brestore\b/) || (has(/(ফিরিয়ে\s*আন|ফিরিয়ে\s*দাও|ফেরাও|পূর্বাবস্থা)/) && has(/(মুছ|ডিলিট|\bdelete\b|মোছা)/)))
    && !has(/পরিশোধ|পেমেন্ট|ট্রান্সফার|স্থানান্তর/)) {
    const deleted = ledger.transactions.filter((t) => t.deletedAt).sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
    const named = deleted.filter((t) => scoreName(tokens, t.title) > 0 || (t.party ? scoreName(tokens, t.party) > 0 : false));
    const pick = named[0] ?? deleted[0];
    if (!pick) return { text: tr("ফিরিয়ে আনার মতো মোছা লেনদেন এখন নেই।") };
    return {
      text: tr("মোছা লেনদেনটি ফিরিয়ে আনার খসড়া করেছি।"),
      draft: act({ k: "restore-tx", txId: pick.id }, tr("মোছা ফিরিয়ে আনা"), [[tr("শিরোনাম"), pick.title], [tr("পরিমাণ"), formatMoney(pick.amount)], [tr("তারিখ"), formatDate(pick.date)]]),
    };
  }

  /* ---- cancel a payment ---- */
  if (has(/(পরিশোধ|পেমেন্ট|শোধ)/) && has(/(বাতিল|মুছ|ডিলিট|\bcancel\b|ফেরত\s*নি|তুলে\s*নাও|উঠিয়ে|ভুল)/) && !has(/ফেরত\s*(দিলাম|দিয়েছি)/)) {
    const txs = findTx(tokens, d, null, ctx);
    let pays = txs.flatMap((t) => d.paymentsByTx.get(t.id) ?? []);
    if (!txs.length && has(/শেষ|সর্বশেষ|\blast\b/)) pays = [...d.paymentsByTx.values()].flat();
    if (amount.poisha != null) pays = pays.filter((p) => p.amount === amount.poisha);
    pays.sort((a, b) => b.createdAt - a.createdAt);
    if (!pays.length) return { text: tr("কোন পরিশোধ বাতিল করব বুঝিনি। বাকির নাম বা পরিশোধের পরিমাণ লিখুন।"), suggest: ["শেষ পরিশোধটা বাতিল করো"] };
    const p = pays[0];
    const tx = d.txById.get(p.txId);
    return {
      text: pays.length > 1 ? tr("{0}টি পরিশোধ মিলেছে — সবচেয়ে সাম্প্রতিকটির খসড়া করেছি।", formatNumber(pays.length)) : tr("পরিশোধ বাতিলের খসড়া করেছি।"),
      draft: act({ k: "delete-payment", paymentId: p.id }, tr("পরিশোধ বাতিল"),
        [[tr("বাকি"), tx?.party || tx?.title || "—"], [tr("পরিশোধ"), formatMoney(p.amount)], [tr("তারিখ"), formatDate(p.date)]]),
    };
  }

  /* ---- cancel a transfer ---- */
  if (has(/(ট্রান্সফার|স্থানান্তর|\btransfer\b)/) && has(/(মুছ|বাতিল|ডিলিট|\bdelete\b|\bcancel\b|ফিরিয়ে নাও)/)) {
    let list = ledger.transfers.filter((t) => !t.deletedAt);
    if (amount.poisha != null) list = list.filter((t) => t.amount === amount.poisha);
    const named = mentionedWallets(text, ledger.wallets);
    if (named.length) list = list.filter((t) => named.some((w) => w.id === t.fromWalletId || w.id === t.toWalletId));
    list.sort((a, b) => b.createdAt - a.createdAt);
    if (!list.length) return { text: tr("মেলে এমন কোনো ট্রান্সফার পাইনি।") };
    const t = list[0];
    const name = (id: string) => ledger.wallets.find((w) => w.id === id)?.name ?? "—";
    return {
      text: tr("ট্রান্সফার বাতিলের খসড়া করেছি।"),
      draft: act({ k: "delete-transfer", transferId: t.id }, tr("ট্রান্সফার বাতিল"),
        [[tr("থেকে"), name(t.fromWalletId)], [tr("যাচ্ছে"), name(t.toWalletId)], [tr("পরিমাণ"), formatMoney(t.amount)], [tr("তারিখ"), formatDate(t.date)]]),
    };
  }

  /* ---- shopping list: what is on it ---- */
  if (has(LISTY) && has(/(কী\s*কী|কি\s*কি|কী\s*আছে|কি\s*আছে|কয়টা|কয়টি|কতগুলো|কত\s*টাকা|পড়ে\s*শোনাও|(কী|কি)\s*কিনতে)/) && !has(CREATE)) {
    const open = liveTodos.filter((t) => !t.done);
    if (!open.length) return { answer: true, text: tr("কেনার তালিকায় এখন বাকি কিছু নেই।"), suggest: ["কেনার তালিকায় চাল যোগ করো"] };
    const est = open.reduce((sum, t) => sum + (t.estimate ?? 0), 0);
    return {
      answer: true,
      text: tr("কেনার তালিকায় {0}টি জিনিস বাকি{1}:\n", formatNumber(open.length), est ? tr(", আনুমানিক {0}", formatMoney(est)) : "") +
        open.slice(0, 10).map((t) => `• ${t.title}${t.qtyMilli ? ` — ${formatQuantity(t.qtyMilli)} ${t.unit ?? ""}`.trimEnd() : ""}${t.estimate ? ` (≈ ${formatMoney(t.estimate)})` : ""}`).join("\n"),
      suggest: ["কেনার তালিকা খোলো"],
    };
  }

  /* ---- shopping list: remove an item, or everything already bought ---- */
  if (has(LISTY) && has(/(বাদ|মুছ|সরাও|সরিয়ে|কেটে|\bremove\b|\bdelete\b)/)) {
    if (has(/কেনা\s*(হওয়া|হয়ে\s*যাওয়া|জিনিস|আইটেম|গুলো)|সব\s*কেনা/)) {
      const done = liveTodos.filter((t) => t.done).slice(0, 12);
      if (!done.length) return { text: tr("তালিকায় কেনা হয়ে যাওয়া কিছু নেই।") };
      const drafts: Draft[] = done.map((t) => ({ type: "todo-delete", id: uid(), todoId: t.id, summary: tr("তালিকা থেকে বাদ"), lines: [[tr("জিনিস"), t.title]] }));
      return { text: tr("কেনা হয়ে যাওয়া {0}টি জিনিস তালিকা থেকে সরানোর খসড়া করেছি।", formatNumber(done.length)), draft: drafts[0], drafts: drafts.length > 1 ? drafts : undefined };
    }
    const hits = liveTodos.filter((t) => scoreName(tokens, t.title) > 0);
    if (hits.length === 1) {
      return { text: tr("তালিকা থেকে বাদ দেওয়ার খসড়া করেছি।"),
        draft: { type: "todo-delete", id: uid(), todoId: hits[0].id, summary: tr("তালিকা থেকে বাদ"), lines: [[tr("জিনিস"), hits[0].title]] } };
    }
    return {
      text: hits.length > 1 ? tr("একাধিক জিনিস মিলেছে — নামটা আরেকটু স্পষ্ট করুন।") : tr("তালিকায় এই নামে কিছু পাইনি।"),
      suggest: (hits.length ? hits : liveTodos).slice(0, 4).map((t) => `কেনার তালিকা থেকে ${t.title} বাদ দাও`),
    };
  }

  /* ---- shopping list: untick ("still to buy") ---- */
  if (has(/(আবার\s*কিনতে|কেনা\s*হয়নি|কিনিনি|কিনি\s*নাই|টিক\s*(তুলে|উঠিয়ে)|আনচেক|\buncheck\b)/)) {
    const done = liveTodos.filter((t) => t.done && !t.convertedTxId && scoreName(tokens, t.title) > 0);
    if (done.length === 1) {
      return { text: tr("জিনিসটা আবার “কিনতে হবে” করার খসড়া করেছি।"),
        draft: { type: "todo-toggle", id: uid(), todoId: done[0].id, done: false, summary: tr("আবার কিনতে হবে"), lines: [[tr("জিনিস"), done[0].title], [tr("অবস্থা"), tr("কেনা হয়েছে → বাকি")]] } };
    }
    if (liveTodos.some((t) => t.done)) return { text: tr("কোন জিনিসটা আবার কিনতে হবে? নামটা লিখুন।"), suggest: liveTodos.filter((t) => t.done).slice(0, 4).map((t) => `${t.title} আবার কিনতে হবে`) };
  }

  /* ---- shopping item → real expense ---- */
  if (has(/(খরচে|খরচ\s*হিসে?বে|খরচ\s*হিসাবে|হিসাবে\s*তোল|খাতায়\s*তোল)/) && ledger.todos.length) {
    const todos = ledger.todos.filter((t) => !t.deletedAt && !t.convertedTxId && scoreName(tokens, t.title) > 0);
    if (todos.length === 1) {
      const todo = todos[0];
      const cost = amount.poisha ?? todo.estimate ?? null;
      if (cost == null) return { text: tr("“{0}” কত টাকায় কিনলেন? সংখ্যাটা লিখুন।", todo.title), suggest: [`${todo.title} খরচে তোলো ৫০০ টাকা`] };
      const w = pickWallet(tokens, wallets).wallet ?? wallets.find((x) => x.type === "cash") ?? wallets[0] ?? null;
      const paid = !has(/বাকি|ধারে|ধার\b/);
      if (paid && !w) return { text: tr("কোন ওয়ালেট থেকে দিলেন? ওয়ালেটের নাম লিখুন।") };
      const date = extractDate(text, today);
      return {
        text: tr("কেনার তালিকার আইটেমটি খরচে তোলার খসড়া করেছি।"),
        draft: act({ k: "todo-convert", todoId: todo.id, walletId: paid ? w!.id : null, amount: cost, paid, date }, tr("তালিকা থেকে খরচ"),
          [[tr("আইটেম"), todo.title], [tr("পরিমাণ"), formatMoney(cost)], [tr("পরিশোধ"), paid ? tr("{0} থেকে", w!.name) : tr("বাকি")], [tr("তারিখ"), formatDate(date)]]),
      };
    }
    if (todos.length > 1) return { text: tr("একাধিক আইটেম মিলেছে — নাম আরেকটু স্পষ্ট করুন।"), suggest: todos.slice(0, 4).map((t) => `${t.title} খরচে তোলো`) };
  }

  /* ---- copy last month's budget ---- */
  if (noMoney && has(/বাজেট|budget/) && has(/(কপি|\bcopy\b|মতো\s*(রাখ|কর|বসা)|মতোই|একই\s*(রাখ|বাজেট)|আগের\s*মতো)/)) {
    const to = has(/আগামী\s*মাস|পরের\s*মাস/) ? shiftMonth(monthKeyOf(today), 1) : monthKeyOf(today);
    const from = shiftMonth(to, -1);
    const total = ledger.budgets.find((b) => b.monthKey === from)?.limit ?? 0;
    const per = ledger.categoryBudgets.filter((b) => b.monthKey === from && b.limit > 0).length;
    if (!total && !per) return { text: tr("{0}-এ কোনো বাজেট ছিল না, তাই কপি করার কিছু নেই। বলুন: “এই মাসের বাজেট ৩০০০০ টাকা”।", monthLabel(from)) };
    return {
      text: tr("গত মাসের বাজেট কপির খসড়া করেছি।"),
      draft: act({ k: "copy-budget", from, to }, tr("বাজেট কপি"),
        [[tr("থেকে"), monthLabel(from)], [tr("যাবে"), monthLabel(to)], [tr("মাসের সীমা"), total ? formatMoney(total) : tr("নেই")], [tr("খাতের সীমা"), tr("{0}টি", formatNumber(per))]]),
    };
  }

  /* ---- remove a budget ---- */
  if (has(/বাজেট|budget/) && has(/(তুলে|বাতিল|মুছ|বন্ধ|সরিয়ে|\bremove\b|ডিলিট)/) && amount.poisha == null) {
    const monthKey = monthFromText(lower, today) ?? currentMonthKey();
    const pick = pickCategory(tokens, cats.filter((c) => c.kind === "expense"));
    const cat = pick.category && scoreName(tokens, pick.category.name) > 0 ? pick.category : null;
    return {
      text: tr("বাজেট তুলে দেওয়ার খসড়া করেছি।"),
      draft: { type: "budget", id: uid(), monthKey, categoryId: cat?.id ?? null, limit: 0, summary: tr("বাজেট তোলা"),
        lines: [[tr("মাস"), monthLabel(monthKey)], [tr("খাত"), cat?.name ?? tr("মাসের মোট বাজেট")], [tr("নতুন সীমা"), tr("নেই")]] },
    };
  }

  /* ---- adjust a wallet balance ---- */
  if (has(/(ব্যালান্স|ব্যালেন্স|\bbalance\b)/) && has(/(ঠিক\s*কর|সেট|বদলে|বদলাও|করে\s*দাও|আপডেট|মিলিয়ে)/)
    && amount.poisha != null && mentionedWallets(text, wallets).length === 1) {
    const w = mentionedWallets(text, wallets)[0];
    const current = d.balances.get(w.id) ?? 0;
    const opening = w.openingPoisha + (amount.poisha - current);
    if (amount.poisha === current) return { text: tr("{0}-এ এখনই {1} আছে — বদলানোর কিছু নেই।", w.name, formatMoney(current)) };
    return {
      text: tr("ওয়ালেটের ব্যালান্স মেলানোর খসড়া করেছি (প্রারম্ভিক ব্যালান্স সমন্বয় হবে, কোনো লেনদেন মুছবে না)।"),
      draft: { type: "wallet-save", id: uid(), walletId: w.id, name: w.name, walletType: w.type, openingPoisha: opening, color: w.color,
        summary: tr("ব্যালান্স ঠিক করা"), lines: [[tr("ওয়ালেট"), w.name], [tr("এখন"), formatMoney(current)], [tr("হবে"), formatMoney(amount.poisha)]] },
    };
  }

  /* ---- live questions ---- */
  // which items the money went on, inside one category
  if (noMoney && has(/(কোন\s*(কোন\s*)?(জিনিস|আইটেম)|আইটেম\s*অনুযায়ী|ভেঙে\s*(দেখাও|বলো)|কীসে\s*কীসে|কিসে\s*কিসে)/)) {
    const pick = pickCategory(tokens, cats);
    if (pick.category && scoreName(tokens, pick.category.name) > 0) {
      const rows = itemInsights(d, pick.category.id, viewMonth).slice(0, 6);
      if (!rows.length) return { answer: true, text: tr("{0}-এ {1}-এ কোনো লেনদেন নেই।", monthLabel(viewMonth), pick.category.name) };
      return { answer: true, text: `${pick.category.name} — ${monthLabel(viewMonth)}:\n` + rows.map((r) => tr("• {0}: {1} ({2} বার)", r.title, formatMoney(r.amount), formatNumber(r.count))).join("\n") };
    }
  }
  // where the money goes
  if (noMoney && has(/(কোন|কোথায়|কিসে|কীসে)\s*(খাতে|ক্যাটাগরিতে|জায়গায়)?\s*(সবচেয়ে\s*)?(বেশি|বেশী)|খরচের\s*(ভাগ|খাত)|খাত\s*অনুযায়ী/) && has(/খরচ|টাকা|যাচ্ছে|গেছে|গেল|ভাগ|খাত/)) {
    const spend = categorySpend(d, viewMonth);
    if (!spend.length) return { answer: true, text: tr("{0}-এ এখনো কোনো খরচ লেখা হয়নি।", monthLabel(viewMonth)) };
    const pct = largestRemainder(spend.map((x) => x.amount));
    return {
      answer: true,
      text: tr("{0}-এ খরচ সবচেয়ে বেশি গেছে:\n", monthLabel(viewMonth)) +
        spend.slice(0, 4).map((x, i) => `• ${d.catById.get(x.categoryId)?.name ?? tr("অজানা")}: ${formatMoney(x.amount)} (${formatNumber(pct[i])}%)`).join("\n"),
      suggest: ["রিপোর্ট দেখাও", "বাজেটের অবস্থা কী"],
    };
  }
  // income minus expense
  if (noMoney && has(/(কত\s*(টাকা\s*)?(বাঁচ|বাচ|জম|সঞ্চয়|উদ্বৃত্ত|রইল|থাকল)|উদ্বৃত্ত|ঘাটতি|লাভ\s*ক্ষতি)/) && !has(/(কীভাবে|কিভাবে|উপায়|পরামর্শ|মানে)/)) {
    const m = monthSummary(d, viewMonth);
    const net = m.incomeTotal - m.expenseTotal;
    return {
      answer: true,
      text: tr("{0}: আয় {1}, খরচ {2} — {3} {4} (বাকিসহ হিসাব)।", monthLabel(viewMonth), formatMoney(m.incomeTotal), formatMoney(m.expenseTotal), net >= 0 ? tr("উদ্বৃত্ত") : tr("ঘাটতি"), formatMoney(Math.abs(net))),
      suggest: ["কোন খাতে সবচেয়ে বেশি খরচ"],
    };
  }
  // dues past their date
  if (noMoney && has(/(দেরি|পেরিয়ে|পার\s*হয়ে|\boverdue\b|মেয়াদ\s*(শেষ|উত্তীর্ণ))/) && has(/(বাকি|দেনা|পাওনা|তারিখ)/)) {
    const late = dueItems(d).filter((i) => i.remaining > 0 && i.tx.dueDate && daysBetween(today, i.tx.dueDate) < 0);
    if (!late.length) return { answer: true, text: tr("কোনো বাকির তারিখ পেরোয়নি।") };
    return {
      answer: true,
      text: tr("{0}টি বাকির তারিখ পেরিয়ে গেছে:\n", formatNumber(late.length)) +
        late.slice(0, 6).map((i) => tr("• {0}: {1} — {2} দিন দেরি ({3})", i.tx.party || i.tx.title, formatMoney(i.remaining), formatNumber(-daysBetween(today, i.tx.dueDate!)), i.tx.kind === "income" ? tr("পাবেন") : tr("দেবেন"))).join("\n"),
      suggest: ["বাকির খাতা খোলো"],
    };
  }
  // what was written today / yesterday
  if (noMoney && has(/(আজ|আজকে|আজকের|গতকাল|গতকালের)/) && has(/(কী\s*কী|কি\s*কি|লেনদেন|এন্ট্রি|হিসাবগুলো|পাতা)/) && has(/(লিখ|দেখাও|বলো|আছে|হয়েছে)/) && !has(QUERYISH)) {
    const day = has(/গতকাল/) ? addDays(today, -1) : today;
    const rows = d.active.filter((t) => t.date === day).sort((a, b) => b.createdAt - a.createdAt);
    if (!rows.length) return { answer: true, text: tr("{0} এখনো কিছু লেখা হয়নি।", day === today ? tr("আজ") : tr("গতকাল")), suggest: ["আজ বাজারে ৫০০ টাকা খরচ"] };
    return { answer: true, text: tr("{0} পাতায় {1}টি লেখা:\n", day === today ? tr("আজকের") : tr("গতকালের"), formatNumber(rows.length)) + rows.slice(0, 10).map((t) => `• ${t.title}: ${t.kind === "expense" ? "−" : "+"}${formatMoney(t.amount)}`).join("\n") };
  }
  if (has(/(আজ|আজকে|\btoday\b|এই\s*সপ্তাহ|সপ্তাহে|সাত\s*দিন|৭\s*দিন|গত\s*সপ্তাহ|গতকাল)/) && has(QUERYISH) && has(/খরচ|ব্যয়|আয়|income|expense/)
    && !has(/এই\s*মাস|গত\s*মাস/)) {
    let from = today; let to = today; let label = tr("আজ");
    if (has(/গতকাল|yesterday/)) { from = to = addDays(today, -1); label = tr("গতকাল"); }
    else if (has(/গত\s*সপ্তাহ/)) { from = addDays(today, -13); to = addDays(today, -7); label = tr("গত সপ্তাহে"); }
    else if (has(/এই\s*সপ্তাহ|সপ্তাহে|সাত\s*দিন|৭\s*দিন/)) { from = addDays(today, -6); label = tr("গত ৭ দিনে"); }
    const inRange = d.active.filter((t) => t.date >= from && t.date <= to);
    const out = inRange.filter((t) => t.kind === "expense").reduce((s, t) => s + t.amount, 0);
    const inc = inRange.filter((t) => t.kind === "income").reduce((s, t) => s + t.amount, 0);
    return { answer: true, text: tr("{0} খরচ {1}, আয় {2} ({3}টি এন্ট্রি, বাকিসহ)।", label, formatMoney(out), formatMoney(inc), formatNumber(inRange.length)),
      suggest: ["এই মাসে কত খরচ হলো", "সর্বশেষ ৫টি লেনদেন দেখাও"] };
  }
  if (has(/(সর্বশেষ|সাম্প্রতিক|\blatest\b|\brecent\b|শেষ)/) && has(/(লেনদেন|হিসাব|এন্ট্রি|transactions?)/) && has(/(দেখাও|দেখান|বলো|\bবল\b|লিস্ট|তালিকা|\bshow\b)/) && !has(/মুছ|এডিট|বদল/)) {
    const n = Math.min(10, Math.max(1, Number(tokens.find((t) => /^\d+$/.test(t)) ?? 5)));
    const rows = [...d.active].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, n);
    if (!rows.length) return { text: tr("খাতায় এখনো কোনো লেনদেন নেই।") };
    return { answer: true, text: tr("সর্বশেষ {0}টি লেনদেন:\n", formatNumber(rows.length)) + rows.map((t) => `• ${formatDate(t.date)} — ${t.title}: ${t.kind === "expense" ? "−" : "+"}${formatMoney(t.amount)}`).join("\n"),
      suggest: ["সব লেনদেন দেখাও"] };
  }
  if (has(/বাজেট/) && has(/(অবস্থা|কেমন|কতটা|কতটুকু|স্ট্যাটাস|কত\s*(বাকি|আছে|খরচ))/) && amount.poisha == null && !has(/তুলে|বাতিল/)) {
    const mk = monthFromText(lower, today) ?? currentMonthKey();
    const limit = ledger.budgets.find((b) => b.monthKey === mk)?.limit ?? 0;
    if (!limit) return { text: tr("{0}-এর কোনো বাজেট ঠিক করা নেই। বলুন: “এই মাসের বাজেট ৩০০০০ টাকা”।", monthLabel(mk)) };
    const spent = monthSummary(d, mk).expenseTotal;
    const b = budgetState(limit, spent);
    return { answer: true, text: tr("{0}: বাজেট {1}, খরচ {2} ({3}%)। ", monthLabel(mk), formatMoney(limit), formatMoney(spent), Math.round(b.percent)) +
      (b.warning === "full" ? tr("সীমা ছাড়িয়েছে {0}।", formatMoney(-b.remaining)) : tr("আর {0} খরচের সুযোগ আছে।", formatMoney(b.remaining))) };
  }
  if (has(/ওয়ালেট/) && has(/(কী\s*কী|কি\s*কি|তালিকা|লিস্ট|কয়টা|কয়টি)/) && !has(CREATE)) {
    return { answer: true, text: tr("ওয়ালেট {0}টি:\n", formatNumber(wallets.length)) + wallets.map((w) => `• ${w.name}: ${formatMoney(d.balances.get(w.id) ?? 0)}`).join("\n") + tr("\nমোট {0}।", formatMoney(totalBalance(ledger, d))) };
  }
  if (amount.poisha == null && has(/বাকি|দেনা|পাওনা/) && has(/(কার\b|কাকে|কে\b|কত\s*বাকি|বাকি\s*কত|মোট\s*বাকি|কয়টা|কয়টি|তালিকা|লিস্ট)/) && !has(/শোধ|পরিশোধ|মুছ|বাতিল|নতুন|যোগ|খোল|খুল/)) {
    const items = dueItems(d).filter((i) => i.remaining > 0);
    if (!items.length) return { text: tr("এখন কোনো বাকি খোলা নেই।") };
    const t = openDueTotals(items);
    return {
      answer: true,
      text: tr("পাবেন {0}, দিতে হবে {1}।\n", formatMoney(t.receivable), formatMoney(t.payable)) +
        items.slice(0, 6).map((i) => `• ${i.tx.party || i.tx.title}: ${formatMoney(i.remaining)} (${i.tx.kind === "income" ? tr("পাবেন") : tr("দেবেন")})`).join("\n"),
      suggest: ["বাকির খাতা খোলো"],
    };
  }
  if (has(/(কত|মোট)/) && has(/(দেনা|দেব|দিতে হবে|পাব|পাওনা)/) && !has(/শোধ|পরিশোধ/)) {
    const t = openDueTotals(dueItems(d));
    return { answer: true, text: tr("মোট পাবেন {0} ({1}টি), দিতে হবে {2} ({3}টি)।", formatMoney(t.receivable), formatNumber(t.receivableCount), formatMoney(t.payable), formatNumber(t.payableCount)), suggest: ["বাকির খাতা খোলো"] };
  }

  /* ---- search ---- */
  if (has(/(খুঁজ|খোঁজ|সার্চ|\bsearch\b|\bfind\b)/)) {
    const q = tokens.filter((t) => !SEARCH_STOP.has(t)).join(" ").trim();
    const path = q ? `/transactions?q=${encodeURIComponent(q)}&scope=all` : "/transactions";
    return { text: q ? tr("“{0}” দিয়ে সব লেনদেনে খুঁজছি।", q) : tr("লেনদেনের পেজ খুলছি — উপরে খোঁজার ঘর আছে।"), draft: nav(path, q ? tr("খোঁজা: {0}", q) : tr("লেনদেন")) };
  }

  /* ---- month switch ---- */
  const month = monthFromText(lower, today);
  if (month && has(VIEW_VERB) && !has(QUERYISH) && amount.poisha == null) {
    const page = has(/রিপোর্ট|report/) ? ["/reports", tr("রিপোর্ট")] : has(/লেনদেন/) ? ["/transactions", tr("লেনদেন")] : has(/বাজেট/) ? ["/budget", tr("বাজেট")] : ["/", tr("হোম")];
    return { text: tr("{0} মাসের {1} খুলছি।", monthLabel(month), page[1]),
      draft: act({ k: "month", monthKey: month, path: page[0] }, tr("মাস বদল"), [[tr("মাস"), monthLabel(month)], [tr("পেজ"), page[1]]], true) };
  }

  /* ---- manual forms ---- */
  if (has(/(ফর্ম|\bform\b|বিস্তারিত|ম্যানুয়াল|নিজে\s*লিখ)/) && has(/(খোল|খুল|\bopen\b|\bshow\b|লিখ|যোগ|দাও|এন্ট্রি|হিসাব|দেখ)/)) {
    let a: AgentAction; let label: string;
    if (!has(/নতুন/)) {
      const fw = mentionedWallets(text, allWallets);
      const fc = ledger.categories.filter((c) => scoreName(tokens, c.name) > 0);
      const ft = liveTodos.filter((t) => scoreName(tokens, t.title) > 0);
      const fx = findTx(tokens, d, null, ctx);
      const open = (action: AgentAction, name: string): Reply => ({ text: tr("“{0}”-এর ফর্ম খুলছি।", name), draft: act(action, tr("ফর্ম খোলা"), [[tr("ফর্ম"), name]], true) });
      if (has(/ওয়ালেট/) && fw.length === 1) return open({ k: "sheet", sheet: "wallet", id: fw[0].id }, fw[0].name);
      if (has(/ক্যাটাগরি|খাত(?!া)/) && fc.length === 1) return open({ k: "sheet", sheet: "category", id: fc[0].id }, fc[0].name);
      if (has(LISTY) && ft.length === 1) return open({ k: "sheet", sheet: "todo", id: ft[0].id }, ft[0].title);
      if (!has(/ট্রান্সফার|স্থানান্তর|ওয়ালেট|ক্যাটাগরি/) && !has(LISTY) && fx.length === 1) return open({ k: "sheet", sheet: "entry", id: fx[0].id }, fx[0].title);
    }
    if (has(/ট্রান্সফার|স্থানান্তর/)) { a = { k: "sheet", sheet: "transfer" }; label = tr("ট্রান্সফার ফর্ম"); }
    else if (has(/ওয়ালেট/)) { a = { k: "sheet", sheet: "wallet" }; label = tr("নতুন ওয়ালেট ফর্ম"); }
    else if (has(/ক্যাটাগরি/)) { a = { k: "sheet", sheet: "category" }; label = tr("নতুন ক্যাটাগরি ফর্ম"); }
    else if (has(/কেনার|তালিকা|শপিং/)) { a = { k: "sheet", sheet: "todo" }; label = tr("কেনার তালিকার ফর্ম"); }
    else if (has(/বাকি|ধার/)) { a = { k: "sheet", sheet: "entry", direction: has(/পাব|পাওনা|receiv/) ? "receivable" : "payable" }; label = tr("বাকির ফর্ম"); }
    else if (has(/আয়|income/)) { a = { k: "sheet", sheet: "entry", kind: "income" }; label = tr("আয়ের ফর্ম"); }
    else { a = { k: "sheet", sheet: "entry", kind: "expense" }; label = tr("নতুন হিসাবের ফর্ম"); }
    return { text: tr("{0} খুলছি।", label), draft: act(a, label, [[tr("ফর্ম"), label]], true) };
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
        const catF = pickCategory(tokens, ledger.categories);
        if (!f && catF.category && scoreName(tokens, catF.category.name) > 0) params.set("cat", catF.category.id);
        const walletF = mentionedWallets(text, allWallets);
        if (walletF.length === 1) params.set("wallet", walletF[0].id);
        const qs = params.toString();
        if (qs) path += `?${qs}`;
      }
      return { text: tr("{0} খুলছি।", tr(page[2])), draft: nav(path, tr(page[2])) };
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
    const due = duePhrase(t, today);
    if (due) { dueDate = due.date; removed.push(due.raw); t = t.replace(due.raw, " "); }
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
      dr.lines.push([tr("অগ্রাধিকার"), ex.priority === "high" ? tr("জরুরি") : tr("কম জরুরি")]);
      continue;
    }
    if (dr.type !== "add") continue;
    if (ex.dueDate && !dr.paid) { dr.dueDate = ex.dueDate; dr.lines.push([tr("শেষ তারিখ"), formatDate(ex.dueDate)]); }
    if (ex.note) { dr.note = ex.note; dr.lines.push([tr("নোট"), ex.note]); }
  }
  return reply;
}
