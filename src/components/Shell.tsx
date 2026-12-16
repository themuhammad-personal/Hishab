"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useBackClose } from "@/lib/backstack";
import { dueItems, openDueTotals } from "@/lib/accounting";
import { formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";
import { Icon, Logo } from "./Icon";
import { Sheets, ConfirmDialog, Toasts } from "./Sheets";
import { Skeleton, cx } from "./ui";

const NAV = [
  { href: "/", label: "হোম", icon: "home" },
  { href: "/transactions", label: "লেনদেন", icon: "list" },
  { href: "/dues", label: "বাকির খাতা", icon: "receipt" },
  { href: "/wallets", label: "ওয়ালেট", icon: "wallet" },
  { href: "/shopping", label: "কেনার তালিকা", icon: "basket" },
  { href: "/budget", label: "বাজেট", icon: "target" },
  { href: "/reports", label: "রিপোর্ট", icon: "chart" },
  { href: "/categories", label: "ক্যাটাগরি", icon: "tag" },
  { href: "/assistant", label: "সহকারী", icon: "sparkle" },
  { href: "/settings", label: "সেটিংস", icon: "settings" },
];

export function SyncBadge({ compact }: { compact?: boolean }) {
  const { sync, syncNow } = useApp();
  const m = {
    local: { t: "লোকাল", icon: "cloud-off", c: "bg-primarysoft text-primary" },
    syncing: { t: "সিঙ্ক হচ্ছে…", icon: "refresh", c: "bg-bluesoft text-blue" },
    synced: { t: "সিঙ্ক হয়েছে", icon: "cloud", c: "bg-primarysoft text-primary" },
    failed: { t: "সিঙ্ক হয়নি", icon: "alert", c: "bg-rosesoft text-rose" },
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

function NavList({ onNavigate }: { onNavigate?: (href: string) => void }) {
  const path = usePathname();
  const { derived, ledger } = useApp();
  const open = useMemo(() => openDueTotals(dueItems(derived)), [derived]);
  const dueCount = open.payableCount + open.receivableCount;
  void ledger;
  return (
    <nav aria-label="প্রধান মেনু" className="flex flex-col gap-1">
      {NAV.map((n) => {
        const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => onNavigate?.(n.href)}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex h-12 items-center gap-3 rounded-[14px] px-3.5 text-[16px] font-semibold transition",
              active ? "bg-primarysoft text-primary" : "text-ink/80 hover:bg-surface2",
            )}
          >
            <Icon name={n.icon} size={21} />
            <span className="flex-1">{n.label}</span>
            {n.href === "/dues" && dueCount > 0 && (
              <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-rose px-1.5 text-[12px] font-bold text-paper">{formatNumber(dueCount)}</span>
            )}
          </Link>
        );
      })}
    </nav>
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

function BottomNav() {
  const path = usePathname();
  const { derived, menuOpen, setMenuOpen, openSheet } = useApp();
  const open = useMemo(() => openDueTotals(dueItems(derived)), [derived]);
  const dueCount = open.payableCount + open.receivableCount;
  const tab = (href: string, label: string, icon: string, badge = 0) => {
    const active = href === "/" ? path === "/" : path.startsWith(href);
    return (
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cx("relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold transition active:scale-95", active ? "text-primary" : "text-muted")}
      >
        <span className={cx("grid h-7 w-14 place-items-center rounded-full transition-colors", active && "bg-primarysoft")}>
          <Icon name={icon} size={22} strokeWidth={active ? 2.2 : 1.8} />
        </span>
        {label}
        {badge > 0 && (
          <span className="num absolute right-[calc(50%-26px)] top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rose px-1 text-[11px] font-bold leading-none text-paper">{formatNumber(badge)}</span>
        )}
      </Link>
    );
  };
  return (
    <nav aria-label="নিচের মেনু" className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
      <div className="mx-auto flex max-w-[560px] items-center px-1">
        {tab("/", "হোম", "home")}
        {tab("/transactions", "লেনদেন", "list")}
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            onClick={() => openSheet({ type: "entry" })}
            aria-label="নতুন হিসাব যোগ করুন"
            className="-mt-5 grid h-14 w-14 place-items-center rounded-[18px] bg-primary text-onprimary shadow-[0_8px_18px_-8px_var(--primary)] transition active:scale-90"
          >
            <Icon name="plus" size={26} strokeWidth={2.4} />
          </button>
        </div>
        {tab("/dues", "বাকি", "receipt", dueCount)}
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-expanded={menuOpen}
          className="flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold text-muted transition active:scale-95"
        >
          <span className="grid h-7 w-14 place-items-center"><Icon name="menu" size={22} strokeWidth={1.8} /></span>
          আরও
        </button>
      </div>
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { ready, menuOpen, setMenuOpen, openSheet } = useApp();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => setMenuOpen(false), [path, setMenuOpen]);
  useBackClose(menuOpen, () => setMenuOpen(false));

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen, setMenuOpen]);

  // launcher shortcut (manifest) → /transactions?new=1 opens the quick-add sheet
  useEffect(() => {
    if (!ready) return;
    if (new URLSearchParams(window.location.search).get("new") === "1") {
      openSheet({ type: "entry" });
      router.replace(path);
    }
  }, [ready, openSheet, router, path]);

  // "N" opens a new entry, like a quick-add in a desktop app
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        openSheet({ type: "entry" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSheet]);

  const centerAddCovers = path === "/" || path.startsWith("/transactions");
  const fab = (() => {
    if (path === "/" || path.startsWith("/transactions")) return { label: "নতুন হিসাব", run: () => openSheet({ type: "entry" }) };
    if (path.startsWith("/dues")) return { label: "নতুন বাকি", run: () => openSheet({ type: "entry", direction: "payable" }) };
    if (path.startsWith("/wallets")) return { label: "নতুন ওয়ালেট", run: () => openSheet({ type: "wallet" }) };
    if (path.startsWith("/shopping")) return { label: "নতুন আইটেম", run: () => openSheet({ type: "todo" }) };
    if (path.startsWith("/categories")) return { label: "নতুন ক্যাটাগরি", run: () => openSheet({ type: "category" }) };
    return null;
  })();

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-onprimary">
        মূল অংশে যান
      </a>

      {/* desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[272px] flex-col border-r border-line bg-paper px-4 py-6 lg:flex">
        <div className="px-2"><Brand /></div>
        <div className="mt-8 flex-1 overflow-y-auto"><NavList /></div>
        <div className="mt-4 space-y-3 border-t border-line px-2 pt-4">
          <SyncBadge />
          <p className="text-[12px] leading-relaxed text-muted">
            ডেটা আগে এই ডিভাইসে, তারপর আপনার সিঙ্ক কী দিয়ে ব্যাকআপ হয়।
            <br />
            <kbd className="rounded border border-line px-1.5 text-[11px]">N</kbd> চাপলে নতুন হিসাব।
          </p>
        </div>
      </aside>

      {/* mobile top bar */}
      <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-line/70 bg-paper/90 px-4 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-1">
          <Brand />
        </div>
        <SyncBadge compact />
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={() => setMenuOpen(false)} />
          <div role="dialog" aria-modal="true" aria-label="মেনু" className="anim-drawer absolute inset-y-0 left-0 flex w-[84%] max-w-[330px] flex-col rounded-r-[28px] bg-paper px-4 pb-6 pt-5 shadow-2xl">
            <div className="flex items-center justify-between px-2">
              <Brand />
              <button type="button" aria-label="মেনু বন্ধ করুন" onClick={() => setMenuOpen(false)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-surface2">
                <Icon name="close" />
              </button>
            </div>
            <div className="mt-6 flex-1 overflow-y-auto"><NavList onNavigate={(href) => href === path && setMenuOpen(false)} /></div>
            <div className="border-t border-line px-2 pt-4"><SyncBadge /></div>
          </div>
        </div>
      )}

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
            "no-print anim-pop fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex h-14 items-center gap-2.5 rounded-[18px] bg-primary px-5 text-[16px] font-bold text-onprimary shadow-[0_12px_26px_-10px_var(--primary)] transition hover:brightness-110 active:scale-95 sm:right-8 lg:bottom-8 lg:h-16 lg:px-6 lg:text-[17px]",
            centerAddCovers && "max-lg:hidden",
          )}
        >
          <Icon name="plus" size={24} strokeWidth={2.2} />
          {fab.label}
        </button>
      )}

      {ready && <BottomNav />}
      {ready && <Sheets onNavigate={(href) => router.push(href)} />}
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}
