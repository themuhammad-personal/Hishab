import { tb, tn, tr } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { useBackClose } from "@/lib/backstack";
import { itemInsights, remainingOf } from "@/lib/accounting";
import { dueIcs, downloadText } from "@/lib/csv";
import { PALETTE, UNITS, WALLET_TYPES } from "@/lib/defaults";
import { formatDate, monthLabel, todayISO } from "@/lib/dates";
import { formatMoney, formatNumber, parseQuantity, parseTaka, poishaToInput, milliToInput } from "@/lib/money";
import { useApp } from "@/lib/store";
import type { Kind, Priority, WalletType } from "@/lib/types";
import { EntrySheet } from "./EntrySheet";
import { ICON_GROUPS, suggestIcon } from "@/lib/iconmap";
import { Icon } from "./Icon";
import { NoteCard, flourish } from "./material";
import { AmountField, Button, CategoryBadge, ChipRow, DateField, Field, MoneyInput, Money, Segmented, Select, Sheet, TextInput, WalletPicker, cx } from "./ui";

/* ============ dispatcher ============ */
export function Sheets() {
  const { sheet } = useApp();
  if (!sheet) return null;
  switch (sheet.type) {
    case "entry":
      return <EntrySheet key={`${sheet.txId ?? "new"}-${sheet.todoId ?? ""}-${sheet.direction ?? ""}-${sheet.kind ?? ""}`} sheet={sheet} />;
    case "pay":
      return <PaySheet key={sheet.txId} txId={sheet.txId} />;
    case "history":
      return <HistorySheet key={sheet.txId} txId={sheet.txId} />;
    case "transfer":
      return <TransferSheet from={sheet.from} />;
    case "wallet":
      return <WalletSheet key={sheet.id ?? "new"} id={sheet.id} />;
    case "category":
      return <CategorySheet key={sheet.id ?? sheet.kind ?? "new"} id={sheet.id} kind={sheet.kind} />;
    case "todo":
      return <TodoSheet key={sheet.id ?? "new"} id={sheet.id} />;
    case "budget":
      return <BudgetSheet key={`${sheet.monthKey}-${sheet.categoryId ?? "all"}`} monthKey={sheet.monthKey} categoryId={sheet.categoryId} />;
    case "insight":
      return <InsightSheet categoryId={sheet.categoryId} />;
  }
}

