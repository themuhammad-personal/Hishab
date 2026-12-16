import { uid } from "./defaults";
import { remainingOf, type Derived } from "./accounting";
import { addDays, formatDate, todayISO } from "./dates";
import { formatMoney, normalizeDigits, scaleToPoisha } from "./money";
import type { Category, Kind, Ledger, Tx, Wallet } from "./types";

export type DraftLine = [label: string, value: string];

export type Draft =
  | {
      type: "add"; id: string; kind: Kind; title: string; amount: number; categoryId: string;
      walletId: string | null; date: string; paid: boolean; summary: string; lines: DraftLine[];
    }
  | {
      type: "pay"; id: string; txId: string; walletId: string; amount: number; date: string;
      summary: string; lines: DraftLine[];
    }
  | { type: "delete"; id: string; txId: string; summary: string; lines: DraftLine[] };

export interface Reply {
  text: string;
  draft?: Draft;
  /** Short phrases the user can tap to complete an ambiguous request. */
  suggest?: string[];
}

const tokenize = (s: string) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

const PAY_WORDS = new Set(["পরিশোধ", "শোধ", "শোধে", "পেমেন্ট", "paid", "pay", "repay", "পরিশোধিত"]);
const DELETE_WORDS = new Set(["মুছে", "মুছুন", "মুছো", "মুছ", "delete", "remove", "বাদ"]);
const INCOME_WORDS = new Set(["আয়", "আয়ের", "income", "বেতন", "salary", "পেলাম", "পেয়েছি", "received", "পাইলাম"]);
const DUE_WORDS = new Set(["বাকি", "বাকিতে", "due", "unpaid", "ধার", "ধারে"]);
const STOP = new Set([
  "ও", "এবং", "আজ", "আজকে", "গতকাল", "আগামীকাল", "টাকা", "টাকার", "tk", "taka", "খরচ", "খরচের", "করলাম", "করেছি",
  "দিলাম", "দিয়েছি", "কিনলাম", "কিনেছি", "জন্য", "থেকে", "এ", "যোগ", "করুন", "লিখুন", "আয়", "আয়ের", "বাকি", "বাকিতে",
  "yesterday", "today", "tomorrow", "paid", "pay", "delete", "remove", "income", "expense", "হাজার", "লাখ", "লক্ষ", "k",
]);
const ALIASES: Record<string, string[]> = {
  বাজার: ["সবজি", "চাল", "ডাল", "তেল", "বাজারে", "মুদি", "আলু", "পেঁয়াজ"],
  মাছ: ["মাংস", "মুরগি", "গরু", "ইলিশ", "ডিম"],
  যাতায়াত: ["রিকশা", "বাস", "সিএনজি", "উবার", "ভাড়া", "পাঠাও", "ট্রেন", "পেট্রোল"],
  বিল: ["বিদ্যুৎ", "গ্যাস", "পানি", "ওয়াসা", "ভাড়া"],
  মোবাইল: ["রিচার্জ", "ইন্টারনেট", "ডাটা", "ব্রডব্যান্ড"],
  স্বাস্থ্য: ["ওষুধ", "ঔষধ", "ডাক্তার", "হাসপাতাল"],
  শিক্ষা: ["স্কুল", "টিউশন", "কলেজ", "বই", "ফি"],
  পোশাক: ["জামা", "শার্ট", "প্যান্ট", "শাড়ি", "জুতা"],
  বিনোদন: ["সিনেমা", "ঘোরাঘুরি", "নাটক"],
  বেতন: ["স্যালারি"],
};

const hit = (tok: string, key: string) => tok === key || (key.length >= 3 && tok.startsWith(key));

function nameTokens(name: string): string[] {
  return tokenize(name).filter((t) => t.length >= 2 && !STOP.has(t));
}

function scoreName(textTokens: string[], name: string): number {
  let score = 0;
  for (const nt of nameTokens(name)) {
    const keys = [nt, ...(ALIASES[nt] ?? [])];
    if (textTokens.some((t) => keys.some((k) => hit(t, k)))) score++;
  }
  return score;
}

interface AmountResult {
  poisha: number | null;
  multiple: boolean;
  tokensUsed: Set<string>;
}

function extractAmount(text: string): AmountResult {
  const norm = normalizeDigits(text);
  const re = /(৳\s*)?(\d[\d,]*(?:\.\d+)?)\s*(হাজার|লাখ|লক্ষ|k\b)?\s*(টাকা|tk\b|taka\b|৳|\/-)?/giu;
  const found: { value: number; marked: boolean; raw: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(norm))) {
    const [whole, frac = ""] = m[2].replace(/,/g, "").split(".");
    const mult = m[3] ? (/হাজার|k/i.test(m[3]) ? 1000 : 100000) : 1;
    // Exact integer arithmetic; more than two decimal places of a taka (without a multiplier
    // such as হাজার) cannot be a real amount, so it is rejected instead of silently rounded.
    const poisha = scaleToPoisha(whole, frac, mult);
    if (poisha == null || poisha <= 0) continue;
    found.push({ value: poisha, marked: Boolean(m[1] || m[4]), raw: m[0] });
  }
  const used = new Set<string>();
  found.forEach((f) => tokenize(f.raw).forEach((t) => used.add(t)));
  const marked = found.filter((f) => f.marked);
  if (marked.length === 1) return { poisha: marked[0].value, multiple: false, tokensUsed: used };
  if (found.length === 1) return { poisha: found[0].value, multiple: false, tokensUsed: used };
  return { poisha: null, multiple: found.length > 1, tokensUsed: used };
}

