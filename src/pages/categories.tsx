import { tb, tn, tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { MonthSwitcher, PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, CategoryBadge, EmptyState, IconButton, Money, Segmented } from "@/components/ui";
import { categorySpend } from "@/lib/accounting";
import { formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";
import type { Kind } from "@/lib/types";

export default function CategoriesPage() {
  const app = useApp();
  const { ledger, derived, month } = app;
  const [kind, setKind] = useState<Kind>("expense");
  const [showArchived, setShowArchived] = useState(false);
  const spend = useMemo(() => new Map(categorySpend(derived, month, kind).map((s) => [s.categoryId, s])), [derived, month, kind]);
  const list = ledger.categories.filter((c) => c.kind === kind).sort((a, b) => (spend.get(b.id)?.amount ?? 0) - (spend.get(a.id)?.amount ?? 0) || a.sortOrder - b.sortOrder);
  const active = list.filter((c) => !c.archived);
  const archived = list.filter((c) => c.archived);

  return (
    <div>
      <PageHeader scene="categories" title={tb("ক্যাটাগরি", "Categories")} subtitle={tr("আয়-খরচকে নিজের মতো সাজিয়ে নিন")} />
      <Segmented value={kind} onChange={setKind} options={[{ value: "expense", label: tr("খরচ") }, { value: "income", label: tr("আয়") }]} />
      <MonthSwitcher className="mt-2" />
      <ul className="mt-2 divide-y divide-line/70">
        {active.map((c) => {
          const s = spend.get(c.id);
          return (
            <li key={c.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => s && app.openSheet({ type: "insight", categoryId: c.id })}
                className="flex min-w-0 flex-1 items-center gap-3.5 rounded-[16px] py-3 text-left active:bg-surface2/60"
                aria-label={tr("{0} — আইটেম অনুযায়ী দেখুন", c.name)}
              >
                <CategoryBadge color={c.color} icon={c.icon} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-semibold">{tn(c.name)}</span>
                  <span className="block text-[13px] text-muted">{s ? tr("{0}টি লেনদেন", formatNumber(s.count)) : tr("এ মাসে কিছু নেই")}</span>
                </span>
                {s && <Money value={s.amount} className="text-[16.5px] font-bold" />}
              </button>
              <IconButton icon="edit" label={tr("{0} সম্পাদনা", c.name)} size={18} className="!h-11 !w-11" onClick={() => app.openSheet({ type: "category", id: c.id })} />
              <IconButton
                icon="close" label={tr("{0} আর্কাইভ", c.name)} size={18} className="!h-11 !w-11 !text-muted"
                onClick={() => app.askConfirm({
                  title: tr("“{0}” আর্কাইভ করবেন?", c.name), body: tr("পুরোনো লেনদেন ও রিপোর্ট অক্ষত থাকবে। নতুন এন্ট্রিতে এটি আর দেখা যাবে না; চাইলে ফিরিয়ে আনা যায়।"),
                  confirmLabel: tr("আর্কাইভ"), onConfirm: () => { const r = app.setCategoryArchived(c.id, true); if (!r.ok) app.toast(r.error, { tone: "error" }); },
                })}
              />
            </li>
          );
        })}
      </ul>
      {active.length === 0 && <EmptyState icon="tag" title={tr("কোনো ক্যাটাগরি নেই")} />}

      {archived.length > 0 && (
        <>
          <button type="button" onClick={() => setShowArchived((v) => !v)} className="mt-6 flex h-11 w-full items-center justify-between px-1 text-[15px] font-semibold text-muted">
            {tr("আর্কাইভ করা (")}{formatNumber(archived.length)}) <Icon name={showArchived ? "chevron-down" : "chevron-right"} size={18} />
          </button>
          {showArchived && archived.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 py-2 opacity-75">
              <div className="flex items-center gap-3"><CategoryBadge color={c.color} icon={c.icon} size={40} /><span className="font-semibold">{tn(c.name)}</span></div>
              <Button size="sm" variant="soft" onClick={() => app.setCategoryArchived(c.id, false)}>{tr("ফিরিয়ে আনুন")}</Button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
