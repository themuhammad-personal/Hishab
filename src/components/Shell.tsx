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
import { PageBackdrop } from "./PageBackdrop";
import { Sheets, ConfirmDialog, Toasts } from "./Sheets";
import { Skeleton, cx } from "./ui";

type NavItem = { href: string; bn: string; en: string; icon: string };

const NAV: NavItem[] = [
  { href: "/", bn: "হোম", en: "Home", icon: "home" },
  { href: "/transactions", bn: "লেনদেন", en: "Transactions", icon: "list" },
  { href: "/dues", bn: "বাকির খাতা", en: "Dues & Credit", icon: "receipt" },
  { href: "/wallets", bn: "ওয়ালেট", en: "Wallets", icon: "wallet" },
  { href: "/shopping", bn: "কেনার তালিকা", en: "Bazar List", icon: "basket" },
  { href: "/budget", bn: "বাজেট", en: "Budget", icon: "target" },
  { href: "/reports", bn: "রিপোর্ট", en: "Reports", icon: "chart" },
  { href: "/categories", bn: "ক্যাটাগরি", en: "Categories", icon: "tag" },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

function useDueCount() {
  const { derived } = useApp();
  const open = useMemo(() => openDueTotals(dueItems(derived)), [derived]);
  return open.payableCount + open.receivableCount;
}

/** Single contextual add action per page — zero duplicate entry points. */
function useContextAdd(): { label: string; run: () => void } {
  const { pathname } = useLocation();
  const { openSheet, month, t } = useApp();
  if (pathname.startsWith("/dues")) return { label: t("নতুন বাকি", "New due"), run: () => openSheet({ type: "entry", direction: "payable" }) };
  if (pathname.startsWith("/wallets")) return { label: t("নতুন ওয়ালেট", "New wallet"), run: () => openSheet({ type: "wallet" }) };
  if (pathname.startsWith("/shopping")) return { label: t("নতুন আইটেম", "New item"), run: () => openSheet({ type: "todo" }) };
  if (pathname.startsWith("/budget")) return { label: t("বাজেট ঠিক", "Set budget"), run: () => openSheet({ type: "budget", monthKey: month }) };
  if (pathname.startsWith("/categories")) return { label: t("নতুন খাত", "New category"), run: () => openSheet({ type: "category" }) };
  return { label: t("নতুন হিসাব", "New entry"), run: () => openSheet({ type: "entry" }) };
}

/** Handcrafted watercolor & folk SVG footer art inside the sidebar. */
function SidebarVignette() {
  return (
    <svg viewBox="0 0 280 120" className="pointer-events-none h-[108px] w-full opacity-75" aria-hidden="true">
      <defs>
        <linearGradient id="sb-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--surface)" stopOpacity="0" />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.12" />
        </linearGradient>
      </defs>
      <rect width="280" height="120" fill="url(#sb-fade)" />
      <g fill="none" stroke="var(--gold)" strokeWidth="1.2" opacity="0.55">
        <path d="M0 98q70-18 140 0t140-6" />
        <circle cx="220" cy="78" r="28" strokeDasharray="3 4" />
        <circle cx="220" cy="78" r="18" />
        <path d="M220 50v56M192 78h56" opacity="0.4" />
      </g>
      <g transform="translate(36 62)" fill="none" stroke="var(--primary)" strokeWidth="1.4" opacity="0.55">
        <rect x="0" y="12" width="54" height="36" rx="6" />
        <path d="M12 12v36M22 26h20M22 34h14" />
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Sidebar — swipeable drawer on phones, fixed rail on desktop        */
/* ------------------------------------------------------------------ */
function SideContent({ onClose, drawer }: { onClose?: () => void; drawer?: boolean }) {
  const { pathname } = useLocation();
  const app = useApp();
  const { lang, t } = app;
  const dueCount = useDueCount();
  const add = useContextAdd();
  const today = todayISO();
  const age = backupAgeDays(app.lastBackupAt);
  const due = backupDue(app.ledger, app.lastBackupAt);
  const settingsActive = isActive(pathname, "/settings");

  return (
    <>
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 pb-3.5">
        <Link to="/" onClick={onClose} className="flex min-w-0 items-center gap-3" aria-label={t("হিসাব — হোমে যান", "Hishab — Go Home")}>
          <Logo size={42} />
          <span className="min-w-0">
            <Wordmark animated lang={lang} className="block text-[30px]" />
            <span className="num mt-0.5 block truncate text-[12px] text-muted">{formatDateLong(today)}</span>
            <span className="num block truncate text-[11.5px] text-muted">
              {banglaDate(today).text} {t("বঙ্গাব্দ", "BS")}
            </span>
          </span>
        </Link>
        {drawer && (
          <button type="button" onClick={onClose} aria-label={t("সাইডবার বন্ধ করুন", "Close menu")} className="press -mr-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-muted hover:bg-surface2">
            <Icon name="close" size={21} />
          </button>
        )}
      </div>

      {!drawer && (
        <div className="px-3 pt-4">
          <button
            type="button" onClick={add.run}
            className="press flex h-12 w-full items-center gap-2.5 rounded-[14px] bg-primary px-4 text-[15.5px] font-semibold text-onprimary shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_10px_18px_-12px_var(--primary)] hover:brightness-110"
          >
            <Icon name="plus" size={20} strokeWidth={2.3} />
            <span className="flex-1 text-left">{add.label}</span>
            <kbd className="rounded-md bg-white/15 px-1.5 font-sans text-[11.5px] font-semibold">N</kbd>
          </button>
        </div>
      )}

      <nav aria-label={t("প্রধান মেনু", "Main menu")} className="flex flex-col gap-0.5 px-3 pt-3">
        {NAV.map((n) => {
          const active = isActive(pathname, n.href);
          const label = t(n.bn, n.en);
          return (
            <Link
              key={n.href} to={n.href} onClick={onClose} aria-current={active ? "page" : undefined}
              className={cx(
                "press group flex min-h-[48px] items-center gap-3 rounded-[16px] px-2 text-[15px]",
                active ? "bg-primarysoft font-semibold text-primary" : "font-medium text-ink hover:bg-surface2/70",
              )}
            >
              <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors", active ? "bg-primary text-onprimary" : "bg-surface2 text-primary")}>
                <Icon name={n.icon} size={18} />
              </span>
              <span className="flex-1">{label}</span>
              {n.href === "/dues" && dueCount > 0 && (
                <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-rose px-1.5 text-[11.5px] font-semibold text-paper" aria-label={`${formatNumber(dueCount)} ${t("খোলা বাকি", "open dues")}`}>
                  {formatNumber(dueCount)}
                </span>
              )}
              <Icon name="chevron-right" size={16} className="text-muted/60" />
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto overflow-hidden">
        <SidebarVignette />
      </div>

      <div className="border-t border-line px-3 pt-2">
        <Link
          to="/settings" onClick={onClose} aria-current={settingsActive ? "page" : undefined}
          className={cx("press flex min-h-12 items-center gap-3 rounded-[12px] px-2.5 text-[15px]", settingsActive ? "bg-paper font-semibold text-primary" : "font-medium text-ink hover:bg-surface2/70")}
        >
          <Icon name="settings" size={20} className={settingsActive ? "text-primary" : "text-muted"} />
          <span className="flex-1">{t("সেটিংস ও ব্যাকআপ", "Settings & Backup")}</span>
          {due && <span className="h-2 w-2 rounded-full bg-gold" aria-label={t("ব্যাকআপ নেওয়ার সময় হয়েছে", "Backup recommended")} />}
        </Link>

        {/* Compact bilingual toggle right in sidebar footer */}
        <div className="mt-1.5 flex items-center justify-between gap-2 px-2.5 py-1">
          <span className="flex items-center gap-1.5 text-[11.5px] text-muted">
            <Icon name="device" size={13} />
            {t("শুধু এই ডিভাইসে", "Device-only · Offline")}
          </span>
          <button
            type="button"
            onClick={() => app.setSettings({ lang: lang === "bn" ? "en" : "bn", digits: lang === "bn" ? "en" : "bn" })}
            className="press rounded-full border border-line bg-paper px-2.5 py-1 text-[11.5px] font-semibold text-primary hover:bg-primarysoft"
            aria-label={t("Switch to English", "বাংলায় দেখুন")}
          >
            {lang === "bn" ? "English" : "বাংলা"}
          </button>
        </div>

        <p className="num px-2.5 pb-1 text-[11.5px] text-muted">
          {age == null
            ? t("এখনো ব্যাকআপ ফাইল নেওয়া হয়নি", "No backup file saved yet")
            : age === 0
              ? t("শেষ ব্যাকআপ: আজ", "Last backup: today")
              : t(`শেষ ব্যাকআপ: ${formatNumber(age)} দিন আগে`, `Last backup: ${formatNumber(age)}d ago`)}
        </p>
      </div>
    </>
  );
}

function Drawer() {
  const { menuOpen, setMenuOpen, t } = useApp();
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
        ref={ref} id="sidebar" role="dialog" aria-modal="true" aria-label={t("সাইডবার", "Sidebar")} tabIndex={-1}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove("anim-drawer"); }}
        className="side anim-drawer absolute inset-y-0 left-0 flex w-[min(304px,86vw)] touch-pan-y flex-col overflow-y-auto overscroll-contain border-r border-line pb-[max(0.75rem,var(--bottom))] pt-[calc(0.9rem+var(--top))] shadow-[14px_0_38px_rgba(6,24,16,.34)] outline-none"
      >
        <SideContent drawer onClose={close} />
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Masthead (phones)                                                  */
/* ------------------------------------------------------------------ */
function Masthead() {
  const app = useApp();
  const { menuOpen, setMenuOpen, lang, t } = app;
  const due = backupDue(app.ledger, app.lastBackupAt);
  const age = backupAgeDays(app.lastBackupAt);
  const explain = () =>
    app.toast(
      age == null
        ? t("খাতা শুধু এই ডিভাইসে আছে — এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি", "Ledger stays on this device only — no backup file saved yet")
        : t(
            `খাতা শুধু এই ডিভাইসে আছে · শেষ ব্যাকআপ ${age === 0 ? "আজ" : `${formatNumber(age)} দিন আগে`}`,
            `Device-only ledger · Last backup ${age === 0 ? "today" : `${formatNumber(age)}d ago`}`,
          ),
      {
        action: {
          label: t("ব্যাকআপ নিন", "Backup now"),
          run: () => {
            app.exportBackup();
            app.toast(t("ব্যাকআপ ফাইল নামানো হয়েছে — ফোনের বাইরেও একটি কপি রাখুন", "Backup downloaded — keep a copy outside this device"), { tone: "success" });
          },
        },
      },
    );
  return (
    <header className="no-print bar sticky top-0 z-30 flex h-[calc(58px+var(--top))] items-center justify-between gap-2 px-3 pt-[var(--top)] after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-line lg:hidden">
      <button
        type="button" onClick={() => setMenuOpen(true)} aria-controls="sidebar" aria-expanded={menuOpen} aria-label={t("সাইডবার খুলুন", "Open sidebar")}
        className="press grid h-11 w-11 place-items-center rounded-[14px] text-primary hover:bg-surface2 aria-expanded:bg-surface2"
      >
        <Icon name="menu" size={24} strokeWidth={2.2} />
      </button>
      <Link to="/" aria-label={t("হিসাব — হোমে যান", "Hishab — Home")} className="flex items-center gap-2">
        <Logo size={31} />
        <Wordmark animated lang={lang} className="text-[31px]" />
      </Link>
      <button
        type="button" onClick={explain} aria-label={due ? t("ডেটা শুধু এই ডিভাইসে — ব্যাকআপ নেওয়ার সময় হয়েছে", "Device-only — backup recommended") : t("ডেটা শুধু এই ডিভাইসে সংরক্ষিত", "Stored on device only")}
        className="press relative grid h-11 w-11 place-items-center rounded-[14px] text-muted hover:bg-surface2"
      >
        <Icon name="device" size={21} />
        {due && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-gold ring-2 ring-[var(--paper)]" aria-hidden="true" />}
      </button>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Distinctive Sculpted Bottom Toolbar (Dock)                         */
/* ------------------------------------------------------------------ */
function Dock() {
  const { pathname } = useLocation();
  const { t } = useApp();
  const dueCount = useDueCount();
  const add = useContextAdd();
  const tab = (href: string, label: string, icon: string, badge = 0) => {
    const active = isActive(pathname, href);
    return (
      <Link
        to={href} aria-current={active ? "page" : undefined}
        className={cx("press relative flex h-[62px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors", active ? "text-primary" : "text-muted")}
      >
        <span
          className={cx(
            "grid h-8 w-11 place-items-center rounded-full transition-all duration-200",
            active ? "bg-primarysoft text-primary shadow-[inset_0_1px_0_rgba(255,255,255,.45)]" : "bg-transparent",
          )}
        >
          <Icon name={icon} size={21} strokeWidth={active ? 2.25 : 1.85} />
        </span>
        <span className="leading-none">{label}</span>
        {badge > 0 && (
          <span className="num absolute left-[calc(50%+8px)] top-1 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-rose px-1 text-[10.5px] font-semibold leading-none text-paper ring-2 ring-[var(--surface)]">{formatNumber(badge)}</span>
        )}
      </Link>
    );
  };
  return (
    <nav aria-label={t("নিচের মেনু", "Bottom navigation")} className="dock no-print fixed inset-x-0 bottom-0 z-40 pb-[var(--bottom)] lg:hidden">
      <div className="mx-auto grid max-w-[520px] grid-cols-5 items-center px-1.5 pt-0.5">
        {tab("/", t("হোম", "Home"), "home")}
        {tab("/transactions", t("লেনদেন", "Entries"), "list")}
        <button
          type="button"
          onClick={add.run}
          aria-label={add.label}
          className="group flex h-[62px] flex-col items-center justify-end gap-1 pb-[6px] text-[11px] font-semibold text-primary"
        >
          <span className="coin -mt-8 grid h-[58px] w-[58px] place-items-center rounded-full ring-[5px] ring-[var(--surface)] transition-transform duration-200 group-active:scale-90">
            <Icon name="plus" size={26} strokeWidth={2.5} />
          </span>
          <span className="max-w-full truncate px-0.5 leading-none" aria-hidden="true">{add.label}</span>
        </button>
        {tab("/dues", t("বাকি", "Dues"), "receipt", dueCount)}
        <MunshiSeal variant="dock" />
      </div>
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const app = useApp();
  const { ready, setMenuOpen, openSheet, openAssistant, assistantOpen, sheet, menuOpen, toast, t } = app;
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const add = useContextAdd();
  useOffline(toast);

  useEffect(() => setMenuOpen(false), [pathname, setMenuOpen]);

  useEffect(() => {
    if (navType !== "POP") window.scrollTo(0, 0);
  }, [pathname, navType]);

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
      <PageBackdrop />
      <div className="relative z-[1] mx-auto flex min-h-dvh w-full lg:max-w-[1120px]">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-[14px] focus:bg-primary focus:px-4 focus:py-2 focus:text-onprimary">
          {t("মূল অংশে যান", "Skip to content")}
        </a>

        <aside className="side no-print sticky top-0 hidden h-dvh w-[292px] shrink-0 flex-col overflow-y-auto border-r border-line pb-3 pt-5 lg:flex">
          <SideContent />
        </aside>

        <div className="min-w-0 flex-1">
          <Masthead />
          <main id="main" tabIndex={-1} className="outline-none">
            <div className="mx-auto w-full max-w-[720px] px-4 pb-[calc(7.5rem+var(--bottom))] pt-4 sm:px-6 lg:px-9 lg:pb-28 lg:pt-9">
              {ready ? <div key={pathname} className="anim-rise">{children}</div> : (
                <div className="space-y-4" aria-busy="true" aria-label={t("খাতা খোলা হচ্ছে", "Opening ledger")}>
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
