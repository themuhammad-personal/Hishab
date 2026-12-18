/**
 * Two languages, one code path. Bangla is the source language of the app: every sentence is
 * written in Bangla in the code, and English is looked up from it.
 *
 *  - `tb(bn, en)`   an inline pair, for text written next to its translation;
 *  - `tr(bn, …)`    the Bangla sentence is the key into the English dictionary (i18n-en.ts);
 *                   `{0}`, `{1}` are filled from the arguments in either language;
 *  - `tn(name)`     names the app itself created (default wallets, categories, units) are shown
 *                   in English too — the stored data never changes.
 *
 * The language is a module-level setting kept in step with Settings by the store, exactly like
 * the digit mode in money.ts, so plain functions (dates, money, the assistant) can use it.
 */
import { EN, EN_NAMES } from "./i18n-en";

export type Lang = "bn" | "en";

let lang: Lang = "bn";

export function setLang(next: Lang) {
  lang = next;
}
export const getLang = (): Lang => lang;
export const isEn = (): boolean => lang === "en";

export function tb(bn: string, en: string): string {
  return lang === "en" ? en : bn;
}

const fill = (s: string, args: (string | number)[]) =>
  args.length ? s.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? "")) : s;

export function tr(bn: string, ...args: (string | number)[]): string {
  return fill(lang === "en" ? EN[bn] ?? bn : bn, args);
}

/** True when a Bangla sentence has an English counterpart (used by the tests). */
export const hasEnglish = (bn: string): boolean => Object.prototype.hasOwnProperty.call(EN, bn);

export function tn(name: string | null | undefined): string {
  if (!name) return "";
  return lang === "en" ? EN_NAMES[name] ?? name : name;
}
