import type { Category, Ledger, Wallet } from "./types";

/**
 * RFC 4122 v4 id from the Web Crypto CSPRNG. `crypto.randomUUID` only exists in secure
 * contexts (https/localhost) — over plain http on a LAN it is undefined — but
 * `getRandomValues` works everywhere. The id doubles as the private sync key, so it must
 * never come from Math.random.
 */
export function uid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); // non-browser fallback (tests)
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const SYNC_KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const PALETTE = [
  "#145443", "#2F628A", "#C99B48", "#A83E3E", "#6B5B95", "#3D7A5F",
  "#B5651D", "#4A6FA5", "#8A4F7D", "#5B6B3A", "#C0584A", "#37474F",
];

export function defaultWallets(): Wallet[] {
  const ts = Date.now();
  const mk = (name: string, type: Wallet["type"], color: string): Wallet => ({
    id: uid(), name, type, openingPoisha: 0, color, archived: false, createdAt: ts, updatedAt: ts,
  });
  return [mk("নগদ টাকা", "cash", "#145443"), mk("বিকাশ", "bkash", "#A83E3E"), mk("ব্যাংক হিসাব", "bank", "#2F628A")];
}

export function defaultCategories(): Category[] {
  const ts = Date.now();
  const rows: [string, Category["kind"], string, string][] = [
    ["বেতন", "income", "bank", "#145443"],
    ["ব্যবসা ও ফ্রিল্যান্স", "income", "briefcase", "#2F628A"],
    ["উপহার ও অন্যান্য আয়", "income", "gift", "#C99B48"],
    ["বাজার সদাই", "expense", "basket", "#B5651D"],
    ["মাছ ও মাংস", "expense", "utensils", "#A83E3E"],
    ["যাতায়াত ও ভাড়া", "expense", "bus", "#4A6FA5"],
    ["মাসিক বিল", "expense", "bolt", "#C99B48"],
    ["মোবাইল ও ইন্টারনেট", "expense", "phone", "#6B5B95"],
    ["স্বাস্থ্য", "expense", "heart", "#C0584A"],
    ["শিক্ষা", "expense", "book", "#3D7A5F"],
    ["পোশাক", "expense", "shirt", "#8A4F7D"],
    ["বিনোদন", "expense", "tv", "#37474F"],
    ["দোকান বাকি", "expense", "receipt", "#A83E3E"],
    ["অন্যান্য", "expense", "tag", "#5B6B3A"],
  ];
  return rows.map(([name, kind, icon, color], i) => ({
    id: uid(), name, kind, icon, color, sortOrder: i, archived: false, createdAt: ts, updatedAt: ts,
  }));
}

export function emptyLedger(): Ledger {
  return {
    schema: 1,
    wallets: defaultWallets(),
    categories: defaultCategories(),
    transactions: [],
    payments: [],
    transfers: [],
    todos: [],
    budgets: [],
    categoryBudgets: [],
    updatedAt: Date.now(),
  };
}

export const WALLET_TYPES: { value: Wallet["type"]; label: string; icon: string; color: string }[] = [
  { value: "cash", label: "নগদ টাকা", icon: "banknote", color: "#145443" },
  { value: "bkash", label: "বিকাশ", icon: "smartphone", color: "#A83E3E" },
  { value: "nagad", label: "নগদ (মোবাইল)", icon: "smartphone", color: "#C99B48" },
  { value: "rocket", label: "রকেট", icon: "smartphone", color: "#6B5B95" },
  { value: "bank", label: "ব্যাংক", icon: "bank", color: "#2F628A" },
  { value: "custom", label: "অন্য", icon: "wallet", color: "#37474F" },
];

export const UNITS = ["কেজি", "গ্রাম", "লিটার", "পিস", "হালি", "ডজন", "প্যাকেট", "বোতল"];
