import { useMemo } from "react";
import { Link } from "react-router-dom";
import { budgetState, dailyExpenses, dueItems, monthSummary, openDueTotals, totalBalance } from "@/lib/accounting";
import { backupAgeDays, backupDue } from "@/lib/backup";
import { WALLET_TYPES } from "@/lib/defaults";
import { addDays, daysBetween, fromISO, monthKeyOf, todayISO, weekdayShort } from "@/lib/dates";
import { displayWalletName } from "@/lib/i18n";
import { formatCompact, formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";
import { Ring } from "@/components/Charts";
import { MonthSwitcher } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Scene } from "@/components/Scene";
import { TransactionRow } from "@/components/TransactionRow";
import { Button, CategoryBadge, EmptyState, Money, SectionTitle, cx } from "@/components/ui";

export default function HomePage() {
  const app = useApp();
  const { ledger, derived, month, lang, t } = app;
  const today = todayISO();
  const s = useMemo(() => monthSummary(derived, month), [derived, month]);
  const balance = totalBalance(ledger, derived);
  const wallets = ledger.wallets.filter((w) => !w.archived);
  const dues = useMemo(() => dueItems(derived), [derived]);
  const open = openDueTotals(dues);
  const overdue = dues.filter((d) => d.remaining > 0 && d.tx.dueDate && daysBetween(today, d.tx.dueDate) < 0).length;
  const budgetLimit = ledger.budgets.find((b) => b.monthKey === month)?.limit ?? 0;
  const b = budgetState(budgetLimit, s.expenseTotal);
  const week = useMemo(() => dailyExpenses(derived, todayISO(), 7), [derived]);
  const weekMax = Math.max(...week.map((d) => d.amount), 1);
  const weekTotal = week.reduce((sum, d) => sum + d.amount, 0);
  const recent = useMemo(
    () => derived.active.filter((x) => monthKeyOf(x.date) === month).sort((a, c) => c.date.localeCompare(a.date) || c.createdAt - a.createdAt).slice(0, 6),
    [derived, month],
  );
  const frequent = useMemo(() => {
    const since = addDays(todayISO(), -60);
    const seen = new Map<string, { count: number; last: (typeof derived.active)[number] }>();
    for (const x of derived.active) {
      if (x.kind !== "expense" || x.date < since || x.dueDirection) continue;
      const cur = seen.get(x.title);
      if (!cur) seen.set(x.title, { count: 1, last: x });
      else { cur.count++; if (x.createdAt > cur.last.createdAt) cur.last = x; }
    }
    return [...seen.values()].filter((x) => x.count >= 2).sort((a, c) => c.count - a.count).slice(0, 6);
  }, [derived]);

  const empty = derived.active.length === 0;
  const tone = b.warning === "full" ? "rose" : b.warning === "eighty" ? "gold" : "primary";
  const net = s.incomeTotal - s.expenseTotal;
  const needsOpening = ledger.wallets.every((w) => w.openingPoisha === 0) && (empty || balance < 0);
  const backupLate = backupDue(ledger, app.lastBackupAt);
  const backupAge = backupAgeDays(app.lastBackupAt);
  const dueTotal = open.payable + open.receivable;

  return (
    <div className="stagger">
      <Scene />

      {/* Banknote balance card with tucked wallet slips */}
      <section className="note relative z-[3] -mt-[70px] rounded-[24px] p-5 pb-4" aria-label={`${t("হাতে আছে", "In hand")} ${formatMoney(balance)}`}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13.5px] font-semibold opacity-90">{t("হাতে আছে", "Cash & Wallets")}</p>
          <span className="num rounded-full border border-white/25 px-2.5 py-0.5 text-[11.5px] opacity-85">
            {t(`${formatNumber(wallets.length)}টি ওয়ালেট · বাকি ধরা নেই`, `${formatNumber(wallets.length)} wallets · excludes dues`)}
          </span>
        </div>
        <p className={cx("num mt-1 text-[44px] font-semibold leading-[1.1] sm:text-[50px]", balance < 0 && "text-[#ffc2b5]")}>{formatMoney(balance)}</p>
        <div className="no-scrollbar -mx-5 mt-3.5 flex gap-2 overflow-x-auto px-5">
          {wallets.map((w) => {
            const wt = WALLET_TYPES.find((x) => x.value === w.type);
            const bal = derived.balances.get(w.id) ?? 0;
            const wName = displayWalletName(w.name, lang);
            return (
              <Link key={w.id} to="/wallets" aria-label={`${wName}: ${formatMoney(bal)}`} className="press flex shrink-0 items-center gap-2 rounded-[14px] bg-black/20 py-2 pl-2 pr-3.5 ring-1 ring-inset ring-white/15">
                <span className="grid h-8 w-8 place-items-center rounded-full ring-1 ring-inset ring-white/30" style={{ background: w.color }}>
                  <Icon name={wt?.icon ?? "wallet"} size={16} />
                </span>
                <span className="leading-tight">
                  <span className="block max-w-[7.5rem] truncate text-[12px] opacity-85">{wName}</span>
                  <span className={cx("num block text-[15px] font-semibold", bal < 0 && "text-[#ffc2b5]")}>{formatMoney(bal)}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {(needsOpening || backupLate) && (
        <div className="mt-3 space-y-3">
          {needsOpening && (
            <Link to="/wallets" className="press flex items-center gap-3 rounded-[20px] border border-gold/40 bg-goldsoft p-4 text-goldink">
              <Icon name="wallet" className="shrink-0" />
              <span className="flex-1 text-[14px] leading-snug">
                <b className="block text-[15.5px] font-semibold">{t("ওয়ালেটে এখন কত টাকা আছে?", "Set your starting wallet balances")}</b>
                {t("শুরুর ব্যালেন্সটা লিখে দিলে “হাতে আছে” ঠিক দেখাবে।", "Enter what you currently hold so your total balance matches reality.")}
              </span>
              <Icon name="chevron-right" />
            </Link>
          )}
          {backupLate && (
            <div className="glass-card flex items-start gap-3 rounded-[20px] border border-line p-4 shadow-card" role="status">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-goldsoft text-goldink"><Icon name="device" size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[15.5px] font-semibold">{t("হিসাবের একটা কপি তুলে রাখুন", "Save a backup copy")}</p>
                <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted">
                  {t(
                    `সব হিসাব শুধু এই ডিভাইসে আছে${backupAge == null ? ", এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি" : ` — শেষ ব্যাকআপ ${formatNumber(backupAge)} দিন আগে`}। ফোন হারালে ফাইলটাই একমাত্র ভরসা।`,
                    `All records stay strictly on this device${backupAge == null ? " — no backup saved yet" : ` — last backup ${formatNumber(backupAge)}d ago`}. Export a JSON file to keep a safe copy.`,
                  )}
                </p>
                <Button
                  size="sm" variant="soft" icon="download" className="mt-2.5"
                  onClick={() => {
                    app.exportBackup();
                    app.toast(t("ব্যাকআপ ফাইল নামানো হয়েছে — ফোনের বাইরেও একটি কপি রাখুন", "Backup downloaded — keep a copy off this device"), { tone: "success" });
                  }}
                >
                  {t("ব্যাকআপ ফাইল নিন", "Download Backup")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <div>
        <SectionTitle icon="coins" action={<MonthSwitcher compact />}>{t("মাসের আয়-ব্যয়", "This Month")}</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <div className="glass-card rounded-[20px] border border-line p-4 shadow-card">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-muted">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-primarysoft text-primary"><Icon name="arrow-down-left" size={15} strokeWidth={2.2} /></span>
              {t("আয়", "Income")}
            </p>
            <Money value={s.incomeTotal} className="mt-2 block truncate text-[25px] font-semibold leading-tight text-primary" />
            <p className="num mt-1 text-[12.5px] leading-snug text-muted">
              {s.incomeTotal === 0
                ? t("এখনো লেখা হয়নি", "No income yet")
                : s.incomeUnreceived > 0
                  ? t(`পাওয়া বাকি ${formatMoney(s.incomeUnreceived)}`, `Receivable ${formatMoney(s.incomeUnreceived)}`)
                  : t("পুরোটাই হাতে এসেছে", "Fully received")}
            </p>
          </div>
          <div className="glass-card rounded-[20px] border border-line p-4 shadow-card">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-muted">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-rosesoft text-rose"><Icon name="arrow-up-right" size={15} strokeWidth={2.2} /></span>
              {t("খরচ", "Expense")} {!app.en && <span className="font-normal">(বাকিসহ)</span>}
            </p>
            <Money value={s.expenseTotal} className="mt-2 block truncate text-[25px] font-semibold leading-tight" />
            <p className="num mt-1 text-[12.5px] leading-snug text-muted">
              {s.expenseTotal === 0
                ? t("এখনো লেখা হয়নি", "No expense yet")
                : s.expenseUnpaid > 0
                  ? <span className="font-semibold text-rose">{t(`দেওয়া বাকি ${formatMoney(s.expenseUnpaid)}`, `Unpaid ${formatMoney(s.expenseUnpaid)}`)}</span>
                  : t("পুরোটাই পরিশোধিত", "Fully paid")}
            </p>
          </div>
        </div>

        <div className="glass-card mt-3 rounded-[20px] border border-line p-4 shadow-card">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-muted">{t("গত ৭ দিনের খরচ", "Last 7 days spending")}</p>
              <Money value={weekTotal} className="text-[19px] font-semibold" />
            </div>
            {s.count > 0 && (
              <p className="text-right text-[13px] text-muted">
                {t(`এ মাসে ${net >= 0 ? "উদ্বৃত্ত" : "ঘাটতি"}`, `Monthly ${net >= 0 ? "surplus" : "deficit"}`)}
                <Money value={Math.abs(net)} className={cx("block text-[17px] font-semibold", net >= 0 ? "text-primary" : "text-rose")} />
              </p>
            )}
          </div>
          <div className="mt-3 flex h-[74px] items-end gap-2" role="img" aria-label={t(`গত ৭ দিনে মোট খরচ ${formatMoney(weekTotal)}`, `Last 7 days total ${formatMoney(weekTotal)}`)}>
            {week.map((d) => {
              const isToday = d.date === today;
              return (
                <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="num h-3 text-[10px] leading-none text-muted">{isToday && d.amount > 0 ? formatCompact(d.amount).replace("৳", "") : ""}</span>
                  <div className="flex w-full flex-1 items-end">
                    <div className={cx("anim-grow-y w-full rounded-t-[6px] rounded-b-[2px]", isToday ? "bg-primary" : "bg-primarysoft")} style={{ height: `${Math.max((d.amount / weekMax) * 100, d.amount > 0 ? 8 : 3)}%` }} />
                  </div>
                  <span className={cx("text-[11px] leading-none", isToday ? "font-semibold text-primary" : "text-muted")}>
                    {isToday ? t("আজ", "Today") : weekdayShort(fromISO(d.date).getDay())}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {(dueTotal > 0 || budgetLimit > 0 || !empty) && (
        <div>
          <SectionTitle icon="handshake">{t("দেনা-পাওনা ও বাজেট", "Dues & Budget")}</SectionTitle>
          {dueTotal > 0 && (
            <Link to="/dues" className="glass-card press block rounded-[20px] border border-line p-4 shadow-card">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold text-muted">{t("আমি দেব", "I owe")}</p>
                  <Money value={open.payable} className="text-[21px] font-semibold text-rose" />
                </div>
                <Icon name="handshake" size={22} className="mb-1 text-muted" />
                <div className="text-right">
                  <p className="text-[13px] font-semibold text-muted">{t("আমি পাব", "Owed to me")}</p>
                  <Money value={open.receivable} className="text-[21px] font-semibold text-primary" />
                </div>
              </div>
              <div className="mt-2.5 flex h-2 gap-1 overflow-hidden rounded-full" aria-hidden="true">
                {open.payable > 0 && <span className="anim-grow-x rounded-full bg-rose" style={{ width: `${Math.max((open.payable * 100) / dueTotal, 6)}%` }} />}
                {open.receivable > 0 && <span className="anim-grow-x flex-1 rounded-full bg-primary" />}
              </div>
              <p className={cx("num mt-2 flex items-center justify-between text-[13px]", overdue ? "font-semibold text-rose" : "text-muted")}>
                <span>
                  {overdue
                    ? t(`${formatNumber(overdue)}টির তারিখ পেরিয়ে গেছে`, `${formatNumber(overdue)} overdue`)
                    : t(`${formatNumber(open.payableCount + open.receivableCount)}টি খোলা বাকি`, `${formatNumber(open.payableCount + open.receivableCount)} open dues`)}
                </span>
                <Icon name="chevron-right" size={17} className="text-muted" />
              </p>
            </Link>
          )}
          <Link to="/budget" className={cx("glass-card press flex items-center gap-4 rounded-[20px] border border-line p-4 shadow-card", dueTotal > 0 && "mt-3")}>
            {budgetLimit > 0 ? (
              <>
                <Ring percent={b.percent} tone={tone} size={58} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15.5px] font-semibold">{t("মাসের বাজেট", "Monthly budget")} <Money value={budgetLimit} /></span>
                  <span className={cx("num block text-[13px]", b.warning === "full" ? "font-semibold text-rose" : b.warning === "eighty" ? "font-semibold text-goldink" : "text-muted")}>
                    {b.warning === "full"
                      ? t(`সীমা ছাড়িয়েছে ${formatMoney(-b.remaining)}`, `Over limit by ${formatMoney(-b.remaining)}`)
                      : b.warning === "eighty"
                        ? t(`সাবধান — আর ${formatMoney(b.remaining)} বাকি`, `Heads up — ${formatMoney(b.remaining)} left`)
                        : t(`আরও ${formatMoney(b.remaining)} খরচ করা যাবে`, `${formatMoney(b.remaining)} remaining`)}
                  </span>
                </span>
              </>
            ) : (
              <>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primarysoft text-primary"><Icon name="target" /></span>
                <span className="flex-1">
                  <span className="block text-[15.5px] font-semibold">{t("এ মাসের বাজেট ঠিক করুন", "Set this month's budget")}</span>
                  <span className="block text-[13px] text-muted">{t("৮০% ছুঁলে আগেই জানিয়ে দেব", "Gentle alert at 80% and 100%")}</span>
                </span>
              </>
            )}
            <Icon name="chevron-right" className="text-muted" />
          </Link>
        </div>
      )}

      {frequent.length > 0 && (
        <div>
          <SectionTitle icon="refresh">{t("আবার লিখুন", "Quick Repeat")}</SectionTitle>
          <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
            {frequent.map(({ last: x }) => {
              const cat = derived.catById.get(x.categoryId);
              return (
                <button
                  key={x.title} type="button" aria-label={`${x.title} — ${formatMoney(x.amount)}`}
                  onClick={() => app.openSheet({ type: "entry", kind: "expense", prefill: { title: x.title, amount: x.amount, categoryId: x.categoryId } })}
                  className="glass-card press flex shrink-0 items-center gap-2.5 rounded-full border border-line py-1.5 pl-1.5 pr-4 shadow-card"
                >
                  <CategoryBadge color={cat?.color ?? "#5B6B3A"} icon={cat?.icon ?? "tag"} size={36} />
                  <span className="text-left leading-tight">
                    <span className="block max-w-[9rem] truncate text-[14px] font-semibold">{x.title}</span>
                    <span className="num block text-[12px] text-muted">{t("গতবার", "Last")} {formatMoney(x.amount)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <SectionTitle icon="clock">{t("সাম্প্রতিক লেনদেন", "Recent Entries")}</SectionTitle>
        {empty ? (
          <>
            <EmptyState
              art="bank"
              title={t("প্রথম হিসাবটা লিখে ফেলুন", "Record your first entry")}
              body={t(
                "নিচের ＋ চেপে প্রথম খরচ বা আয় লিখুন, অথবা মুনশিকে বলুন — “আজ বাজারে ৫০০ টাকা খরচ”। কোনো নমুনা ডেটা নেই; হিসাব পুরোপুরি আপনার।",
                "Tap the brass ＋ below to add your first expense or income, or ask Munshi — e.g. “Bazar 500 taka”. Zero sample clutter; your ledger starts clean.",
              )}
            />
            <ul className="mx-auto grid max-w-md gap-2.5 text-[14px] leading-snug">
              {[
                ["device", t("সব হিসাব শুধু এই ডিভাইসে থাকে — কোনো অ্যাকাউন্ট, সার্ভার বা ইন্টারনেট লাগে না।", "Everything stays strictly on this device — no account, no cloud, no internet required.")],
                ["handshake", t("বাকিতে কেনা বা ধার দেওয়া লিখলে কার কত বাকি, কবে শেষ দিন — অ্যাপই মনে রাখবে।", "Track shop credit, loans, partial repayments & due dates automatically.")],
                ["download", t("মাঝেমধ্যে সেটিংস থেকে ব্যাকআপ ফাইল নামিয়ে রাখুন; ফোন বদলালে ওটাই সব ফিরিয়ে আনে।", "Export a JSON backup anytime in Settings — your portable key when changing phones.")],
              ].map(([icon, text]) => (
                <li key={icon} className="glass-card flex items-start gap-3 rounded-[16px] border border-line px-3.5 py-3">
                  <Icon name={icon} size={18} className="mt-0.5 shrink-0 text-primary" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </>
        ) : recent.length === 0 ? (
          <EmptyState
            art="bank"
            title={t("এ মাসে এখনো কিছু লেখা হয়নি", "No entries this month yet")}
            body={t("উপরের তীর দিয়ে অন্য মাসে যান, অথবা ＋ চেপে এ মাসের প্রথম হিসাবটা লিখুন।", "Switch months above, or tap ＋ to record this month's first entry.")}
          />
        ) : (
          <div className="glass-card divide-y divide-line/70 rounded-[20px] border border-line px-2.5 shadow-card">
            {recent.map((x) => <TransactionRow key={x.id} tx={x} />)}
          </div>
        )}
      </div>
    </div>
  );
}