/* ============ pay a due ============ */
function PaySheet({ txId }: { txId: string }) {
  const app = useApp();
  const { ledger, derived, closeSheet } = app;
  const tx = derived.txById.get(txId);
  const wallets = ledger.wallets.filter((w) => !w.archived);
  const remaining = tx ? remainingOf(derived, tx) : 0;
  const [amountText, setAmountText] = useState(poishaToInput(remaining));
  const [walletId, setWalletId] = useState(wallets[0]?.id ?? "");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!tx) return null;
  const income = tx.kind === "income";
  const amount = parseTaka(amountText) ?? 0;
  const valid = amount > 0 && amount <= remaining;
  const bal = derived.balances.get(walletId) ?? 0;
  const afterBal = bal + (income ? amount : -amount);

  const submit = () => {
    const r = app.addPayment({ txId, walletId, amount, date, note });
    if (!r.ok) return setError(r.error);
    localStorage.setItem("hishab:last-wallet", walletId);
    app.toast(income ? tr("প্রাপ্তি যোগ হয়েছে") : tr("পরিশোধ যোগ হয়েছে"), { tone: "success" });
    // settled in full: the khero's ribbon is tied
    if (amount >= remaining) flourish("ribbon");
    closeSheet();
  };

  return (
    <Sheet
      title={income ? tr("টাকা পেলাম") : tr("বাকি পরিশোধ")}
      subtitle={tr("{0} · মূল {1}", tx.party || tx.title, formatMoney(tx.amount))}
      onClose={closeSheet}
      footer={<Button full icon="check" disabled={!valid || !walletId} onClick={submit}>{income ? tr("প্রাপ্তি নিশ্চিত করুন") : tr("পরিশোধ নিশ্চিত করুন")}</Button>}
    >
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}
        <AmountField label={income ? tr("কত পেলেন") : tr("কত পরিশোধ করছেন")} value={amountText} onChange={setAmountText} tone={income ? "leaf" : "primary"} steps={[]} autoFocus error={amount > remaining ? tr("বাকি আছে মাত্র {0}", formatMoney(remaining)) : null} />
        <div className="-mt-2 flex gap-2">
          <Button type="button" variant="soft" size="sm" onClick={() => setAmountText(poishaToInput(remaining))}>{tr("পুরোটা")}</Button>
          {remaining >= 200 && <Button type="button" variant="soft" size="sm" onClick={() => setAmountText(poishaToInput(Math.floor(remaining / 2)))}>{tr("অর্ধেক")}</Button>}
        </div>
        <WalletPicker label={income ? tr("কোন ওয়ালেটে জমা") : tr("কোন ওয়ালেট থেকে")} wallets={wallets} balances={derived.balances} value={walletId} onChange={setWalletId} />
        <DateField label={tr("তারিখ")} value={date} onChange={setDate} max={todayISO()} />
        <Field label={tr("নোট (ঐচ্ছিক)")}><TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} /></Field>

        <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
          <p className="border-b border-line bg-surface2 px-4 py-2 text-[12.5px] font-semibold tracking-wide text-muted">{tr("আগে → পরে")}</p>
          {[
            [tr("বাকি"), remaining, Math.max(remaining - amount, 0)],
            [tr("ওয়ালেট"), bal, afterBal],
          ].map(([label, a, b]) => (
            <div key={String(label)} className="flex items-center justify-between px-4 py-3 text-[15px]">
              <span className="text-muted">{label}</span>
              <span className="num flex items-center gap-2 font-semibold">
                {formatMoney(a as number)} <Icon name="chevron-right" size={14} className="text-muted" />
                <span className={cx(label === tr("ওয়ালেট") && afterBal < 0 && "text-rose")}>{formatMoney(valid || amount === 0 ? (b as number) : (a as number))}</span>
              </span>
            </div>
          ))}
          <p className="border-t border-line px-4 py-2.5 text-[13px] text-muted">{tr("মাসের")}{" "}{income ? tr("আয়") : tr("খরচ")}{" "}{tr("অপরিবর্তিত থাকবে — এটি নতুন")}{" "}{income ? tr("আয়") : tr("খরচ")}{" "}{tr("নয়।")}</p>
        </div>
        {!income && valid && afterBal < 0 && (
          <p className="rounded-[14px] bg-goldsoft px-4 py-3 text-[13.5px] font-medium text-goldink">{tr("এই ওয়ালেটে এত টাকা নেই; ব্যালেন্স ঋণাত্মক হয়ে যাবে। চাইলে আগে স্থানান্তর করে নিন।")}</p>
        )}
      </div>
    </Sheet>
  );
}

