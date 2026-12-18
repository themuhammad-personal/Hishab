import { tr } from "./i18n";
import { isValidDate } from "./dates";
import { uid } from "./defaults";
import { suggestIcon } from "./iconmap";
import { normalizeDigits, parseTaka, poishaToDecimal } from "./money";
import { paidOf, remainingOf, type Derived } from "./accounting";
import type { Kind, Ledger, Tx } from "./types";

/** Neutralise spreadsheet formula injection and quote fields safely. */
function cell(v: string | number | null | undefined): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = "'" + s;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

const taka = poishaToDecimal;

export function transactionsCsv(l: Ledger, d: Derived, monthKey?: string): string {
  const cats = new Map(l.categories.map((c) => [c.id, c.name]));
  const wallets = new Map(l.wallets.map((w) => [w.id, w.name]));
  const header = [tr("তারিখ"), tr("ধরন"), tr("শিরোনাম"), tr("ক্যাটাগরি"), tr("মোট (৳)"), tr("পরিশোধিত (৳)"), tr("বাকি (৳)"), tr("ওয়ালেট"), tr("দোকান/ব্যক্তি"), tr("নোট")];
  const rows = d.active
    .filter((t) => !monthKey || t.date.startsWith(monthKey))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((t) => {
      const lastPay = (d.paymentsByTx.get(t.id) ?? []).slice(-1)[0];
      const walletId = t.walletId ?? lastPay?.walletId;
      return [
        t.date,
        t.kind === "expense" ? tr("খরচ") : tr("আয়"),
        t.title,
        cats.get(t.categoryId) ?? "",
        taka(t.amount),
        taka(paidOf(d, t)),
        taka(remainingOf(d, t)),
        walletId ? wallets.get(walletId) ?? "" : "",
        t.party ?? "",
        t.note ?? "",
      ].map((x) => cell(x));
    });
  // BOM so Excel opens Bengali text correctly.
  return "\uFEFF" + [header.map(cell), ...rows].map((r) => r.join(",")).join("\r\n") + "\r\n";
}

