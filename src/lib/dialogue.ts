/**
 * Conversation layer for মুনশি: the thin memory that makes a string of commands feel like a
 * talk instead of a form. It never invents anything — it only rewrites the user's short
 * follow-up into the full command it implies, then hands it to the parser:
 *
 *   “বাজার করলাম” → “পরিমাণটা কত?” → “৫০০”            ⇒ “বাজার করলাম ৫০০ টাকা”
 *   “এই মাসে কত খরচ হলো” → “আর গত মাসে?”               ⇒ “গত মাসে কত খরচ হলো”
 *   “বিকাশে কত আছে” → “আর ব্যাংকে?”                    ⇒ “ব্যাংকে কত আছে”
 *   “রিকশা ভাড়া ৬০ টাকা” (confirmed) → “আবার”          ⇒ the same entry again
 *
 * The memory is one turn deep on purpose: a small offline model that pretends to remember a
 * long conversation would be guessing.
 */
import type { Derived } from "./accounting";
import { todayISO } from "./dates";
import { normalizeDigits } from "./money";
import {
  extractAmount, mentionedWallets, nameTokens, parseAssistant, pickCategory, scoreName, tokenize,
  type AssistantContext, type Reply,
} from "./assistant";
import type { Ledger } from "./types";
import type { IntentGuess } from "./intent-model";

export interface DialogueState extends AssistantContext {
  /** The assistant asked for one missing detail of this command. */
  pending?: { text: string; need: "amount" | "wallet" | "category" } | null;
  /** The last question about the books, for “আর …?” follow-ups. */
  lastQuery?: string | null;
  /** The last entry the user confirmed, for “আবার”. */
  lastEntry?: string | null;
}

const YES = /^(হ্যাঁ|হা|হ্যা|জি|জী|ঠিক\s*আছে|ঠিক|আচ্ছা|ওকে|হুম|করো|করে\s*দাও|করুন|নিশ্চিত|নিশ্চিত\s*করো|দাও|ok|okay|yes|ha|ji|thik\s*ache|koro|confirm)[\s।.!]*$/i;
const NO = /^(না|নাহ|থাক|বাতিল|বাতিল\s*করো|বাদ\s*দাও|দরকার\s*নেই|লাগবে\s*না|no|na|cancel|thak|batil)[\s।.!]*$/i;

/** A bare “হ্যাঁ / না” — the panel applies it to the draft that is waiting. */
export function yesNo(text: string): "yes" | "no" | null {
  const t = text.trim();
  return YES.test(t) ? "yes" : NO.test(t) ? "no" : null;
}

const MONTH_SCOPE = /(গত|এই|চলতি|আগের|আগামী)\s*(মাস|সপ্তাহ)(ে|ের|টায়)?|আজকে|আজ|গতকাল|(জানুয়ারি|জানুয়ারী|ফেব্রুয়ারি|ফেব্রুয়ারী|মার্চ|এপ্রিল|জুন|জুলাই|আগস্ট|আগষ্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর)(ে|ের|তে)?(\s*মাস(ে|ের)?)?/gu;
const WALLET_ALIAS = /(বিকাশ|নগদ|রকেট|ব্যাংক|ক্যাশ|bkash|nagad|rocket|bank|cash)(ে|এ|তে|য়|ের|র)?/giu;

