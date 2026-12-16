"use client";

import type { ReactNode } from "react";
import { currentMonthKey, monthLabel, shiftMonth } from "@/lib/dates";
import { useApp } from "@/lib/store";
import { Icon } from "./Icon";
import { cx } from "./ui";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div>
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[14.5px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-1">{actions}</div>}
    </div>
  );
}

export function MonthSwitcher({ className }: { className?: string }) {
  const { month, setMonth } = useApp();
  const isNow = month === currentMonthKey();
  return (
    <div className={cx("flex items-center justify-between", className)}>
      <button type="button" aria-label="আগের মাস" onClick={() => setMonth(shiftMonth(month, -1))} className="grid h-12 w-12 place-items-center rounded-full hover:bg-surface2 active:scale-90">
        <Icon name="chevron-left" />
      </button>
      <button
        type="button"
        onClick={() => setMonth(currentMonthKey())}
        title={isNow ? "চলতি মাস" : "চলতি মাসে ফিরুন"}
        className="inline-flex h-12 items-center gap-2 rounded-full px-4 text-[19px] font-bold tracking-tight hover:bg-surface2"
      >
        <Icon name="calendar" size={19} className="text-muted" />
        {monthLabel(month)}
        {!isNow && <span className="rounded-full bg-primarysoft px-2 py-0.5 text-[11.5px] font-semibold text-primary">আজকের মাসে যান</span>}
      </button>
      <button type="button" aria-label="পরের মাস" onClick={() => setMonth(shiftMonth(month, 1))} className="grid h-12 w-12 place-items-center rounded-full hover:bg-surface2 active:scale-90">
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}
