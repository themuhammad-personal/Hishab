import { isEn } from "./i18n";
import type { DigitMode } from "./types";

const BN = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
let digitMode: DigitMode = "bn";

export function setDigitMode(mode: DigitMode) {
  digitMode = mode;
}

export function getDigitMode() {
  return digitMode;
}

/** Convert any Bengali digits in a string to ASCII digits. */
export function normalizeDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
}

/** Render ASCII digits according to the user's digit preference. */
export function localizeDigits(input: string): string {
  if (digitMode === "en") return input;
  return input.replace(/[0-9]/g, (d) => BN[Number(d)]);
}

/** Indian-style grouping (12,34,567), as used in Bangladesh. */
export function groupIndian(n: number): string {
  const s = String(Math.trunc(Math.abs(n)));
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

export function formatNumber(n: number): string {
  return localizeDigits(groupIndian(n));
}

/** Format poisha as ৳১২,৫০০ (decimals only if present). */
export function formatMoney(poisha: number, opts?: { sign?: boolean; symbol?: boolean }): string {
  const symbol = opts?.symbol === false ? "" : "৳";
  const neg = poisha < 0;
  const abs = Math.abs(Math.round(poisha));
  const taka = Math.floor(abs / 100);
  const paisa = abs % 100;
  let body = groupIndian(taka);
  if (paisa) body += "." + String(paisa).padStart(2, "0");
  const sign = neg ? "−" : opts?.sign ? "+" : "";
  return localizeDigits(`${sign}${symbol}${body}`);
}

/** Compact: ৳১.২ লাখ / ৳৩৫ হাজার, for chart labels. */
export function formatCompact(poisha: number, short = false): string {
  const taka = Math.abs(poisha) / 100;
  const en = isEn();
  // `short` is for places a word will not fit, such as the label over one bar of a chart
  const unit = (long: string, bn: string, latin: string) => (en ? latin : short ? bn : ` ${long}`);
  if (taka >= 10000000) return localizeDigits(`৳${trim(taka / 10000000)}${unit("কোটি", "কো", " crore")}`);
  if (taka >= 100000) return localizeDigits(`৳${trim(taka / 100000)}${unit("লাখ", "লা", " lakh")}`);
  if (taka >= 1000) return localizeDigits(`৳${trim(taka / 1000)}${unit("হাজার", "হা", "K")}`);
  return localizeDigits(`৳${Math.round(taka)}`);
}

function trim(n: number) {
  return String(Math.round(n * 10) / 10);
}

/**
 * Parse user input like "১,২৫০.৫০" into poisha without touching binary floats.
 * Returns null for empty/invalid input. More than two decimals is rejected.
 */
export function parseTaka(input: string): number | null {
  const s = normalizeDigits(input).replace(/[,\s৳]/g, "");
  if (!s) return null;
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  const poisha = Number(whole) * 100 + Number(frac.padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(poisha) || poisha > 99_999_999_999_99) return null;
  return poisha;
}

/** Poisha → editable plain text ("1250.5"), always ASCII for inputs. */
export function poishaToInput(poisha: number | null | undefined): string {
  if (poisha == null) return "";
  const taka = Math.floor(poisha / 100);
  const paisa = poisha % 100;
  if (!paisa) return String(taka);
  return `${taka}.${String(paisa).padStart(2, "0").replace(/0$/, "")}`;
}

/** Quantity is stored in thousandths (milli) so "2.5 kg" is exact. */
export function parseQuantity(input: string): number | null {
  const s = normalizeDigits(input).replace(/[,\s]/g, "");
  if (!s) return null;
  if (!/^\d+(\.\d{0,3})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  const milli = Number(w) * 1000 + Number(f.padEnd(3, "0") || "0");
  return milli > 0 && Number.isSafeInteger(milli) ? milli : null;
}

export function milliToInput(m: number | null | undefined): string {
  if (m == null) return "";
  const w = Math.floor(m / 1000);
  const f = m % 1000;
  if (!f) return String(w);
  return `${w}.${String(f).padStart(3, "0").replace(/0+$/, "")}`;
}

export function formatQuantity(m: number): string {
  return localizeDigits(milliToInput(m));
}

/**
 * qty (milli) × unit price (poisha) → total poisha, rounded half-up. The product can exceed
 * 2^53 for absurd inputs, so it is computed with BigInt; returns null if the result is not a
 * safe integer (callers must treat that as invalid input).
 */
export function lineTotal(qtyMilli: number, unitPrice: number): number | null {
  const total = (BigInt(Math.trunc(qtyMilli)) * BigInt(Math.trunc(unitPrice)) + BigInt(500)) / BigInt(1000);
  return total <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(total) : null;
}

/** Poisha → exact decimal text with two places ("1250.50"), no floats involved. */
export function poishaToDecimal(poisha: number): string {
  const neg = poisha < 0 ? "-" : "";
  const abs = Math.abs(Math.round(poisha));
  return `${neg}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * Exact "decimal text × factor → poisha" (e.g. "1.15" × 100000 taka-per-unit). Returns null when
 * the result would need a fraction of a poisha or is not a safe integer.
 */
export function scaleToPoisha(whole: string, frac: string, takaFactor: number): number | null {
  if (!/^\d+$/.test(whole) || (frac && !/^\d+$/.test(frac))) return null;
  const num = BigInt(whole + frac) * BigInt(takaFactor) * BigInt(100);
  const den = BigInt(10) ** BigInt(frac.length);
  if (num % den !== BigInt(0)) return null;
  const v = num / den;
  return v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : null;
}
