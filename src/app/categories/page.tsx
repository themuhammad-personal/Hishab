"use client";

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
      <PageHeader title="ক্যাটাগরি" subtitle="আয়-খরচকে নিজের মতো সাজিয়ে নিন" />
      <Segmented value={kind} onChange={setKind} options={[{ value: "expense", label: "খরচ" }, { value: "income", label: "আয়" }]} />
      <MonthSwitcher className="mt-2" />
      <ul className="mt-2 divide-y divide-line/70">
        {active.map((c) => {
          const s = spend.get(c.id);
          return (
            <li key={c.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => s && app.openSheet({ type: "insight", categoryId: c.id })}
                className="flex min-w-0 flex-1 items-center gap-3.5 rounded-2xl py-3 text-left active:bg-surface2/60"
                aria-label={`${c.name} — আইটেম অনুযায়ী দেখুন`}
              >
                <CategoryBadge color={c.color} icon={c.icon} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-semibold">{c.name}</span>
                  <span className="block text-[13px] text-muted">{s ? `${formatNumber(s.count)}টি লেনদেন` : "এ মাসে কিছু নেই"}</span>
                </span>
                {s && <Money value={s.amount} className="text-[16.5px] font-bold" />}
              </button>
              <IconButton icon="edit" label={`${c.name} সম্পাদনা`} size={18} className="!h-11 !w-11" onClick={() => app.openSheet({ type: "category", id: c.id })} />
              <IconButton
                icon="close" label={`${c.name} আর্কাইভ`} size={18} className="!h-11 !w-11 !text-muted"
                onClick={() => app.askConfirm({
                  title: `“${c.name}” আর্কাইভ করবেন?`, body: "পুরোনো লেনদেন ও রিপোর্ট অক্ষত থাকবে। নতুন এন্ট্রিতে এটি আর দেখা যাবে না; চাইলে ফিরিয়ে আনা যায়।",
                  confirmLabel: "আর্কাইভ", onConfirm: () => { const r = app.setCategoryArchived(c.id, true); if (!r.ok) app.toast(r.error, { tone: "error" }); },
                })}
              />
            </li>
          );
        })}
      </ul>
      {active.length === 0 && <EmptyState icon="tag" title="কোনো ক্যাটাগরি নেই" />}
      <Button variant="outline" full icon="plus" className="mt-4" onClick={() => app.openSheet({ type: "category", kind })}>নতুন ক্যাটাগরি</Button>

      {archived.length > 0 && (
        <>
          <button type="button" onClick={() => setShowArchived((v) => !v)} className="mt-6 flex h-11 w-full items-center justify-between px-1 text-[15px] font-semibold text-muted">
            আর্কাইভ করা ({formatNumber(archived.length)}) <Icon name={showArchived ? "chevron-down" : "chevron-right"} size={18} />
          </button>
          {showArchived && archived.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 py-2 opacity-75">
              <div className="flex items-center gap-3"><CategoryBadge color={c.color} icon={c.icon} size={40} /><span className="font-semibold">{c.name}</span></div>
              <Button size="sm" variant="soft" onClick={() => app.setCategoryArchived(c.id, false)}>ফিরিয়ে আনুন</Button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
