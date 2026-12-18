import { formatCompact, formatMoney, formatNumber } from "@/lib/money";
import { fromISO, todayISO, weekdayShort } from "@/lib/dates";
import { getLang } from "@/lib/i18n";

export interface Slice {
  label: string;
  value: number;
  color: string;
  percent: number;
}

/** Exact-sweep donut; the centre shows the total. Pure SVG, no library. */
export function Donut({ slices, total, label }: { slices: Slice[]; total: number; label: string }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const lens = slices.map((s) => (total > 0 ? (s.value / total) * c : 0));
  const offsets = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <svg viewBox="0 0 200 200" className="mx-auto w-full max-w-[220px]" role="img" aria-label={`${label}: ${formatMoney(total)}`}>
      <circle cx="100" cy="100" r={r} fill="none" stroke="var(--surface2)" strokeWidth="26" />
      <g transform="rotate(-90 100 100)">
        {slices.map((s, i) => {
          const len = lens[i];
          const gap = slices.length > 1 ? Math.min(2.2, len * 0.2) : 0;
          return (
            <circle
              key={s.label}
              cx="100" cy="100" r={r} fill="none" stroke={s.color} strokeWidth="26"
              strokeDasharray={`${Math.max(len - gap, 0)} ${c - Math.max(len - gap, 0)}`}
              strokeDashoffset={-offsets[i]}
            />
          );
        })}
      </g>
      <text x="100" y="94" textAnchor="middle" fontSize="11" fill="var(--muted)">{label}</text>
      <text x="100" y="116" textAnchor="middle" fontSize="19" fontWeight="700" fill="var(--ink)" className="num">{formatCompact(total)}</text>
    </svg>
  );
}

export function WeekBars({ data }: { data: { date: string; amount: number }[] }) {
  const max = Math.max(...data.map((d) => d.amount), 1);
  const today = todayISO();
  const en = getLang() === "en";
  return (
    <div className="flex h-44 items-end gap-2.5" role="img" aria-label={en ? "Last 7 days spending" : "শেষ ৭ দিনের খরচ"}>
      {data.map((d) => {
        const h = Math.max((d.amount / max) * 100, d.amount > 0 ? 6 : 2);
        const isToday = d.date === today;
        return (
          <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
            <span className="num text-[11px] font-semibold text-muted">{d.amount > 0 ? formatCompact(d.amount).replace("৳", "") : ""}</span>
            <div className="flex w-full flex-1 items-end">
              <div
                className="anim-grow-y w-full rounded-t-[8px]"
                style={{ height: `${h}%`, background: isToday ? "var(--primary)" : "color-mix(in srgb, var(--primary) 38%, var(--surface2))" }}
                title={`${formatMoney(d.amount)}`}
              />
            </div>
            <span className={`text-[12px] ${isToday ? "font-bold text-primary" : "text-muted"}`}>
              {isToday ? (en ? "Today" : "আজ") : weekdayShort(fromISO(d.date).getDay())}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function Ring({ percent, tone, size = 68 }: { percent: number; tone: "primary" | "gold" | "rose"; size?: number }) {
  const r = 28;
  const c = 2 * Math.PI * r;
  const p = Math.min(percent, 100);
  const color = { primary: "var(--primary)", gold: "var(--gold)", rose: "var(--rose)" }[tone];
  return (
    <svg width={size} height={size} viewBox="0 0 68 68" aria-hidden="true">
      <circle cx="34" cy="34" r={r} fill="none" stroke="var(--surface2)" strokeWidth="8" />
      <circle cx="34" cy="34" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(p / 100) * c} ${c}`} transform="rotate(-90 34 34)" />
      <text x="34" y="39" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--ink)" className="num">{formatNumber(percent)}%</text>
    </svg>
  );
}