function pickWallet(tokens: string[], wallets: Wallet[]): { wallet: Wallet | null; ambiguous: Wallet[] } {
  const scored = wallets
    .map((w) => {
      let s = scoreName(tokens, w.name);
      const alias: Record<string, string[]> = { bkash: ["বিকাশ", "bkash"], nagad: ["নগদ", "nagad"], rocket: ["রকেট"], bank: ["ব্যাংক", "bank"], cash: ["ক্যাশ", "cash", "নগদ"] };
      if (alias[w.type]?.some((a) => tokens.includes(a))) s += 1;
      return { w, s };
    })
    .filter((x) => x.s > 0);
  if (!scored.length) return { wallet: wallets.length === 1 ? wallets[0] : null, ambiguous: [] };
  const best = Math.max(...scored.map((x) => x.s));
  const top = scored.filter((x) => x.s === best).map((x) => x.w);
  // "নগদ" can mean cash or the Nagad wallet; only treat as ambiguous if names differ clearly.
  if (top.length === 1) return { wallet: top[0], ambiguous: [] };
  return { wallet: null, ambiguous: top };
}

function matchTx(tokens: string[], tx: Tx): boolean {
  const names = [...nameTokens(tx.title), ...nameTokens(tx.party ?? "")];
  return names.some((n) => tokens.some((t) => hit(t, n)));
}

