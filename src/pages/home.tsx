import { useMemo } from "react";
import { Link } from "react-router-dom";
import { budgetState, dailyExpenses, dueItems, monthSummary, openDueTotals, totalBalance } from "@/lib/accounting";
import { backupAgeDays, backupDue } from "@/lib/backup";
import { WALLET_TYPES } from "@/lib/defaults";
import { addDays, daysBetween, fromISO, monthKeyOf, todayISO, weekday } from "@/lib/dates";
import { tb, tn } from "@/lib/i18n";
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
  const flow = s.incomeTotal + s.expenseTotal;
  const needsOpening = ledger.wallets.every((w) => w.openingPoisha === 0) && (empty || balance < 0);
  const backupLate = backupDue(ledger, app.lastBackupAt);
  const backupAge = backupAgeDays(app.lastBackupAt);
  const dueTotal = open.payable + open.receivable;
  const saveBackup = () => {
    app.exportBackup();
    app.toast(tb("ব্যাকআপ ফাইল নামানো হয়েছে — ফোনের বাইরেও একটি কপি রাখুন", "Backup file saved — keep a copy outside the phone too"), { tone: "success" });
  };

  return (
    <div className="stagger">
      <Scene />

      {/* the money in hand lives in a wallet: notes showing at its mouth, each pocket a place the money sits */}
      <div className="relative z-[1] -mt-10">
        <div className="purse-notes" aria-hidden="true"><i /><i /><i /></div>
        <section className="purse px-5 pb-4 pt-5" aria-label={tb(`হাতে আছে ${formatMoney(balance)}`, `In hand ${formatMoney(balance)}`)}>
          <span className="purse-snap brass" aria-hidden="true" />
          <div className="flex items-center justify-between gap-3 pr-4">
            <p className="text-[13.5px] font-semibold opacity-90">{tb("হাতে আছে", "In hand")}</p>
            <span className="num rounded-full border border-white/25 px-2.5 py-0.5 text-[11.5px] opacity-85">{tb(`${formatNumber(wallets.length)}টি ওয়ালেট · বাকি ধরা নেই`, `${formatNumber(wallets.length)} wallets · dues not counted`)}</span>
          </div>
          <p className={cx("num mt-0.5 text-[46px] font-semibold leading-[1.12] sm:text-[52px]", balance < 0 && "text-[#ffc2b5]")}>{formatMoney(balance)}</p>
          <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5">
            {wallets.map((w) => {
              const t = WALLET_TYPES.find((x) => x.value === w.type);
              const bal = derived.balances.get(w.id) ?? 0;
              return (
                <Link key={w.id} to="/wallets" aria-label={`${tn(w.name)}: ${formatMoney(bal)}`} className="purse-slot press flex shrink-0 items-center gap-2 rounded-[14px] py-2 pl-2 pr-3.5">
                  <span className="grid h-8 w-8 place-items-center rounded-full ring-1 ring-inset ring-white/35" style={{ background: w.color }}><Icon name={t?.icon ?? "wallet"} size={16} /></span>
                  <span className="leading-tight">
                    <span className="block max-w-[7.5rem] truncate text-[12px] opacity-85">{tn(w.name)}</span>
                    <span className={cx("num block text-[15px] font-semibold", bal < 0 && "text-[#ffc2b5]")}>{formatMoney(bal)}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      {/* quick actions: the things that are not the plain ＋ — each opens its own form, already set */}
      <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label={tb("দ্রুত কাজ", "Quick actions")}>
        {([
          ["arrow-down-left", tb("আয়", "Income"), "var(--leaf)", () => app.openSheet({ type: "entry", kind: "income" })],
          ["dues", tb("বাকি", "Due"), "var(--rose)", () => app.openSheet({ type: "entry", direction: "payable" })],
          ["swap", tb("স্থানান্তর", "Transfer"), "var(--blue)", () => app.openSheet({ type: "transfer" })],
          ["basket", tb("ফর্দে যোগ", "To list"), "var(--gold)", () => app.openSheet({ type: "todo" })],
        ] as const).map(([icon, label, c, run]) => (
          <button key={icon} type="button" onClick={run} className="press flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-[20px] border border-line bg-surface px-1 py-2.5 shadow-card">
            <span className="dab h-10 w-10" style={{ ["--c" as string]: c }}><Icon name={icon} size={19} strokeWidth={2.1} /></span>
            <span className="text-[12.5px] font-semibold leading-none">{label}</span>
          </button>
        ))}
      </div>

      {(needsOpening || backupLate) && (
        <div className="mt-4 space-y-3">
          {needsOpening && (
            <Link to="/wallets" className="press flex items-center gap-3 rounded-[20px] border border-gold/40 bg-goldsoft p-4 text-goldink">
              <Icon name="wallet" className="shrink-0" />
              <span className="flex-1 text-[14px] leading-snug">
                <b className="block text-[15.5px] font-semibold">{tb("ওয়ালেটে এখন কত টাকা আছে?", "How much is in your wallets now?")}</b>
                {tb("শুরুর ব্যালেন্সটা লিখে দিলে “হাতে আছে” ঠিক দেখাবে।", "Enter the opening balances so “In hand” shows the true amount.")}
              </span>
              <Icon name="chevron-right" />
            </Link>
          )}
          {backupLate && (
            <div className="flex items-start gap-3 rounded-[20px] border border-line bg-surface p-4 shadow-card" role="status">
              <span className="dab h-10 w-10" style={{ ["--c" as string]: "var(--gold)" }}><Icon name="device" size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[15.5px] font-semibold">{tb("হিসাবের একটা কপি তুলে রাখুন", "Put a copy of your books away")}</p>
                <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted">
                  {backupAge == null
                    ? tb("সব হিসাব শুধু এই ডিভাইসে আছে, এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি।", "Everything is only on this device, and no backup file has been taken yet.")
                    : tb(`সব হিসাব শুধু এই ডিভাইসে আছে — শেষ ব্যাকআপ ${formatNumber(backupAge)} দিন আগে।`, `Everything is only on this device — the last backup was ${formatNumber(backupAge)} days ago.`)}{" "}
                  {tb("ফোন হারালে বা ব্রাউজারের ডেটা মুছলে ফাইলটাই একমাত্র ভরসা।", "If the phone is lost or the browser data is cleared, that file is the only way back.")}
                </p>
                <Button size="sm" variant="soft" icon="download" className="mt-2.5" onClick={saveBackup}>{tb("ব্যাকআপ ফাইল নিন", "Save a backup file")}</Button>
              </div>
            </div>
          )}
        </div>
      )}

      <div>
        <SectionTitle icon="coins" action={<MonthSwitcher compact />}>{tb("মাসের আয়-ব্যয়", "Month")}</SectionTitle>
        <div className="rounded-[22px] border border-line bg-surface p-4 shadow-card">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="flex items-center gap-2 text-[13px] font-semibold text-muted"><span className="dab h-7 w-7" style={{ ["--c" as string]: "var(--leaf)" }}><Icon name="arrow-down-left" size={14} strokeWidth={2.4} /></span> {tb("আয়", "Income")}</p>
              <Money value={s.incomeTotal} className="mt-1.5 block truncate text-[25px] font-semibold leading-tight text-leaf" />
              <p className="num mt-0.5 text-[12.5px] leading-snug text-muted">{s.incomeTotal === 0 ? tb("এখনো লেখা হয়নি", "Nothing yet") : s.incomeUnreceived > 0 ? tb(`পাওয়া বাকি ${formatMoney(s.incomeUnreceived)}`, `${formatMoney(s.incomeUnreceived)} still to come`) : tb("পুরোটাই হাতে এসেছে", "All received")}</p>
            </div>
            <div>
              <p className="flex items-center gap-2 text-[13px] font-semibold text-muted"><span className="dab h-7 w-7" style={{ ["--c" as string]: "var(--rose)" }}><Icon name="arrow-up-right" size={14} strokeWidth={2.4} /></span> {tb("খরচ", "Spent")} <span className="font-normal">{tb("(বাকিসহ)", "(incl. dues)")}</span></p>
              <Money value={s.expenseTotal} className="mt-1.5 block truncate text-[25px] font-semibold leading-tight" />
              <p className="num mt-0.5 text-[12.5px] leading-snug text-muted">{s.expenseTotal === 0 ? tb("এখনো লেখা হয়নি", "Nothing yet") : s.expenseUnpaid > 0 ? <span className="font-semibold text-rose">{tb(`দেওয়া বাকি ${formatMoney(s.expenseUnpaid)}`, `${formatMoney(s.expenseUnpaid)} unpaid`)}</span> : tb("পুরোটাই পরিশোধিত", "All paid")}</p>
            </div>
          </div>
          {flow > 0 && (
            <>
              {/* income against spending, as two strokes of one brush */}
              <div className="mt-3.5 flex h-2.5 gap-1 overflow-hidden rounded-full" aria-hidden="true">
                {s.incomeTotal > 0 && <span className="anim-grow-x rounded-full bg-leaf" style={{ width: `${Math.max((s.incomeTotal * 100) / flow, 4)}%` }} />}
                {s.expenseTotal > 0 && <span className="anim-grow-x flex-1 rounded-full bg-rose/80" />}
              </div>
              <p className="mt-2 flex items-center justify-between text-[13.5px] text-muted">
                <span className="num">{tb(`${formatNumber(s.count)}টি লেনদেন`, `${formatNumber(s.count)} entries`)}</span>
                <span className="font-semibold text-ink">{net >= 0 ? tb("উদ্বৃত্ত", "Surplus") : tb("ঘাটতি", "Shortfall")} <Money value={Math.abs(net)} className={cx("text-[16px]", net >= 0 ? "text-leaf" : "text-rose")} /></span>
              </p>
            </>
          )}
        </div>

        <div className="mt-3 rounded-[22px] border border-line bg-surface p-4 shadow-card">
          <div className="flex items-end justify-between gap-3">
            <p className="text-[13px] font-semibold text-muted">{tb("গত ৭ দিনের খরচ", "Spending, last 7 days")}</p>
            <Money value={weekTotal} className="text-[18px] font-semibold" />
          </div>
          <div className="mt-2 flex h-[76px] items-end gap-2" role="img" aria-label={tb(`গত ৭ দিনে মোট খরচ ${formatMoney(weekTotal)}, আজ ${formatMoney(week[6].amount)}`, `Spent ${formatMoney(weekTotal)} in the last 7 days, ${formatMoney(week[6].amount)} today`)}>
            {week.map((d) => {
              const isToday = d.date === today;
              return (
                <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="num h-3 whitespace-nowrap text-[10px] leading-none text-muted">{isToday && d.amount > 0 ? formatCompact(d.amount, true).replace("৳", "") : ""}</span>
                  <div className="flex w-full flex-1 items-end">
                    <div className={cx("anim-grow-y w-full rounded-t-[7px] rounded-b-[2px]", isToday ? "bg-primary" : "bg-primary/25")} style={{ height: `${Math.max((d.amount / weekMax) * 100, d.amount > 0 ? 8 : 3)}%` }} />
                  </div>
                  <span className={cx("text-[11px] leading-none", isToday ? "font-semibold text-primary" : "text-muted")}>{isToday ? tb("আজ", "Today") : weekday(fromISO(d.date).getDay())}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {(dueTotal > 0 || budgetLimit > 0 || !empty) && (
        <div>
          <SectionTitle icon="dues">{tb("দেনা-পাওনা ও বাজেট", "Dues & budget")}</SectionTitle>
          {dueTotal > 0 && (
            <Link to="/dues" className="press block rounded-[22px] border border-line bg-surface p-4 shadow-card">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold text-muted">{tb("আমি দেব", "I owe")}</p>
                  <Money value={open.payable} className="text-[21px] font-semibold text-rose" />
                </div>
                <Icon name="scale" size={22} className="mb-1 text-muted" />
                <div className="text-right">
                  <p className="text-[13px] font-semibold text-muted">{tb("আমি পাব", "I'm owed")}</p>
                  <Money value={open.receivable} className="text-[21px] font-semibold text-leaf" />
                </div>
              </div>
              <div className="mt-2.5 flex h-2 gap-1 overflow-hidden rounded-full" aria-hidden="true">
                {open.payable > 0 && <span className="anim-grow-x rounded-full bg-rose" style={{ width: `${Math.max((open.payable * 100) / dueTotal, 6)}%` }} />}
                {open.receivable > 0 && <span className="anim-grow-x flex-1 rounded-full bg-leaf" />}
              </div>
              <p className={cx("num mt-2 flex items-center justify-between text-[13px]", overdue ? "font-semibold text-rose" : "text-muted")}>
                <span>{overdue ? tb(`${formatNumber(overdue)}টির তারিখ পেরিয়ে গেছে`, `${formatNumber(overdue)} past their date`) : tb(`${formatNumber(open.payableCount + open.receivableCount)}টি খোলা বাকি`, `${formatNumber(open.payableCount + open.receivableCount)} open`)}</span>
                <Icon name="chevron-right" size={17} className="text-muted" />
              </p>
            </Link>
          )}
          <Link to="/budget" className={cx("press flex items-center gap-4 rounded-[22px] border border-line bg-surface p-4 shadow-card", dueTotal > 0 && "mt-3")}>
            {budgetLimit > 0 ? (
              <>
                <Ring percent={b.percent} tone={tone} size={58} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15.5px] font-semibold">{tb("মাসের বাজেট", "Monthly budget")} <Money value={budgetLimit} /></span>
                  <span className={cx("num block text-[13px]", b.warning === "full" ? "font-semibold text-rose" : b.warning === "eighty" ? "font-semibold text-goldink" : "text-muted")}>
                    {b.warning === "full" ? tb(`সীমা ছাড়িয়েছে ${formatMoney(-b.remaining)}`, `Over by ${formatMoney(-b.remaining)}`) : b.warning === "eighty" ? tb(`সাবধান — আর ${formatMoney(b.remaining)} বাকি`, `Careful — ${formatMoney(b.remaining)} left`) : tb(`আরও ${formatMoney(b.remaining)} খরচ করা যাবে`, `${formatMoney(b.remaining)} left to spend`)}
                  </span>
                </span>
              </>
            ) : (
              <>
                <span className="dab h-11 w-11" style={{ ["--c" as string]: "var(--gold)" }}><Icon name="target" /></span>
                <span className="flex-1">
                  <span className="block text-[15.5px] font-semibold">{tb("এ মাসের বাজেট ঠিক করুন", "Set a budget for this month")}</span>
                  <span className="block text-[13px] text-muted">{tb("৮০% ছুঁলে আগেই জানিয়ে দেব", "You'll be told when 80% is gone")}</span>
                </span>
              </>
            )}
            <Icon name="chevron-right" className="text-muted" />
          </Link>
        </div>
      )}

      {frequent.length > 0 && (
        <div>
          <SectionTitle icon="refresh">{tb("আবার লিখুন", "Write again")}</SectionTitle>
          <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
            {frequent.map(({ last: t }) => {
              const cat = derived.catById.get(t.categoryId);
              return (
                <button
                  key={t.title} type="button" aria-label={tb(`${t.title} আবার লিখুন, গতবার ${formatMoney(t.amount)}`, `Write ${t.title} again, last time ${formatMoney(t.amount)}`)}
                  onClick={() => app.openSheet({ type: "entry", kind: "expense", prefill: { title: t.title, amount: t.amount, categoryId: t.categoryId } })}
                  className="press flex shrink-0 items-center gap-2.5 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-4 shadow-card"
                >
                  <CategoryBadge color={cat?.color ?? "#5B6B3A"} icon={cat?.icon ?? "tag"} size={38} />
                  <span className="text-left leading-tight">
                    <span className="block max-w-[9rem] truncate text-[14px] font-semibold">{t.title}</span>
                    <span className="num block text-[12px] text-muted">{tb(`গতবার ${formatMoney(t.amount)}`, `Last ${formatMoney(t.amount)}`)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <SectionTitle icon="clock">{tb("সাম্প্রতিক লেনদেন", "Recent entries")}</SectionTitle>
        {empty ? (
          <>
            <EmptyState
              art="pouch"
              title={tb("প্রথম হিসাবটা লিখে ফেলুন", "Write your first entry")}
              body={tb("নিচের ＋ চেপে প্রথম খরচ বা আয় লিখুন, অথবা মুনশিকে বলুন — “আজ বাজারে ৫০০ টাকা খরচ”। কোনো নমুনা ডেটা নেই; হিসাব পুরোপুরি আপনার।", "Tap ＋ below to write your first expense or income, or tell Munshi. There is no sample data; the books are entirely yours.")}
            />
            <ul className="mx-auto grid max-w-md gap-2.5 text-[14px] leading-snug">
              {[
                ["device", tb("সব হিসাব শুধু এই ডিভাইসে থাকে — কোনো অ্যাকাউন্ট, সার্ভার বা ইন্টারনেট লাগে না।", "Everything stays only on this device — no account, no server, no internet needed.")],
                ["dues", tb("বাকিতে কেনা বা ধার দেওয়া লিখলে কার কত বাকি, কবে শেষ দিন — অ্যাপই মনে রাখবে।", "Write what you buy on credit or lend, and the app remembers who owes what, and by when.")],
                ["download", tb("মাঝেমধ্যে সেটিংস থেকে ব্যাকআপ ফাইল নামিয়ে রাখুন; ফোন বদলালে ওটাই সব ফিরিয়ে আনে।", "Now and then save a backup file from Settings; it is what brings everything back on a new phone.")],
              ].map(([icon, text]) => (
                <li key={icon} className="flex items-start gap-3 rounded-[18px] border border-line bg-surface px-3.5 py-3">
                  <Icon name={icon} size={18} className="mt-0.5 shrink-0 text-primary" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </>
        ) : recent.length === 0 ? (
          <EmptyState art="pouch" title={tb("এ মাসে এখনো কিছু লেখা হয়নি", "Nothing written this month yet")} body={tb("উপরের তীর দিয়ে অন্য মাসে যান, অথবা ＋ চেপে এ মাসের প্রথম হিসাবটা লিখুন।", "Use the arrows above to see another month, or tap ＋ to write this month's first entry.")} />
        ) : (
          <div className="divide-y divide-line/70 rounded-[22px] border border-line bg-surface px-2.5 shadow-card">
            {recent.map((t) => <TransactionRow key={t.id} tx={t} />)}
          </div>
        )}
      </div>
    </div>
  );
}
