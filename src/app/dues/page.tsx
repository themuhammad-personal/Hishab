"use client";

import { useMemo, useState } from "react";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, CategoryBadge, EmptyState, Pill, ProgressBar, Segmented, cx } from "@/components/ui";
import { dueItems, openDueTotals, type DueItem } from "@/lib/accounting";
import { dueLabel, formatDate } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";

type Tab = "payable" | "receivable" | "all";

export default function DuesPage() {
  const app = useApp();
  const { derived } = app;
  const [tab, setTab] = useState<Tab>("payable");
  const [settled, setSettled] = useState(false);
  const items = useMemo(() => dueItems(derived), [derived]);
  const totals = openDueTotals(items);

  const list = useMemo(() => {
    return items
      .filter((i) => (tab === "all" ? true : i.direction === tab))
      .filter((i) => (settled ? i.remaining === 0 : i.remaining > 0))
      .sort((a, b) => {
        if (settled) return b.tx.date.localeCompare(a.tx.date);
        const ad = a.tx.dueDate ?? "9999-12-31";
        const bd = b.tx.dueDate ?? "9999-12-31";
        return ad.localeCompare(bd) || b.tx.createdAt - a.tx.createdAt;
      });
  }, [items, tab, settled]);

  const settledCount = items.filter((i) => i.remaining === 0).length;

  return (
    <div>
      <PageHeader title="বাকির খাতা" subtitle="দেনা, পাওনা ও আংশিক পরিশোধ এক জায়গায়" />

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-[22px] border border-line bg-rosesoft p-4">
          <p className="text-[14px] text-muted">আমি দেব</p>
          <p className="num mt-1 text-[28px] font-bold leading-tight text-rose">{formatMoney(totals.payable)}</p>
          <p className="text-[13px] text-muted">{formatNumber(totals.payableCount)}টি বাকি</p>
        </div>
        <div className="rounded-[22px] border border-line bg-primarysoft p-4">
          <p className="text-[14px] text-muted">আমি পাব</p>
          <p className="num mt-1 text-[28px] font-bold leading-tight text-primary">{formatMoney(totals.receivable)}</p>
          <p className="text-[13px] text-muted">{formatNumber(totals.receivableCount)}টি পাওনা</p>
        </div>
      </div>

      <div className="mt-4">
        <Segmented
          value={tab} onChange={setTab}
          options={[
            { value: "payable", label: "দেনা", badge: formatNumber(totals.payableCount) },
            { value: "receivable", label: "পাওনা", badge: formatNumber(totals.receivableCount) },
            { value: "all", label: "সব" },
          ]}
        />
      </div>

      <div className="mt-4 space-y-3">
        {list.length === 0 ? (
          <EmptyState
            icon={settled ? "check" : "receipt"}
            title={settled ? "এখনো কোনো বাকি শোধ হয়নি" : tab === "receivable" ? "কারো কাছে পাওনা নেই" : tab === "payable" ? "কোনো দেনা নেই — দারুণ!" : "কোনো খোলা বাকি নেই"}
            body={settled ? undefined : "দোকানে বাকিতে কিনলে বা কাউকে ধার দিলে নতুন বাকি যোগ করুন।"}
            action={!settled && <Button icon="plus" onClick={() => app.openSheet({ type: "entry", direction: tab === "receivable" ? "receivable" : "payable" })}>নতুন বাকি</Button>}
          />
        ) : (
          list.map((i) => <DueCard key={i.tx.id} item={i} />)
        )}
      </div>

      {settledCount > 0 && (
        <button type="button" onClick={() => setSettled((v) => !v)} className="mx-auto mt-5 flex h-11 items-center gap-2 rounded-full px-4 text-[14.5px] font-semibold text-primary hover:bg-primarysoft">
          <Icon name={settled ? "chevron-left" : "check"} size={17} />
          {settled ? "খোলা বাকিতে ফিরুন" : `শোধ হওয়া ${formatNumber(settledCount)}টি দেখুন`}
        </button>
      )}

      <div className="mt-6 flex gap-3 rounded-[20px] bg-goldsoft p-4 text-goldink">
        <Icon name="calendar" className="mt-0.5 shrink-0" />
        <div>
          <p className="text-[15.5px] font-bold">তারিখ মনে রাখতে</p>
          <p className="text-[13.5px] leading-relaxed opacity-90">বাকির ইতিহাসে গিয়ে “ক্যালেন্ডারে রিমাইন্ডার যোগ করুন” চাপলে আপনার ফোনের ক্যালেন্ডারে এক দিন আগে থেকে জানানো হবে। শেষ তারিখ পেরোলে এখানে লাল চিহ্ন দেখাবে।</p>
        </div>
      </div>
    </div>
  );
}

function DueCard({ item }: { item: DueItem }) {
  const app = useApp();
  const { tx, remaining, paid, direction } = item;
  const cat = app.derived.catById.get(tx.categoryId);
  const income = direction === "receivable";
  const pct = Math.round((paid * 100) / tx.amount);
  const due = tx.dueDate && remaining > 0 ? dueLabel(tx.dueDate) : null;
  return (
    <article className={cx("rounded-[24px] border bg-surface p-4 shadow-card", due?.overdue ? "border-rose/50" : "border-line")}>
      <div className="flex items-start gap-3.5">
        <CategoryBadge color={cat?.color ?? "#A83E3E"} icon={cat?.icon ?? "receipt"} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[18px] font-bold leading-tight">{tx.party || tx.title}</h3>
          <p className="truncate text-[13.5px] text-muted">
            {tx.party ? `${tx.title} · ` : ""}মূল <span className="num">{formatMoney(tx.amount)}</span>
            {paid > 0 && <> · {income ? "প্রাপ্ত" : "পরিশোধ"} <span className="num">{formatMoney(paid)}</span></>}
          </p>
        </div>
        <div className="text-right">
          <p className={cx("num text-[21px] font-bold leading-tight", remaining === 0 ? "text-muted" : income ? "text-primary" : "text-rose")}>{formatMoney(remaining)}</p>
          <p className="text-[12.5px] text-muted">{remaining === 0 ? "শোধ হয়েছে" : income ? "পাওনা আছে" : "বাকি আছে"}</p>
        </div>
      </div>
      <div className="mt-3.5"><ProgressBar percent={pct} tone={remaining === 0 ? "primary" : "primary"} /></div>
      <div className="mt-2 flex items-center justify-between text-[13px] text-muted">
        <span>{pct === 0 ? "এখনো শোধ হয়নি" : `${formatNumber(pct)}% ${income ? "পাওয়া গেছে" : "পরিশোধিত"}`}</span>
        {due ? (
          <Pill tone={due.overdue ? "bad" : due.soon ? "warn" : "neutral"}><Icon name="calendar" size={13} /> {due.text}</Pill>
        ) : (
          <span>{formatDate(tx.date)}</span>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line/70 pt-3">
        <button type="button" onClick={() => app.openSheet({ type: "history", txId: tx.id })} className="h-11 rounded-xl px-1 text-[15px] font-bold text-primary hover:underline">
          {paid > 0 ? "পরিশোধের ইতিহাস" : "ইতিহাস"}
        </button>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" icon="edit" aria-label="সম্পাদনা" onClick={() => app.openSheet({ type: "entry", txId: tx.id })} />
          {remaining > 0 && <Button size="sm" onClick={() => app.openSheet({ type: "pay", txId: tx.id })}>{income ? "টাকা পেলাম" : "পরিশোধ করুন"}</Button>}
        </div>
      </div>
    </article>
  );
}
