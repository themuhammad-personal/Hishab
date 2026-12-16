import { useMemo } from "react";
import { Link } from "react-router-dom";
import { budgetState, dailyExpenses, dueItems, monthSummary, openDueTotals, totalBalance } from "@/lib/accounting";
import { backupAgeDays, backupDue } from "@/lib/backup";
import { WALLET_TYPES } from "@/lib/defaults";
import { WEEKDAYS, addDays, daysBetween, fromISO, monthKeyOf, todayISO } from "@/lib/dates";
import { formatCompact, formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";
import { Ring } from "@/components/Charts";
import { MonthSwitcher } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Scene } from "@/components/Scene";
import { TransactionRow } from "@/components/TransactionRow";
import { Button, CategoryBadge, EmptyState, Money, SectionTitle, cx } from "@/components/ui";

/**
 * Home answers, in order, what someone opening a money app wants to know:
 * how much is in hand and where → how the month is going → who owes whom → is the budget
 * holding → the things written most often (one tap to write again) → what was written last.
 */
export default function HomePage() {
  const app = useApp();
  const { ledger, derived, month } = app;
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
    () => derived.active.filter((t) => monthKeyOf(t.date) === month).sort((a, c) => c.date.localeCompare(a.date) || c.createdAt - a.createdAt).slice(0, 6),
    [derived, month],
  );
  // what is written again and again (last 60 days): one tap opens the form already filled in
  const frequent = useMemo(() => {
    const since = addDays(todayISO(), -60);
    const seen = new Map<string, { count: number; last: (typeof derived.active)[number] }>();
    for (const t of derived.active) {
      if (t.kind !== "expense" || t.date < since || t.dueDirection) continue;
      const cur = seen.get(t.title);
      if (!cur) seen.set(t.title, { count: 1, last: t });
      else { cur.count++; if (t.createdAt > cur.last.createdAt) cur.last = t; }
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

      {/* the money in hand, printed like a note; the wallets it sits in are tucked along its edge */}
      <section className="note relative z-[1] -mt-[72px] rounded-[24px] p-5 pb-4" aria-label={`হাতে আছে ${formatMoney(balance)}`}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13.5px] font-semibold opacity-90">হাতে আছে</p>
          <span className="num rounded-full border border-white/25 px-2.5 py-0.5 text-[11.5px] opacity-85">{formatNumber(wallets.length)}টি ওয়ালেট · বাকি ধরা নেই</span>
        </div>
        <p className={cx("num mt-1 text-[44px] font-semibold leading-[1.1] sm:text-[50px]", balance < 0 && "text-[#ffc2b5]")}>{formatMoney(balance)}</p>
        <div className="no-scrollbar -mx-5 mt-3.5 flex gap-2 overflow-x-auto px-5">
          {wallets.map((w) => {
            const t = WALLET_TYPES.find((x) => x.value === w.type);
            const bal = derived.balances.get(w.id) ?? 0;
            return (
              <Link key={w.id} to="/wallets" aria-label={`${w.name}: ${formatMoney(bal)}`} className="press flex shrink-0 items-center gap-2 rounded-[14px] bg-black/20 py-2 pl-2 pr-3.5 ring-1 ring-inset ring-white/15">
                <span className="grid h-8 w-8 place-items-center rounded-full ring-1 ring-inset ring-white/30" style={{ background: w.color }}><Icon name={t?.icon ?? "wallet"} size={16} /></span>
                <span className="leading-tight">
                  <span className="block max-w-[7.5rem] truncate text-[12px] opacity-85">{w.name}</span>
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
                <b className="block text-[15.5px] font-semibold">ওয়ালেটে এখন কত টাকা আছে?</b>
                শুরুর ব্যালেন্সটা লিখে দিলে “হাতে আছে” ঠিক দেখাবে।
              </span>
              <Icon name="chevron-right" />
            </Link>
          )}
          {backupLate && (
            <div className="flex items-start gap-3 rounded-[20px] border border-line bg-surface p-4 shadow-card" role="status">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-goldsoft text-goldink"><Icon name="device" size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[15.5px] font-semibold">হিসাবের একটা কপি তুলে রাখুন</p>
                <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted">
                  সব হিসাব শুধু এই ডিভাইসে আছে{backupAge == null ? ", এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি" : ` — শেষ ব্যাকআপ ${formatNumber(backupAge)} দিন আগে`}। ফোন হারালে বা ব্রাউজারের ডেটা মুছলে ফাইলটাই একমাত্র ভরসা।
                </p>
                <Button size="sm" variant="soft" icon="download" className="mt-2.5" onClick={() => { app.exportBackup(); app.toast("ব্যাকআপ ফাইল নামানো হয়েছে — ফোনের বাইরেও একটি কপি রাখুন", { tone: "success" }); }}>ব্যাকআপ ফাইল নিন</Button>
              </div>
            </div>
          )}
        </div>
      )}

      <div>
        <SectionTitle icon="coins" action={<MonthSwitcher compact />}>মাসের আয়-ব্যয়</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-[20px] border border-line bg-surface p-4 shadow-card">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-muted"><span className="grid h-7 w-7 place-items-center rounded-full bg-primarysoft text-primary"><Icon name="arrow-down-left" size={15} strokeWidth={2.2} /></span> আয়</p>
            <Money value={s.incomeTotal} className="mt-2 block truncate text-[25px] font-semibold leading-tight text-primary" />
            <p className="num mt-1 text-[12.5px] leading-snug text-muted">{s.incomeTotal === 0 ? "এখনো লেখা হয়নি" : s.incomeUnreceived > 0 ? `পাওয়া বাকি ${formatMoney(s.incomeUnreceived)}` : "পুরোটাই হাতে এসেছে"}</p>
          </div>
          <div className="rounded-[20px] border border-line bg-surface p-4 shadow-card">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-muted"><span className="grid h-7 w-7 place-items-center rounded-full bg-rosesoft text-rose"><Icon name="arrow-up-right" size={15} strokeWidth={2.2} /></span> খরচ <span className="font-normal">(বাকিসহ)</span></p>
            <Money value={s.expenseTotal} className="mt-2 block truncate text-[25px] font-semibold leading-tight" />
            <p className="num mt-1 text-[12.5px] leading-snug text-muted">{s.expenseTotal === 0 ? "এখনো লেখা হয়নি" : s.expenseUnpaid > 0 ? <span className="font-semibold text-rose">দেওয়া বাকি {formatMoney(s.expenseUnpaid)}</span> : "পুরোটাই পরিশোধিত"}</p>
          </div>
        </div>

        <div className="mt-3 rounded-[20px] border border-line bg-surface p-4 shadow-card">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-muted">গত ৭ দিনের খরচ</p>
              <Money value={weekTotal} className="text-[19px] font-semibold" />
            </div>
            {s.count > 0 && (
              <p className="text-right text-[13px] text-muted">
                এ মাসে {net >= 0 ? "উদ্বৃত্ত" : "ঘাটতি"}
                <Money value={Math.abs(net)} className={cx("block text-[17px] font-semibold", net >= 0 ? "text-primary" : "text-rose")} />
              </p>
            )}
          </div>
          <div className="mt-3 flex h-[74px] items-end gap-2" role="img" aria-label={`গত ৭ দিনে মোট খরচ ${formatMoney(weekTotal)}, আজ ${formatMoney(week[6].amount)}`}>
            {week.map((d) => {
              const isToday = d.date === today;
              return (
                <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="num h-3 text-[10px] leading-none text-muted">{isToday && d.amount > 0 ? formatCompact(d.amount).replace("৳", "") : ""}</span>
                  <div className="flex w-full flex-1 items-end">
                    <div className={cx("anim-grow-y w-full rounded-t-[6px] rounded-b-[2px]", isToday ? "bg-primary" : "bg-primarysoft")} style={{ height: `${Math.max((d.amount / weekMax) * 100, d.amount > 0 ? 8 : 3)}%` }} />
                  </div>
                  <span className={cx("text-[11px] leading-none", isToday ? "font-semibold text-primary" : "text-muted")}>{isToday ? "আজ" : WEEKDAYS[fromISO(d.date).getDay()]}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {(dueTotal > 0 || budgetLimit > 0 || !empty) && (
        <div>
          <SectionTitle icon="handshake">দেনা-পাওনা ও বাজেট</SectionTitle>
          {dueTotal > 0 && (
            <Link to="/dues" className="press block rounded-[20px] border border-line bg-surface p-4 shadow-card">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold text-muted">আমি দেব</p>
                  <Money value={open.payable} className="text-[21px] font-semibold text-rose" />
                </div>
                <Icon name="handshake" size={22} className="mb-1 text-muted" />
                <div className="text-right">
                  <p className="text-[13px] font-semibold text-muted">আমি পাব</p>
                  <Money value={open.receivable} className="text-[21px] font-semibold text-primary" />
                </div>
              </div>
              <div className="mt-2.5 flex h-2 gap-1 overflow-hidden rounded-full" aria-hidden="true">
                {open.payable > 0 && <span className="anim-grow-x rounded-full bg-rose" style={{ width: `${Math.max((open.payable * 100) / dueTotal, 6)}%` }} />}
                {open.receivable > 0 && <span className="anim-grow-x flex-1 rounded-full bg-primary" />}
              </div>
              <p className={cx("num mt-2 flex items-center justify-between text-[13px]", overdue ? "font-semibold text-rose" : "text-muted")}>
                <span>{overdue ? `${formatNumber(overdue)}টির তারিখ পেরিয়ে গেছে` : `${formatNumber(open.payableCount + open.receivableCount)}টি খোলা বাকি`}</span>
                <Icon name="chevron-right" size={17} className="text-muted" />
              </p>
            </Link>
          )}
          <Link to="/budget" className={cx("press flex items-center gap-4 rounded-[20px] border border-line bg-surface p-4 shadow-card", dueTotal > 0 && "mt-3")}>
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
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primarysoft text-primary"><Icon name="target" /></span>
                <span className="flex-1">
                  <span className="block text-[15.5px] font-semibold">এ মাসের বাজেট ঠিক করুন</span>
                  <span className="block text-[13px] text-muted">৮০% ছুঁলে আগেই জানিয়ে দেব</span>
                </span>
              </>
            )}
            <Icon name="chevron-right" className="text-muted" />
          </Link>
        </div>
      )}

      {frequent.length > 0 && (
        <div>
          <SectionTitle icon="refresh">আবার লিখুন</SectionTitle>
          <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
            {frequent.map(({ last: t }) => {
              const cat = derived.catById.get(t.categoryId);
              return (
                <button
                  key={t.title} type="button" aria-label={`${t.title} আবার লিখুন, গতবার ${formatMoney(t.amount)}`}
                  onClick={() => app.openSheet({ type: "entry", kind: "expense", prefill: { title: t.title, amount: t.amount, categoryId: t.categoryId } })}
                  className="press flex shrink-0 items-center gap-2.5 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-4 shadow-card"
                >
                  <CategoryBadge color={cat?.color ?? "#5B6B3A"} icon={cat?.icon ?? "tag"} size={36} />
                  <span className="text-left leading-tight">
                    <span className="block max-w-[9rem] truncate text-[14px] font-semibold">{t.title}</span>
                    <span className="num block text-[12px] text-muted">গতবার {formatMoney(t.amount)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <SectionTitle icon="clock">সাম্প্রতিক লেনদেন</SectionTitle>
        {empty ? (
          <>
            <EmptyState
              art="bank"
              title="প্রথম হিসাবটা লিখে ফেলুন"
              body="নিচের ＋ চেপে প্রথম খরচ বা আয় লিখুন, অথবা মুনশিকে বলুন — “আজ বাজারে ৫০০ টাকা খরচ”। কোনো নমুনা ডেটা নেই; হিসাব পুরোপুরি আপনার।"
            />
            <ul className="mx-auto grid max-w-md gap-2.5 text-[14px] leading-snug">
              {[
                ["device", "সব হিসাব শুধু এই ডিভাইসে থাকে — কোনো অ্যাকাউন্ট, সার্ভার বা ইন্টারনেট লাগে না।"],
                ["handshake", "বাকিতে কেনা বা ধার দেওয়া লিখলে কার কত বাকি, কবে শেষ দিন — অ্যাপই মনে রাখবে।"],
                ["download", "মাঝেমধ্যে সেটিংস থেকে ব্যাকআপ ফাইল নামিয়ে রাখুন; ফোন বদলালে ওটাই সব ফিরিয়ে আনে।"],
              ].map(([icon, text]) => (
                <li key={icon} className="flex items-start gap-3 rounded-[16px] border border-line bg-surface px-3.5 py-3">
                  <Icon name={icon} size={18} className="mt-0.5 shrink-0 text-primary" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </>
        ) : recent.length === 0 ? (
          <EmptyState art="bank" title="এ মাসে এখনো কিছু লেখা হয়নি" body="উপরের তীর দিয়ে অন্য মাসে যান, অথবা ＋ চেপে এ মাসের প্রথম হিসাবটা লিখুন।" />
        ) : (
          <div className="divide-y divide-line/70 rounded-[20px] border border-line bg-surface px-2.5 shadow-card">
            {recent.map((t) => <TransactionRow key={t.id} tx={t} />)}
          </div>
        )}
      </div>
    </div>
  );
}
