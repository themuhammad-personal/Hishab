import { tb, tn, tr } from "@/lib/i18n";
import { useMemo } from "react";
import { Donut, WeekBars, type Slice } from "@/components/Charts";
import { MonthSwitcher, PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, Card, EmptyState, IconButton, Money, SectionTitle } from "@/components/ui";
import { categorySpend, dailyExpenses, largestRemainder, monthSummary } from "@/lib/accounting";
import { downloadText, transactionsCsv } from "@/lib/csv";
import { currentMonthKey, monthEnd, shiftMonth, todayISO } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";

const FALLBACK = ["#145443", "#C99B48", "#2F628A", "#A83E3E", "#6B5B95", "#B5651D"];

export default function ReportsPage() {
  const app = useApp();
  const { ledger, derived, month } = app;
  const s = useMemo(() => monthSummary(derived, month), [derived, month]);
  const prev = useMemo(() => monthSummary(derived, shiftMonth(month, -1)), [derived, month]);
  const spend = useMemo(() => categorySpend(derived, month), [derived, month]);

  const slices: (Slice & { id?: string })[] = useMemo(() => {
    const MAX = 6;
    const top = spend.slice(0, MAX);
    const rest = spend.slice(MAX);
    const rows = top.map((r, i) => {
      const c = derived.catById.get(r.categoryId);
      return { id: r.categoryId, label: c?.name ?? tr("অজানা"), value: r.amount, color: c?.color ?? FALLBACK[i % FALLBACK.length], percent: 0 };
    });
    if (rest.length) rows.push({ id: "other", label: tr("অন্যান্য"), value: rest.reduce((a, b) => a + b.amount, 0), color: "#8A948E", percent: 0 });
    const pct = largestRemainder(rows.map((r) => r.value));
    return rows.map((r, i) => ({ ...r, percent: pct[i] }));
  }, [spend, derived.catById]);

  const endDate = month === currentMonthKey() ? todayISO() : monthEnd(month);
  const week = useMemo(() => dailyExpenses(derived, endDate, 7), [derived, endDate]);
  const diff = s.expenseTotal - prev.expenseTotal;
  const diffPct = prev.expenseTotal ? Math.round((Math.abs(diff) * 100) / prev.expenseTotal) : null;
  const saved = s.incomeTotal - s.expenseTotal;

  return (
    <div>
      <PageHeader scene="reports"
        title={tr("রিপোর্ট")}
        subtitle={tr("কোথায় কত গেল, এক নজরে")}
        actions={<IconButton icon="download" label={tr("এ মাসের CSV")} onClick={() => downloadText(`hishab-${month}.csv`, "text/csv", transactionsCsv(ledger, derived, month))} />}
      />
      <MonthSwitcher className="mb-3" />

      {s.count === 0 ? (
        <EmptyState icon="chart" title={tr("এ মাসে দেখানোর মতো কিছু নেই")} body={tr("লেনদেন যোগ করলে এখানে চার্ট ও তুলনা দেখা যাবে।")} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Card className="p-4">
              <p className="text-[14px] text-muted">{tr("খরচ (বাকিসহ)")}</p>
              <Money value={s.expenseTotal} className="block text-[24px] font-bold leading-tight" />
              {diffPct !== null && diff !== 0 && (
                <p className={`mt-1 flex items-center gap-1 text-[12.5px] font-semibold ${diff > 0 ? "text-rose" : "text-leaf"}`}>
                  <Icon name={diff > 0 ? "arrow-up-right" : "arrow-down-left"} size={14} />
                  {tr("গত মাসের চেয়ে")}{" "}{formatNumber(diffPct)}% {diff > 0 ? tb("বেশি", "higher") : tb("কম", "lower")}
                </p>
              )}
            </Card>
            <Card className="p-4">
              <p className="text-[14px] text-muted">{tr("আয়")}</p>
              <Money value={s.incomeTotal} className="block text-[24px] font-bold leading-tight text-leaf" />
              <p className={`num mt-1 text-[12.5px] font-semibold ${saved >= 0 ? "text-leaf" : "text-rose"}`}>{saved >= 0 ? tr("উদ্বৃত্ত") : tr("ঘাটতি")} {formatMoney(Math.abs(saved))}</p>
            </Card>
          </div>

          <SectionTitle>{tr("ক্যাটাগরি অনুযায়ী খরচ")}</SectionTitle>
          {slices.length === 0 ? <p className="text-muted">{tr("এ মাসে কোনো খরচ নেই।")}</p> : (
            <Card className="p-5">
              <Donut slices={slices} total={s.expenseTotal} label={tr("মোট খরচ")} />
              <ul className="mt-5 space-y-1">
                {slices.map((sl) => (
                  <li key={tn(sl.label)}>
                    <button
                      type="button" disabled={sl.id === "other"}
                      onClick={() => sl.id && app.openSheet({ type: "insight", categoryId: sl.id })}
                      className="flex min-h-12 w-full items-center gap-3 rounded-[14px] px-2 text-left hover:bg-surface2 disabled:hover:bg-transparent"
                    >
                      <span className="h-3.5 w-3.5 shrink-0 rounded-[5px]" style={{ background: sl.color }} />
                      <span className="flex-1 truncate text-[15.5px] font-medium">{tn(sl.label)}</span>
                      <span className="num text-[15px] font-bold">{formatMoney(sl.value)}</span>
                      <span className="num w-11 text-right text-[13px] text-muted">{formatNumber(sl.percent)}%</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-line pt-3 text-[12.5px] text-muted">{tr("ক্যাটাগরি ছুঁয়ে দেখুন কোন আইটেমে কত গেছে।")}</p>
            </Card>
          )}

          <SectionTitle>{tr("শেষ ৭ দিনের খরচ")}</SectionTitle>
          <Card className="p-5"><WeekBars data={week} /></Card>

          <SectionTitle>{tr("বাকির অবস্থা")}</SectionTitle>
          <Card className="divide-y divide-line">
            {[
              [tr("পরিশোধিত খরচ"), s.expensePaid, ""],
              [tr("বাকি খরচ (এখনো দেওয়া হয়নি)"), s.expenseUnpaid, s.expenseUnpaid ? "text-rose" : ""],
              [tr("প্রাপ্ত আয়"), s.incomeReceived, "text-primary"],
              [tr("আয়ের বাকি (এখনো পাওয়া যায়নি)"), s.incomeUnreceived, ""],
            ].map(([l, v, c]) => (
              <div key={String(l)} className="flex items-center justify-between px-4 py-3.5 text-[15px]">
                <span className="text-muted">{l}</span>
                <Money value={v as number} className={`font-bold ${c}`} />
              </div>
            ))}
          </Card>
          <Button variant="outline" full icon="download" className="mt-5" onClick={() => downloadText(`hishab-${month}.csv`, "text/csv", transactionsCsv(ledger, derived, month))}>
            {tr("এ মাসের CSV ডাউনলোড")}
          </Button>
        </>
      )}
    </div>
  );
}
