"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, type ReactNode } from "react";
import { dueItems, openDueTotals } from "@/lib/accounting";
import { formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";
import { AssistantHost } from "./AssistantPanel";
import { Icon, Logo } from "./Icon";
import { Sheets, ConfirmDialog, Toasts } from "./Sheets";
import { Sheet, Skeleton, cx } from "./ui";

type NavItem = { href: string; label: string; icon: string };

/** Sidebar (desktop) groups. The assistant is not a page — it is a panel, so it is not listed here. */
const GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "দৈনন্দিন",
    items: [
      { href: "/", label: "হোম", icon: "home" },
      { href: "/transactions", label: "লেনদেন", icon: "list" },
      { href: "/dues", label: "বাকির খাতা", icon: "receipt" },
      { href: "/wallets", label: "ওয়ালেট", icon: "wallet" },
    ],
  },
  {
    title: "পরিকল্পনা",
    items: [
      { href: "/shopping", label: "কেনার তালিকা", icon: "basket" },
      { href: "/budget", label: "বাজেট", icon: "target" },
      { href: "/reports", label: "রিপোর্ট", icon: "chart" },
      { href: "/categories", label: "ক্যাটাগরি", icon: "tag" },
    ],
  },
];

/** What the mobile dock does not already show. */
const MORE: NavItem[] = [
  { href: "/wallets", label: "ওয়ালেট", icon: "wallet" },
  { href: "/shopping", label: "কেনার তালিকা", icon: "basket" },
  { href: "/budget", label: "বাজেট", icon: "target" },
  { href: "/reports", label: "রিপোর্ট", icon: "chart" },
  { href: "/categories", label: "ক্যাটাগরি", icon: "tag" },
  { href: "/settings", label: "সেটিংস", icon: "settings" },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

function useDueCount() {
  const { derived } = useApp();
  const open = useMemo(() => openDueTotals(dueItems(derived)), [derived]);
  return open.payableCount + open.receivableCount;
}

export function SyncBadge({ compact }: { compact?: boolean }) {
  const { sync, syncNow } = useApp();
  const m = {
    local: { t: "লোকাল", icon: "cloud-off", c: "bg-primarysoft text-primary" },
    syncing: { t: "সিঙ্ক হচ্ছে…", icon: "refresh", c: "bg-bluesoft text-blue" },
    synced: { t: "সিঙ্ক হয়েছে", icon: "cloud", c: "bg-primarysoft text-primary" },
    failed: { t: "সিঙ্ক হয়নি — আবার চেষ্টা", icon: "alert", c: "bg-rosesoft text-rose" },
    offline: { t: "অফলাইন", icon: "cloud-off", c: "bg-goldsoft text-goldink" },
  }[sync];
  return (
    <button
      type="button"
      onClick={syncNow}
      title={sync === "failed" ? "আবার চেষ্টা করুন" : "ডেটা এই ডিভাইসেই আগে সংরক্ষিত হয়"}
      className={cx("inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold", m.c)}
    >
      <Icon name={m.icon} size={16} className={sync === "syncing" ? "animate-[spin_1.2s_linear_infinite]" : ""} />
      {!compact && m.t}
      {compact && <span className="sr-only">{m.t}</span>}
    </button>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="হিসাব — হোমে যান">
      <Logo size={40} />
      <span className="leading-none">
        <span className="block text-[24px] font-bold tracking-tight">হিসাব</span>
        <span className="mt-0.5 block text-[10.5px] font-medium tracking-[0.22em] text-muted">HISHAB</span>
      </span>
    </Link>
  );
}

function SideNav() {
  const path = usePathname();
  const dueCount = useDueCount();
  const link = (n: NavItem) => {
    const active = isActive(path, n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-current={active ? "page" : undefined}
        className={cx(
          "group relative flex h-11 items-center gap-3 rounded-[12px] px-3 text-[15.5px] font-semibold transition-colors",
          active ? "bg-primarysoft text-primary" : "text-ink/75 hover:bg-surface2 hover:text-ink",
        )}
      >
        {active && <span className="absolute -left-4 top-2.5 h-6 w-1 rounded-r-full bg-primary" aria-hidden="true" />}
        <Icon name={n.icon} size={20} strokeWidth={active ? 2.1 : 1.8} />
        <span className="flex-1">{n.label}</span>
        {n.href === "/dues" && dueCount > 0 && (
          <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-rose px-1.5 text-[11.5px] font-bold text-paper">{formatNumber(dueCount)}</span>
        )}
      </Link>
    );
  };
  return (
    <nav aria-label="প্রধান মেনু" className="flex flex-col gap-5">
      {GROUPS.map((g) => (
        <div key={g.title}>
          <p className="mb-1 px-3 text-[11.5px] font-semibold tracking-[0.14em] text-muted">{g.title}</p>
          <div className="flex flex-col gap-0.5">{g.items.map(link)}</div>
        </div>
      ))}
    </nav>
  );
}

/** Floating dock: the assistant sits in the thumb's natural resting spot, centre-bottom. */
function Dock() {
  const path = usePathname();
  const dueCount = useDueCount();
  const { menuOpen, setMenuOpen, openAssistant, assistantOpen } = useApp();
  const tab = (href: string, label: string, icon: string, badge = 0) => {
    const active = isActive(path, href);
    return (
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cx("relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold transition active:scale-90", active ? "text-primary" : "text-muted")}
      >
        <span className={cx("grid h-7 w-12 place-items-center rounded-full transition-colors", active && "bg-primarysoft")}>
          <Icon name={icon} size={21} strokeWidth={active ? 2.2 : 1.8} />
        </span>
        {label}
        {badge > 0 && (
          <span className="num absolute right-[calc(50%-24px)] top-1 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-rose px-1 text-[10.5px] font-bold leading-none text-paper">{formatNumber(badge)}</span>
        )}
      </Link>
    );
  };
  return (
    <nav
      aria-label="নিচের মেনু"
      className="dock no-print fixed inset-x-3 bottom-[calc(0.65rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-[460px] rounded-[26px] border border-line bg-surface/92 px-1.5 backdrop-blur-xl lg:hidden"
    >
      <div className="flex items-center">
        {tab("/", "হোম", "home")}
        {tab("/transactions", "লেনদেন", "list")}
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            onClick={() => openAssistant()}
            aria-label="সহকারী খুলুন"
            aria-expanded={assistantOpen}
            className="assistant-orb -mt-7 grid h-[62px] w-[62px] place-items-center rounded-full text-onprimary ring-[5px] ring-[var(--paper)] transition active:scale-90"
          >
            <Icon name="sparkle" size={27} strokeWidth={2} />
          </button>
        </div>
        {tab("/dues", "বাকি", "receipt", dueCount)}
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-expanded={menuOpen}
          aria-haspopup="dialog"
          className="flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold text-muted transition active:scale-90"
        >
          <span className="grid h-7 w-12 place-items-center"><Icon name="grid" size={21} strokeWidth={1.8} /></span>
          আরও
        </button>
      </div>
    </nav>
  );
}