/** Rewrites a short follow-up into the full command it stands for; otherwise returns the text unchanged. */
export function resolveTurn(input: string, state: DialogueState, ledger: Ledger): string {
  const t = normalizeDigits(input).trim();
  const toks = tokenize(t);
  const wallets = ledger.wallets.filter((w) => !w.archived);
  const cats = ledger.categories.filter((c) => !c.archived);

  if (state.lastEntry && /^(আবার|আরেকবার|আরও\s*একবার|একই(\s*জিনিস)?|same|abar)(\s*(করো|দাও|লেখো|লিখো|again))?[\s।.!]*$/i.test(t)) return state.lastEntry;

  const p = state.pending;
  if (p && toks.length <= 4) {
    const amount = extractAmount(t);
    if (p.need === "amount" && amount.poisha != null) return `${p.text} ${t}${/টাকা|taka|tk|৳/i.test(t) ? "" : " টাকা"}`;
    if (p.need === "wallet") {
      const w = mentionedWallets(t, wallets);
      if (w.length === 1) return `${p.text} ${w[0].name}`;
    }
    if (p.need === "category") {
      const c = pickCategory(toks, cats);
      if (c.category && scoreName(toks, c.category.name) > 0) return `${p.text} (${c.category.name})`;
    }
  }

  if (state.lastQuery && toks.length <= 5 && extractAmount(t).poisha == null) {
    const lead = t.match(/^(?:আর|এবং|ar|and)\s+(.+?)[\s?？।]*$/i);
    const body = (lead ? lead[1] : t.replace(/[\s?？।]+$/u, "")).trim();
    const hasMonth = new RegExp(MONTH_SCOPE.source, "u").test(body);
    const hasWallet = mentionedWallets(body, wallets).length > 0;
    const catToks = tokenize(body);
    const hasCat = cats.some((c) => scoreName(catToks, c.name) > 0);
    // only a pure change of scope counts: “আর গত মাসে?”, “ব্যাংকে?”, “আর যাতায়াতে?”
    const rest = body.replace(MONTH_SCOPE, " ").replace(WALLET_ALIAS, " ");
    const restToks = tokenize(rest).filter((x) => !cats.some((c) => scoreName([x], c.name) > 0) && !wallets.some((w) => nameTokens(w.name).includes(x)));
    if ((lead || t.endsWith("?") || toks.length <= 2) && (hasMonth || hasWallet || hasCat) && restToks.length === 0) {
      let prev = state.lastQuery;
      if (hasMonth) prev = prev.replace(MONTH_SCOPE, " ");
      if (hasWallet) {
        prev = prev.replace(WALLET_ALIAS, " ");
        for (const w of ledger.wallets) prev = prev.split(w.name).join(" ");
      }
      if (hasCat) prev = (prev.match(/[^\s]+/gu) ?? []).filter((word) => !cats.some((c) => scoreName(tokenize(word), c.name) > 0)).join(" ");
      return `${body} ${prev}`.replace(/\s{2,}/g, " ").trim();
    }
  }
  return t;
}

export interface Turn {
  /** What the parser was actually given (after follow-ups were resolved). */
  said: string;
  reply: Reply;
  state: DialogueState;
}

/** One turn of conversation: resolve the follow-up, parse, remember what the next turn may lean on. */
export function converse(input: string, ledger: Ledger, d: Derived, state: DialogueState, today = todayISO(), guessOverride?: IntentGuess): Turn {
  const said = resolveTurn(input, state, ledger);
  const reply = parseAssistant(said, ledger, d, today, state, guessOverride);
  const hasDraft = Boolean(reply.draft || reply.drafts?.length);
  const next: DialogueState = {
    ...state,
    // a question about one missing detail keeps the command so the next short answer completes it
    pending: reply.ask ? { text: said, need: reply.ask } : null,
    lastQuery: reply.answer ? said : hasDraft ? null : state.lastQuery ?? null,
  };
  return { said, reply, state: next };
}

/** Opening suggestions that fit the screen the user is on. */
export function startersFor(page = "/"): string[] {
  if (page.startsWith("/dues")) return ["কার কাছে কত বাকি আছে", "মুদি দোকানে ৮০০ টাকা বাকি ১৫ তারিখে দেব", "কোন বাকির তারিখ পেরিয়ে গেছে"];
  if (page.startsWith("/wallets")) return ["বিকাশে কত টাকা আছে", "ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও", "নগদের ব্যালান্স ৩২০০ টাকা ঠিক করো"];
  if (page.startsWith("/shopping")) return ["কেনার তালিকায় ২ কেজি চাল", "কেনার তালিকায় কী কী আছে", "সাবান খরচে তোলো ১২০ টাকা"];
  if (page.startsWith("/budget")) return ["এই মাসের বাজেট ৩০০০০ টাকা", "বাজেটের অবস্থা কী", "গত মাসের বাজেট কপি করো"];
  if (page.startsWith("/reports")) return ["কোন খাতে সবচেয়ে বেশি খরচ", "এই মাসে কত বাঁচল", "গত মাসের রিপোর্ট দেখাও"];
  if (page.startsWith("/settings")) return ["ব্যাকআপ ডাউনলোড করো", "শেষ ব্যাকআপ কবে নিয়েছি", "ডার্ক মোড চালু করো"];
  if (page.startsWith("/transactions")) return ["চাল খুঁজে দাও", "সর্বশেষ ৫টি লেনদেন দেখাও", "শেষ হিসাবটা মুছে দাও"];
  return ["আজ বাজারে ৫০০ টাকা খরচ", "বেতন পেলাম ৩৫০০০ টাকা", "এই মাসে কত খরচ হলো"];
}