export function parseAssistant(input: string, ledger: Ledger, d: Derived, today = todayISO()): Reply {
  const text = normalizeDigits(input).trim();
  if (!text) return { text: "কী হিসাব করতে চান লিখুন। যেমন: “আজ বাজারে ৫০০ টাকা খরচ”।" };
  const tokens = tokenize(text);
  const lower = text.toLowerCase();
  const has = (set: Set<string>) => tokens.some((t) => set.has(t));

  const date = lower.includes("গতকাল") || lower.includes("yesterday")
    ? addDays(today, -1)
    : lower.includes("আগামীকাল") || lower.includes("tomorrow")
      ? addDays(today, 1)
      : today;

  const wallets = ledger.wallets.filter((w) => !w.archived);
  const cats = ledger.categories.filter((c) => !c.archived);
  const amount = extractAmount(text);
  // When no wallet is named we pre-select cash; the draft always shows it before the user confirms.
  const defaultWallet = wallets.find((w) => w.type === "cash") ?? wallets[0] ?? null;

  // ---------- delete ----------
  if (has(DELETE_WORDS)) {
    const cands = d.active
      .filter((t) => matchTx(tokens, t) && (amount.poisha == null || t.amount === amount.poisha))
      .sort((a, b) => b.createdAt - a.createdAt);
    if (cands.length !== 1) {
      return {
        text: cands.length === 0
          ? "কোন লেনদেন মুছব বুঝতে পারিনি। লেনদেনের নাম বা পরিমাণ লিখুন, অথবা লেনদেন তালিকা থেকে মুছুন।"
          : `${cands.length}টি লেনদেন মিলেছে। পরিমাণসহ লিখুন, যেমন “${cands[0].title} ${cands[0].amount / 100} টাকা মুছুন”।`,
      };
    }
    const tx = cands[0];
    return {
      text: "মুছে ফেলার খসড়া করেছি। নিশ্চিত না করলে কিছুই মুছবে না।",
      draft: {
        type: "delete", id: uid(), txId: tx.id, summary: "লেনদেন মুছে ফেলা",
        lines: [["শিরোনাম", tx.title], ["পরিমাণ", formatMoney(tx.amount)], ["তারিখ", formatDate(tx.date)]],
      },
    };
  }

  // ---------- pay a due ----------
  if (has(PAY_WORDS)) {
    const open = d.active.filter((t) => t.dueDirection && remainingOf(d, t) > 0);
    const cands = open.filter((t) => matchTx(tokens, t));
    if (cands.length !== 1) {
      const names = [...new Set(open.map((t) => t.party || t.title))].slice(0, 5);
      return {
        text: open.length === 0
          ? "এখন কোনো বাকি খোলা নেই।"
          : "কোন বাকি পরিশোধ করব নিশ্চিত হতে পারিনি। দোকান বা ব্যক্তির নাম লিখুন।",
        suggest: names.map((n) => `${n}-কে পরিশোধ`),
      };
    }
    if (amount.multiple) return { text: "একাধিক সংখ্যা পেয়েছি। শুধু পরিশোধের পরিমাণটি লিখুন, যেমন: “৫০০ টাকা পরিশোধ”।" };
    const tx = cands[0];
    const remaining = remainingOf(d, tx);
    const pay = amount.poisha ?? remaining;
    if (pay <= 0 || pay > remaining) return { text: `পরিশোধের পরিমাণ বাকির মধ্যে হতে হবে। বাকি আছে ${formatMoney(remaining)}।` };
    const picked = pickWallet(tokens, wallets);
    const ambiguous = picked.ambiguous;
    const wallet = picked.wallet ?? (ambiguous.length ? null : defaultWallet);
    if (!wallet) {
      return {
        text: ambiguous.length ? `একাধিক ওয়ালেট মিলেছে: ${ambiguous.map((w) => w.name).join(", ")}। একটি বেছে নিন।` : "কোন ওয়ালেট থেকে পরিশোধ করব?",
        suggest: (ambiguous.length ? ambiguous : wallets).map((w) => `${text} ${w.name} থেকে`),
      };
    }
    return {
      text: "পরিশোধের খসড়া করেছি। মিলিয়ে নিয়ে নিশ্চিত করুন।",
      draft: {
        type: "pay", id: uid(), txId: tx.id, walletId: wallet.id, amount: pay, date, summary: "বাকি পরিশোধ",
        lines: [
          ["দোকান/ব্যক্তি", tx.party || tx.title],
          ["বাকি ছিল", formatMoney(remaining)],
          ["এখন পরিশোধ", formatMoney(pay)],
          ["ওয়ালেট", wallet.name],
          ["পরে বাকি থাকবে", formatMoney(remaining - pay)],
        ],
      },
    };
  }

  // ---------- add ----------
  if (amount.multiple) return { text: "একাধিক সংখ্যা পেয়েছি, কোনটি টাকার পরিমাণ বুঝতে পারিনি। টাকার পাশে “টাকা” বা “৳” লিখুন।" };
  if (amount.poisha == null) return { text: "টাকার পরিমাণ বুঝতে পারিনি। যেমন লিখুন: “আজ বাজারে ৫০০ টাকা খরচ”।" };

  const kind: Kind = has(INCOME_WORDS) ? "income" : "expense";
  const pool = cats.filter((c) => c.kind === kind);
  const scored = pool.map((c) => ({ c, s: scoreName(tokens, c.name) })).filter((x) => x.s > 0);
  let category: Category | null = null;
  if (scored.length) {
    const best = Math.max(...scored.map((x) => x.s));
    const top = scored.filter((x) => x.s === best);
    if (top.length > 1) {
      return { text: `একাধিক ক্যাটাগরি মিলেছে: ${top.map((x) => x.c.name).join(", ")}।`, suggest: top.map((x) => `${text} (${x.c.name})`) };
    }
    category = top[0].c;
  } else if (pool.length === 1) category = pool[0];
  if (!category) {
    return { text: "ক্যাটাগরি বুঝতে পারিনি। ক্যাটাগরির নাম লিখুন।", suggest: pool.slice(0, 6).map((c) => `${text} (${c.name})`) };
  }

  const isDue = has(DUE_WORDS);
  let wallet: Wallet | null = null;
  if (!isDue) {
    const pick = pickWallet(tokens, wallets);
    if (!pick.wallet && !pick.ambiguous.length) pick.wallet = defaultWallet;
    if (!pick.wallet) {
      return {
        text: pick.ambiguous.length ? `একাধিক ওয়ালেট মিলেছে: ${pick.ambiguous.map((w) => w.name).join(", ")}।` : "কোন ওয়ালেট ব্যবহার করব?",
        suggest: (pick.ambiguous.length ? pick.ambiguous : wallets).map((w) => `${text} ${w.name}`),
      };
    }
    wallet = pick.wallet;
  }
  const skip = new Set<string>([...amount.tokensUsed]);
  const ownTokens = [...nameTokens(category.name), ...wallets.flatMap((w) => nameTokens(w.name))];
  const rest = (text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => {
    const l = w.toLowerCase();
    return (
      !STOP.has(l) && !skip.has(l) && !/^\d+$/.test(l) && !PAY_WORDS.has(l) && !INCOME_WORDS.has(l) && !DUE_WORDS.has(l) &&
      !ownTokens.some((n) => hit(l, n))
    );
  });
  const title = rest.join(" ").trim() || category.name;

  return {
    text: "নতুন হিসাবের খসড়া করেছি। ঠিক থাকলে নিশ্চিত করুন।",
    draft: {
      type: "add", id: uid(), kind, title, amount: amount.poisha, categoryId: category.id,
      walletId: wallet?.id ?? null, date, paid: !isDue, summary: kind === "expense" ? "নতুন খরচ" : "নতুন আয়",
      lines: [
        ["ধরন", kind === "expense" ? "খরচ" : "আয়"],
        ["শিরোনাম", title],
        ["পরিমাণ", formatMoney(amount.poisha)],
        ["ক্যাটাগরি", category.name],
        ["তারিখ", formatDate(date)],
        isDue ? ["অবস্থা", kind === "expense" ? "বাকি (এখনো দেওয়া হয়নি)" : "বাকি (এখনো পাওয়া যায়নি)"] : ["ওয়ালেট", wallet!.name],
      ],
    },
  };
}
