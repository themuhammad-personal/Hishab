import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { dueItems, openDueTotals } from "@/lib/accounting";
import { useBackClose } from "@/lib/backstack";
import { backupAgeDays, backupDue } from "@/lib/backup";
import { banglaDate, formatDateLong, todayISO } from "@/lib/dates";
import { formatNumber } from "@/lib/money";
import { useOffline } from "@/lib/offline";
import { useApp } from "@/lib/store";
import { Icon, Logo, Wordmark } from "./Icon";
import { MunshiHost, MunshiSeal } from "./Munshi";
import { Sheets, ConfirmDialog, Toasts } from "./Sheets";
import { Skeleton, asset, cx } from "./ui";

type NavItem = { href: string; label: string; icon: string };

/** Every section of the app lives in the sidebar; the dock only repeats the three used daily. */
const NAV: NavItem[] = [
  { href: "/", label: "হোম", icon: "home" },
  { href: "/transactions", label: "লেনদেন", icon: "list" },
  { href: "/dues", label: "বাকির খাতা", icon: "receipt" },
  { href: "/wallets", label: "ওয়ালেট", icon: "wallet" },
  { href: "/shopping", label: "কেনার তালিকা", icon: "basket" },
  { href: "/budget", label: "বাজেট", icon: "target" },
  { href: "/reports", label: "রিপোর্ট", icon: "chart" },
  { href: "/categories", label: "ক্যাটাগরি", icon: "tag" },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

function useDueCount() {
  const { derived } = useApp();
  const open = useMemo(() => openDueTotals(dueItems(derived)), [derived]);
  return open.payableCount + open.receivableCount;
}

/** The one "add" of the current screen — the same action behind the dock's ＋ and the sidebar button. */
function useContextAdd(): { label: string; run: () => void } {
  const { pathname } = useLocation();
  const { openSheet } = useApp();
  if (pathname.startsWith("/dues")) return { label: "নতুন বাকি", run: () => openSheet({ type: "entry", direction: "payable" }) };
  if (pathname.startsWith("/wallets")) return { label: "নতুন ওয়ালেট", run: () => openSheet({ type: "wallet" }) };
  if (pathname.startsWith("/shopping")) return { label: "নতুন আইটেম", run: () => openSheet({ type: "todo" }) };
  if (pathname.startsWith("/categories")) return { label: "নতুন খাত", run: () => openSheet({ type: "category" }) };
  return { label: "নতুন হিসাব", run: () => openSheet({ type: "entry" }) };
}

/* ------------------------------------------------------------------ */
/* Sidebar — a drawer on phones, a fixed column on wide screens        */
/* ------------------------------------------------------------------ */
function SideContent({ onClose, drawer }: { onClose?: () => void; drawer?: boolean }) {
  const { pathname } = useLocation();
  const app = useApp();
  const dueCount = useDueCount();
  const add = useContextAdd();
  const today = todayISO();
  const night = app.dark;
  const age = backupAgeDays(app.lastBackupAt);
  const due = backupDue(app.ledger, app.lastBackupAt);
  const settingsActive = isActive(pathname, "/settings");

  return (
    <>
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 pb-3.5">
        <Link to="/" onClick={onClose} className="flex min-w-0 items-center gap-3" aria-label="হিসাব — হোমে যান">
          <Logo size={42} />
          <span className="min-w-0">
            <Wordmark className="block text-[31px]" />
            <span className="num mt-1 block truncate text-[12.5px] text-muted">{formatDateLong(today)}</span>
            <span className="num block truncate text-[12px] text-muted">{banglaDate(today).text} বঙ্গাব্দ</span>
          </span>
        </Link>
        {drawer && (
          <button type="button" onClick={onClose} aria-label="সাইডবার বন্ধ করুন" className="press -mr-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-[10px] text-muted hover:bg-surface2">
            <Icon name="close" size={21} />
          </button>
        )}
      </div>

      {!drawer && (
        <div className="px-3 pt-4">
          <button
            type="button" onClick={add.run}
            className="press flex h-12 w-full items-center gap-2.5 rounded-[10px] bg-primary px-4 text-[15.5px] font-semibold text-onprimary shadow-[inset_0_1px_0_rgba(255,255,255,.16),0_10px_18px_-12px_var(--primary)] hover:brightness-110"
          >
            <Icon name="plus" size={20} strokeWidth={2.3} />
            <span className="flex-1 text-left">{add.label}</span>
            <kbd className="rounded-md bg-white/15 px-1.5 font-sans text-[11.5px] font-semibold">N</kbd>
          </button>
        </div>
      )}

      <nav aria-label="প্রধান মেনু" className="flex flex-col gap-0.5 px-3 pt-3">
        {NAV.map((n) => {
          const active = isActive(pathname, n.href);
          return (
            <Link
              key={n.href} to={n.href} onClick={onClose} aria-current={active ? "page" : undefined}
              className={cx(
                "press group flex min-h-12 items-center gap-3 rounded-[9px] border-b border-line/60 px-2.5 text-[15.5px] last:border-b-0",
                active ? "bg-paper font-semibold text-primary shadow-[inset_2.5px_0_0_var(--primary)]" : "font-medium text-ink hover:bg-surface2/70",
              )}
            >
              <Icon name={n.icon} size={20} strokeWidth={active ? 2.1 : 1.8} className={active ? "text-primary" : "text-muted group-hover:text-primary"} />
              <span className="flex-1">{n.label}</span>
              {n.href === "/dues" && dueCount > 0 && (
                <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-rose px-1.5 text-[11.5px] font-semibold text-paper" aria-label={`${formatNumber(dueCount)}টি খোলা বাকি`}>{formatNumber(dueCount)}</span>
              )}
              <Icon name="chevron-right" size={16} className="text-muted/60" />
            </Link>
          );
        })}
      </nav>

      {/* the same bazaar as the home scene, kept small: the drawer is a page of the same book */}
      <div className="relative mt-auto min-h-0 flex-1 overflow-hidden" aria-hidden="true">
        <img src={asset(`scene/${night ? "night" : "day"}-sm.avif`)} alt="" loading="lazy" decoding="async" className="side-paint absolute inset-x-0 bottom-0 h-[min(100%,210px)] w-full object-cover object-[78%_70%] opacity-90" />
      </div>

      <div className="border-t border-line px-3 pt-2">
        <Link
          to="/settings" onClick={onClose} aria-current={settingsActive ? "page" : undefined}
          className={cx("press flex min-h-12 items-center gap-3 rounded-[9px] px-2.5 text-[15px]", settingsActive ? "bg-paper font-semibold text-primary" : "font-medium text-ink hover:bg-surface2/70")}
        >
          <Icon name="settings" size={20} className={settingsActive ? "text-primary" : "text-muted"} />
          <span className="flex-1">সেটিংস ও ব্যাকআপ</span>
          {due && <span className="h-2 w-2 rounded-full bg-gold" aria-label="ব্যাকআপ নেওয়ার সময় হয়েছে" />}
        </Link>
        <p className="flex items-start gap-2 px-2.5 pb-1 pt-1.5 text-[12px] leading-snug text-muted">
          <Icon name="device" size={14} className="mt-0.5 shrink-0" />
          <span>
            সব হিসাব শুধু এই ডিভাইসে · নেট লাগে না
            <span className="num block">{age == null ? "এখনো ব্যাকআপ ফাইল নেওয়া হয়নি" : age === 0 ? "শেষ ব্যাকআপ: আজ" : `শেষ ব্যাকআপ: ${formatNumber(age)} দিন আগে`}</span>
          </span>
        </p>
      </div>
    </>
  );
}

function Drawer() {
  const { menuOpen, setMenuOpen } = useApp();
  const ref = useRef<HTMLElement>(null);
  const close = () => setMenuOpen(false);
  useBackClose(menuOpen, close);

  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = ref.current;
    panel?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setMenuOpen(false);
      if (e.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      previous?.focus?.({ preventScroll: true });
    };
  }, [menuOpen, setMenuOpen]);

  // drag the drawer back to the left edge to close it
  const drag = useRef<{ x: number; y: number; dx: number; locked: boolean | null } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse") return;
    drag.current = { x: e.clientX, y: e.clientY, dx: 0, locked: null };
  };
  const onMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const panel = ref.current;
    if (!d || !panel) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.locked === null && Math.abs(dx) + Math.abs(dy) > 8) d.locked = Math.abs(dx) > Math.abs(dy);
    if (!d.locked) return;
    d.dx = Math.min(0, dx);
    panel.style.transition = "none";
    panel.style.transform = `translateX(${d.dx}px)`;
  };
  const onUp = () => {
    const d = drag.current;
    const panel = ref.current;
    drag.current = null;
    if (!d || !panel || !d.locked) return;
    panel.style.transition = "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)";
    if (d.dx < -72) {
      panel.style.transform = "translateX(-104%)";
      setTimeout(close, 170);
    } else panel.style.transform = "";
  };

  if (!menuOpen) return null;
  return (
    <div className="no-print fixed inset-0 z-50 lg:hidden">
      <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={close} aria-hidden="true" />
      <aside
        ref={ref} id="sidebar" role="dialog" aria-modal="true" aria-label="সাইডবার" tabIndex={-1}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove("anim-drawer"); }}
        className="side anim-drawer absolute inset-y-0 left-0 flex w-[min(300px,86vw)] touch-pan-y flex-col overflow-y-auto overscroll-contain border-r border-line pb-[max(0.75rem,var(--bottom))] pt-[calc(0.9rem+var(--top))] shadow-[14px_0_38px_rgba(24,12,4,.26)] outline-none"
      >
        <SideContent drawer onClose={close} />
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Masthead (phones)                                                   */
/* ------------------------------------------------------------------ */
function Masthead() {
  const app = useApp();
  const { menuOpen, setMenuOpen } = app;
  const due = backupDue(app.ledger, app.lastBackupAt);
  const age = backupAgeDays(app.lastBackupAt);
  const explain = () =>
    app.toast(
      age == null
        ? "খাতা শুধু এই ডিভাইসে আছে — এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি"
        : `খাতা শুধু এই ডিভাইসে আছে · শেষ ব্যাকআপ ${age === 0 ? "আজ" : `${formatNumber(age)} দিন আগে`}`,
      { action: { label: "ব্যাকআপ নিন", run: () => { app.exportBackup(); app.toast("ব্যাকআপ ফাইল নামানো হয়েছে — ফোনের বাইরেও একটি কপি রাখুন", { tone: "success" }); } } },
    );
  return (
    <header className="no-print paper sticky top-0 z-30 flex h-[calc(56px+var(--top))] items-center justify-between gap-2 px-3 pt-[var(--top)] after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-line lg:hidden">
      <button
        type="button" onClick={() => setMenuOpen(true)} aria-controls="sidebar" aria-expanded={menuOpen} aria-label="সাইডবার খুলুন"
        className="press grid h-11 w-11 place-items-center rounded-[10px] text-primary hover:bg-surface2 aria-expanded:bg-surface2"
      >
        <Icon name="ellipsis" size={26} strokeWidth={3} />
      </button>
      <Link to="/" aria-label="হিসাব — হোমে যান" className="flex items-center gap-2">
        <Logo size={27} />
        <Wordmark className="pt-1 text-[33px]" />
      </Link>
      <button
        type="button" onClick={explain} aria-label={due ? "ডেটা শুধু এই ডিভাইসে — ব্যাকআপ নেওয়ার সময় হয়েছে" : "ডেটা শুধু এই ডিভাইসে সংরক্ষিত"}
        className="press relative grid h-11 w-11 place-items-center rounded-[10px] text-muted hover:bg-surface2"
      >
        <Icon name="device" size={21} />
        {due && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-gold ring-2 ring-[var(--paper)]" aria-hidden="true" />}
      </button>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Dock (phones): three places, the page's ＋, and মুনশি under the thumb */
/* ------------------------------------------------------------------ */
function Dock() {
  const { pathname } = useLocation();
  const dueCount = useDueCount();
  const add = useContextAdd();
  const tab = (href: string, label: string, icon: string, badge = 0) => {
    const active = isActive(pathname, href);
    return (
      <Link
        to={href} aria-current={active ? "page" : undefined}
        className={cx("press relative flex h-[58px] flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold", active ? "text-primary" : "text-muted")}
      >
        <span className={cx("absolute top-0 h-[2.5px] w-7 rounded-b-full bg-primary transition-transform duration-300", active ? "scale-x-100" : "scale-x-0")} aria-hidden="true" />
        <Icon name={icon} size={22} strokeWidth={active ? 2.2 : 1.8} />
        {label}
        {badge > 0 && (
          <span className="num absolute left-[calc(50%+6px)] top-1.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-rose px-1 text-[10.5px] font-semibold leading-none text-paper">{formatNumber(badge)}</span>
        )}
      </Link>
    );
  };
  return (
    <nav aria-label="নিচের মেনু" className="dock no-print fixed inset-x-0 bottom-0 z-40 pb-[var(--bottom)] lg:hidden">
      <div className="mx-auto grid max-w-[520px] grid-cols-5 items-center px-1">
        {tab("/", "হোম", "home")}
        {tab("/transactions", "লেনদেন", "list")}
        <button type="button" onClick={add.run} aria-label={add.label} className="group flex h-[58px] flex-col items-center justify-end gap-0.5 pb-[5px] text-[11px] font-semibold text-primary">
          <span className="-mt-6 grid h-[52px] w-[52px] place-items-center rounded-full bg-primary text-onprimary shadow-[inset_0_1px_0_rgba(255,255,255,.2),0_10px_18px_-8px_var(--primary)] ring-[5px] ring-[var(--surface)] transition-transform duration-200 group-active:scale-90">
            <Icon name="plus" size={26} strokeWidth={2.4} />
          </span>
          <span className="max-w-full truncate px-0.5 leading-tight" aria-hidden="true">{add.label}</span>
        </button>
        {tab("/dues", "বাকি", "receipt", dueCount)}
        <MunshiSeal variant="dock" />
      </div>
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const app = useApp();
  const { ready, setMenuOpen, openSheet, openAssistant, assistantOpen, sheet, menuOpen, toast } = app;
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const add = useContextAdd();
  useOffline(toast);

  useEffect(() => setMenuOpen(false), [pathname, setMenuOpen]);

  // a new page starts at its top; Back returns to where the reader was
  useEffect(() => {
    if (navType !== "POP") window.scrollTo(0, 0);
  }, [pathname, navType]);

  // home-screen shortcuts: ?new=1 opens the entry form, ?munshi=1 opens the assistant
  useEffect(() => {
    if (!ready) return;
    const q = new URLSearchParams(search);
    const isNew = q.get("new") === "1";
    const isMunshi = q.get("munshi") === "1";
    if (!isNew && !isMunshi) return;
    if (isNew) openSheet({ type: "entry" });
    else openAssistant();
    navigate(pathname, { replace: true });
  }, [ready, search, pathname, openSheet, openAssistant, navigate]);

  // keyboard: N = the page's "new", A = মুনশি
  const addRef = useRef(add.run);
  useEffect(() => { addRef.current = add.run; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (assistantOpen || sheet || menuOpen) return;
      const k = e.key.toLowerCase();
      if (k === "n") { e.preventDefault(); addRef.current(); }
      else if (k === "a") { e.preventDefault(); openAssistant(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openAssistant, assistantOpen, sheet, menuOpen]);

  return (
    <>
      <div className="desk no-print" aria-hidden="true" />
      <div className="paper sheet-on-desk relative z-[1] mx-auto flex min-h-dvh w-full lg:max-w-[1100px]">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-[10px] focus:bg-primary focus:px-4 focus:py-2 focus:text-onprimary">
          মূল অংশে যান
        </a>

        <aside className="side no-print sticky top-0 hidden h-dvh w-[286px] shrink-0 flex-col overflow-y-auto border-r border-line pb-3 pt-5 lg:flex">
          <SideContent />
        </aside>

        <div className="min-w-0 flex-1">
          <Masthead />
          <main id="main" tabIndex={-1} className="outline-none">
            <div className="mx-auto w-full max-w-[720px] px-4 pb-[calc(7rem+var(--bottom))] pt-4 sm:px-6 lg:px-9 lg:pb-28 lg:pt-9">
              {ready ? <div key={pathname} className="anim-rise">{children}</div> : (
                <div className="space-y-4" aria-busy="true" aria-label="খাতা খোলা হচ্ছে">
                  <Skeleton className="h-44" />
                  <Skeleton className="h-40" />
                  <div className="grid grid-cols-2 gap-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
                  <Skeleton className="h-20" />
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      {ready && <Dock />}
      {ready && <MunshiSeal variant="float" />}
      {ready && <Drawer />}
      {ready && <Sheets />}
      {ready && <MunshiHost />}
      <ConfirmDialog />
      <Toasts />
    </>
  );
}
