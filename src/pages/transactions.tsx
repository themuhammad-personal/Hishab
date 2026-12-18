import { tn, tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MonthSwitcher, PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { TransactionRow } from "@/components/TransactionRow";
import { Button, EmptyState, IconButton, Select, Segmented, TextInput, cx } from "@/components/ui";
import { remainingOf } from "@/lib/accounting";
import { formatDateLong, monthKeyOf, relativeDate } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";

type Filter = "all" | "expense" | "income" | "due";

interface Initial { q: string; filter: Filter; scope: "month" | "all"; cat: string; wallet: string }

/** Reads ?q= &filter= &scope= &cat= &wallet= (মুনশি links here) and restarts the view when they change. */
export default function TransactionsPage() {
  const [sp] = useSearchParams();
  const f = sp.get("filter");
  const initial: Initial = {
    q: (sp.get("q") ?? "").slice(0, 80),
    filter: f === "expense" || f === "income" || f === "due" ? f : "all",
    scope: sp.get("scope") === "all" ? "all" : "month",
    cat: sp.get("cat") ?? "",
    wallet: sp.get("wallet") ?? "",
  };
  return <TransactionsView key={sp.toString()} initial={initial} />;
}

function TransactionsView({ initial }: { initial: Initial }) {
  const app = useApp();
  const { derived, ledger, month } = app;
  const [q, setQ] = useState(initial.q);
  const [filter, setFilter] = useState<Filter>(initial.filter);
  const [scope, setScope] = useState<"month" | "all">(initial.scope);
  const [cat, setCat] = useState(() => (ledger.categories.some((c) => c.id === initial.cat) ? initial.cat : ""));
  const [wallet, setWallet] = useState(() => (ledger.wallets.some((w) => w.id === initial.wallet) ? initial.wallet : ""));
  const [showFilters, setShowFilters] = useState(Boolean(initial.cat || initial.wallet));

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
      <PageHeader scene="transactions"
        title={tr("লেনদেন")}
        subtitle={tr("{0}টি এন্ট্রি", formatNumber(rows.length))}
        actions={<IconButton icon="download" label={scope === "month" ? tr("এ মাসের লেনদেন CSV ফাইলে নামান") : tr("সব লেনদেন CSV ফাইলে নামান")} onClick={() => app.exportCsv(scope === "month" ? month : undefined)} />}
      />
      {scope === "month" && <MonthSwitcher className="mb-2" />}

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Icon name="search" size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <TextInput type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("শিরোনাম, দোকান, নোট খুঁজুন")} className="pl-11" aria-label={tr("লেনদেন খুঁজুন")} />
        </div>
        <button
          type="button" aria-label={tr("ক্যাটাগরি ও ওয়ালেট দিয়ে ছাঁকুন")} aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}
          className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-[14px] border transition", showFilters || cat || wallet ? "border-primary bg-primarysoft text-primary" : "border-line bg-surface")}
        >
          <Icon name="filter" size={19} />
        </button>
      </div>

      <div className="mt-3">
        <Segmented
          value={filter} onChange={setFilter}
          options={[{ value: "all", label: tr("সব") }, { value: "expense", label: tr("খরচ") }, { value: "income", label: tr("আয়") }, { value: "due", label: tr("বাকি") }]}
        />
      </div>

      {showFilters && (
        <div className="anim-rise mt-3 grid grid-cols-2 gap-3 rounded-[14px] border border-line bg-surface p-3">
          <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label={tr("ক্যাটাগরি")}>
            <option value="">{tr("সব ক্যাটাগরি")}</option>
            {ledger.categories.map((c) => <option key={c.id} value={c.id}>{tn(c.name)}</option>)}
          </Select>
          <Select value={wallet} onChange={(e) => setWallet(e.target.value)} aria-label={tr("ওয়ালেট")}>
            <option value="">{tr("সব ওয়ালেট")}</option>
            {ledger.wallets.map((w) => <option key={w.id} value={w.id}>{tn(w.name)}</option>)}
          </Select>
          <button type="button" onClick={() => setScope(scope === "month" ? "all" : "month")} className="col-span-2 h-11 rounded-[16px] bg-surface2 text-[14px] font-semibold text-primary">
            {scope === "month" ? tr("সব মাসের লেনদেন দেখুন") : tr("শুধু নির্বাচিত মাস দেখুন")}
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <p className="num mt-4 flex gap-4 px-1 text-[14px] text-muted">
          <span>{tr("খরচ")}{" "}<b className="text-ink">{formatMoney(totalOut)}</b></span>
          <span>{tr("আয়")}{" "}<b className="text-leaf">{formatMoney(totalIn)}</b></span>
        </p>
      )}

      <div className="mt-3 space-y-5">
        {groups.length === 0 ? (
          <EmptyState
            icon={filtering ? "search" : undefined} art={filtering ? undefined : "chest"}
            title={filtering ? tr("কিছু পাওয়া যায়নি") : scope === "month" ? tr("এ মাসের পাতা সাদা") : tr("খাতায় এখনো কিছু লেখা নেই")}
            body={filtering ? tr("অন্য শব্দে খুঁজুন, বা ছাঁকনিগুলো সরিয়ে দেখুন।") : tr("＋ চেপে নতুন হিসাব লিখুন, অথবা মুনশিকে বলুন।")}
            action={filtering ? <Button variant="soft" size="sm" onClick={() => { setQ(""); setCat(""); setWallet(""); setFilter("all"); }}>{tr("ছাঁকনি সরান")}</Button> : undefined}
          />
        ) : (
          groups.map(([date, list]) => {
            const day = list.filter((t) => t.kind === "expense").reduce((s, t) => s + t.amount, 0);
            return (
              <section key={date} aria-label={formatDateLong(date)}>
                <div className="sticky top-[calc(56px+var(--top))] z-10 -mx-1 flex items-baseline justify-between border-b border-line bg-paper/95 px-1 py-2 backdrop-blur lg:top-0">
                  <h3 className="serif text-[15px] font-semibold">{relativeDate(date)} <span className="font-sans font-normal text-muted">· {formatDateLong(date).split(",")[0]}</span></h3>
                  {day > 0 && <span className="num text-[13px] text-muted">{tr("খরচ")}{" "}{formatMoney(day)}</span>}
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
