import { useState } from "react";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, Card, CategoryBadge, EmptyState, IconButton, SectionTitle, cx } from "@/components/ui";
import { totalBalance } from "@/lib/accounting";
import { WALLET_TYPES } from "@/lib/defaults";
import { formatDate } from "@/lib/dates";
import { displayWalletName, displayWalletType } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";

export default function WalletsPage() {
  const app = useApp();
  const { ledger, derived, lang, t } = app;
  const [showArchived, setShowArchived] = useState(false);
  const active = ledger.wallets.filter((w) => !w.archived);
  const archived = ledger.wallets.filter((w) => w.archived);
  const total = totalBalance(ledger, derived);
  const transfers = ledger.transfers.filter((x) => !x.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 12);
  const name = (id: string) => {
    const w = ledger.wallets.find((x) => x.id === id);
    return w ? displayWalletName(w.name, lang) : "—";
  };

  return (
    <div>
      <PageHeader scene="wallets" title={t("ওয়ালেট", "Wallets & Treasury")} subtitle={t("যেখানে আপনার টাকা আছে", "Cash, mobile wallets & bank balances")} />

      <section className="note rounded-[24px] p-6" aria-label={t("মোট ব্যালেন্স", "Total balance")}>
        <p className="text-[14.5px] font-semibold opacity-90">{t("হাতে আছে · সব ওয়ালেট মিলিয়ে", "Total liquid balance · all wallets")}</p>
        <p className={cx("num mt-1 text-[42px] font-semibold leading-none", total < 0 && "text-[#ffb4a6]")}>{formatMoney(total)}</p>
        <p className="mt-3 max-w-sm text-[13px] leading-relaxed opacity-80">
          {t("শুধু প্রকৃত পরিশোধ ও স্থানান্তরে বদলায় — বাকি এতে ধরা হয় না।", "Changes only on actual payments and transfers — unpaid dues are excluded.")}
        </p>
        <button type="button" onClick={() => app.openSheet({ type: "transfer" })} disabled={active.length < 2} className="press mt-4 inline-flex h-10 items-center gap-2 rounded-[14px] border border-white/30 bg-black/15 px-4 text-[14px] font-semibold disabled:opacity-50">
          <Icon name="swap" size={18} /> {t("টাকা স্থানান্তর", "Transfer money")}
        </button>
      </section>

      <div className="mt-4 space-y-3">
        {active.map((w) => {
          const wt = WALLET_TYPES.find((x) => x.value === w.type);
          const bal = derived.balances.get(w.id) ?? 0;
          const wName = displayWalletName(w.name, lang);
          return (
            <Card key={w.id} className="flex items-center gap-3.5 p-4">
              <CategoryBadge color={w.color} icon={wt?.icon ?? "wallet"} />
              <div className="min-w-0 flex-1">
                <p className="serif truncate text-[17.5px] font-semibold">{wName}</p>
                <p className="text-[13px] text-muted">
                  {wt ? displayWalletType(wt.value, wt.label, lang) : ""} · {t("শুরুতে", "Opening")} <span className="num">{formatMoney(w.openingPoisha)}</span>
                </p>
              </div>
              <p className={cx("num text-[20px] font-semibold", bal < 0 && "text-rose")}>{formatMoney(bal)}</p>
              <div className="-mr-2 flex">
                <IconButton icon="swap" label={t(`${wName} থেকে স্থানান্তর`, `Transfer from ${wName}`)} size={19} onClick={() => app.openSheet({ type: "transfer", from: w.id })} className="!h-11 !w-11 !text-muted" />
                <IconButton icon="edit" label={t(`${wName} সম্পাদনা`, `Edit ${wName}`)} size={19} onClick={() => app.openSheet({ type: "wallet", id: w.id })} className="!h-11 !w-11 !text-muted" />
              </div>
            </Card>
          );
        })}
      </div>

      <SectionTitle icon="swap">{t("সাম্প্রতিক স্থানান্তর", "Recent Transfers")}</SectionTitle>
      {transfers.length === 0 ? (
        <EmptyState
          art="bank"
          title={t("এখনো কোনো স্থানান্তর নেই", "No transfers yet")}
          body={t("বিকাশ থেকে ক্যাশ আউট বা ব্যাংকে জমা — এক ওয়ালেট থেকে আরেকটায় টাকা সরালে এখানে লেখা থাকবে।", "Moving money between Cash, bKash, or Bank appears here without affecting income or expense.")}
        />
      ) : (
        <ul className="glass-card divide-y divide-line rounded-[18px] border border-line">
          {transfers.map((tr) => (
            <li key={tr.id} className="flex items-center gap-3 px-4 py-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-bluesoft text-blue"><Icon name="swap" size={18} /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15.5px] font-semibold">{name(tr.fromWalletId)} → {name(tr.toWalletId)}</p>
                <p className="text-[12.5px] text-muted">{formatDate(tr.date)}{tr.note ? ` · ${tr.note}` : ""}</p>
              </div>
              <p className="num text-[16px] font-bold">{formatMoney(tr.amount)}</p>
              <IconButton
                icon="trash" label={t("স্থানান্তর বাতিল", "Cancel transfer")} size={18} className="!h-11 !w-11 !text-rose"
                onClick={() => app.askConfirm({
                  title: t("স্থানান্তরটি বাতিল করবেন?", "Cancel this transfer?"),
                  body: t("দুই ওয়ালেটের ব্যালেন্স আগের অবস্থায় ফিরবে।", "Both wallets will return to their previous balances."),
                  confirmLabel: t("বাতিল", "Cancel"), danger: true, onConfirm: () => app.deleteTransfer(tr.id),
                })}
              />
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <>
          <button type="button" onClick={() => setShowArchived((v) => !v)} className="mt-6 flex h-11 w-full items-center justify-between rounded-[14px] px-1 text-[15px] font-semibold text-muted">
            {t("আর্কাইভ করা", "Archived")} ({formatNumber(archived.length)}) <Icon name={showArchived ? "chevron-down" : "chevron-right"} size={18} />
          </button>
          {showArchived && archived.map((w) => (
            <Card key={w.id} className="mb-2 flex items-center justify-between gap-3 p-3.5 opacity-80">
              <div><p className="font-semibold">{displayWalletName(w.name, lang)}</p><p className="num text-[13px] text-muted">{formatMoney(derived.balances.get(w.id) ?? 0)}</p></div>
              <Button size="sm" variant="soft" onClick={() => app.setWalletArchived(w.id, false)}>{t("ফিরিয়ে আনুন", "Restore")}</Button>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
