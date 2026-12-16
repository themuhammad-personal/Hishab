"use client";

import { useState } from "react";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, Card, CategoryBadge, EmptyState, IconButton, SectionTitle, cx } from "@/components/ui";
import { totalBalance } from "@/lib/accounting";
import { WALLET_TYPES } from "@/lib/defaults";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useApp } from "@/lib/store";

export default function WalletsPage() {
  const app = useApp();
  const { ledger, derived } = app;
  const [showArchived, setShowArchived] = useState(false);
  const active = ledger.wallets.filter((w) => !w.archived);
  const archived = ledger.wallets.filter((w) => w.archived);
  const total = totalBalance(ledger, derived);
  const transfers = ledger.transfers.filter((t) => !t.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 12);
  const name = (id: string) => ledger.wallets.find((w) => w.id === id)?.name ?? "—";

  return (
    <div>
      <PageHeader title="ওয়ালেট" subtitle="যেখানে আপনার টাকা আছে" actions={<IconButton icon="swap" label="স্থানান্তর" onClick={() => app.openSheet({ type: "transfer" })} />} />

      <section className="hero ruled relative overflow-hidden rounded-[28px] bg-primary p-6 text-onprimary shadow-[0_22px_40px_-24px_var(--primary)]">
        <p className="text-[15px] font-medium opacity-85">মোট ব্যালেন্স</p>
        <p className="num mt-1 text-[44px] font-bold leading-none tracking-tight">{formatMoney(total)}</p>
        <p className="mt-3 text-[13px] opacity-80">শুধু প্রকৃত পরিশোধ ও স্থানান্তরে বদলায় — বাকি এতে ধরা হয় না</p>
        <Button variant="soft" size="sm" icon="swap" className="mt-4 !bg-white/15 !text-onprimary hover:!bg-white/25" onClick={() => app.openSheet({ type: "transfer" })}>
          টাকা স্থানান্তর
        </Button>
      </section>

      <div className="mt-4 space-y-3">
        {active.map((w) => {
          const t = WALLET_TYPES.find((x) => x.value === w.type);
          const bal = derived.balances.get(w.id) ?? 0;
          return (
            <Card key={w.id} className="flex items-center gap-3.5 p-4">
              <CategoryBadge color={w.color} icon={t?.icon ?? "wallet"} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[17.5px] font-bold">{w.name}</p>
                <p className="text-[13px] text-muted">{t?.label} · শুরুতে <span className="num">{formatMoney(w.openingPoisha)}</span></p>
              </div>
              <p className={cx("num text-[21px] font-bold", bal < 0 && "text-rose")}>{formatMoney(bal)}</p>
              <div className="flex">
                <IconButton icon="swap" label={`${w.name} থেকে স্থানান্তর`} size={19} onClick={() => app.openSheet({ type: "transfer", from: w.id })} className="!h-11 !w-11" />
                <IconButton icon="edit" label={`${w.name} সম্পাদনা`} size={19} onClick={() => app.openSheet({ type: "wallet", id: w.id })} className="!h-11 !w-11" />
              </div>
            </Card>
          );
        })}
        <Button variant="outline" full icon="plus" onClick={() => app.openSheet({ type: "wallet" })}>নতুন ওয়ালেট</Button>
      </div>

      <SectionTitle>সাম্প্রতিক স্থানান্তর</SectionTitle>
      {transfers.length === 0 ? (
        <EmptyState icon="swap" title="কোনো স্থানান্তর নেই" body="বিকাশ থেকে নগদে বা ব্যাংকে টাকা সরালে এখানে লেখা থাকবে।" />
      ) : (
        <ul className="divide-y divide-line rounded-[22px] border border-line bg-surface">
          {transfers.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-bluesoft text-blue"><Icon name="swap" size={18} /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15.5px] font-semibold">{name(t.fromWalletId)} → {name(t.toWalletId)}</p>
                <p className="text-[12.5px] text-muted">{formatDate(t.date)}{t.note ? ` · ${t.note}` : ""}</p>
              </div>
              <p className="num text-[16px] font-bold">{formatMoney(t.amount)}</p>
              <IconButton
                icon="trash" label="স্থানান্তর বাতিল" size={18} className="!h-11 !w-11 !text-rose"
                onClick={() => app.askConfirm({ title: "স্থানান্তরটি বাতিল করবেন?", body: "দুই ওয়ালেটের ব্যালেন্স আগের অবস্থায় ফিরবে।", confirmLabel: "বাতিল", danger: true, onConfirm: () => app.deleteTransfer(t.id) })}
              />
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <>
          <button type="button" onClick={() => setShowArchived((v) => !v)} className="mt-6 flex h-11 w-full items-center justify-between rounded-xl px-1 text-[15px] font-semibold text-muted">
            আর্কাইভ করা ({archived.length}) <Icon name={showArchived ? "chevron-down" : "chevron-right"} size={18} />
          </button>
          {showArchived && archived.map((w) => (
            <Card key={w.id} className="mb-2 flex items-center justify-between gap-3 p-3.5 opacity-80">
              <div><p className="font-semibold">{w.name}</p><p className="num text-[13px] text-muted">{formatMoney(derived.balances.get(w.id) ?? 0)}</p></div>
              <Button size="sm" variant="soft" onClick={() => app.setWalletArchived(w.id, false)}>ফিরিয়ে আনুন</Button>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
