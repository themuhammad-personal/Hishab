import { tn, tr } from "@/lib/i18n";
import { useState } from "react";
import { remainingOf, statusOf } from "@/lib/accounting";
import { dueLabel, relativeDate } from "@/lib/dates";
import { formatMoney, formatQuantity } from "@/lib/money";
import { useApp } from "@/lib/store";
import type { Tx } from "@/lib/types";
import { Icon } from "./Icon";
import { Button, CategoryBadge, Pill, cx } from "./ui";

export function TransactionRow({ tx, expandable = true, showDate = true }: { tx: Tx; expandable?: boolean; showDate?: boolean }) {
  const app = useApp();
  const { derived, ledger } = app;
  const [open, setOpen] = useState(false);
  const cat = derived.catById.get(tx.categoryId);
  const status = statusOf(derived, tx);
  const remaining = remainingOf(derived, tx);
  const income = tx.kind === "income";
  const pays = derived.paymentsByTx.get(tx.id) ?? [];
  const walletName = (() => {
    const id = tx.walletId ?? pays[pays.length - 1]?.walletId;
    return tn(ledger.wallets.find((w) => w.id === id)?.name);
  })();

  const sub = [
    showDate ? relativeDate(tx.date) : null,
    tx.party && tx.party !== tx.title ? tx.party : null,
    status === "partial" ? tr("আংশিক") : status === "unpaid" ? tr("বাকি") : walletName,
  ].filter(Boolean).join(" · ");

  const due = tx.dueDate && remaining > 0 ? dueLabel(tx.dueDate) : null;

  return (
    <div className={cx("rounded-[14px] transition", open && "bg-surface shadow-card ring-1 ring-line")}>
      <button
        type="button"
        onClick={() => expandable && setOpen((v) => !v)}
        aria-expanded={expandable ? open : undefined}
        className="flex w-full items-center gap-3.5 rounded-[14px] px-1 py-3 text-left active:bg-surface2/60 sm:px-2"
      >
        <CategoryBadge color={cat?.color ?? "#5B6B3A"} icon={cat?.icon ?? "tag"} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px] font-semibold leading-tight">{tx.title}</span>
          <span className="mt-0.5 block truncate text-[13.5px] text-muted">{sub}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className={cx("num block text-[17px] font-bold leading-tight", income ? "text-leaf" : "text-ink")}>
            {income ? "+" : ""}{formatMoney(tx.amount)}
          </span>
          <span className={cx("num mt-0.5 block text-[12.5px]", status === "paid" ? "text-muted" : "font-semibold text-rose")}>
            {status === "paid" ? (income ? tr("প্রাপ্ত") : tr("পরিশোধিত")) : tr("বাকি {0}", formatMoney(remaining))}
          </span>
        </span>
      </button>

      {open && (
        <div className="anim-rise space-y-3 px-3 pb-4 pt-1 sm:px-4">
          <div className="flex flex-wrap gap-1.5">
            <Pill tone={income ? "good" : "neutral"}>{tn(cat?.name) || tr("ক্যাটাগরি নেই")}</Pill>
            {status !== "paid" && <Pill tone="bad">{status === "partial" ? tr("আংশিক পরিশোধ") : tr("এখনো দেওয়া হয়নি")}</Pill>}
            {due && <Pill tone={due.overdue ? "bad" : due.soon ? "warn" : "info"}><Icon name="calendar" size={13} /> {due.text}</Pill>}
            {tx.qtyMilli && tx.unitPrice ? <Pill tone="info">{formatQuantity(tx.qtyMilli)} {tx.unit ?? ""} × {formatMoney(tx.unitPrice)}</Pill> : null}
          </div>
          {tx.note && <p className="rounded-[14px] bg-surface2 px-3.5 py-2.5 text-[14px] leading-relaxed text-muted">{tx.note}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="soft" icon="edit" onClick={() => app.openSheet({ type: "entry", txId: tx.id })}>{tr("সম্পাদনা")}</Button>
            {remaining > 0 && (
              <Button size="sm" variant="primary" icon="check" onClick={() => app.openSheet({ type: "pay", txId: tx.id })}>{income ? tr("টাকা পেলাম") : tr("পরিশোধ করুন")}</Button>
            )}
            {pays.length > 0 && <Button size="sm" variant="outline" icon="list" onClick={() => app.openSheet({ type: "history", txId: tx.id })}>{tr("ইতিহাস")}</Button>}
            <Button
              size="sm" variant="ghost" icon="trash" className="!text-rose hover:!bg-rosesoft"
              onClick={() => app.askConfirm({
                title: tr("লেনদেনটি মুছবেন?"),
                body: pays.length ? tr("এর পরিশোধগুলোও ওয়ালেট ব্যালেন্স থেকে বাদ যাবে। চাইলে পরে ফিরিয়ে আনা যাবে।") : tr("চাইলে কিছুক্ষণের মধ্যে ফিরিয়ে আনতে পারবেন।"),
                confirmLabel: tr("মুছুন"), danger: true, onConfirm: () => app.deleteTransaction(tx.id),
              })}
            >
              {tr("মুছুন")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
