import { tn, tr } from "@/lib/i18n";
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
      <PageHeader scene="wallets" title={tr("ওয়ালেট")} subtitle={tr("যেখানে আপনার টাকা আছে")} />

      <div className="mt-5">
        <div className="purse-notes" aria-hidden="true"><i /><i /><i /></div>
        <section className="purse px-5 pb-5 pt-5" aria-label={tr("মোট ব্যালেন্স")}>
          <span className="purse-snap brass" aria-hidden="true" />
          <p className="text-[14px] font-semibold opacity-90">{tr("হাতে আছে · সব ওয়ালেট মিলিয়ে")}</p>
          <p className={cx("num mt-0.5 text-[44px] font-semibold leading-[1.12]", total < 0 && "text-[#ffc2b5]")}>{formatMoney(total)}</p>
          <p className="mt-2 max-w-sm text-[13px] leading-relaxed opacity-80">{tr("শুধু প্রকৃত পরিশোধ ও স্থানান্তরে বদলায় — বাকি এতে ধরা হয় না।")}</p>
          <button type="button" onClick={() => app.openSheet({ type: "transfer" })} disabled={active.length < 2} className="purse-slot press mt-4 inline-flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-semibold disabled:opacity-50">
            <Icon name="swap" size={18} />{" "}{tr("টাকা স্থানান্তর")}
          </button>
        </section>
      </div>

      <div className="mt-4 space-y-3">
        {active.map((w) => {
          const t = WALLET_TYPES.find((x) => x.value === w.type);
          const bal = derived.balances.get(w.id) ?? 0;
          return (
            <Card key={w.id} className="flex items-center gap-3.5 p-4">
              <CategoryBadge color={w.color} icon={t?.icon ?? "wallet"} />
              <div className="min-w-0 flex-1">
                <p className="serif line-clamp-2 break-words text-[16.5px] font-semibold leading-snug">{tn(w.name)}</p>
                <p className="text-[13px] text-muted">{tn(t?.label)}{" "}{tr("· শুরুতে")}{" "}<span className="num">{formatMoney(w.openingPoisha)}</span></p>
              </div>
              <p className={cx("num text-[20px] font-semibold", bal < 0 && "text-rose")}>{formatMoney(bal)}</p>
              <div className="-mr-2 flex">
                <IconButton icon="swap" label={tr("{0} থেকে স্থানান্তর", w.name)} size={19} onClick={() => app.openSheet({ type: "transfer", from: w.id })} className="!h-11 !w-11 !text-muted" />
                <IconButton icon="edit" label={tr("{0} সম্পাদনা", w.name)} size={19} onClick={() => app.openSheet({ type: "wallet", id: w.id })} className="!h-11 !w-11 !text-muted" />
              </div>
            </Card>
          );
        })}
      </div>

      <SectionTitle icon="swap">{tr("সাম্প্রতিক স্থানান্তর")}</SectionTitle>
      {transfers.length === 0 ? (
        <EmptyState art="chest" title={tr("এখনো কোনো স্থানান্তর নেই")} body={tr("বিকাশ থেকে ক্যাশ আউট বা ব্যাংকে জমা — এক ওয়ালেট থেকে আরেকটায় টাকা সরালে এখানে লেখা থাকবে।")} />
      ) : (
        <ul className="divide-y divide-line rounded-[14px] border border-line bg-surface">
          {transfers.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-bluesoft text-blue"><Icon name="swap" size={18} /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15.5px] font-semibold">{tn(name(t.fromWalletId))} → {tn(name(t.toWalletId))}</p>
                <p className="text-[12.5px] text-muted">{formatDate(t.date)}{t.note ? ` · ${t.note}` : ""}</p>
              </div>
              <p className="num text-[16px] font-bold">{formatMoney(t.amount)}</p>
              <IconButton
                icon="trash" label={tr("স্থানান্তর বাতিল")} size={18} className="!h-11 !w-11 !text-rose"
                onClick={() => app.askConfirm({ title: tr("স্থানান্তরটি বাতিল করবেন?"), body: tr("দুই ওয়ালেটের ব্যালেন্স আগের অবস্থায় ফিরবে।"), confirmLabel: tr("বাতিল"), danger: true, onConfirm: () => app.deleteTransfer(t.id) })}
              />
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <>
          <button type="button" onClick={() => setShowArchived((v) => !v)} className="mt-6 flex h-11 w-full items-center justify-between rounded-[14px] px-1 text-[15px] font-semibold text-muted">
            {tr("আর্কাইভ করা (")}{formatNumber(archived.length)}) <Icon name={showArchived ? "chevron-down" : "chevron-right"} size={18} />
          </button>
          {showArchived && archived.map((w) => (
            <Card key={w.id} className="mb-2 flex items-center justify-between gap-3 p-3.5 opacity-80">
              <div><p className="font-semibold">{tn(w.name)}</p><p className="num text-[13px] text-muted">{formatMoney(derived.balances.get(w.id) ?? 0)}</p></div>
              <Button size="sm" variant="soft" onClick={() => app.setWalletArchived(w.id, false)}>{tr("ফিরিয়ে আনুন")}</Button>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
