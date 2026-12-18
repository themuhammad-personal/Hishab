import { tn, tr } from "@/lib/i18n";
import { useMemo } from "react";
import { Ring } from "@/components/Charts";
import { MonthSwitcher, PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, Card, CategoryBadge, ProgressBar, SectionTitle } from "@/components/ui";
import { budgetState, categorySpend, monthSummary } from "@/lib/accounting";
import { shiftMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useApp } from "@/lib/store";

export default function BudgetPage() {
  const app = useApp();
  const { ledger, derived, month } = app;
  const s = useMemo(() => monthSummary(derived, month), [derived, month]);
  const spend = useMemo(() => new Map(categorySpend(derived, month).map((x) => [x.categoryId, x.amount])), [derived, month]);
  const limit = ledger.budgets.find((b) => b.monthKey === month)?.limit ?? 0;
  const prevLimit = ledger.budgets.find((b) => b.monthKey === shiftMonth(month, -1))?.limit ?? 0;
  const st = budgetState(limit, s.expenseTotal);
  const tone = st.warning === "full" ? "rose" : st.warning === "eighty" ? "gold" : "primary";
  const cats = ledger.categories.filter((c) => c.kind === "expense" && (!c.archived || spend.has(c.id)));
  const catLimit = (id: string) => ledger.categoryBudgets.find((b) => b.monthKey === month && b.categoryId === id)?.limit ?? 0;
  const withLimits = cats.filter((c) => catLimit(c.id) > 0);
  const without = cats.filter((c) => catLimit(c.id) === 0);

  const copyPrev = () => {
    const p = shiftMonth(month, -1);
    if (prevLimit) app.setBudget(month, prevLimit);
    ledger.categoryBudgets.filter((b) => b.monthKey === p).forEach((b) => app.setCategoryBudget(month, b.categoryId, b.limit));
    app.toast(tr("গত মাসের বাজেট কপি হয়েছে"), { tone: "success" });
  };

  return (
    <div>
      <PageHeader scene="budget" title={tr("বাজেট")} subtitle={tr("সীমা ছুঁলে জানাবে, আটকাবে না")} />
      <MonthSwitcher className="mb-3" />

      <Card className="p-5">
        {limit > 0 ? (
          <>
            <div className="flex items-center gap-5">
              <Ring percent={st.percent} tone={tone} size={92} />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] text-muted">{tr("মাসের সীমা")}</p>
                <p className="num text-[30px] font-bold leading-tight">{formatMoney(limit)}</p>
                <p className="num text-[14px] text-muted">{tr("খরচ হয়েছে")}{" "}{formatMoney(st.spent)}{" "}{tr("(বাকিসহ)")}</p>
              </div>
            </div>
            <div className="mt-4"><ProgressBar percent={st.percent} tone={tone} height={12} /></div>
            <p className={`mt-3 text-[15px] font-semibold ${st.warning === "full" ? "text-rose" : st.warning === "eighty" ? "text-goldink" : "text-primary"}`}>
              {st.warning === "full" ? tr("সীমা ছাড়িয়ে গেছে {0}", formatMoney(-st.remaining)) : st.warning === "eighty" ? tr("৮০% পেরিয়েছে — আর {0} বাকি", formatMoney(st.remaining)) : tr("এখনো {0} খরচ করা যাবে", formatMoney(st.remaining))}
            </p>
            <Button variant="soft" size="sm" icon="edit" className="mt-4" onClick={() => app.openSheet({ type: "budget", monthKey: month })}>{tr("সীমা বদলান")}</Button>
          </>
        ) : (
          <div className="py-3 text-center">
            <span className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-[14px] bg-primarysoft text-primary"><Icon name="target" size={30} /></span>
            <p className="text-[18px] font-bold">{tr("এ মাসের বাজেট নেই")}</p>
            <p className="mx-auto mt-1 max-w-xs text-[14px] text-muted">{tr("মাসে মোট কত খরচ করতে চান ঠিক করুন; ক্যাটাগরি ধরেও সীমা দিতে পারবেন।")}</p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button icon="plus" onClick={() => app.openSheet({ type: "budget", monthKey: month })}>{tr("বাজেট ঠিক করুন")}</Button>
              {prevLimit > 0 && <Button variant="outline" icon="copy" onClick={copyPrev}>{tr("গত মাসের মতো")}</Button>}
            </div>
          </div>
        )}
      </Card>

      {st.warning !== "none" && (
        <div role="status" className={`mt-3 flex items-start gap-3 rounded-[16px] p-4 ${st.warning === "full" ? "bg-rosesoft text-rose" : "bg-goldsoft text-goldink"}`}>
          <Icon name="alert" className="mt-0.5 shrink-0" />
          <p className="text-[14.5px] font-medium leading-relaxed">
            {st.warning === "full" ? tr("এ মাসের বাজেট শেষ। তবু নতুন খরচ লিখতে বাধা নেই — হিসাব ঠিকই থাকবে।") : tr("বাজেটের ৮০% খরচ হয়ে গেছে। বাকি দিনগুলো একটু হিসাব করে চলুন।")}
          </p>
        </div>
      )}

      <SectionTitle>{tr("ক্যাটাগরি ধরে সীমা")}</SectionTitle>
      <div className="space-y-2.5">
        {withLimits.map((c) => {
          const b = budgetState(catLimit(c.id), spend.get(c.id) ?? 0);
          const t = b.warning === "full" ? "rose" : b.warning === "eighty" ? "gold" : "primary";
          return (
            <button key={c.id} type="button" onClick={() => app.openSheet({ type: "budget", monthKey: month, categoryId: c.id })} className="block w-full rounded-[14px] border border-line bg-surface p-4 text-left shadow-card transition active:scale-[0.99]">
              <div className="flex items-center gap-3">
                <CategoryBadge color={c.color} icon={c.icon} size={42} />
                <p className="flex-1 truncate text-[16.5px] font-bold">{tn(c.name)}</p>
                <p className="num text-[14px] text-muted"><b className="text-ink">{formatMoney(b.spent)}</b> / {formatMoney(b.limit)}</p>
              </div>
              <div className="mt-3"><ProgressBar percent={b.percent} tone={t} /></div>
              {b.warning !== "none" && <p className={`mt-1.5 text-[12.5px] font-semibold ${b.warning === "full" ? "text-rose" : "text-goldink"}`}>{b.warning === "full" ? tr("সীমা ছাড়িয়েছে") : tr("৮০% পেরিয়েছে")}</p>}
            </button>
          );
        })}
        {without.length > 0 && (
          <div className="rounded-[14px] border border-dashed border-line p-3">
            <p className="mb-2 px-1 text-[13px] font-semibold text-muted">{tr("সীমা দিন")}</p>
            <div className="flex flex-wrap gap-2">
              {without.map((c) => (
                <button key={c.id} type="button" onClick={() => app.openSheet({ type: "budget", monthKey: month, categoryId: c.id })} className="inline-flex min-h-11 items-center gap-1.5 rounded-[14px] border border-line bg-surface px-3 text-[14px] font-medium hover:bg-surface2">
                  <Icon name="plus" size={15} className="text-primary" /> {tn(c.name)}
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
