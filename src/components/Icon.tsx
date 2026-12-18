import { useId, type SVGProps } from "react";
import { getLang } from "@/lib/i18n";
import { ICON_GROUPS } from "@/lib/iconmap";
import { EXTRA_ICONS } from "./icon-paths";

/** Hand-picked 24px stroke icons (Lucide-style geometry). Kept inline: zero requests, themeable via currentColor. */
const P: Record<string, string> = {
  /* হিসাব's own marks */
  // the dues book: a bound ledger, money going out on one line and coming back on the next
  dues: "M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 3v18M11.5 9.5h5M14.7 7.6l1.9 1.9-1.9 1.9M16.5 14.5h-5M13.3 12.6l-1.9 1.9 1.9 1.9",
  menu: "M4 6h16M4 12h16M4 18h10",
  close: "M18 6 6 18M6 6l12 12",
  send: "M22 2 11 13M22 2l-7 20-4-9-9-4z",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM14 14h6v6h-6zM4 14h6v6H4z",
  "arrow-up": "M12 19V5M5 12l7-7 7 7",
  "wand": "M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8 19 13M17.8 6.2 19 5M3 21l9-9M12.2 6.2 11 5",
  plus: "M12 5v14M5 12h14",
  check: "M20 6 9 17l-5-5",
  "chevron-left": "m15 18-6-6 6-6",
  "chevron-right": "m9 18 6-6-6-6",
  "chevron-down": "m6 9 6 6 6-6",
  "arrow-down-left": "M17 7 7 17M17 17H7V7",
  "arrow-up-right": "M7 17 17 7M7 7h10v10",
  swap: "M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16",
  calendar: "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
  wallet: "M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v3M3 5v14a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-4M21 12v4h-4a2 2 0 0 1 0-4z",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  trash: "M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0",
  book: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5",
  basket: "M5 11h14l-1.5 9h-11zM9 11l3-7 3 7M3 11h18",
  utensils: "M7 3v8a2 2 0 0 0 2 2v8M5 3v6M9 3v6M17 21V3c-2 1-4 4-4 8 0 2 1 3 4 3",
  bus: "M5 17h14V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2zM5 11h14M8 17v2M16 17v2M8.5 14h.01M15.5 14h.01",
  receipt: "M5 3v18l2-1.5L9 21l2-1.5L13 21l2-1.5L17 21l2-1.5V3l-2 1.5L15 3l-2 1.5L11 3 9 4.5 7 3zM9 8h6M9 12h6M9 16h3",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  home: "M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6",
  heart: "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z",
  shirt: "M20.4 7.5 16 4a4 4 0 0 1-8 0L3.6 7.5l2 4 2.4-1V21h8V10.5l2.4 1z",
  phone: "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2",
  smartphone: "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2",
  gift: "M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z",
  bank: "M3 21h18M5 21V10M9 21V10M15 21V10M19 21V10M2 10l10-7 10 7z",
  banknote: "M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 12h.01M18 12h.01",
  car: "M5 17h14M3 13l2-6h14l2 6v4H3zM7 17v2M17 17v2M7.5 13.5h.01M16.5 13.5h.01",
  coffee: "M17 8h1a4 4 0 0 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM6 2v3M10 2v3M14 2v3",
  tv: "M3 7h18v12H3zM8 3l4 4 4-4",
  wifi: "M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01M2 9a15 15 0 0 1 20 0",
  droplet: "M12 2.7s7 7 7 12a7 7 0 0 1-14 0c0-5 7-12 7-12z",
  flame: "M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-3 2-4 5-4 7-1-1-2-2-2-4-2 2-4 5-4 7a7 7 0 0 0 7 7z",
  briefcase: "M3 7h18v13H3zM8 7V4h8v3M3 13h18",
  chart: "M21.2 15.9A10 10 0 1 1 8 2.8M22 12A10 10 0 0 0 12 2v10z",
  bars: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  sparkle: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.7 1.8L21.5 18.5l-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z",
  download: "M12 3v12M7 10l5 5 5-5M4 21h16",
  upload: "M12 15V3M7 8l5-5 5 5M4 21h16",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  list: "M9 6h12M9 12h12M9 18h12M3.5 6l1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2",
  tag: "M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01",
  target: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  undo: "M3 7v6h6M21 17a9 9 0 0 0-15-6.7L3 13",
  more: "M12 5h.01M12 12h.01M12 19h.01",
  filter: "M22 3H2l8 9.5V19l4 2v-8.5z",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4",
  fuel: "M3 22V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v17M3 22h10M13 10h2a2 2 0 0 1 2 2v3a2 2 0 0 0 4 0V8l-3-3M6 9h4",
  baby: "M9 12h.01M15 12h.01M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1",
  plane: "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2l-1.4 1.4 6.3 3.4-3.6 3.6-2.8-.4L2 15l4 2 2 4 1.2-.9-.4-2.8 3.6-3.6 3.4 6.3z",
  scissors: "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12",
  wrench: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z",
  bag: "M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0",
  piggy: "M19 8c0-1.5-1-2.5-2-3l1-2-3 1a8 8 0 0 0-3-.5C8 3.5 4 6 4 11c0 3 1.5 5 3 6v3h3v-2h4v2h3v-3.5c1-.8 2-2 2-3.5h2v-3zM15.5 10h.01",
  paw: "M11 5.5a1.5 2 0 1 1-3 0 1.5 2 0 0 1 3 0zM16 5.5a1.5 2 0 1 1-3 0 1.5 2 0 0 1 3 0zM20 10a1.5 2 0 1 1-3 0 1.5 2 0 0 1 3 0zM7 10a1.5 2 0 1 1-3 0 1.5 2 0 0 1 3 0zM12 11c-3 0-5 3-5 5.5 0 2 1.5 3 3 3 1 0 1.5-.5 2-.5s1 .5 2 .5c1.5 0 3-1 3-3C17 14 15 11 12 11z",
  graduation: "M22 10 12 5 2 10l10 5zM6 12v5c0 1.5 3 3 6 3s6-1.5 6-3v-5M22 10v6",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01",
  alert: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01",
  refresh: "M21 12a9 9 0 0 1-15 6.7L3 16M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M3 21v-5h5",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  copy: "M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
  ellipsis: "M5 12h.01M12 12h.01M19 12h.01",
  pen: "M12 19l7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.6 7.6M11 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5",
  device: "M22 12H2M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1zM6 16h.01M10 16h.01",
  "wifi-off": "M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-2-1.5M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8a15 15 0 0 0-11.3-3.7M12 20h.01",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2",
};

