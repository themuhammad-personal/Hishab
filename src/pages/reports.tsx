import { useMemo } from "react";
import { Donut, WeekBars, type Slice } from "@/components/Charts";
import { MonthSwitcher, PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Card, EmptyState, IconButton, Money, SectionTitle } from "@/components/ui";
import { categorySpend, dailyExpenses, largestRemainder, monthSummary } from "@/lib/accounting";
import { currentMonthKey, monthEnd, shiftMonth, todayISO } from "@/lib/dates";
import { displayCatName } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";

const FALLBACK = ["#145443", "#C99B48", "#2F628A", "#A83E3E", "#6B5B95", "#B5651D"];

export default function ReportsPage() {
  const app = useApp();
  const { derived, month, lang, t } = app;
  const s = useMemo(() => monthSummary(derived, month), [derived, month]);
  const prev = useMemo(() => monthSummary(derived, shiftMonth(month, -1)), [derived, month]);
  const spend = useMemo(() => categorySpend(derived, month), [derived, month]);

  const slices: (Slice & { id?: string })[] = useMemo(() => {
    const MAX = 6;
    const top = spend.slice(0, MAX);
    const rest = spend.slice(MAX);
    const rows = top.map((r, i) => {
      const c = derived.catById.get(r.categoryId);
      return { id: r.categoryId, label: c ? displayCatName(c.name, lang) : t("অজানা", "Unknown"), value: r.amount, color: c?.color ?? FALLBACK[i % FALLBACK.length], percent: 0 };
    });
    if (rest.length) rows.push({ id: "other", label: t("অন্যান্য", "Others"), value: rest.reduce((a, b) => a + b.amount, 0), color: "#8A948E", percent: 0 });
    const pct = largestRemainder(rows.map((r) => r.value));
    return rows.map((r, i) => ({ ...r, percent: pct[i] }));
  }, [spend, derived.catById, lang, t]);

  const endDate = month === currentMonthKey() ? todayISO() : monthEnd(month);
  const week = useMemo(() => dailyExpenses(derived, endDate, 7), [derived, endDate]);
  const diff = s.expenseTotal - prev.expenseTotal;
  const diffPct = prev.expenseTotal ? Math.round((Math.abs(diff) * 100) / prev.expenseTotal) : null;
  const saved = s.incomeTotal - s.expenseTotal;

  return (
    <div>
      <PageHeader
        scene="reports"
        title={t("রিপোর্ট", "Reports & Insights")}
        subtitle={t("কোথায় কত গেল, এক নজরে", "Where every taka went, at a glance")}
        actions={s.count > 0 ? <IconButton icon="download" label={t("এ মাসের CSV নামান", "Download monthly CSV")} onClick={() => app.exportCsv(month)} /> : undefined}
      />
      <MonthSwitcher className="mb-3" />

      {s.count === 0 ? (
        <EmptyState art="khata" title={t("এ মাসে দেখানোর মতো কিছু নেই", "Nothing to analyze this month")} body={t("লেনদেন যোগ করলে এখানে চার্ট, খাত অনুযায়ী ভাগ ও আগের মাসের তুলনা দেখা যাবে।", "Add entries to see category breakdowns, daily charts & monthly comparisons.")} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Card className="p-4">
              <p className="text-[14px] text-muted">{t("খরচ (বাকিসহ)", "Expense (incl. due)")}</p>
              <Money value={s.expenseTotal} className="block text-[24px] font-bold leading-tight" />
              {diffPct !== null && diff !== 0 && (
                <p className={`mt-1 flex items-center gap-1 text-[12.5px] font-semibold ${diff > 0 ? "text-rose" : "text-primary"}`}>
                  <Icon name={diff > 0 ? "arrow-up-right" : "arrow-down-left"} size={14} />
                  {t(`গত মাসের চেয়ে ${formatNumber(diffPct)}% ${diff > 0 ? "বেশি" : "কম"}`, `${formatNumber(diffPct)}% ${diff > 0 ? "more" : "less"} vs last month`)}
                </p>
              )}
            </Card>
            <Card className="p-4">
              <p className="text-[14px] text-muted">{t("আয়", "Income")}</p>
              <Money value={s.incomeTotal} className="block text-[24px] font-bold leading-tight text-primary" />
              <p className={`num mt-1 text-[12.5px] font-semibold ${saved >= 0 ? "text-primary" : "text-rose"}`}>
                {saved >= 0 ? t("উদ্বৃত্ত", "Surplus") : t("ঘাটতি", "Deficit")} {formatMoney(Math.abs(saved))}
              </p>
            </Card>
          </div>

          <SectionTitle icon="chart">{t("ক্যাটাগরি অনুযায়ী খরচ", "Spending by Category")}</SectionTitle>
          {slices.length === 0 ? <p className="text-muted">{t("এ মাসে কোনো খরচ নেই।", "No expenses this month.")}</p> : (
            <Card className="p-5">
              <Donut slices={slices} total={s.expenseTotal} label={t("মোট খরচ", "Total Spent")} />
              <ul className="mt-5 space-y-1">
                {slices.map((sl) => (
                  <li key={sl.label}>
                    <button
                      type="button" disabled={sl.id === "other"}
                      onClick={() => sl.id && app.openSheet({ type: "insight", categoryId: sl.id })}
                      className="press flex min-h-12 w-full items-center gap-3 rounded-[14px] px-2 text-left hover:bg-surface2 disabled:hover:bg-transparent"
                    >
                      <span className="h-3.5 w-3.5 shrink-0 rounded-[5px]" style={{ background: sl.color }} />
                      <span className="flex-1 truncate text-[15.5px] font-medium">{sl.label}</span>
                      <span className="num text-[15px] font-bold">{formatMoney(sl.value)}</span>
                      <span className="num w-11 text-right text-[13px] text-muted">{formatNumber(sl.percent)}%</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-line pt-3 text-[12.5px] text-muted">{t("ক্যাটাগরি ছুঁয়ে দেখুন কোন আইটেমে কত গেছে।", "Tap any category to inspect item-level spending.")}</p>
            </Card>
          )}

          <SectionTitle icon="bars">{t("শেষ ৭ দিনের খরচ", "Last 7 Days")}</SectionTitle>
          <Card className="p-5"><WeekBars data={week} /></Card>

          <SectionTitle icon="receipt">{t("বাকির অবস্থা", "Paid vs Unpaid Breakdown")}</SectionTitle>
          <Card className="divide-y divide-line">
            {[
              [t("পরিশোধিত খরচ", "Paid expenses"), s.expensePaid, ""],
              [t("বাকি খরচ (এখনো দেওয়া হয়নি)", "Unpaid expenses"), s.expenseUnpaid, s.expenseUnpaid ? "text-rose" : ""],
              [t("প্রাপ্ত আয়", "Received income"), s.incomeReceived, "text-primary"],
              [t("আয়ের বাকি (এখনো পাওয়া যায়নি)", "Receivable income"), s.incomeUnreceived, ""],
            ].map(([l, v, c]) => (
              <div key={String(l)} className="flex items-center justify-between px-4 py-3.5 text-[15px]">
                <span className="text-muted">{l}</span>
                <Money value={v as number} className={`font-bold ${c}`} />
              </div>
            ))}
          </Card>
        </>
      )}
    </div>
  );
}
