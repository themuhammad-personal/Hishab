import { isEn } from "./i18n";
import { localizeDigits } from "./money";

export const MONTHS = [
  "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
  "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
];
export const WEEKDAYS = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহস্পতি", "শুক্র", "শনি"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_EN_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const monthNames = () => (isEn() ? MONTHS_EN : MONTHS);
/** Short weekday name (রবি / Sun) for day index 0–6. */
export const weekday = (i: number) => (isEn() ? WEEKDAYS_EN : WEEKDAYS)[i];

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
  return localizeDigits(`${monthNames()[m - 1]} ${y}`);
}

export function monthName(key: string): string {
  return monthNames()[Number(key.split("-")[1]) - 1];
}

export function monthEnd(key: string): string {
  return addDays(`${shiftMonth(key, 1)}-01`, -1);
}

/** "৬ নভেম্বর" (adds the year when it isn't the current one). */
export function formatDate(s: string, withYear?: boolean): string {
  if (!isValidDate(s)) return "";
  const [y, m, d] = ymd(s);
  const showYear = withYear ?? y !== new Date().getFullYear();
  return localizeDigits(`${d} ${monthNames()[m]}${showYear ? ` ${y}` : ""}`);
}

export function formatDateLong(s: string): string {
  const d = fromISO(s);
  return isEn() ? `${WEEKDAYS_EN_LONG[d.getDay()]}, ${formatDate(s, true)}` : `${WEEKDAYS[d.getDay()]}বার, ${formatDate(s, true)}`;
}

/** আজ / গতকাল / আগামীকাল / ৬ নভেম্বর */
export function relativeDate(s: string): string {
  const diff = daysBetween(todayISO(), s);
  const en = isEn();
  if (diff === 0) return en ? "Today" : "আজ";
  if (diff === -1) return en ? "Yesterday" : "গতকাল";
  if (diff === 1) return en ? "Tomorrow" : "আগামীকাল";
  return formatDate(s);
}

export function dueLabel(due: string): { text: string; overdue: boolean; soon: boolean } {
  const diff = daysBetween(todayISO(), due);
  const en = isEn();
  const n = localizeDigits(String(Math.abs(diff)));
  if (diff < 0) return { text: en ? `${n} ${diff === -1 ? "day" : "days"} late` : `${n} দিন দেরি`, overdue: true, soon: false };
  if (diff === 0) return { text: en ? "Due today" : "আজই শেষ দিন", overdue: false, soon: true };
  if (diff === 1) return { text: en ? "Tomorrow" : "আগামীকাল", overdue: false, soon: true };
  if (diff <= 3) return { text: en ? `${n} days left` : `${n} দিন বাকি`, overdue: false, soon: true };
  return { text: formatDate(due), overdue: false, soon: false };
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  const en = isEn();
  if (h < 4) return en ? "Good night" : "শুভ রাত্রি";
  if (h < 12) return en ? "Good morning" : "শুভ সকাল";
  if (h < 16) return en ? "Good afternoon" : "শুভ দুপুর";
  if (h < 18) return en ? "Good afternoon" : "শুভ বিকেল";
  if (h < 20) return en ? "Good evening" : "শুভ সন্ধ্যা";
  return en ? "Good night" : "শুভ রাত্রি";
}

const BN_MONTHS_EN = ["Boishakh", "Joishtho", "Asharh", "Srabon", "Bhadro", "Ashwin", "Kartik", "Ogrohayon", "Poush", "Magh", "Falgun", "Choitro"];
const BN_MONTHS = ["বৈশাখ", "জ্যৈষ্ঠ", "আষাঢ়", "শ্রাবণ", "ভাদ্র", "আশ্বিন", "কার্তিক", "অগ্রহায়ণ", "পৌষ", "মাঘ", "ফাল্গুন", "চৈত্র"];

/**
 * Bangla calendar (বঙ্গাব্দ) as revised in Bangladesh in 2019: the year starts on 14 April;
 * the first six months have 31 days, the next four 30, ফাল্গুন 29 (30 in a Gregorian leap
 * year) and চৈত্র 30. So 16 December is always ১ পৌষ and 14 February ১ ফাল্গুন.
 */
export function banglaDate(s: string): { day: number; month: string; year: number; text: string } {
  const [y, m, d] = ymd(s);
  const startYear = m > 3 || (m === 3 && d >= 14) ? y : y - 1;
  let rest = Math.round((Date.UTC(y, m, d) - Date.UTC(startYear, 3, 14)) / 86400000);
  const leap = (n: number) => (n % 4 === 0 && n % 100 !== 0) || n % 400 === 0;
  const lengths = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, leap(startYear + 1) ? 30 : 29, 30];
  let i = 0;
  while (i < 11 && rest >= lengths[i]) rest -= lengths[i++];
  const year = startYear - 593;
  return { day: rest + 1, month: BN_MONTHS[i], year, text: localizeDigits(isEn() ? `${rest + 1} ${BN_MONTHS_EN[i]} ${year} BS` : `${rest + 1} ${BN_MONTHS[i]} ${year} বঙ্গাব্দ`) };
}

/** Time of day used for the painted scene and the greeting. */
export function isNight(now = new Date()): boolean {
  const h = now.getHours();
  return h >= 19 || h < 5;
}
