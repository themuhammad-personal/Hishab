import { localizeDigits } from "./money";

export const MONTHS = [
  "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
  "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
];
export const WEEKDAYS = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহস্পতি", "শুক্র", "শনি"];

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDate(s: string | null | undefined): s is string {
  if (!s) return false;
  const m = ISO.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse as local-noon to dodge DST edges. */
export function fromISO(s: string): Date {
  const m = ISO.exec(s)!;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
}

export function todayISO(): string {
  return toISO(new Date());
}

export function addDays(s: string, n: number): string {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function daysBetween(a: string, b: string): number {
  const ms = Date.UTC(...ymd(b)) - Date.UTC(...ymd(a));
  return Math.round(ms / 86400000);
}

function ymd(s: string): [number, number, number] {
  const m = ISO.exec(s)!;
  return [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
}

export function monthKeyOf(date: string): string {
  return date.slice(0, 7);
}

export function currentMonthKey(): string {
  return monthKeyOf(todayISO());
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1, 12);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return localizeDigits(`${MONTHS[m - 1]} ${y}`);
}

export function monthName(key: string): string {
  return MONTHS[Number(key.split("-")[1]) - 1];
}

export function monthEnd(key: string): string {
  return addDays(`${shiftMonth(key, 1)}-01`, -1);
}

/** "৬ নভেম্বর" (adds the year when it isn't the current one). */
export function formatDate(s: string, withYear?: boolean): string {
  if (!isValidDate(s)) return "";
  const [y, m, d] = ymd(s);
  const showYear = withYear ?? y !== new Date().getFullYear();
  return localizeDigits(`${d} ${MONTHS[m]}${showYear ? ` ${y}` : ""}`);
}

export function formatDateLong(s: string): string {
  const d = fromISO(s);
  return `${WEEKDAYS[d.getDay()]}বার, ${formatDate(s, true)}`;
}

/** আজ / গতকাল / আগামীকাল / ৬ নভেম্বর */
export function relativeDate(s: string): string {
  const diff = daysBetween(todayISO(), s);
  if (diff === 0) return "আজ";
  if (diff === -1) return "গতকাল";
  if (diff === 1) return "আগামীকাল";
  return formatDate(s);
}

export function dueLabel(due: string): { text: string; overdue: boolean; soon: boolean } {
  const diff = daysBetween(todayISO(), due);
  if (diff < 0) return { text: `${localizeDigits(String(-diff))} দিন দেরি`, overdue: true, soon: false };
  if (diff === 0) return { text: "আজই শেষ দিন", overdue: false, soon: true };
  if (diff === 1) return { text: "আগামীকাল", overdue: false, soon: true };
  if (diff <= 3) return { text: `${localizeDigits(String(diff))} দিন বাকি`, overdue: false, soon: true };
  return { text: formatDate(due), overdue: false, soon: false };
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 4) return "শুভ রাত্রি";
  if (h < 12) return "শুভ সকাল";
  if (h < 16) return "শুভ দুপুর";
  if (h < 18) return "শুভ বিকেল";
  if (h < 20) return "শুভ সন্ধ্যা";
  return "শুভ রাত্রি";
}
