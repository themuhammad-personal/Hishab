import type { ReactNode } from "react";
import { currentMonthKey, monthLabel, shiftMonth } from "@/lib/dates";
import { useApp } from "@/lib/store";
import { Icon } from "./Icon";
import { cx } from "./ui";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[28px] font-semibold leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-[14.5px] leading-snug text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}

/** Turning the pages of the book: one month back, one forward, and a way home to today. */
export function MonthSwitcher({ className, compact }: { className?: string; compact?: boolean }) {
  const { month, setMonth } = useApp();
  const isNow = month === currentMonthKey();
  const arrow = "press grid place-items-center rounded-full text-muted hover:bg-surface2 hover:text-ink active:scale-90";
  return (
    <div className={cx("flex items-center", compact ? "gap-0.5" : "justify-between", className)}>
      <button type="button" aria-label="আগের মাস" onClick={() => setMonth(shiftMonth(month, -1))} className={cx(arrow, compact ? "h-11 w-9" : "h-12 w-12")}>
        <Icon name="chevron-left" size={compact ? 19 : 22} />
      </button>
      <button
        type="button" onClick={() => setMonth(currentMonthKey())} disabled={isNow}
        aria-label={isNow ? `${monthLabel(month)} — চলতি মাস` : `${monthLabel(month)} — চলতি মাসে ফিরুন`}
        className={cx("press num inline-flex items-center gap-2 rounded-full font-semibold enabled:hover:bg-surface2", compact ? "h-11 px-1.5 text-[15px]" : "h-12 px-4 text-[18px]")}
      >
        {!compact && <Icon name="calendar" size={18} className="text-muted" />}
        <span className="serif whitespace-nowrap">{monthLabel(month)}</span>
        {!isNow && <span className="rounded-full bg-goldsoft px-2 py-0.5 font-sans text-[11.5px] font-semibold text-goldink">আজে ফিরুন</span>}
      </button>
      <button type="button" aria-label="পরের মাস" onClick={() => setMonth(shiftMonth(month, 1))} className={cx(arrow, compact ? "h-11 w-9" : "h-12 w-12")}>
        <Icon name="chevron-right" size={compact ? 19 : 22} />
      </button>
    </div>
  );
}