/* ============ payment history ============ */
function HistorySheet({ txId }: { txId: string }) {
  const app = useApp();
  const { derived, ledger, closeSheet } = app;
  const tx = derived.txById.get(txId);
  if (!tx) return null;
  const pays = [...(derived.paymentsByTx.get(txId) ?? [])].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const wname = (id: string) => ledger.wallets.find((w) => w.id === id)?.name ?? "—";
  const remaining = remainingOf(derived, tx);
  const income = tx.kind === "income";
  return (
    <Sheet title={tr("পরিশোধের ইতিহাস")} subtitle={`${tx.party || tx.title} · ${formatDate(tx.date)}`} onClose={closeSheet}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[[tr("মূল"), tx.amount, ""], [income ? tr("পেয়েছেন") : tr("দিয়েছেন"), tx.amount - remaining, "text-primary"], [tr("বাকি"), remaining, remaining ? "text-rose" : ""]].map(([l, v, c]) => (
            <div key={String(l)} className="rounded-[16px] bg-surface2 px-2 py-3">
              <p className="text-[12px] text-muted">{l}</p>
              <p className={cx("num text-[17px] font-semibold", c as string)}>{formatMoney(v as number)}</p>
            </div>
          ))}
        </div>
        {pays.length === 0 ? (
          <p className="py-8 text-center text-[14.5px] text-muted">{tr("এখনো কোনো পরিশোধ হয়নি।")}</p>
        ) : (
          <ul className="divide-y divide-line rounded-[14px] border border-line bg-surface">
            {pays.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-primarysoft text-primary"><Icon name="check" size={18} /></span>
                <div className="min-w-0 flex-1">
                  <p className="num text-[16px] font-semibold">{formatMoney(p.amount)}</p>
                  <p className="truncate text-[13px] text-muted">{formatDate(p.date)} · {wname(p.walletId)}{p.note ? ` · ${p.note}` : ""}</p>
                </div>
                <button
                  type="button"
                  aria-label={tr("এই পরিশোধ বাতিল")}
                  className="grid h-11 w-11 place-items-center rounded-full text-rose hover:bg-rosesoft"
                  onClick={() => app.askConfirm({
                    title: tr("পরিশোধটি বাতিল করবেন?"),
                    body: tr("{0} আবার বাকিতে ফিরে যাবে এবং {1}-এর ব্যালেন্স আগের অবস্থায় আসবে।", formatMoney(p.amount), wname(p.walletId)),
                    confirmLabel: tr("বাতিল করুন"), danger: true,
                    onConfirm: () => app.deletePayment(p.id),
                  })}
                >
                  <Icon name="undo" size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {tx.dueDate && remaining > 0 && (
          <Button
            variant="outline" full icon="calendar"
            onClick={() => downloadText(`hishab-due-${tx.dueDate}.ics`, "text/calendar", dueIcs(`${income ? tr("পাওনা আদায়") : tr("বাকি পরিশোধ")}: ${tx.party || tx.title}`, tx.dueDate!, tr("বাকি {0} — হিসাব অ্যাপ", formatMoney(remaining))))}
          >
            {tr("ক্যালেন্ডারে রিমাইন্ডার যোগ করুন")}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

/* ============ transfer ============ */
function TransferSheet({ from }: { from?: string }) {
  const app = useApp();
  const { ledger, derived, closeSheet } = app;
  const wallets = ledger.wallets.filter((w) => !w.archived);
  const [fromId, setFromId] = useState(from ?? wallets[0]?.id ?? "");
  const [toId, setToId] = useState(wallets.find((w) => w.id !== (from ?? wallets[0]?.id))?.id ?? "");
  const [amountText, setAmountText] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const amount = parseTaka(amountText) ?? 0;
  const fromBal = derived.balances.get(fromId) ?? 0;
  const toBal = derived.balances.get(toId) ?? 0;

  const submit = () => {
    if (!amount) return setError(tr("পরিমাণ লিখুন"));
    const r = app.addTransfer({ fromWalletId: fromId, toWalletId: toId, amount, date, note });
    if (!r.ok) return setError(r.error);
    app.toast(tr("স্থানান্তর সম্পন্ন"), { tone: "success" });
    closeSheet();
  };

  return (
    <Sheet title={tr("ওয়ালেট স্থানান্তর")} subtitle={tr("আয় বা খরচ নয় — মোট ব্যালেন্স অপরিবর্তিত থাকে")} onClose={closeSheet}
      footer={<Button full icon="swap" onClick={submit} disabled={!amount || !toId || fromId === toId}>{tr("স্থানান্তর করুন")}</Button>}>
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}
        <AmountField label={tr("কত টাকা সরাবেন")} value={amountText} onChange={setAmountText} tone="blue" steps={[500, 1000, 5000]} autoFocus />
        <WalletPicker label={tr("কোথা থেকে")} wallets={wallets} balances={derived.balances} value={fromId} onChange={(v) => { setFromId(v); if (v === toId) setToId(""); }} />
        <div className="-my-2 flex justify-center text-muted" aria-hidden="true"><Icon name="arrow-up" size={20} className="rotate-180" /></div>
        <WalletPicker label={tr("কোথায়")} wallets={wallets} balances={derived.balances} value={toId} onChange={setToId} exclude={fromId} error={wallets.length < 2 ? tr("স্থানান্তরের জন্য অন্তত দুটি ওয়ালেট লাগে") : null} />
        <DateField label={tr("তারিখ")} value={date} onChange={setDate} />
        <Field label={tr("নোট (ঐচ্ছিক)")}><TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} /></Field>
        {amount > 0 && toId && (
          <div className="rounded-[16px] border border-line bg-surface p-4 text-[14.5px]">
            <p className="num flex justify-between"><span className="text-muted">{wallets.find((w) => w.id === fromId)?.name}</span><span className={cx("font-semibold", fromBal - amount < 0 && "text-rose")}>{formatMoney(fromBal)} → {formatMoney(fromBal - amount)}</span></p>
            <p className="num mt-1.5 flex justify-between"><span className="text-muted">{wallets.find((w) => w.id === toId)?.name}</span><span className="font-semibold">{formatMoney(toBal)} → {formatMoney(toBal + amount)}</span></p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/* ============ wallet ============ */
function WalletSheet({ id }: { id?: string }) {
  const app = useApp();
  const w = id ? app.ledger.wallets.find((x) => x.id === id) : undefined;
  const [name, setName] = useState(w?.name ?? "");
  const [type, setType] = useState<WalletType>(w?.type ?? "cash");
  const [opening, setOpening] = useState(w ? poishaToInput(w.openingPoisha) : "");
  const [color, setColor] = useState(w?.color ?? PALETTE[0]);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const o = opening.trim() ? parseTaka(opening) : 0;
    if (o === null) return setError(tr("প্রারম্ভিক ব্যালেন্স সঠিক নয়"));
    const r = app.saveWallet({ id, name, type, openingPoisha: o, color });
    if (!r.ok) return setError(r.error);
    app.toast(id ? tr("ওয়ালেট হালনাগাদ হয়েছে") : tr("ওয়ালেট যোগ হয়েছে"), { tone: "success" });
    app.closeSheet();
  };
  return (
    <Sheet
      title={id ? tr("ওয়ালেট সম্পাদনা") : tr("নতুন ওয়ালেট")}
      onClose={app.closeSheet}
      footer={
        <div className="flex gap-3">
          {id && (
            <Button
              variant="outline" className="w-32"
              onClick={() => {
                const r = app.setWalletArchived(id, true);
                if (!r.ok) return setError(r.error);
                app.toast(tr("ওয়ালেট আর্কাইভ হয়েছে"));
                app.closeSheet();
              }}
            >{tr("আর্কাইভ")}</Button>
          )}
          <Button full icon="check" onClick={submit}>{tr("সংরক্ষণ করুন")}</Button>
        </div>
      }
    >
      {/* the wallet as it will look, on a note of its own colour — changes as you type */}
      <NoteCard color={color} icon={WALLET_TYPES.find((x) => x.value === type)?.icon ?? "wallet"} className="mb-5 flex min-h-[108px] flex-col justify-end px-4 pb-3.5 pt-8">
        <p className="max-w-[62%] truncate text-[13px] font-semibold opacity-80">{tn(WALLET_TYPES.find((x) => x.value === type)?.label)}</p>
        <p className="max-w-[62%] truncate text-[17px] font-semibold leading-tight">{name.trim() || tr("নতুন ওয়ালেট")}</p>
        <p className="num text-[22px] font-semibold leading-tight">{formatMoney((opening.trim() ? parseTaka(opening) : 0) ?? 0)}</p>
      </NoteCard>
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}
        <Field label={tr("ধরন")}>
          <ChipRow value={type} onChange={(v) => { setType(v); if (!id && !name) setColor(WALLET_TYPES.find((t) => t.value === v)!.color); }} options={WALLET_TYPES.map((t) => ({ value: t.value, label: tn(t.label), icon: t.icon }))} />
        </Field>
        <Field label={tr("নাম")}><TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={tr("যেমন: বিকাশ (ব্যক্তিগত)")} /></Field>
        <AmountField label={tr("প্রারম্ভিক ব্যালেন্স")} hint={tr("ব্যবহার শুরুর সময় এই ওয়ালেটে যত টাকা ছিল")} value={opening} onChange={setOpening} tone="gold" steps={[]} />
        <Field label={tr("রং")}><ColorPicker value={color} onChange={setColor} /></Field>
      </div>
    </Sheet>
  );
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      {PALETTE.map((c) => (
        <button key={c} type="button" aria-label={tr("রং {0}", c)} aria-pressed={value === c} onClick={() => onChange(c)}
          className={cx("grid h-11 w-11 place-items-center rounded-full border-2 transition active:scale-90", value === c ? "border-ink" : "border-transparent")} style={{ background: c }}>
          {value === c && <Icon name="check" size={18} className="text-white" strokeWidth={2.6} />}
        </button>
      ))}
    </div>
  );
}

/* ============ category ============ */
function CategorySheet({ id, kind: k }: { id?: string; kind?: Kind }) {
  const app = useApp();
  const c = id ? app.ledger.categories.find((x) => x.id === id) : undefined;
  const [kind, setKind] = useState<Kind>(c?.kind ?? k ?? "expense");
  const [name, setName] = useState(c?.name ?? "");
  const [icon, setIcon] = useState(c?.icon ?? "tag");
  // until an icon is picked by hand, a new category wears the one its name suggests
  const [picked, setPicked] = useState(Boolean(id));
  const suggested = picked ? null : suggestIcon(name);
  const shown = suggested ?? icon;
  const [color, setColor] = useState(c?.color ?? PALETTE[0]);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const r = app.saveCategory({ id, name, kind, color, icon: shown });
    if (!r.ok) return setError(r.error);
    app.toast(id ? tr("ক্যাটাগরি হালনাগাদ হয়েছে") : tr("ক্যাটাগরি যোগ হয়েছে"), { tone: "success" });
    app.closeSheet();
  };
  return (
    <Sheet title={id ? tr("ক্যাটাগরি সম্পাদনা") : tr("নতুন ক্যাটাগরি")} onClose={app.closeSheet} footer={<Button full icon="check" onClick={submit}>{tr("সংরক্ষণ করুন")}</Button>}>
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}
        <div className="flex items-center gap-3 rounded-[14px] border border-line bg-surface p-3">
          <CategoryBadge color={color} icon={shown} size={56} />
          <p className="text-[18px] font-semibold">{name || tr("ক্যাটাগরির নাম")}</p>
        </div>
        {!id && <Segmented value={kind} onChange={setKind} options={[{ value: "expense", label: tr("খরচ") }, { value: "income", label: tr("আয়") }]} />}
        <Field label={tr("নাম")}><TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></Field>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-muted">{tr("আইকন")}{" "}{!picked && suggested && <span className="font-normal">{tr("· নাম দেখে বেছে দেওয়া হয়েছে")}</span>}</p>
          <div className="max-h-[17.5rem] space-y-3 overflow-y-auto overscroll-contain rounded-[14px] border border-line bg-surface p-3">
            {ICON_GROUPS.map((g) => (
              <div key={tn(g.title)} role="group" aria-label={tn(g.title)}>
                <p className="mb-1.5 text-[12px] font-semibold text-muted">{tn(g.title)}</p>
                <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
                  {g.icons.map((i) => (
                    <button key={i} type="button" aria-label={i} aria-pressed={shown === i} onClick={() => { setIcon(i); setPicked(true); }}
                      className={cx("grid h-11 place-items-center rounded-full border transition active:scale-90", shown === i ? "border-primary bg-primarysoft text-primary" : "border-transparent text-muted hover:bg-surface2 hover:text-ink")}>
                      <Icon name={i} size={21} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <Field label={tr("রং")}><ColorPicker value={color} onChange={setColor} /></Field>
      </div>
    </Sheet>
  );
}

/* ============ shopping todo ============ */
function TodoSheet({ id }: { id?: string }) {
  const app = useApp();
  const t = id ? app.ledger.todos.find((x) => x.id === id) : undefined;
  const cats = app.ledger.categories.filter((c) => c.kind === "expense" && (!c.archived || c.id === t?.categoryId));
  const [title, setTitle] = useState(t?.title ?? "");
  const [qty, setQty] = useState(milliToInput(t?.qtyMilli));
  const [unit, setUnit] = useState(t?.unit ?? "");
  const [estimate, setEstimate] = useState(poishaToInput(t?.estimate));
  const [categoryId, setCategoryId] = useState(t?.categoryId ?? cats[0]?.id ?? "");
  const [priority, setPriority] = useState<Priority>(t?.priority ?? "normal");
  const [dueDate, setDueDate] = useState(t?.dueDate ?? "");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const q = qty.trim() ? parseQuantity(qty) : null;
    if (qty.trim() && q === null) return setError(tr("পরিমাণ সঠিক নয়"));
    const e = estimate.trim() ? parseTaka(estimate) : null;
    if (estimate.trim() && e === null) return setError(tr("আনুমানিক দাম সঠিক নয়"));
    const r = app.saveTodo({ id, title, qtyMilli: q, unit, estimate: e, categoryId, priority, dueDate: dueDate || null });
    if (!r.ok) return setError(r.error);
    app.toast(id ? tr("আইটেম হালনাগাদ হয়েছে") : tr("তালিকায় যোগ হয়েছে"), { tone: "success" });
    app.closeSheet();
  };
  return (
    <Sheet title={id ? tr("আইটেম সম্পাদনা") : tr("কেনার তালিকায় যোগ")} onClose={app.closeSheet} footer={<Button full icon="check" onClick={submit}>{tr("সংরক্ষণ করুন")}</Button>}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}
        <Field label={tr("কী কিনতে হবে")}><TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={tr("যেমন: মসুর ডাল")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tb("পরিমাণ", "Quantity")}><TextInput inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={tr("২")} className="num" /></Field>
          <Field label={tr("একক")}><Select value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">—</option>{UNITS.map((u) => <option key={u} value={u}>{tn(u)}</option>)}</Select></Field>
        </div>
        <Field label={tr("আনুমানিক মোট দাম")}><MoneyInput value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder={tr("০")} /></Field>
        <Field label={tr("অগ্রাধিকার")}>
          <Segmented value={priority} onChange={setPriority} options={[{ value: "low", label: tr("কম") }, { value: "normal", label: tr("সাধারণ") }, { value: "high", label: tr("জরুরি") }]} />
        </Field>
        <Field label={tr("ক্যাটাগরি")}>
          <ChipRow value={categoryId} onChange={setCategoryId} options={cats.map((c) => ({ value: c.id, label: tn(c.name), icon: c.icon, color: c.color }))} />
        </Field>
        <Field label={tr("কবের মধ্যে (ঐচ্ছিক)")}><TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="num" /></Field>
        <button type="submit" className="sr-only">{tr("সংরক্ষণ")}</button>
      </form>
    </Sheet>
  );
}

/* ============ budget ============ */
function BudgetSheet({ monthKey, categoryId }: { monthKey: string; categoryId?: string }) {
  const app = useApp();
  const cat = categoryId ? app.ledger.categories.find((c) => c.id === categoryId) : undefined;
  const existing = categoryId
    ? app.ledger.categoryBudgets.find((b) => b.monthKey === monthKey && b.categoryId === categoryId)?.limit
    : app.ledger.budgets.find((b) => b.monthKey === monthKey)?.limit;
  const [text, setText] = useState(poishaToInput(existing || null));
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const v = parseTaka(text);
    if (!v || v <= 0) return setError(tr("সীমা শূন্যের বেশি হতে হবে"));
    if (categoryId) app.setCategoryBudget(monthKey, categoryId, v);
    else app.setBudget(monthKey, v);
    app.toast(tr("বাজেট সংরক্ষিত"), { tone: "success" });
    app.closeSheet();
  };
  const remove = () => {
    if (categoryId) app.setCategoryBudget(monthKey, categoryId, 0);
    else app.setBudget(monthKey, 0);
    app.toast(tr("বাজেট সরানো হয়েছে"));
    app.closeSheet();
  };
  return (
    <Sheet title={cat ? tr("{0}-এর বাজেট", cat.name) : tr("মাসিক বাজেট")} subtitle={monthLabel(monthKey)} onClose={app.closeSheet}
      footer={<div className="flex gap-3">{existing ? <Button variant="outline" onClick={remove} className="w-28 !text-rose">{tr("সরান")}</Button> : null}<Button full icon="check" onClick={submit}>{tr("সংরক্ষণ করুন")}</Button></div>}>
      <div className="space-y-4">
        <AmountField label={tr("সীমা")} error={error} hint={tr("৮০% ও ১০০%-এ সতর্ক করা হবে; খরচ আটকানো হবে না। বাকিসহ মোট খরচ ধরা হয়।")} value={text} onChange={setText} tone="gold" autoFocus steps={cat ? [500, 1000, 5000] : [1000, 5000, 10000]} />
      </div>
    </Sheet>
  );
}

/* ============ item insight ============ */
function InsightSheet({ categoryId }: { categoryId: string }) {
  const { derived, month, closeSheet } = useApp();
  const cat = derived.catById.get(categoryId);
  const rows = itemInsights(derived, categoryId, month);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <Sheet title={tn(cat?.name) || tr("ক্যাটাগরি")} subtitle={tr("{0} · আইটেম অনুযায়ী", monthLabel(month))} onClose={closeSheet}>
      {rows.length === 0 ? <p className="py-10 text-center text-muted">{tr("এই মাসে কোনো লেনদেন নেই।")}</p> : (
        <ul className="divide-y divide-line rounded-[14px] border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.title} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="truncate text-[16px] font-semibold">{r.title}</p>
                <Money value={r.amount} className="text-[16px] font-semibold" />
              </div>
              <div className="mt-0.5 flex justify-between text-[13px] text-muted">
                <span>{formatNumber(r.count)}{" "}{tr("বার · গড়")}{" "}{formatMoney(r.average)}</span>
                <span className="num">{formatNumber(Math.round((r.amount * 100) / total))}%</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/* ============ confirm dialog ============ */
export function ConfirmDialog() {
  const { confirmState, closeConfirm } = useApp();
  const [typed, setTyped] = useState("");
  const close = () => { setTyped(""); closeConfirm(); };
  useBackClose(Boolean(confirmState), close);
  useEffect(() => {
    if (!confirmState) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmState]);
  if (!confirmState) return null;
  const c = confirmState;
  const locked = c.typeToConfirm ? typed.trim() !== c.typeToConfirm : false;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-5">
      <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={close} />
      <div role="alertdialog" aria-modal="true" aria-label={c.title} className="anim-pop paper relative w-full max-w-sm rounded-[22px] p-6 shadow-[0_24px_60px_-16px_rgba(24,12,5,.6)]">
        <span className={cx("mb-3 grid h-12 w-12 place-items-center rounded-[16px]", c.danger ? "bg-rosesoft text-rose" : "bg-primarysoft text-primary")}>
          <Icon name={c.danger ? "alert" : "info"} />
        </span>
        <h2 className="text-[20px] font-semibold leading-snug">{c.title}</h2>
        {c.body && <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{c.body}</p>}
        {c.typeToConfirm && (
          <div className="mt-4">
            <Field label={tr("নিশ্চিত করতে “{0}” লিখুন", c.typeToConfirm)}><TextInput value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></Field>
          </div>
        )}
        <div className="mt-6 flex gap-3">
          <Button variant="outline" full onClick={close}>{tr("থাক")}</Button>
          <Button variant={c.danger ? "danger" : "primary"} full disabled={locked} onClick={() => { const f = c.onConfirm; close(); f(); }}>{c.confirmLabel ?? tr("নিশ্চিত")}</Button>
        </div>
      </div>
    </div>
  );
}

/* ============ toasts ============ */
export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(5.6rem+var(--bottom))] z-[70] flex flex-col items-center gap-2 px-4 lg:bottom-8" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role={t.tone === "error" ? "alert" : "status"} className={cx("anim-toast pointer-events-auto flex max-w-md items-center gap-3 rounded-[16px] py-2 pl-4 pr-1.5 text-[14.5px] font-medium shadow-[0_14px_30px_-10px_rgba(24,12,5,.6)]",
          t.tone === "error" ? "bg-rose text-paper" : "bg-ink text-paper")}>
          {t.tone === "success" && <Icon name="check" size={18} />}
          <span className="flex-1 py-1">{t.message}</span>
          {t.action && (
            <button type="button" className="h-10 rounded-[14px] px-3 font-semibold text-gold hover:bg-white/10" style={{ color: "var(--gold)" }}
              onClick={() => { t.action!.run(); dismissToast(t.id); }}>{t.action.label}</button>
          )}
          <button type="button" aria-label={tr("বন্ধ")} className="grid h-10 w-10 place-items-center rounded-[14px] opacity-70 hover:bg-white/10" onClick={() => dismissToast(t.id)}><Icon name="close" size={16} /></button>
        </div>
      ))}
    </div>
  );
}

