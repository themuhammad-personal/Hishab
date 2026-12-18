import type { ReactNode } from "react";
import { currentMonthKey, monthLabel, shiftMonth } from "@/lib/dates";
import { useApp } from "@/lib/store";
import { Icon } from "./Icon";
import { asset, cx } from "./ui";

export type SceneName = "transactions" | "dues" | "wallets" | "shopping" | "budget" | "reports" | "categories" | "settings";

/**
 * Every sub-page opens on its own cohesive hand-painted Bengali watercolor/gouache scene
 * per Hishab's DESIGN.md (zero realistic human faces), softly tinted by the centralized
 * live environment theme (`--paper`, `--scene-filter`) with crisp title readability on the left.
 */
export function PageHeader({ title, subtitle, actions, scene }: { title: string; subtitle?: string; actions?: ReactNode; scene?: SceneName }) {
  if (!scene) {
    return (
      <div className="mb-5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[31px] leading-tight text-primary">{title}</h1>
          {subtitle && <p className="mt-1 text-[14.5px] leading-snug text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
    );
  }
  return (
    <header className="page-scene -mx-4 -mt-4 mb-4 flex h-[170px] items-end justify-between gap-3 px-4 pb-3.5 sm:-mx-6 sm:h-[190px] sm:px-6 lg:mx-0 lg:mt-0 lg:h-[206px] lg:rounded-[24px] lg:px-7 lg:pb-4">
      <img
        src={asset(`scenes/${scene}.webp`)}
        alt=""
        width={960}
        height={640}
        decoding="async"
        fetchPriority="high"
        draggable={false}
      />
      <div className="relative z-[1] min-w-0 max-w-[66%]">
        <h1 className="text-[32px] leading-[1.15] text-primary sm:text-[36px]">{title}</h1>
        {subtitle && <p className="num mt-1 text-[14px] font-medium leading-snug text-ink/85">{subtitle}</p>}
      </div>
      {actions && (
        <div className="relative z-[1] flex shrink-0 items-center gap-1 rounded-full border border-line/70 bg-surface/90 p-0.5 shadow-card backdrop-blur">
          {actions}
        </div>
      )}
    </header>
  );
}

/** One month back, one forward, and a quick jump back to today's month. */
export function MonthSwitcher({ className, compact }: { className?: string; compact?: boolean }) {
  const { month, setMonth, t } = useApp();
  const isNow = month === currentMonthKey();
  const arrow = "press grid place-items-center rounded-full text-muted hover:bg-surface2 hover:text-ink active:scale-90";
  return (
    <div className={cx("flex items-center", compact ? "gap-0.5" : "justify-between rounded-full border border-line bg-surface/90 p-1 shadow-card backdrop-blur-xs", className)}>
      <button type="button" aria-label={t("আগের মাস", "Previous month")} onClick={() => setMonth(shiftMonth(month, -1))} className={cx(arrow, compact ? "h-11 w-9" : "h-11 w-11")}>
        <Icon name="chevron-left" size={compact ? 19 : 21} />
      </button>
      <button
        type="button" onClick={() => setMonth(currentMonthKey())} disabled={isNow}
        aria-label={isNow ? `${monthLabel(month)} — ${t("চলতি মাস", "Current month")}` : `${monthLabel(month)} — ${t("চলতি মাসে ফিরুন", "Jump to current month")}`}
        className={cx("press num inline-flex items-center gap-2 rounded-full font-semibold enabled:hover:bg-surface2", compact ? "h-11 px-1.5 text-[15px]" : "h-11 px-4 text-[17px]")}
      >
        {!compact && <Icon name="calendar" size={18} className="text-muted" />}
        <span className="whitespace-nowrap">{monthLabel(month)}</span>
        {!isNow && <span className="rounded-full bg-goldsoft px-2 py-0.5 font-sans text-[11.5px] font-semibold text-goldink">{t("আজে ফিরুন", "Today")}</span>}
      </button>
      <button type="button" aria-label={t("পরের মাস", "Next month")} onClick={() => setMonth(shiftMonth(month, 1))} className={cx(arrow, compact ? "h-11 w-9" : "h-11 w-11")}>
        <Icon name="chevron-right" size={compact ? 19 : 21} />
      </button>
    </div>
  );
}
