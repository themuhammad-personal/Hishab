import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MonthSwitcher, PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { TransactionRow } from "@/components/TransactionRow";
import { Button, EmptyState, IconButton, Select, Segmented, TextInput, cx } from "@/components/ui";
import { remainingOf } from "@/lib/accounting";
import { formatDateLong, monthKeyOf, relativeDate } from "@/lib/dates";
import { displayCatName, displayWalletName } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";

type Filter = "all" | "expense" | "income" | "due";
interface Initial { q: string; filter: Filter; scope: "month" | "all"; cat: string; wallet: string }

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
  const { derived, ledger, month, lang, t } = app;
  const [q, setQ] = useState(initial.q);
  const [filter, setFilter] = useState<Filter>(initial.filter);
  const [scope, setScope] = useState<"month" | "all">(initial.scope);
  const [cat, setCat] = useState(() => (ledger.categories.some((c) => c.id === initial.cat) ? initial.cat : ""));
  const [wallet, setWallet] = useState(() => (ledger.wallets.some((w) => w.id === initial.wallet) ? initial.wallet : ""));
  const [showFilters, setShowFilters] = useState(Boolean(initial.cat || initial.wallet));

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return derived.active
      .filter((x) => scope === "all" || monthKeyOf(x.date) === month)
      .filter((x) => filter === "all" || (filter === "due" ? remainingOf(derived, x) > 0 && !!x.dueDirection : x.kind === filter))
      .filter((x) => !cat || x.categoryId === cat)
      .filter((x) => !wallet || (derived.paymentsByTx.get(x.id) ?? []).some((p) => p.walletId === wallet) || x.walletId === wallet)
      .filter((x) => {
        if (!needle) return true;
        const c = derived.catById.get(x.categoryId)?.name ?? "";
        const cEn = displayCatName(c, "en");
        return [x.title, x.party, x.note, c, cEn].some((str) => str?.toLowerCase().includes(needle));
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [derived, q, filter, scope, cat, wallet, month]);

  const groups = useMemo(() => {
    const m = new Map<string, typeof rows>();
    for (const x of rows) m.set(x.date, [...(m.get(x.date) ?? []), x]);
    return [...m.entries()];
  }, [rows]);

  const totalOut = rows.filter((x) => x.kind === "expense").reduce((s, x) => s + x.amount, 0);
  const totalIn = rows.filter((x) => x.kind === "income").reduce((s, x) => s + x.amount, 0);
  const filtering = q || cat || wallet || filter !== "all";

  return (
    <div>
      <PageHeader
        scene="transactions"
        title={t("লেনদেন", "Transactions")}
        subtitle={t(`${formatNumber(rows.length)}টি এন্ট্রি`, `${formatNumber(rows.length)} entries`)}
        actions={
          <IconButton
            icon="download"
            label={scope === "month" ? t("এ মাসের লেনদেন CSV ফাইলে নামান", "Download month CSV") : t("সব লেনদেন CSV ফাইলে নামান", "Download all CSV")}
            onClick={() => app.exportCsv(scope === "month" ? month : undefined)}
          />
        }
      />
      {scope === "month" && <MonthSwitcher className="mb-3" />}

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Icon name="search" size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <TextInput
            type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={t("শিরোনাম, দোকান, নোট খুঁজুন", "Search title, shop, note…")}
            className="pl-11" aria-label={t("লেনদেন খুঁজুন", "Search transactions")}
          />
        </div>
        <button
          type="button" aria-label={t("ক্যাটাগরি ও ওয়ালেট দিয়ে ছাঁকুন", "Filter by category & wallet")} aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}
          className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-[14px] border transition", showFilters || cat || wallet ? "border-primary bg-primarysoft text-primary" : "border-line bg-surface")}
        >
          <Icon name="filter" size={19} />
        </button>
      </div>

      <div className="mt-3">
        <Segmented
          value={filter} onChange={setFilter}
          options={[
            { value: "all", label: t("সব", "All") },
            { value: "expense", label: t("খরচ", "Expense") },
            { value: "income", label: t("আয়", "Income") },
            { value: "due", label: t("বাকি", "Dues") },
          ]}
        />
      </div>

      {showFilters && (
        <div className="glass-card anim-rise mt-3 grid grid-cols-2 gap-3 rounded-[16px] border border-line p-3">
          <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label={t("ক্যাটাগরি", "Category")}>
            <option value="">{t("সব ক্যাটাগরি", "All categories")}</option>
            {ledger.categories.map((c) => <option key={c.id} value={c.id}>{displayCatName(c.name, lang)}</option>)}
          </Select>
          <Select value={wallet} onChange={(e) => setWallet(e.target.value)} aria-label={t("ওয়ালেট", "Wallet")}>
            <option value="">{t("সব ওয়ালেট", "All wallets")}</option>
            {ledger.wallets.map((w) => <option key={w.id} value={w.id}>{displayWalletName(w.name, lang)}</option>)}
          </Select>
          <button type="button" onClick={() => setScope(scope === "month" ? "all" : "month")} className="col-span-2 h-11 rounded-[14px] bg-surface2 text-[14px] font-semibold text-primary">
            {scope === "month" ? t("সব মাসের লেনদেন দেখুন", "Show all months") : t("শুধু নির্বাচিত মাস দেখুন", "Selected month only")}
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <p className="num mt-4 flex gap-4 px-1 text-[14px] text-muted">
          <span>{t("খরচ", "Expense")} <b className="text-ink">{formatMoney(totalOut)}</b></span>
          <span>{t("আয়", "Income")} <b className="text-primary">{formatMoney(totalIn)}</b></span>
        </p>
      )}

      <div className="mt-3 space-y-5">
        {groups.length === 0 ? (
          <EmptyState
            icon={filtering ? "search" : undefined} art={filtering ? undefined : "khata"}
            title={filtering ? t("কিছু পাওয়া যায়নি", "No matching entries") : scope === "month" ? t("এ মাসের পাতা সাদা", "This month's page is blank") : t("খাতায় এখনো কিছু লেখা নেই", "Your ledger is empty")}
            body={filtering ? t("অন্য শব্দে খুঁজুন, বা ছাঁকনিগুলো সরিয়ে দেখুন।", "Try another keyword or clear active filters.") : t("＋ চেপে নতুন হিসাব লিখুন, অথবা মুনশিকে বলুন।", "Tap ＋ to add an entry, or tell Munshi.")}
            action={filtering ? <Button variant="soft" size="sm" onClick={() => { setQ(""); setCat(""); setWallet(""); setFilter("all"); }}>{t("ছাঁকনি সরান", "Clear filters")}</Button> : undefined}
          />
        ) : (
          groups.map(([date, list]) => {
            const day = list.filter((x) => x.kind === "expense").reduce((s, x) => s + x.amount, 0);
            return (
              <section key={date} aria-label={formatDateLong(date)}>
                <div className="sticky top-[calc(58px+var(--top))] z-10 -mx-1 flex items-baseline justify-between border-b border-line bg-paper/92 px-1 py-2 backdrop-blur lg:top-0">
                  <h3 className="serif text-[15px] font-semibold">
                    {relativeDate(date)} <span className="font-sans font-normal text-muted">· {formatDateLong(date).split(",")[0]}</span>
                  </h3>
                  {day > 0 && <span className="num text-[13px] text-muted">{t("খরচ", "Spent")} {formatMoney(day)}</span>}
                </div>
                <div className="glass-card mt-1.5 divide-y divide-line/70 rounded-[18px] border border-line px-2 shadow-xs">
                  {list.map((x) => <TransactionRow key={x.id} tx={x} showDate={false} />)}
                </div>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
