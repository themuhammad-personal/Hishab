import { poishaToDecimal } from "./money";
import { paidOf, remainingOf, type Derived } from "./accounting";
import type { Ledger } from "./types";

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
  const header = ["তারিখ", "ধরন", "শিরোনাম", "ক্যাটাগরি", "মোট (৳)", "পরিশোধিত (৳)", "বাকি (৳)", "ওয়ালেট", "দোকান/ব্যক্তি", "নোট"];
  const rows = d.active
    .filter((t) => !monthKey || t.date.startsWith(monthKey))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((t) => {
      const lastPay = (d.paymentsByTx.get(t.id) ?? []).slice(-1)[0];
      const walletId = t.walletId ?? lastPay?.walletId;
      return [
        t.date,
        t.kind === "expense" ? "খরচ" : "আয়",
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
