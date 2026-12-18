import { useMemo } from "react";
import { Ring } from "@/components/Charts";
import { MonthSwitcher, PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Art, Button, Card, CategoryBadge, ProgressBar, SectionTitle } from "@/components/ui";
import { budgetState, categorySpend, monthSummary } from "@/lib/accounting";
import { shiftMonth } from "@/lib/dates";
import { displayCatName } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";

export default function BudgetPage() {
  const app = useApp();
  const { ledger, derived, month, lang, t } = app;
  const prevMonth = shiftMonth(month, -1);
  const s = useMemo(() => monthSummary(derived, month), [derived, month]);
  const spend = useMemo(() => new Map(categorySpend(derived, month).map((x) => [x.categoryId, x.amount])), [derived, month]);
  const limit = ledger.budgets.find((b) => b.monthKey === month)?.limit ?? 0;
  const hasPrevBudget =
    (ledger.budgets.find((b) => b.monthKey === prevMonth)?.limit ?? 0) > 0 ||
    ledger.categoryBudgets.some((b) => b.monthKey === prevMonth && b.limit > 0);
  const st = budgetState(limit, s.expenseTotal);
  const tone = st.warning === "full" ? "rose" : st.warning === "eighty" ? "gold" : "primary";
  const cats = ledger.categories.filter((c) => c.kind === "expense" && (!c.archived || spend.has(c.id)));
  const catLimit = (id: string) => ledger.categoryBudgets.find((b) => b.monthKey === month && b.categoryId === id)?.limit ?? 0;
  const withLimits = cats.filter((c) => catLimit(c.id) > 0);
  const without = cats.filter((c) => catLimit(c.id) === 0);

  const copyPrev = () => {
    const count = app.copyBudget(prevMonth, month);
    if (count > 0) app.toast(t(`গত মাসের ${formatNumber(count)}টি বাজেট সীমা কপি হয়েছে`, `Copied ${formatNumber(count)} limits from last month`), { tone: "success" });
    else app.toast(t("গত মাসে কপি করার মতো কোনো বাজেট ছিল না", "No budget found in last month"));
  };

  return (
    <div>
      <PageHeader scene="budget" title={t("বাজেট", "Budget")} subtitle={t("সীমা ছুঁলে জানাবে, আটকাবে না", "Alerts at 80% & 100%, never blocks entries")} />
      <MonthSwitcher className="mb-3" />

      <Card className="p-5">
        {limit > 0 ? (
          <>
            <div className="flex items-center gap-5">
              <Ring percent={st.percent} tone={tone} size={92} />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] text-muted">{t("মাসের সীমা", "Monthly limit")}</p>
                <p className="num text-[30px] font-bold leading-tight">{formatMoney(limit)}</p>
                <p className="num text-[14px] text-muted">{t(`খরচ হয়েছে ${formatMoney(st.spent)} (বাকিসহ)`, `Spent ${formatMoney(st.spent)} (incl. dues)`)}</p>
              </div>
            </div>
            <div className="mt-4"><ProgressBar percent={st.percent} tone={tone} height={12} /></div>
            <p className={`mt-3 text-[15px] font-semibold ${st.warning === "full" ? "text-rose" : st.warning === "eighty" ? "text-goldink" : "text-primary"}`}>
              {st.warning === "full"
                ? t(`সীমা ছাড়িয়ে গেছে ${formatMoney(-st.remaining)}`, `Over budget by ${formatMoney(-st.remaining)}`)
                : st.warning === "eighty"
                  ? t(`৮০% পেরিয়েছে — আর ${formatMoney(st.remaining)} বাকি`, `Past 80% — ${formatMoney(st.remaining)} left`)
                  : t(`এখনো ${formatMoney(st.remaining)} খরচ করা যাবে`, `${formatMoney(st.remaining)} remaining`)}
            </p>
            <Button variant="soft" size="sm" icon="edit" className="mt-4" onClick={() => app.openSheet({ type: "budget", monthKey: month })}>{t("সীমা বদলান", "Edit limit")}</Button>
          </>
        ) : (
          <div className="py-3 text-center">
            <Art name="bank" width={114} className="mx-auto mb-3 drop-shadow-[0_10px_10px_rgba(12,44,32,.14)]" />
            <p className="serif text-[19px] font-semibold">{t("এ মাসের বাজেট নেই", "No budget set for this month")}</p>
            <p className="mx-auto mt-1 max-w-xs text-[14px] text-muted">
              {t("নিচের ＋ চেপে মাসের মোট খরচের সীমা ঠিক করুন, অথবা নিচের খাতগুলোতে আলাদা সীমা দিন।", "Tap ＋ below to set a monthly spending cap, or set per-category limits below.")}
            </p>
            {hasPrevBudget && (
              <div className="mt-4 flex justify-center">
                <Button variant="outline" icon="copy" onClick={copyPrev}>{t("গত মাসের বাজেট কপি করুন", "Copy last month's budget")}</Button>
              </div>
            )}
          </div>
        )}
      </Card>

      {st.warning !== "none" && (
        <div role="status" className={`mt-3 flex items-start gap-3 rounded-[16px] p-4 ${st.warning === "full" ? "bg-rosesoft text-rose" : "bg-goldsoft text-goldink"}`}>
          <Icon name="alert" className="mt-0.5 shrink-0" />
          <p className="text-[14.5px] font-medium leading-relaxed">
            {st.warning === "full"
              ? t("এ মাসের বাজেট শেষ। তবু নতুন খরচ লিখতে বাধা নেই — হিসাব ঠিকই থাকবে।", "Monthly budget reached. You can still log expenses freely so your books stay accurate.")
              : t("বাজেটের ৮০% খরচ হয়ে গেছে। বাকি দিনগুলো একটু হিসাব করে চলুন।", "You have reached 80% of this month's budget.")}
          </p>
        </div>
      )}

      <SectionTitle icon="target">{t("ক্যাটাগরি ধরে সীমা", "Category Limits")}</SectionTitle>
      <div className="space-y-2.5">
        {withLimits.map((c) => {
          const b = budgetState(catLimit(c.id), spend.get(c.id) ?? 0);
          const tone_ = b.warning === "full" ? "rose" : b.warning === "eighty" ? "gold" : "primary";
          return (
            <button key={c.id} type="button" onClick={() => app.openSheet({ type: "budget", monthKey: month, categoryId: c.id })} className="glass-card press block w-full rounded-[16px] border border-line p-4 text-left shadow-card">
              <div className="flex items-center gap-3">
                <CategoryBadge color={c.color} icon={c.icon} size={42} />
                <p className="flex-1 truncate text-[16.5px] font-bold">{displayCatName(c.name, lang)}</p>
                <p className="num text-[14px] text-muted"><b className="text-ink">{formatMoney(b.spent)}</b> / {formatMoney(b.limit)}</p>
              </div>
              <div className="mt-3"><ProgressBar percent={b.percent} tone={tone_} /></div>
              {b.warning !== "none" && (
                <p className={`mt-1.5 text-[12.5px] font-semibold ${b.warning === "full" ? "text-rose" : "text-goldink"}`}>
                  {b.warning === "full" ? t("সীমা ছাড়িয়েছে", "Over limit") : t("৮০% পেরিয়েছে", "Past 80%")}
                </p>
              )}
            </button>
          );
        })}
        {without.length > 0 && (
          <div className="glass-card rounded-[16px] border border-dashed border-line p-3.5">
            <p className="mb-2 px-1 text-[13px] font-semibold text-muted">{t("সীমা দিন", "Add category cap")}</p>
            <div className="flex flex-wrap gap-2">
              {without.map((c) => (
                <button key={c.id} type="button" onClick={() => app.openSheet({ type: "budget", monthKey: month, categoryId: c.id })} className="press inline-flex min-h-11 items-center gap-1.5 rounded-[14px] border border-line bg-surface px-3 text-[14px] font-medium hover:bg-surface2">
                  <Icon name="plus" size={15} className="text-primary" /> {displayCatName(c.name, lang)}
                  {spend.get(c.id) ? <span className="num text-[12px] text-muted">({formatMoney(spend.get(c.id)!)})</span> : null}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
