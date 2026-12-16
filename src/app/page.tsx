"use client";

import Link from "next/link";
import { useMemo } from "react";
import { budgetState, dueItems, monthSummary, openDueTotals, totalBalance } from "@/lib/accounting";
import { daysBetween, greeting, monthKeyOf, todayISO } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";
import { Ring } from "@/components/Charts";
import { MonthSwitcher } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { TransactionRow } from "@/components/TransactionRow";
import { Button, Card, EmptyState, Money, SectionTitle, cx } from "@/components/ui";

export default function HomePage() {
  const app = useApp();
  const { ledger, derived, month } = app;
  const s = useMemo(() => monthSummary(derived, month), [derived, month]);
  const balance = totalBalance(ledger, derived);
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
  const paidPct = s.expenseTotal ? (s.expensePaid / s.expenseTotal) * 100 : 0;
  const tone = b.warning === "full" ? "rose" : b.warning === "eighty" ? "gold" : "primary";

  return (
    <div>
      <div className="mb-1 px-1">
        <p className="text-[14px] font-medium text-muted">{greeting()}</p>
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">আপনার খাতা</h1>
      </div>
      <MonthSwitcher className="mb-3 mt-2" />

      {/* hero: month expense incl. unpaid */}
      <section className="hero ruled relative overflow-hidden rounded-[28px] bg-primary p-6 text-onprimary shadow-[0_22px_40px_-24px_var(--primary)]" aria-label="মাসের খরচ">
        <span className="absolute -top-px right-7 h-11 w-6 bg-gold" style={{ clipPath: "polygon(0 0,100% 0,100% 100%,50% 78%,0 100%)" }} aria-hidden="true" />
        <div className="flex items-center gap-2.5">
          <p className="text-[16px] font-medium opacity-90">মাসের খরচ</p>
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[12px] font-semibold">বাকিসহ</span>
        </div>
        <p className="num mt-1.5 text-[46px] font-bold leading-none tracking-tight sm:text-[52px]">{formatMoney(s.expenseTotal)}</p>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/18" aria-hidden="true">
          <div className="anim-grow-x h-full rounded-full bg-white/90" style={{ width: `${paidPct}%` }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-white/20 pt-4">
          <div>
            <p className="text-[13.5px] opacity-80">পরিশোধিত</p>
            <Money value={s.expensePaid} className="text-[22px] font-bold" />
          </div>
          <div>
            <p className="text-[13.5px] opacity-80">এখনো বাকি</p>
            <Money value={s.expenseUnpaid} className="text-[22px] font-bold" />
          </div>
        </div>
      </section>

      {ledger.wallets.every((w) => w.openingPoisha === 0) && (empty || balance < 0) && (
        <Link href="/wallets" className="anim-rise mt-3 flex items-center gap-3 rounded-[20px] bg-goldsoft p-4 text-goldink">
          <Icon name="wallet" className="shrink-0" />
          <span className="flex-1 text-[14.5px] leading-snug">
            <b className="block text-[15.5px]">ওয়ালেটে এখন কত টাকা আছে?</b>
            প্রারম্ভিক ব্যালেন্স দিলে ওয়ালেটের হিসাব ঠিক দেখাবে।
          </span>
          <Icon name="chevron-right" />
        </Link>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Card className="p-4">
          <p className="flex items-center gap-1.5 text-[14px] text-muted"><Icon name="arrow-down-left" size={17} /> মাসের আয়</p>
          <Money value={s.incomeTotal} className="mt-1.5 block text-[26px] font-bold leading-tight text-primary" />
          <p className="mt-1 text-[12.5px] text-muted">
            {s.incomeUnreceived > 0 ? <>পাওয়া গেছে <span className="num font-semibold">{formatMoney(s.incomeReceived)}</span></> : "সবটাই পাওয়া গেছে"}
          </p>
        </Card>
        <Link href="/wallets" className="block rounded-[22px] border border-line bg-surface p-4 shadow-card transition active:scale-[0.98]">
          <p className="flex items-center gap-1.5 text-[14px] text-muted"><Icon name="wallet" size={17} /> ওয়ালেট ব্যালেন্স</p>
          <Money value={balance} className={cx("mt-1.5 block text-[26px] font-bold leading-tight", balance < 0 && "text-rose")} />
          <p className="mt-1 text-[12.5px] text-muted">প্রকৃত পরিশোধের ভিত্তিতে</p>
        </Link>
      </div>

      {(open.payableCount > 0 || open.receivableCount > 0) && (
        <Link href="/dues" className="anim-rise mt-3 flex items-center gap-3.5 rounded-[22px] border border-line bg-surface p-4 shadow-card transition active:scale-[0.99]">
          <span className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", overdue ? "bg-rosesoft text-rose" : "bg-goldsoft text-goldink")}><Icon name="receipt" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16.5px] font-bold">
              {open.payable > 0 && <>আমি দেব <span className="num text-rose">{formatMoney(open.payable)}</span></>}
              {open.payable > 0 && open.receivable > 0 && <span className="mx-1.5 text-muted">·</span>}
              {open.receivable > 0 && <>পাব <span className="num text-primary">{formatMoney(open.receivable)}</span></>}
            </span>
            <span className="block text-[13px] text-muted">{overdue ? `${formatNumber(overdue)}টি বাকির তারিখ পেরিয়ে গেছে` : `${formatNumber(open.payableCount + open.receivableCount)}টি খোলা বাকি`}</span>
          </span>
          <Icon name="chevron-right" className="text-muted" />
        </Link>
      )}

      <Link href="/budget" className="mt-3 flex items-center gap-4 rounded-[22px] border border-line bg-surface p-4 shadow-card transition active:scale-[0.99]">
        {budgetLimit > 0 ? (
          <>
            <Ring percent={b.percent} tone={tone} />
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold">মাসের বাজেট <Money value={budgetLimit} /></span>
              <span className={cx("block text-[13.5px]", b.warning === "full" ? "font-semibold text-rose" : b.warning === "eighty" ? "font-semibold text-goldink" : "text-muted")}>
                {b.warning === "full" ? `সীমা ছাড়িয়েছে ${formatMoney(-b.remaining)}` : b.warning === "eighty" ? `সাবধান — আর ${formatMoney(b.remaining)} বাকি` : `খরচের সুযোগ আরও ${formatMoney(b.remaining)}`}
              </span>
            </span>
          </>
        ) : (
          <>
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primarysoft text-primary"><Icon name="target" size={26} /></span>
            <span className="flex-1">
              <span className="block text-[17px] font-bold">এ মাসের বাজেট ঠিক করুন</span>
              <span className="block text-[13.5px] text-muted">৮০% ছুঁলে আগেই জানিয়ে দেব</span>
            </span>
          </>
        )}
        <Icon name="chevron-right" className="text-muted" />
      </Link>

      <div className="mt-4 grid grid-cols-4 gap-2">
        {[
          { label: "নতুন আয়", icon: "arrow-down-left", run: () => app.openSheet({ type: "entry", kind: "income" }) },
          { label: "স্থানান্তর", icon: "swap", run: () => app.openSheet({ type: "transfer" }) },
          { label: "বাকি লিখুন", icon: "receipt", run: () => app.openSheet({ type: "entry", direction: "payable" }) },
          { label: "কেনার তালিকা", icon: "basket", href: "/shopping" },
        ].map((q) => {
          const inner = (
            <>
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primarysoft text-primary"><Icon name={q.icon} size={22} /></span>
              <span className="text-[13px] font-semibold">{q.label}</span>
            </>
          );
          const cls = "flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-[18px] transition hover:bg-surface2 active:scale-95";
          return q.href ? <Link key={q.label} href={q.href} className={cls}>{inner}</Link> : <button key={q.label} type="button" onClick={q.run} className={cls}>{inner}</button>;
        })}
      </div>

      <SectionTitle action={recent.length > 0 ? <Link href="/transactions" className="flex h-10 items-center text-[15px] font-semibold text-primary">সব দেখুন</Link> : undefined}>সাম্প্রতিক লেনদেন</SectionTitle>
      {empty ? (
        <EmptyState
          icon="book"
          title="খাতা এখনো ফাঁকা"
          body="নিচের ✦ বাটনে সহকারীকে বলুন — “আজ বাজারে ৫০০ টাকা খরচ” — অথবা + চেপে নিজে লিখুন। কোনো নমুনা ডেটা নেই, খাতা পুরোপুরি আপনার।"
          action={<Button icon="sparkle" onClick={() => app.openAssistant()}>সহকারীকে বলুন</Button>}
        />
      ) : recent.length === 0 ? (
        <EmptyState icon="calendar" title="এ মাসে কোনো লেনদেন নেই" body="মাস বদলে দেখুন, অথবা নতুন হিসাব যোগ করুন।" />
      ) : (
        <div className="divide-y divide-line/70">
          {recent.map((t) => <TransactionRow key={t.id} tx={t} />)}
        </div>
      )}
    </div>
  );
}
