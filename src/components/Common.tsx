import type { ReactNode } from "react";
import { currentMonthKey, monthLabel, shiftMonth } from "@/lib/dates";
import { tb } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Icon } from "./Icon";
import { PageScene, type SceneName } from "./material/scenes";
import { cx } from "./ui";

export type { SceneName };

/**
 * Every page opens on its own scene — the cash box for লেনদেন, the scale and the khero for বাকি,
 * the leather wallet for ওয়ালেট — a layered still life drawn in code (material/scenes.tsx) that
 * turns from day to night with the app. The scene keeps to the right; the left two thirds stay
 * clear for the title, which takes the page's own pigment at 4.5:1 or better.
 */
export function PageHeader({ title, subtitle, actions, scene }: { title: string; subtitle?: string; actions?: ReactNode; scene?: SceneName }) {
  if (!scene) {
    return (
      <div className="mb-5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[32px] leading-tight text-primary">{title}</h1>
          {subtitle && <p className="mt-1 text-[14.5px] leading-snug text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
    );
  }
  return (
    <header style={{ ["--tint" as string]: `var(--t-${scene})` }} className="scene scene-page -mx-4 -mt-4 mb-3 flex h-[172px] items-end px-4 pb-4 sm:-mx-6 sm:h-[192px] sm:px-6 lg:-mx-9 lg:-mt-9 lg:h-[206px] lg:px-9">
      <PageScene name={scene} />
      {/* title, subtitle and actions share the clear left two thirds; the scene's main object keeps the right */}
      <div className="flex min-w-0 max-w-[68%] items-end gap-2.5">
        <div className="scene-words min-w-0">
          <h1 className="brush tinted text-[34px] leading-[1.2] sm:text-[40px]">{title}</h1>
          {subtitle && <p className="num mt-1.5 text-[14px] leading-snug text-ink">{subtitle}</p>}
        </div>
        {actions && <div className="mb-0.5 flex shrink-0 items-center gap-1 rounded-full border border-line bg-solid/90 shadow-card">{actions}</div>}
      </div>
    </header>
  );
}

/** One month back, one forward, and a way home to today. */
export function MonthSwitcher({ className, compact }: { className?: string; compact?: boolean }) {
  const { month, setMonth } = useApp();
  const isNow = month === currentMonthKey();
  const arrow = "press grid place-items-center rounded-full text-muted hover:bg-surface2 hover:text-ink active:scale-90";
  return (
    <div className={cx("flex items-center", compact ? "gap-0.5" : "justify-between rounded-full border border-line bg-surface p-1 shadow-card", className)}>
      <button type="button" aria-label={tb("আগের মাস", "Previous month")} onClick={() => setMonth(shiftMonth(month, -1))} className={cx(arrow, compact ? "h-11 w-9" : "h-11 w-11")}>
        <Icon name="chevron-left" size={compact ? 19 : 21} />
      </button>
      <button
        type="button" onClick={() => setMonth(currentMonthKey())} disabled={isNow}
        aria-label={isNow ? tb(`${monthLabel(month)} — চলতি মাস`, `${monthLabel(month)} — this month`) : tb(`${monthLabel(month)} — চলতি মাসে ফিরুন`, `${monthLabel(month)} — back to this month`)}
        className={cx("press num inline-flex items-center gap-2 rounded-full font-semibold enabled:hover:bg-surface2", compact ? "h-11 px-1.5 text-[15px]" : "h-11 px-4 text-[17px]")}
      >
        {!compact && <Icon name="calendar" size={18} className="text-muted" />}
        <span className="whitespace-nowrap">{monthLabel(month)}</span>
        {!isNow && <span className="rounded-full bg-goldsoft px-2 py-0.5 font-sans text-[11.5px] font-semibold text-goldink">{tb("আজে ফিরুন", "Today")}</span>}
      </button>
      <button type="button" aria-label={tb("পরের মাস", "Next month")} onClick={() => setMonth(shiftMonth(month, 1))} className={cx(arrow, compact ? "h-11 w-9" : "h-11 w-11")}>
        <Icon name="chevron-right" size={compact ? 19 : 21} />
      </button>
    </div>
  );
}