/** "আরও" rises from the bottom like every other sheet in the app. */
function MoreSheet() {
  const { menuOpen, setMenuOpen } = useApp();
  const path = usePathname();
  if (!menuOpen) return null;
  return (
    <Sheet title="আরও" subtitle="বাকি সব বিভাগ" onClose={() => setMenuOpen(false)}>
      <div className="grid grid-cols-3 gap-2.5 pb-2">
        {MORE.map((n) => {
          const active = isActive(path, n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setMenuOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-[20px] border px-2 text-center text-[13.5px] font-semibold transition active:scale-95",
                active ? "border-primary/40 bg-primarysoft text-primary" : "border-line bg-surface text-ink",
              )}
            >
              <span className={cx("grid h-11 w-11 place-items-center rounded-2xl", active ? "bg-paper" : "bg-primarysoft text-primary")}><Icon name={n.icon} size={22} /></span>
              {n.label}
            </Link>
          );
        })}
      </div>
    </Sheet>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { ready, setMenuOpen, openSheet, openAssistant, assistantOpen, sheet } = useApp();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => setMenuOpen(false), [path, setMenuOpen]);

  // launcher shortcut (manifest) → /transactions?new=1 opens the quick-add sheet
  useEffect(() => {
    if (!ready) return;
    if (new URLSearchParams(window.location.search).get("new") === "1") {
      openSheet({ type: "entry" });
      router.replace(path);
    }
  }, [ready, openSheet, router, path]);

  // keyboard: N = new entry, A = assistant (desktop quick actions)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (assistantOpen || sheet) return;
      const k = e.key.toLowerCase();
      if (k === "n") { e.preventDefault(); openSheet({ type: "entry" }); }
      else if (k === "a") { e.preventDefault(); openAssistant(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSheet, openAssistant, assistantOpen, sheet]);

  // One contextual add-button per page. "entry" pages already have the sidebar's button on desktop.
  const fab = (() => {
    if (path === "/" || path.startsWith("/transactions")) return { label: "নতুন হিসাব", entry: true, run: () => openSheet({ type: "entry" }) };
    if (path.startsWith("/dues")) return { label: "নতুন বাকি", entry: false, run: () => openSheet({ type: "entry", direction: "payable" }) };
    if (path.startsWith("/wallets")) return { label: "নতুন ওয়ালেট", entry: false, run: () => openSheet({ type: "wallet" }) };
    if (path.startsWith("/shopping")) return { label: "নতুন আইটেম", entry: false, run: () => openSheet({ type: "todo" }) };
    if (path.startsWith("/categories")) return { label: "নতুন ক্যাটাগরি", entry: false, run: () => openSheet({ type: "category" }) };
    return null;
  })();

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-onprimary">
        মূল অংশে যান
      </a>

      {/* desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[272px] flex-col border-r border-line bg-paper px-4 pb-5 pt-6 lg:flex">
        <div className="px-2"><Brand /></div>

        <div className="mt-6 grid gap-2">
          <button
            type="button"
            onClick={() => openSheet({ type: "entry" })}
            className="flex h-12 items-center gap-2.5 rounded-[14px] bg-primary px-4 text-[15.5px] font-bold text-onprimary shadow-[0_10px_20px_-12px_var(--primary)] transition hover:brightness-110 active:scale-[0.98]"
          >
            <Icon name="plus" size={20} strokeWidth={2.3} />
            <span className="flex-1 text-left">নতুন হিসাব</span>
            <kbd className="rounded-md bg-white/15 px-1.5 text-[11.5px] font-semibold">N</kbd>
          </button>
          <button
            type="button"
            onClick={() => openAssistant()}
            className="flex h-12 items-center gap-2.5 rounded-[14px] border border-line bg-surface px-4 text-[15.5px] font-semibold transition hover:bg-surface2 active:scale-[0.98]"
          >
            <span className="assistant-orb grid h-7 w-7 place-items-center rounded-full text-onprimary"><Icon name="sparkle" size={15} /></span>
            <span className="flex-1 text-left">সহকারীকে বলুন</span>
            <kbd className="rounded-md border border-line px-1.5 text-[11.5px] font-semibold text-muted">A</kbd>
          </button>
        </div>

        <div className="mt-7 flex-1 overflow-y-auto pr-1"><SideNav /></div>

        <div className="mt-3 space-y-2 border-t border-line pt-3">
          <Link
            href="/settings"
            aria-current={isActive(path, "/settings") ? "page" : undefined}
            className={cx("flex h-11 items-center gap-3 rounded-[12px] px-3 text-[15.5px] font-semibold transition-colors", isActive(path, "/settings") ? "bg-primarysoft text-primary" : "text-ink/75 hover:bg-surface2")}
          >
            <Icon name="settings" size={20} /> সেটিংস
          </Link>
          <div className="px-1"><SyncBadge /></div>
        </div>
      </aside>

      {/* mobile top bar */}
      <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-line/70 bg-paper/90 px-4 backdrop-blur-md lg:hidden">
        <Brand />
        <div className="flex items-center gap-1.5">
          <SyncBadge compact />
          <Link
            href="/settings"
            aria-label="সেটিংস"
            className={cx("grid h-10 w-10 place-items-center rounded-full transition", isActive(path, "/settings") ? "bg-primarysoft text-primary" : "text-muted hover:bg-surface2")}
          >
            <Icon name="settings" size={21} />
          </Link>
        </div>
      </header>

      <main id="main" className="lg:pl-[272px]">
        <div className="mx-auto w-full max-w-[760px] px-4 pb-44 pt-5 sm:px-6 lg:pb-36 lg:pt-10">
          {ready ? <div key={path} className="anim-rise">{children}</div> : (
            <div className="space-y-4" aria-busy="true" aria-label="লোড হচ্ছে">
              <Skeleton className="h-10 w-48" />
              <Skeleton className="h-52" />
              <div className="grid grid-cols-2 gap-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
              <Skeleton className="h-24" />
            </div>
          )}
        </div>
      </main>

      {ready && fab && (
        <button
          type="button"
          onClick={fab.run}
          className={cx(
            "no-print anim-pop fixed bottom-[calc(6.4rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex h-12 items-center gap-2 rounded-[16px] bg-primary px-4 text-[15px] font-bold text-onprimary shadow-[0_12px_24px_-10px_var(--primary)] transition hover:brightness-110 active:scale-95 sm:right-8 lg:bottom-8 lg:h-14 lg:px-5 lg:text-[16px]",
            fab.entry && "lg:hidden",
          )}
        >
          <Icon name="plus" size={21} strokeWidth={2.3} />
          {fab.label}
        </button>
      )}

      {ready && <Dock />}
      {ready && <MoreSheet />}
      {ready && <Sheets onNavigate={(href) => router.push(href)} />}
      {ready && <AssistantHost />}
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}