export function Icon({ name, size = 22, className, strokeWidth = 1.8, ...rest }: { name: string; size?: number; strokeWidth?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...rest}
    >
      <path d={P[name] ?? EXTRA_ICONS[name] ?? P.tag} />
    </svg>
  );
}

/** True when an icon of this name can be drawn (older ledgers may carry names from any version). */
export const iconExists = (name: string) => name in P || name in EXTRA_ICONS;

/** Every icon a category can carry (see ICON_GROUPS for how they are grouped in the picker). */
export const CATEGORY_ICONS = ICON_GROUPS.flatMap((g) => g.icons);

/** ৳ — the taka sign, drawn from Noto Serif Bengali so it never depends on a system font. */
const TAKA = "M295 12Q256 12 223.0 29.5Q190 47 170.0 78.0Q150 109 150 150V673L184 669Q183 655 177.0 641.5Q171 628 158.5 620.0Q146 612 124 612Q94 612 74.0 632.0Q54 652 54 684Q54 717 75.0 738.5Q96 760 133 760Q178 760 202.0 730.5Q226 701 226 650V151Q226 126 241.0 112.0Q256 98 280 98Q312 98 343.5 122.5Q375 147 397.0 191.5Q419 236 421 296L463 263Q451 250 438.0 242.0Q425 234 404 234Q362 234 339.5 258.5Q317 283 317 323Q317 360 342.5 387.5Q368 415 415 415Q446 415 471.5 401.5Q497 388 513.0 358.5Q529 329 529 282Q529 232 511.0 184.0Q493 136 460.0 97.0Q427 58 385.0 35.0Q343 12 295 12ZM68 470 30 533H515L550 470Z";

