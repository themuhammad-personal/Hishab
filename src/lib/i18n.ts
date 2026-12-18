import type { Lang, WalletType } from "./types";

let activeLang: Lang = "bn";

export function setLang(lang: Lang) {
  activeLang = lang;
}

export function getLang(): Lang {
  return activeLang;
}

/** Pick Bengali or English copy cleanly based on current app language. */
export function pickLang(bn: string, en: string, lang: Lang = activeLang): string {
  return lang === "en" ? en : bn;
}

/** Display names for built-in default categories in English (stored names stay intact). */
const DEFAULT_CAT_EN: Record<string, string> = {
  "বেতন": "Salary",
  "ব্যবসা ও ফ্রিল্যান্স": "Business & Freelance",
  "উপহার ও অন্যান্য আয়": "Gifts & Other Income",
  "বাজার সদাই": "Groceries & Bazar",
  "মাছ ও মাংস": "Fish & Meat",
  "যাতায়াত ও ভাড়া": "Transport & Fare",
  "মাসিক বিল": "Utility Bills",
  "মোবাইল ও ইন্টারনেট": "Mobile & Internet",
  "স্বাস্থ্য": "Health & Medicine",
  "শিক্ষা": "Education",
  "পোশাক": "Clothing",
  "বিনোদন": "Leisure & Culture",
  "দোকান বাকি": "Shop Credit",
  "অন্যান্য": "Other",
};

const DEFAULT_WALLET_EN: Record<string, string> = {
  "নগদ টাকা": "Cash in Hand",
  "বিকাশ": "bKash",
  "নগদ": "Nagad",
  "রকেট": "Rocket",
  "ব্যাংক হিসাব": "Bank Account",
};

const WALLET_TYPE_EN: Record<WalletType, string> = {
  cash: "Cash",
  bkash: "bKash",
  nagad: "Nagad (Mobile)",
  rocket: "Rocket",
  bank: "Bank",
  custom: "Custom",
};

const UNIT_EN: Record<string, string> = {
  "কেজি": "kg",
  "গ্রাম": "g",
  "লিটার": "L",
  "পিস": "pcs",
  "হালি": "hali (4)",
  "ডজন": "dozen",
  "প্যাকেট": "pack",
  "বোতল": "bottle",
};

export function displayCatName(name: string, lang: Lang = activeLang): string {
  return lang === "en" ? (DEFAULT_CAT_EN[name] ?? name) : name;
}

export function displayWalletName(name: string, lang: Lang = activeLang): string {
  return lang === "en" ? (DEFAULT_WALLET_EN[name] ?? name) : name;
}

export function displayWalletType(type: WalletType, bnLabel: string, lang: Lang = activeLang): string {
  return lang === "en" ? WALLET_TYPE_EN[type] : bnLabel;
}

export function displayUnit(unit: string | null | undefined, lang: Lang = activeLang): string {
  if (!unit) return "";
  return lang === "en" ? (UNIT_EN[unit] ?? unit) : unit;
}
