"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MonthSwitcher, PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { TransactionRow } from "@/components/TransactionRow";
import { EmptyState, IconButton, Select, Segmented, TextInput, cx } from "@/components/ui";
import { remainingOf } from "@/lib/accounting";
import { downloadText, transactionsCsv } from "@/lib/csv";
import { formatDateLong, monthKeyOf, relativeDate } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";

type Filter = "all" | "expense" | "income" | "due";

/** Reads ?q= &filter= &scope= (the assistant and shortcuts link here) and restarts the view when they change. */
export default function TransactionsPage() {
  return (
    <Suspense fallback={null}>
      <TransactionsRoute />
    </Suspense>
  );
}

function TransactionsRoute() {
  const sp = useSearchParams();
  const f = sp.get("filter");
  const initial = {
    q: (sp.get("q") ?? "").slice(0, 80),
    filter: (f === "expense" || f === "income" || f === "due" ? f : "all") as Filter,
    scope: (sp.get("scope") === "all" ? "all" : "month") as "month" | "all",
  };
  return <TransactionsView key={sp.toString()} initial={initial} />;
}

function TransactionsView({ initial }: { initial: { q: string; filter: Filter; scope: "month" | "all" } }) {
  const app = useApp();
  const { derived, ledger, month } = app;
  const [q, setQ] = useState(initial.q);
  const [filter, setFilter] = useState<Filter>(initial.filter);
  const [scope, setScope] = useState<"month" | "all">(initial.scope);
  const [cat, setCat] = useState("");
  const [wallet, setWallet] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return derived.active
      .filter((t) => scope === "all" || monthKeyOf(t.date) === month)
      .filter((t) => filter === "all" || (filter === "due" ? remainingOf(derived, t) > 0 && !!t.dueDirection : t.kind === filter))
      .filter((t) => !cat || t.categoryId === cat)
      .filter((t) => !wallet || (derived.paymentsByTx.get(t.id) ?? []).some((p) => p.walletId === wallet) || t.walletId === wallet)
      .filter((t) => {
        if (!needle) return true;
        const c = derived.catById.get(t.categoryId)?.name ?? "";
        return [t.title, t.party, t.note, c].some((x) => x?.toLowerCase().includes(needle));
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [derived, q, filter, scope, cat, wallet, month]);

  const groups = useMemo(() => {
    const m = new Map<string, typeof rows>();
    for (const t of rows) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return [...m.entries()];
  }, [rows]);

  const totalOut = rows.filter((t) => t.kind === "expense").reduce((s, t) => s + t.amount, 0);
  const totalIn = rows.filter((t) => t.kind === "income").reduce((s, t) => s + t.amount, 0);
  const filtering = q || cat || wallet || filter !== "all";

  return (
    <div>
      <PageHeader
        title="লেনদেন"
        subtitle={`${formatNumber(rows.length)}টি এন্ট্রি`}
        actions={
          <IconButton
            icon="download" label="CSV এক্সপোর্ট"
            onClick={() => downloadText(`hishab-${scope === "month" ? month : "all"}.csv`, "text/csv", transactionsCsv(ledger, derived, scope === "month" ? month : undefined))}
          />
        }
      />
      {scope === "month" && <MonthSwitcher className="mb-2" />}

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Icon name="search" size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="শিরোনাম, দোকান, নোট খুঁজুন" className="pl-11" aria-label="খুঁজুন" />
        </div>
        <button
          type="button" aria-label="ফিল্টার" aria-pressed={showFilters} onClick={() => setShowFilters((v) => !v)}
          className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-[14px] border transition", showFilters || cat || wallet ? "border-primary bg-primarysoft text-primary" : "border-line bg-surface")}
        >
          <Icon name="filter" size={19} />
        </button>
      </div>

      <div className="mt-3">
        <Segmented
          value={filter} onChange={setFilter}
          options={[{ value: "all", label: "সব" }, { value: "expense", label: "খরচ" }, { value: "income", label: "আয়" }, { value: "due", label: "বাকি" }]}
        />
      </div>

      {showFilters && (
        <div className="anim-rise mt-3 grid grid-cols-2 gap-3 rounded-[20px] border border-line bg-surface p-3">
          <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="ক্যাটাগরি">
            <option value="">সব ক্যাটাগরি</option>
            {ledger.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={wallet} onChange={(e) => setWallet(e.target.value)} aria-label="ওয়ালেট">
            <option value="">সব ওয়ালেট</option>
            {ledger.wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
          <button type="button" onClick={() => setScope(scope === "month" ? "all" : "month")} className="col-span-2 h-11 rounded-[12px] bg-surface2 text-[14px] font-semibold text-primary">
            {scope === "month" ? "সব মাসের লেনদেন দেখুন" : "শুধু নির্বাচিত মাস দেখুন"}
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <p className="num mt-4 flex gap-4 px-1 text-[14px] text-muted">
          <span>খরচ <b className="text-ink">{formatMoney(totalOut)}</b></span>
          <span>আয় <b className="text-primary">{formatMoney(totalIn)}</b></span>
        </p>
      )}

      <div className="mt-3 space-y-5">
        {groups.length === 0 ? (
          <EmptyState
            icon={filtering ? "search" : "book"}
            title={filtering ? "কিছু পাওয়া যায়নি" : "এ মাসে কোনো লেনদেন নেই"}
            body={filtering ? "অন্য শব্দে খুঁজুন বা ফিল্টার সরান।" : "নিচের বাটন থেকে নতুন হিসাব যোগ করুন।"}
          />
        ) : (
          groups.map(([date, list]) => {
            const day = list.filter((t) => t.kind === "expense").reduce((s, t) => s + t.amount, 0);
            return (
              <section key={date} aria-label={formatDateLong(date)}>
                <div className="sticky top-16 z-10 -mx-1 flex items-baseline justify-between bg-paper/92 px-1 py-2 backdrop-blur lg:top-0">
                  <h3 className="text-[15px] font-bold">{relativeDate(date)} <span className="font-medium text-muted">· {formatDateLong(date).split(",")[0]}</span></h3>
                  {day > 0 && <span className="num text-[13px] text-muted">খরচ {formatMoney(day)}</span>}
                </div>
                <div className="divide-y divide-line/70">
                  {list.map((t) => <TransactionRow key={t.id} tx={t} showDate={false} />)}
                </div>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
