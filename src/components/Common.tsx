import type { ReactNode } from "react";
import { currentMonthKey, monthLabel, shiftMonth } from "@/lib/dates";
import { tb } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Icon } from "./Icon";
import { asset, cx } from "./ui";

export type SceneName = "transactions" | "dues" | "wallets" | "shopping" | "budget" | "reports" | "categories" | "settings";

/** The pigment each page is keyed to: its title, the stroke under it and the glow behind its painting. */
const TINT: Record<SceneName, string> = {
  transactions: "#0f5a6b", dues: "#b53b2c", wallets: "#8a4f24", shopping: "#3d7a34",
  budget: "#b3780f", reports: "#2c5f94", categories: "#0d6c70", settings: "#44586a",
};

/**
 * Every page opens on its own watercolour — the cash box for লেনদেন, the level scale for বাকি, the
 * wallet for ওয়ালেট — painted straight onto the page so the paper shows through it. The title is
 * brush-lettered on the quiet left side, over one dry stroke of the page's own pigment.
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
    <header style={{ ["--tint" as string]: TINT[scene] }} className="scene scene-page -mx-4 -mt-4 mb-3 flex h-[176px] items-end justify-between gap-3 px-4 pb-4 sm:-mx-6 sm:h-[196px] sm:px-6 lg:-mx-9 lg:-mt-9 lg:h-[220px] lg:px-9">
      <img src={asset(`scene/${scene}.avif`)} alt="" width={900} height={576} decoding="async" fetchPriority="high" draggable={false} />
      <div className="min-w-0 max-w-[70%]">
        <h1 className="brush tinted text-[34px] leading-[1.2] sm:text-[40px]">{title}</h1>
        {subtitle && <p className="num mt-1.5 text-[14px] leading-snug text-ink/80">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-solid/90 shadow-card">{actions}</div>}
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