/**
 * App mark: the টাকার থলি — a knotted money pouch stamped with ৳, coins at its foot, on a
 * peacock-teal wash. The pouch is the oldest picture of "money kept": the trader's purse,
 * the treasury's sack.
 */
export function Logo({ size = 40 }: { size?: number }) {
  // unique gradient ids: a copy inside a hidden layout must never be the one another copy points at
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}b`} x2=".55" y2="1"><stop stopColor="#1d7183" /><stop offset="1" stopColor="#082f3a" /></linearGradient>
        <linearGradient id={`${id}p`} x2=".3" y2="1"><stop stopColor="#f7d98c" /><stop offset=".55" stopColor="#dda53a" /><stop offset="1" stopColor="#a86c12" /></linearGradient>
        <radialGradient id={`${id}g`} cx=".34" cy=".28" r=".9"><stop stopColor="#fff2c4" /><stop offset=".5" stopColor="#e3b446" /><stop offset="1" stopColor="#9a6a10" /></radialGradient>
      </defs>
      <rect width="100" height="100" rx="23" fill={`url(#${id}b)`} />
      <path d="M-6 30Q24 6 60 16T110 8V-6H-6Z" fill="#7fd0d8" opacity=".16" />
      <path d="M-6 96Q30 78 64 88T110 80V110H-6Z" fill="#031d25" opacity=".35" />
      <path d="M38 37C31 27 39 21 45 26C46 19 54 19 55 26C61 21 69 27 62 37Z" fill="#f3cf78" />
      <path d="M31 51C21 62 20 81 35 86H65C80 81 79 62 69 51C65 46 62 42 61 39H39C38 42 35 46 31 51Z" fill={`url(#${id}p)`} />
      <path d="M33 54C27 62 26 74 33 81" fill="none" stroke="#fff3c9" strokeOpacity=".55" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="37" y="36.5" width="26" height="5.5" rx="2.75" fill="#a8301f" />
      <path d="M61 41.5L67 49M39 41.5L34 48" stroke="#a8301f" strokeWidth="2.2" strokeLinecap="round" />
      <g transform="translate(39.5 79.6) scale(.036 -.036)" fill="#0a3340"><path d={TAKA} /></g>
      <ellipse cx="79" cy="85" rx="10" ry="4.2" fill="#7a5208" /><ellipse cx="79" cy="82.5" rx="10" ry="4.2" fill={`url(#${id}g)`} />
      <ellipse cx="80.5" cy="78" rx="9" ry="3.8" fill="#7a5208" /><ellipse cx="80.5" cy="75.7" rx="9" ry="3.8" fill={`url(#${id}g)`} />
      <ellipse cx="21" cy="87" rx="8" ry="3.4" fill="#7a5208" /><ellipse cx="21" cy="85" rx="8" ry="3.4" fill={`url(#${id}g)`} />
    </svg>
  );
}

/** The letters of the name and the mark each gives way to — as in the হিসাব repository. */
const MARKS: Record<"bn" | "en", [string, string][]> = {
  bn: [["হি", "coins"], ["সা", "wallet"], ["ব", "basket"]],
  en: [["H", "coins"], ["i", "banknote"], ["s", "scale"], ["h", "wallet"], ["a", "piggy"], ["b", "basket"]],
};

/**
 * The animated wordmark (“হিসাব” / “Hishab”): each letter tilts away in a calm wave to show
 * coins, a wallet, the scale, a savings bank, the market basket — with a four-pointed golden
 * glint — and settles back.
 */
export function Wordmark({ className, animated }: { className?: string; animated?: boolean }) {
  const lang = getLang();
  return (
    <span className={`mast-brand ${className ?? ""}`} data-lang={lang} data-animated={animated ? "true" : undefined} role="img" aria-label={lang === "en" ? "Hishab" : "হিসাব"}>
      {MARKS[lang].map(([glyph, icon], i) => (
        <span key={`${lang}-${i}`} className="mast-glyph" aria-hidden="true" style={{ ["--slot" as string]: i }}>
          <span>{glyph}</span>
          {animated && <span className="mast-mark"><Icon name={icon} strokeWidth={2.1} /></span>}
        </span>
      ))}
    </span>
  );
}
