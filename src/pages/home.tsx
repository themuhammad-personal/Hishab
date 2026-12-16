import { useMemo } from "react";
import { Link } from "react-router-dom";
import { budgetState, dueItems, monthSummary, openDueTotals, totalBalance } from "@/lib/accounting";
import { backupAgeDays, backupDue } from "@/lib/backup";
import { WALLET_TYPES } from "@/lib/defaults";
import { daysBetween, monthKeyOf, todayISO } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";
import { Ring } from "@/components/Charts";
import { MonthSwitcher } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Scene } from "@/components/Scene";
import { TransactionRow } from "@/components/TransactionRow";
import { Button, EmptyState, Money, SectionTitle, cx } from "@/components/ui";

/**
 * Home answers, in order, what a person opening their account book wants to know:
 * how much is in hand → how this month is going → what is owed → is the budget holding →
 * where the money sits → what was written last.
 */
export default function HomePage() {
  const app = useApp();
  const { ledger, derived, month } = app;
  const s = useMemo(() => monthSummary(derived, month), [derived, month]);
  const balance = totalBalance(ledger, derived);
  const wallets = ledger.wallets.filter((w) => !w.archived);
  const dues = useMemo(() => dueItems(derived), [derived]);
  const open = openDueTotals(dues);
  const overdue = dues.filter((d) => d.remaining > 0 && d.tx.dueDate && daysBetween(todayISO(), d.tx.dueDate) < 0).length;
  const budgetLimit = ledger.budgets.find((b) => b.monthKey === month)?.limit ?? 0;
  const b = budgetState(budgetLimit, s.expenseTotal);
  const recent = useMemo(
    () => derived.active.filter((t) => monthKeyOf(t.date) === month).sort((a, c) => c.date.localeCompare(a.date) || c.createdAt - a.createdAt).slice(0, 6),
    [derived, month],
  );
  const empty = derived.active.length === 0;
  const tone = b.warning === "full" ? "rose" : b.warning === "eighty" ? "gold" : "primary";
  const net = s.incomeTotal - s.expenseTotal;
  const paidPct = s.expenseTotal ? Math.round((s.expensePaid * 100) / s.expenseTotal) : 0;
  const needsOpening = ledger.wallets.every((w) => w.openingPoisha === 0) && (empty || balance < 0);
  const backupLate = backupDue(ledger, app.lastBackupAt);
  const backupAge = backupAgeDays(app.lastBackupAt);

  return (
    <div className="stagger">
      <Scene balance={balance} wallets={wallets.length} />

      {needsOpening && (
        <Link to="/wallets" className="press -mt-2 flex items-center gap-3 rounded-[14px] border border-gold/40 bg-goldsoft p-4 text-goldink">
          <Icon name="wallet" className="shrink-0" />
          <span className="flex-1 text-[14px] leading-snug">
            <b className="serif block text-[15.5px] font-semibold">ওয়ালেটে এখন কত টাকা আছে?</b>
            শুরুর ব্যালেন্সটা লিখে দিলে “হাতে আছে” ঠিক দেখাবে।
          </span>
          <Icon name="chevron-right" />
        </Link>
      )}

      {backupLate && (
        <div className="mt-3 flex items-start gap-3 rounded-[14px] border border-line bg-surface p-4 shadow-card" role="status">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-goldsoft text-goldink"><Icon name="device" size={20} /></span>
          <div className="min-w-0 flex-1">
            <p className="serif text-[15.5px] font-semibold">খাতার একটা কপি তুলে রাখুন</p>
            <p className="num mt-0.5 text-[13.5px] leading-relaxed text-muted">
              সব হিসাব শুধু এই ডিভাইসে আছে{backupAge == null ? ", এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি" : ` — শেষ ব্যাকআপ ${formatNumber(backupAge)} দিন আগে`}। ফোন হারালে বা ব্রাউজারের ডেটা মুছলে ফাইলটাই একমাত্র ভরসা।
            </p>
            <Button size="sm" variant="soft" icon="download" className="mt-2.5" onClick={() => { app.exportBackup(); app.toast("ব্যাকআপ ফাইল নামানো হয়েছে — ফোনের বাইরেও একটি কপি রাখুন", { tone: "success" }); }}>ব্যাকআপ ফাইল নিন</Button>
          </div>
        </div>
      )}

      {/* this month's page: জমা on the left, খরচ on the right, the way a khata is ruled */}
      <div>
        <SectionTitle icon="notebook" action={<MonthSwitcher compact />}>এ মাসের পাতা</SectionTitle>
        <section className="feint relative overflow-hidden rounded-[14px] border border-line bg-surface shadow-card" aria-label="মাসের জমা-খরচ">
          <span className="ribbon right-5" aria-hidden="true" />
          <span className="pointer-events-none absolute inset-y-0 left-1/2 w-[5px] -translate-x-1/2 border-x border-[var(--margin-rule)]" aria-hidden="true" />
          <div className="grid grid-cols-2">
            <div className="px-4 pb-4 pt-4">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-muted"><Icon name="arrow-down-left" size={15} /> জমা (আয়)</p>
              <Money value={s.incomeTotal} className="mt-1 block text-[27px] font-semibold leading-tight text-primary" />
              <p className="num mt-1 text-[12.5px] leading-snug text-muted">
                {s.incomeTotal === 0 ? "এখনো কিছু লেখা হয়নি" : s.incomeUnreceived > 0 ? `হাতে এসেছে ${formatMoney(s.incomeReceived)}` : "পুরোটাই হাতে এসেছে"}
              </p>
            </div>
            <div className="px-4 pb-4 pl-5 pt-4">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-muted"><Icon name="arrow-up-right" size={15} /> খরচ <span className="font-normal">(বাকিসহ)</span></p>
              <Money value={s.expenseTotal} className="mt-1 block text-[27px] font-semibold leading-tight" />
              <p className="num mt-1 text-[12.5px] leading-snug text-muted">
                {s.expenseTotal === 0 ? "এখনো কিছু লেখা হয়নি" : s.expenseUnpaid > 0 ? <>দেওয়া {formatMoney(s.expensePaid)} · <span className="font-semibold text-rose">বাকি {formatMoney(s.expenseUnpaid)}</span></> : "পুরোটাই পরিশোধিত"}
              </p>
            </div>
          </div>
          {s.expenseTotal > 0 && s.expenseUnpaid > 0 && (
            <div className="mx-4 mb-3 h-1.5 overflow-hidden rounded-full bg-rosesoft" role="img" aria-label={`খরচের ${formatNumber(paidPct)}% পরিশোধিত`}>
              <div className="anim-grow-x h-full rounded-full bg-primary" style={{ width: `${paidPct}%` }} />
            </div>
          )}
          <div className="relative flex items-center justify-between gap-3 border-t-[3px] border-double border-line bg-surface px-4 py-2.5">
            <p className="text-[13.5px] text-muted">{s.count ? <span className="num">{formatNumber(s.count)}টি লেখা</span> : "পাতাটা এখনো সাদা"}</p>
            {s.count > 0 && (
              <p className="text-[14.5px] font-semibold">
                {net >= 0 ? "উদ্বৃত্ত" : "ঘাটতি"} <Money value={Math.abs(net)} className={cx("text-[16px]", net >= 0 ? "text-primary" : "text-rose")} />
              </p>
            )}
          </div>
        </section>

        {(open.payableCount > 0 || open.receivableCount > 0) && (
          <Link to="/dues" className="press mt-3 flex items-center gap-3.5 rounded-[14px] border border-line bg-surface p-4 shadow-card">
            <span className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-[12px]", overdue ? "bg-rosesoft text-rose" : "bg-goldsoft text-goldink")}><Icon name="receipt" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15.5px] font-semibold">
                {open.payable > 0 && <>দেব <span className="num text-rose">{formatMoney(open.payable)}</span></>}
                {open.payable > 0 && open.receivable > 0 && <span className="mx-1.5 text-muted">·</span>}
                {open.receivable > 0 && <>পাব <span className="num text-primary">{formatMoney(open.receivable)}</span></>}
              </span>
              <span className={cx("num block text-[13px]", overdue ? "font-semibold text-rose" : "text-muted")}>{overdue ? `${formatNumber(overdue)}টি বাকির তারিখ পেরিয়ে গেছে` : `${formatNumber(open.payableCount + open.receivableCount)}টি খোলা বাকি`}</span>
            </span>
            <Icon name="chevron-right" className="text-muted" />
          </Link>
        )}

        <Link to="/budget" className="press mt-3 flex items-center gap-4 rounded-[14px] border border-line bg-surface p-4 shadow-card">
          {budgetLimit > 0 ? (
            <>
              <Ring percent={b.percent} tone={tone} size={58} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-semibold">মাসের বাজেট <Money value={budgetLimit} /></span>
                <span className={cx("num block text-[13px]", b.warning === "full" ? "font-semibold text-rose" : b.warning === "eighty" ? "font-semibold text-goldink" : "text-muted")}>
                  {b.warning === "full" ? `সীমা ছাড়িয়েছে ${formatMoney(-b.remaining)}` : b.warning === "eighty" ? `সাবধান — আর ${formatMoney(b.remaining)} বাকি` : `আরও ${formatMoney(b.remaining)} খরচ করা যাবে`}
                </span>
              </span>
            </>
          ) : (
            <>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-primarysoft text-primary"><Icon name="target" /></span>
              <span className="flex-1">
                <span className="block text-[15.5px] font-semibold">এ মাসের বাজেট ঠিক করুন</span>
                <span className="block text-[13px] text-muted">৮০% ছুঁলে আগেই জানিয়ে দেব</span>
              </span>
            </>
          )}
          <Icon name="chevron-right" className="text-muted" />
        </Link>
      </div>

      {/* where the money sits: the wallets, bound like the books on দিনলিপি's shelf */}
      <div>
        <SectionTitle icon="wallet">টাকা কোথায় আছে</SectionTitle>
        <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
          {wallets.map((w) => {
            const t = WALLET_TYPES.find((x) => x.value === w.type);
            const bal = derived.balances.get(w.id) ?? 0;
            return (
              <Link
                key={w.id} to="/wallets" aria-label={`${w.name}: ${formatMoney(bal)}`}
                className="cover press block h-[108px] w-[158px] shrink-0 snap-start rounded-[7px_12px_12px_7px] p-3.5"
                style={{ ["--tint" as string]: w.color }}
              >
                <span className="brass absolute -right-[5px] top-1/2 h-[18px] w-[18px] -translate-y-1/2 rounded-full" aria-hidden="true" />
                <span className="flex items-center gap-1.5 text-[13.5px] font-semibold"><Icon name={t?.icon ?? "wallet"} size={16} /> <span className="truncate">{w.name}</span></span>
                <span className={cx("num mt-3 block truncate text-[21px] font-semibold leading-tight", bal < 0 && "text-[#ffb4a6]")}>{formatMoney(bal)}</span>
                <span className="mt-0.5 block text-[11.5px] opacity-75">{t?.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      <div>
        <SectionTitle icon="clock">সাম্প্রতিক লেখা</SectionTitle>
        {empty ? (
          <>
            <EmptyState
              art="khata"
              title="খাতার প্রথম পাতা"
              body="＋ নতুন হিসাব চেপে প্রথম লেখাটা লিখুন, অথবা মুনশিকে বলুন — “আজ বাজারে ৫০০ টাকা খরচ”। কোনো নমুনা ডেটা নেই; খাতা পুরোপুরি আপনার।"
            />
            <ul className="mx-auto grid max-w-md gap-2.5 text-[14px] leading-snug">
              {[
                ["device", "সব হিসাব শুধু এই ডিভাইসে থাকে — কোনো অ্যাকাউন্ট, সার্ভার বা ইন্টারনেট লাগে না।"],
                ["receipt", "বাকিতে কেনা বা ধার দেওয়া লিখলে কার কত বাকি, কবে শেষ দিন — খাতাই মনে রাখবে।"],
                ["download", "মাঝেমধ্যে সেটিংস থেকে ব্যাকআপ ফাইল নামিয়ে রাখুন; ফোন বদলালে ওটাই খাতা ফিরিয়ে আনে।"],
              ].map(([icon, text]) => (
                <li key={icon} className="flex items-start gap-3 rounded-[12px] border border-line/70 bg-surface/70 px-3.5 py-3">
                  <Icon name={icon} size={18} className="mt-0.5 shrink-0 text-primary" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </>
        ) : recent.length === 0 ? (
          <EmptyState art="khata" title="এ মাসের পাতা সাদা" body="উপরের তীর দিয়ে অন্য মাসে যান, অথবা ＋ চেপে এ মাসের প্রথম হিসাবটা লিখুন।" />
        ) : (
          <div className="divide-y divide-line/70">
            {recent.map((t) => <TransactionRow key={t.id} tx={t} />)}
          </div>
        )}
      </div>
    </div>
  );
}