export function downloadText(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** All-day calendar event for a due date (RFC 5545). */
export function dueIcs(title: string, date: string, description: string): string {
  const d = date.replace(/-/g, "");
  const next = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + 1, 12);
  const n = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, "0")}${String(next.getDate()).padStart(2, "0")}`;
  const esc = (s: string) => s.replace(/[\\;,]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hishab//BN", "BEGIN:VEVENT",
    `UID:${d}-${Math.random().toString(36).slice(2)}@hishab`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${n}`,
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(description)}`,
    "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

/* ------------------------------------------------------------------ */
/* CSV import — the same columns this app exports                      */
/* ------------------------------------------------------------------ */

export interface CsvRow {
  date: string;
  kind: Kind;
  title: string;
  category: string;
  amount: number;
  paid: number;
  wallet: string;
  party: string;
  note: string;
}

/** RFC 4180 tokenizer: quoted fields, doubled quotes, CRLF/LF, BOM. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const HEADS: Record<keyof CsvRow, RegExp> = {
  date: /^(তারিখ|date)$/i, kind: /^(ধরন|type|kind)$/i, title: /^(শিরোনাম|title|বিবরণ|description)$/i,
  category: /^(ক্যাটাগরি|category|খাত)$/i, amount: /^(মোট|total|amount|পরিমাণ)/i, paid: /^(পরিশোধিত|paid)/i,
  wallet: /^(ওয়ালেট|wallet)$/i, party: /^(দোকান|party|ব্যক্তি)/i, note: /^(নোট|note)$/i,
};

/** Undo the leading apostrophe that the export adds to neutralise spreadsheet formulas. */
const unguard = (s: string) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

/**
 * Reads a transactions CSV (the columns of `transactionsCsv`). Strict: every row must have a
 * valid date, a known type and an exact amount — a file with any bad row is rejected whole,
 * with the line numbers, so a half-imported ledger can never happen.
 */
export function parseTransactionsCsv(text: string): { rows: CsvRow[]; errors: string[] } {
  if (text.length > 20_000_000) return { rows: [], errors: [tr("ফাইল অতিরিক্ত বড়")] };
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], errors: [tr("ফাইলে কোনো লেনদেনের সারি নেই")] };
  const head = table[0].map((h) => h.trim());
  const col = {} as Record<keyof CsvRow, number>;
  for (const k of Object.keys(HEADS) as (keyof CsvRow)[]) col[k] = head.findIndex((h) => HEADS[k].test(h));
  const missing = (["date", "kind", "amount"] as const).filter((k) => col[k] < 0);
  if (missing.length) return { rows: [], errors: [tr("এটি হিসাব অ্যাপের লেনদেন CSV নয় (তারিখ, ধরন ও মোট কলাম দরকার)")] };

  const rows: CsvRow[] = [];
  const errors: string[] = [];
  const bad = (line: number, why: string) => { if (errors.length < 8) errors.push(tr("সারি {0}: {1}", line, why)); };
  table.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (k: keyof CsvRow) => (col[k] >= 0 ? unguard((r[col[k]] ?? "").trim()) : "");
    const date = normalizeDigits(get("date"));
    const kindText = get("kind").toLowerCase();
    const kind: Kind | null = /^(খরচ|expense|ব্যয়)$/.test(kindText) ? "expense" : /^(আয়|income)$/.test(kindText) ? "income" : null;
    const amount = parseTaka(get("amount"));
    const paidText = get("paid");
    const paid = paidText ? parseTaka(paidText) : amount;
    if (!isValidDate(date)) return bad(line, tr("তারিখ YYYY-MM-DD আকারে নেই"));
    if (!kind) return bad(line, tr("ধরন “খরচ” বা “আয়” হতে হবে"));
    if (!amount || amount <= 0) return bad(line, tr("মোট পরিমাণ সঠিক নয়"));
    if (paid == null || paid < 0 || paid > amount) return bad(line, tr("পরিশোধিত পরিমাণ সঠিক নয়"));
    rows.push({ date, kind, title: get("title").slice(0, 80), category: get("category").slice(0, 40), amount, paid,
      wallet: get("wallet").slice(0, 40), party: get("party").slice(0, 60), note: get("note").slice(0, 300) });
  });
  if (errors.length) return { rows: [], errors };
  return { rows, errors: [] };
}

export interface CsvMergeResult { ledger: Ledger; added: number; skipped: number; newCategories: number; newWallets: number }

/**
 * Adds CSV rows to a ledger. Rows that already exist (same date, type, title and amount) are
 * skipped, so importing the same file twice never doubles the books. Unknown categories and
 * wallets are created by name. CSV carries less than a JSON backup: a paid amount becomes one
 * payment on the transaction date, and due dates are not part of the format.
 */
export function mergeCsvRows(base: Ledger, rows: CsvRow[], now = Date.now()): CsvMergeResult {
  const l: Ledger = { ...base, wallets: [...base.wallets], categories: [...base.categories], transactions: [...base.transactions], payments: [...base.payments] };
  const key = (t: { date: string; kind: Kind; title: string; amount: number }) => `${t.date}|${t.kind}|${t.title.trim()}|${t.amount}`;
  const seen = new Set(l.transactions.filter((t) => !t.deletedAt).map(key));
  let added = 0, skipped = 0, newCategories = 0, newWallets = 0;
  const fallbackWallet = () => l.wallets.find((w) => !w.archived && w.type === "cash") ?? l.wallets.find((w) => !w.archived) ?? l.wallets[0];
  rows.forEach((r, i) => {
    const ts = now + i;
    let cat = l.categories.find((c) => c.kind === r.kind && c.name === r.category) ?? null;
    if (!cat && !r.category) cat = l.categories.find((c) => c.kind === r.kind && !c.archived && /অন্যান্য/.test(c.name)) ?? l.categories.find((c) => c.kind === r.kind && !c.archived) ?? null;
    const title = r.title || cat?.name || r.category || (r.kind === "expense" ? tr("খরচ") : tr("আয়"));
    if (seen.has(key({ ...r, title }))) { skipped++; return; }
    if (!cat) {
      cat = { id: uid(), name: r.category || (r.kind === "expense" ? tr("অন্যান্য") : tr("অন্যান্য আয়")), kind: r.kind, color: "#5B6B3A", icon: suggestIcon(r.category) ?? "tag", sortOrder: l.categories.length, archived: false, createdAt: ts, updatedAt: ts };
      l.categories.push(cat);
      newCategories++;
    }
    let walletId: string | null = null;
    if (r.paid > 0) {
      let w = r.wallet ? l.wallets.find((x) => x.name === r.wallet) : fallbackWallet();
      if (!w) {
        w = { id: uid(), name: r.wallet, type: "custom", openingPoisha: 0, color: "#37474F", archived: false, createdAt: ts, updatedAt: ts };
        l.wallets.push(w);
        newWallets++;
      }
      walletId = w.id;
    }
    const remaining = r.amount - r.paid;
    const tx: Tx = {
      id: uid(), kind: r.kind, title, amount: r.amount, categoryId: cat.id, walletId, date: r.date,
      dueDirection: remaining > 0 ? (r.kind === "expense" ? "payable" : "receivable") : null, dueDate: null,
      party: r.party || null, qtyMilli: null, unit: null, unitPrice: null, note: r.note || null, sourceTodoId: null,
      createdAt: ts, updatedAt: ts, deletedAt: null,
    };
    l.transactions.push(tx);
    if (r.paid > 0 && walletId) l.payments.push({ id: uid(), txId: tx.id, walletId, amount: r.paid, date: r.date, note: null, createdAt: ts, updatedAt: ts, deletedAt: null });
    seen.add(key(tx));
    added++;
  });
  return { ledger: { ...l, updatedAt: now }, added, skipped, newCategories, newWallets };
}
