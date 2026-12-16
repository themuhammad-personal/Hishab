import { useState } from "react";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, Card, CategoryBadge, EmptyState, IconButton, SectionTitle, cx } from "@/components/ui";
import { totalBalance } from "@/lib/accounting";
import { WALLET_TYPES } from "@/lib/defaults";
import { formatDate } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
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
      <PageHeader title="ওয়ালেট" subtitle="যেখানে আপনার টাকা আছে" />

      <section className="cover rounded-[8px_16px_16px_8px] p-6" aria-label="মোট ব্যালেন্স">
        <span className="ribbon right-7" aria-hidden="true" />
        <p className="text-[14.5px] font-semibold opacity-90">হাতে আছে · সব ওয়ালেট মিলিয়ে</p>
        <p className={cx("num mt-1 text-[42px] font-semibold leading-none", total < 0 && "text-[#ffb4a6]")}>{formatMoney(total)}</p>
        <p className="mt-3 max-w-sm text-[13px] leading-relaxed opacity-80">শুধু প্রকৃত পরিশোধ ও স্থানান্তরে বদলায় — বাকি এতে ধরা হয় না।</p>
        <button type="button" onClick={() => app.openSheet({ type: "transfer" })} disabled={active.length < 2} className="press mt-4 inline-flex h-10 items-center gap-2 rounded-[10px] border border-[color-mix(in_srgb,var(--foil)_45%,transparent)] bg-black/15 px-4 text-[14px] font-semibold disabled:opacity-50">
          <Icon name="swap" size={18} /> টাকা স্থানান্তর
        </button>
      </section>

      <div className="mt-4 space-y-3">
        {active.map((w) => {
          const t = WALLET_TYPES.find((x) => x.value === w.type);
          const bal = derived.balances.get(w.id) ?? 0;
          return (
            <Card key={w.id} className="flex items-center gap-3.5 p-4">
              <CategoryBadge color={w.color} icon={t?.icon ?? "wallet"} />
              <div className="min-w-0 flex-1">
                <p className="serif truncate text-[17px] font-semibold">{w.name}</p>
                <p className="text-[13px] text-muted">{t?.label} · শুরুতে <span className="num">{formatMoney(w.openingPoisha)}</span></p>
              </div>
              <p className={cx("num text-[20px] font-semibold", bal < 0 && "text-rose")}>{formatMoney(bal)}</p>
              <div className="-mr-2 flex">
                <IconButton icon="swap" label={`${w.name} থেকে স্থানান্তর`} size={19} onClick={() => app.openSheet({ type: "transfer", from: w.id })} className="!h-11 !w-11 !text-muted" />
                <IconButton icon="edit" label={`${w.name} সম্পাদনা`} size={19} onClick={() => app.openSheet({ type: "wallet", id: w.id })} className="!h-11 !w-11 !text-muted" />
              </div>
            </Card>
          );
        })}
      </div>

      <SectionTitle icon="swap">সাম্প্রতিক স্থানান্তর</SectionTitle>
      {transfers.length === 0 ? (
        <EmptyState art="bank" title="এখনো কোনো স্থানান্তর নেই" body="বিকাশ থেকে ক্যাশ আউট বা ব্যাংকে জমা — এক ওয়ালেট থেকে আরেকটায় টাকা সরালে এখানে লেখা থাকবে।" />
      ) : (
        <ul className="divide-y divide-line rounded-[10px] border border-line bg-surface">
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
          <button type="button" onClick={() => setShowArchived((v) => !v)} className="mt-6 flex h-11 w-full items-center justify-between rounded-[10px] px-1 text-[15px] font-semibold text-muted">
            আর্কাইভ করা ({formatNumber(archived.length)}) <Icon name={showArchived ? "chevron-down" : "chevron-right"} size={18} />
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
