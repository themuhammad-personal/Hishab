import { useEffect, useMemo, useState } from "react";
import { useBackClose } from "@/lib/backstack";
import { itemInsights, monthSummary, remainingOf } from "@/lib/accounting";
import { dueIcs, downloadText } from "@/lib/csv";
import { PALETTE, UNITS, WALLET_TYPES } from "@/lib/defaults";
import { formatDate, monthLabel, todayISO } from "@/lib/dates";
import { displayCatName, displayUnit, displayWalletName, displayWalletType } from "@/lib/i18n";
import { formatMoney, formatNumber, parseQuantity, parseTaka, poishaToInput, milliToInput } from "@/lib/money";
import { useApp } from "@/lib/store";
import type { Kind, Priority, WalletType } from "@/lib/types";
import { EntrySheet } from "./EntrySheet";
import { ICON_GROUPS, suggestIcon } from "@/lib/iconmap";
import { Icon } from "./Icon";
import { Button, CategoryBadge, ChipRow, Field, MoneyInput, Money, Segmented, Select, Sheet, TextInput, cx } from "./ui";

const LAST_WALLET = "hishab:last-wallet";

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
  const { ledger, derived, closeSheet, lang, t } = app;
  const tx = derived.txById.get(txId);
  const wallets = ledger.wallets.filter((w) => !w.archived);
  const remaining = tx ? remainingOf(derived, tx) : 0;
  const [amountText, setAmountText] = useState(poishaToInput(remaining));
  const [walletId, setWalletId] = useState(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem(LAST_WALLET) : null;
    return wallets.find((w) => w.id === saved)?.id ?? wallets[0]?.id ?? "";
  });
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
    localStorage.setItem(LAST_WALLET, walletId);
    app.toast(income ? t("প্রাপ্তি যোগ হয়েছে", "Receipt recorded") : t("পরিশোধ যোগ হয়েছে", "Payment recorded"), { tone: "success" });
    closeSheet();
  };

  return (
    <Sheet
      title={income ? t("টাকা পেলাম", "Receive Due") : t("বাকি পরিশোধ", "Pay Due")}
      subtitle={`${tx.party || tx.title} · ${t("মূল", "Total")} ${formatMoney(tx.amount)}`}
      onClose={closeSheet}
      footer={<Button full icon="check" disabled={!valid || !walletId} onClick={submit}>{income ? t("প্রাপ্তি নিশ্চিত করুন", "Confirm receipt") : t("পরিশোধ নিশ্চিত করুন", "Confirm payment")}</Button>}
    >
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}
        <div className="rounded-[20px] border border-line bg-surface p-4 shadow-card">
          <Field label={income ? t("কত পেলেন", "Amount received") : t("কত পরিশোধ করছেন", "Amount paying")} error={amount > remaining ? t(`বাকি আছে মাত্র ${formatMoney(remaining)}`, `Only ${formatMoney(remaining)} remaining`) : null}>
            <MoneyInput value={amountText} onChange={(e) => setAmountText(e.target.value)} className="!h-14 text-[26px]" invalid={amount > remaining} />
          </Field>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button type="button" variant="soft" size="sm" onClick={() => setAmountText(poishaToInput(remaining))}>{t("পুরোটা", "Full")} ({formatMoney(remaining)})</Button>
            {remaining >= 200 && <Button type="button" variant="soft" size="sm" onClick={() => setAmountText(poishaToInput(Math.floor(remaining / 2)))}>{t("অর্ধেক", "Half")}</Button>}
            {remaining >= 400 && <Button type="button" variant="soft" size="sm" onClick={() => setAmountText(poishaToInput(Math.floor(remaining / 4)))}>25%</Button>}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-semibold text-muted">{income ? t("কোন ওয়ালেটে জমা", "Deposit to wallet") : t("কোন ওয়ালেট থেকে", "Pay from wallet")}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {wallets.map((w) => {
              const selected = walletId === w.id;
              const wt = WALLET_TYPES.find((x) => x.value === w.type);
              return (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setWalletId(w.id)}
                  className={cx(
                    "press flex items-center gap-2 rounded-[14px] border p-2.5 text-left transition",
                    selected ? "border-primary bg-primarysoft text-primary" : "border-line bg-surface text-ink hover:bg-surface2",
                  )}
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white" style={{ background: w.color }}>
                    <Icon name={wt?.icon ?? "wallet"} size={15} />
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-[13px] font-semibold">{displayWalletName(w.name, lang)}</span>
                    <span className="num block truncate text-[11.5px] opacity-80">{formatMoney(derived.balances.get(w.id) ?? 0)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t("তারিখ", "Date")}><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} className="num" /></Field>
          <Field label={t("নোট (ঐচ্ছিক)", "Note (optional)")}><TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("যেমন: কিস্তি ১", "e.g. Instalment 1")} maxLength={120} /></Field>
        </div>

        <div className="overflow-hidden rounded-[16px] border border-line bg-surface shadow-card">
          <p className="border-b border-line bg-surface2 px-4 py-2 text-[12.5px] font-semibold tracking-wide text-muted">{t("হিসাবের আগে → পরে", "Before → After")}</p>
          {[
            [t("বাকি", "Remaining"), remaining, Math.max(remaining - amount, 0)],
            [t("ওয়ালেট", "Wallet"), bal, afterBal],
          ].map(([label, a, b]) => (
            <div key={String(label)} className="flex items-center justify-between px-4 py-3 text-[15px]">
              <span className="text-muted">{label}</span>
              <span className="num flex items-center gap-2 font-semibold">
                {formatMoney(a as number)} <Icon name="chevron-right" size={14} className="text-muted" />
                <span className={cx((label === "ওয়ালেট" || label === "Wallet") && afterBal < 0 && "text-rose")}>{formatMoney(valid || amount === 0 ? (b as number) : (a as number))}</span>
              </span>
            </div>
          ))}
        </div>
        {!income && valid && afterBal < 0 && (
          <p className="rounded-[14px] bg-goldsoft px-4 py-3 text-[13.5px] font-medium text-goldink">
            {t("এই ওয়ালেটে এত টাকা নেই; ব্যালেন্স ঋণাত্মক হয়ে যাবে।", "This wallet balance will go negative.")}
          </p>
        )}
      </div>
    </Sheet>
  );
}

/* ============ payment history ============ */
function HistorySheet({ txId }: { txId: string }) {
  const app = useApp();
  const { derived, ledger, closeSheet, lang, t } = app;
  const tx = derived.txById.get(txId);
  if (!tx) return null;
  const pays = [...(derived.paymentsByTx.get(txId) ?? [])].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const wname = (id: string) => {
    const w = ledger.wallets.find((x) => x.id === id);
    return w ? displayWalletName(w.name, lang) : "—";
  };
  const remaining = remainingOf(derived, tx);
  const income = tx.kind === "income";
  return (
    <Sheet title={t("পরিশোধের ইতিহাস", "Payment History")} subtitle={`${tx.party || tx.title} · ${formatDate(tx.date)}`} onClose={closeSheet}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[[t("মূল", "Total"), tx.amount, ""], [income ? t("পেয়েছেন", "Received") : t("দিয়েছেন", "Paid"), tx.amount - remaining, "text-primary"], [t("বাকি", "Due"), remaining, remaining ? "text-rose" : ""]].map(([l, v, c]) => (
            <div key={String(l)} className="rounded-[16px] bg-surface2 px-2 py-3">
              <p className="text-[12px] text-muted">{l}</p>
              <p className={cx("num text-[17px] font-semibold", c as string)}>{formatMoney(v as number)}</p>
            </div>
          ))}
        </div>
        {pays.length === 0 ? (
          <p className="py-8 text-center text-[14.5px] text-muted">{t("এখনো কোনো পরিশোধ হয়নি।", "No payments yet.")}</p>
        ) : (
          <ul className="divide-y divide-line rounded-[16px] border border-line bg-surface">
            {pays.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-primarysoft text-primary"><Icon name="check" size={18} /></span>
                <div className="min-w-0 flex-1">
                  <p className="num text-[16px] font-semibold">{formatMoney(p.amount)}</p>
                  <p className="truncate text-[13px] text-muted">{formatDate(p.date)} · {wname(p.walletId)}{p.note ? ` · ${p.note}` : ""}</p>
                </div>
                <button
                  type="button"
                  aria-label={t("এই পরিশোধ বাতিল", "Cancel payment")}
                  className="grid h-11 w-11 place-items-center rounded-full text-rose hover:bg-rosesoft"
                  onClick={() => app.askConfirm({
                    title: t("পরিশোধটি বাতিল করবেন?", "Cancel this payment?"),
                    body: t(`${formatMoney(p.amount)} আবার বাকিতে ফিরে যাবে।`, `${formatMoney(p.amount)} will be restored to due balance.`),
                    confirmLabel: t("বাতিল করুন", "Cancel"), danger: true,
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
            onClick={() => downloadText(`hishab-due-${tx.dueDate}.ics`, "text/calendar", dueIcs(`${income ? t("পাওনা আদায়", "Collect receivable") : t("বাকি পরিশোধ", "Pay due")}: ${tx.party || tx.title}`, tx.dueDate!, `${t("বাকি", "Remaining")} ${formatMoney(remaining)}`))}
          >
            {t("ক্যালেন্ডারে রিমাইন্ডার যোগ করুন", "Add Calendar Reminder (.ics)")}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

/* ============ transfer ============ */
function TransferSheet({ from }: { from?: string }) {
  const app = useApp();
  const { ledger, derived, closeSheet, lang, t } = app;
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

  const swap = () => { setFromId(toId); setToId(fromId); };

  const submit = () => {
    if (!amount) return setError(t("পরিমাণ লিখুন", "Enter an amount"));
    const r = app.addTransfer({ fromWalletId: fromId, toWalletId: toId, amount, date, note });
    if (!r.ok) return setError(r.error);
    app.toast(t("স্থানান্তর সম্পন্ন", "Transfer recorded"), { tone: "success" });
    closeSheet();
  };

  return (
    <Sheet title={t("ওয়ালেট স্থানান্তর", "Wallet Transfer")} subtitle={t("আয় বা খরচ নয় — মোট ব্যালেন্স অপরিবর্তিত থাকে", "Neutral move — total balance stays unchanged")} onClose={closeSheet}
      footer={<Button full icon="swap" onClick={submit} disabled={!amount || !toId || fromId === toId}>{t("স্থানান্তর করুন", "Transfer")}</Button>}>
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}

        <div className="rounded-[18px] border border-line bg-surface p-4 shadow-card">
          <Field label={t("কোথা থেকে", "From wallet")}>
            <Select value={fromId} onChange={(e) => setFromId(e.target.value)}>
              {wallets.map((w) => <option key={w.id} value={w.id}>{displayWalletName(w.name, lang)} · {formatMoney(derived.balances.get(w.id) ?? 0)}</option>)}
            </Select>
          </Field>
          <div className="my-2 flex justify-center">
            <button type="button" onClick={swap} aria-label={t("উৎস ও গন্তব্য অদলবদল করুন", "Swap wallets")} className="press grid h-10 w-10 place-items-center rounded-full border border-line bg-paper text-primary hover:bg-primarysoft">
              <Icon name="swap" size={18} />
            </button>
          </div>
          <Field label={t("কোথায়", "To wallet")} error={fromId === toId ? t("দুটি আলাদা ওয়ালেট বেছে নিন", "Choose two different wallets") : null}>
            <Select value={toId} onChange={(e) => setToId(e.target.value)}>
              <option value="">{t("— বেছে নিন —", "— Choose —")}</option>
              {wallets.map((w) => <option key={w.id} value={w.id}>{displayWalletName(w.name, lang)} · {formatMoney(derived.balances.get(w.id) ?? 0)}</option>)}
            </Select>
          </Field>
        </div>

        <Field label={t("পরিমাণ", "Amount")}>
          <MoneyInput value={amountText} onChange={(e) => setAmountText(e.target.value)} className="!h-14 text-[26px]" placeholder={t("০", "0")} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("তারিখ", "Date")}><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} className="num" /></Field>
          <Field label={t("নোট (ঐচ্ছিক)", "Note (optional)")}><TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("যেমন: ক্যাশ আউট", "e.g. Cash out")} maxLength={120} /></Field>
        </div>

        {amount > 0 && toId && fromId !== toId && (
          <div className="rounded-[16px] border border-line bg-surface p-4 text-[14.5px] shadow-card">
            <p className="num flex justify-between"><span className="text-muted">{displayWalletName(wallets.find((w) => w.id === fromId)?.name ?? "", lang)}</span><span className={cx("font-semibold", fromBal - amount < 0 && "text-rose")}>{formatMoney(fromBal)} → {formatMoney(fromBal - amount)}</span></p>
            <p className="num mt-1.5 flex justify-between"><span className="text-muted">{displayWalletName(wallets.find((w) => w.id === toId)?.name ?? "", lang)}</span><span className="font-semibold text-primary">{formatMoney(toBal)} → {formatMoney(toBal + amount)}</span></p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/* ============ wallet ============ */
function WalletSheet({ id }: { id?: string }) {
  const app = useApp();
  const { lang, t } = app;
  const w = id ? app.ledger.wallets.find((x) => x.id === id) : undefined;
  const [name, setName] = useState(w?.name ?? "");
  const [type, setType] = useState<WalletType>(w?.type ?? "cash");
  const [opening, setOpening] = useState(w ? poishaToInput(w.openingPoisha) : "");
  const [color, setColor] = useState(w?.color ?? PALETTE[0]);
  const [error, setError] = useState<string | null>(null);
  const typeInfo = WALLET_TYPES.find((x) => x.value === type);
  const previewOpening = opening.trim() ? parseTaka(opening) ?? 0 : 0;

  const submit = () => {
    const o = opening.trim() ? parseTaka(opening) : 0;
    if (o === null) return setError(t("প্রারম্ভিক ব্যালেন্স সঠিক নয়", "Invalid opening balance"));
    const r = app.saveWallet({ id, name, type, openingPoisha: o, color });
    if (!r.ok) return setError(r.error);
    app.toast(id ? t("ওয়ালেট হালনাগাদ হয়েছে", "Wallet updated") : t("ওয়ালেট যোগ হয়েছে", "Wallet added"), { tone: "success" });
    app.closeSheet();
  };
  return (
    <Sheet
      title={id ? t("ওয়ালেট সম্পাদনা", "Edit Wallet") : t("নতুন ওয়ালেট", "New Wallet")}
      onClose={app.closeSheet}
      footer={
        <div className="flex gap-3">
          {id && (
            <Button
              variant="outline" className="w-32"
              onClick={() => {
                const r = app.setWalletArchived(id, true);
                if (!r.ok) return setError(r.error);
                app.toast(t("ওয়ালেট আর্কাইভ হয়েছে", "Wallet archived"));
                app.closeSheet();
              }}
            >{t("আর্কাইভ", "Archive")}</Button>
          )}
          <Button full icon="check" onClick={submit}>{t("সংরক্ষণ করুন", "Save")}</Button>
        </div>
      }
    >
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}

        <div className="note note-sm rounded-[20px] p-4" style={{ ["--tint" as string]: color }}>
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-white/15 ring-1 ring-white/25">
              <Icon name={typeInfo?.icon ?? "wallet"} size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] font-semibold">{name || t("ওয়ালেটের নাম", "Wallet name")}</p>
              <p className="text-[12px] opacity-80">{typeInfo ? displayWalletType(typeInfo.value, typeInfo.label, lang) : ""}</p>
            </div>
            <p className="num text-[22px] font-bold">{formatMoney(previewOpening)}</p>
          </div>
        </div>

        <Field label={t("ধরন", "Type")}>
          <ChipRow value={type} onChange={(v) => { setType(v); if (!id) setColor(WALLET_TYPES.find((x) => x.value === v)!.color); }} options={WALLET_TYPES.map((x) => ({ value: x.value, label: displayWalletType(x.value, x.label, lang), icon: x.icon, color: x.color }))} />
        </Field>
        <Field label={t("নাম", "Name")}><TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={t("যেমন: বিকাশ (ব্যক্তিগত)", "e.g. bKash Personal")} /></Field>
        <Field label={t("প্রারম্ভিক ব্যালেন্স", "Opening balance")} hint={t("ব্যবহার শুরুর সময় এই ওয়ালেটে যত টাকা ছিল", "Starting cash held in this wallet")}>
          <MoneyInput value={opening} onChange={(e) => setOpening(e.target.value)} placeholder={t("০", "0")} />
        </Field>
        <Field label={t("রং", "Color")}><ColorPicker value={color} onChange={setColor} /></Field>
      </div>
    </Sheet>
  );
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      {PALETTE.map((c) => (
        <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={value === c} onClick={() => onChange(c)}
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
  const { t } = app;
  const c = id ? app.ledger.categories.find((x) => x.id === id) : undefined;
  const [kind, setKind] = useState<Kind>(c?.kind ?? k ?? "expense");
  const [name, setName] = useState(c?.name ?? "");
  const [icon, setIcon] = useState(c?.icon ?? "tag");
  const [iconFilter, setIconFilter] = useState("");
  const [picked, setPicked] = useState(Boolean(id));
  const suggested = picked ? null : suggestIcon(name);
  const shown = suggested ?? icon;
  const [color, setColor] = useState(c?.color ?? PALETTE[0]);
  const [error, setError] = useState<string | null>(null);

  const groups = useMemo(() => {
    const q = iconFilter.trim().toLowerCase();
    if (!q) return ICON_GROUPS;
    const hit = suggestIcon(q);
    return ICON_GROUPS
      .map((g) => ({
        ...g,
        icons: g.title.toLowerCase().includes(q)
          ? g.icons
          : g.icons.filter((i) => i.includes(q) || (hit && i === hit)),
      }))
      .filter((g) => g.icons.length > 0);
  }, [iconFilter]);

  const submit = () => {
    const r = app.saveCategory({ id, name, kind, color, icon: shown });
    if (!r.ok) return setError(r.error);
    app.toast(id ? t("ক্যাটাগরি হালনাগাদ হয়েছে", "Category updated") : t("ক্যাটাগরি যোগ হয়েছে", "Category added"), { tone: "success" });
    app.closeSheet();
  };
  return (
    <Sheet title={id ? t("ক্যাটাগরি সম্পাদনা", "Edit Category") : t("নতুন ক্যাটাগরি", "New Category")} onClose={app.closeSheet} footer={<Button full icon="check" onClick={submit}>{t("সংরক্ষণ করুন", "Save")}</Button>}>
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}
        <div className="flex items-center gap-3.5 rounded-[18px] border border-line bg-surface p-3.5 shadow-card">
          <CategoryBadge color={color} icon={shown} size={56} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[18px] font-semibold">{name || t("ক্যাটাগরির নাম", "Category name")}</p>
            <p className="text-[12.5px] text-muted">{kind === "income" ? t("আয়ের খাত", "Income category") : t("খরচের খাত", "Expense category")}</p>
          </div>
        </div>
        {!id && <Segmented value={kind} onChange={setKind} options={[{ value: "expense", label: t("খরচ", "Expense") }, { value: "income", label: t("আয়", "Income") }]} />}
        <Field label={t("নাম", "Name")}><TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={t("যেমন: মাছ, রিকশা, পড়াশোনা", "e.g. Fish, Commute, Books")} maxLength={40} /></Field>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-muted">{t("আইকন", "Icon")} {!picked && suggested && <span className="font-normal text-primary">· {t("নাম দেখে বেছে দেওয়া হয়েছে", "auto-suggested")}</span>}</p>
          <TextInput
            value={iconFilter}
            onChange={(e) => setIconFilter(e.target.value)}
            placeholder={t("আইকন খুঁজুন (যেমন: মাছ, গাড়ি, ঘর)", "Search icons (e.g. fish, bus, home)…")}
            className="mb-2 !h-10 text-[14px]"
            aria-label={t("আইকন খুঁজুন", "Search icons")}
          />
          <div className="max-h-[16.5rem] space-y-3 overflow-y-auto overscroll-contain rounded-[16px] border border-line bg-surface p-3">
            {groups.length === 0 ? (
              <p className="py-4 text-center text-[13.5px] text-muted">{t("এই নামে আইকন পাওয়া যায়নি", "No icons matched")}</p>
            ) : groups.map((g) => (
              <div key={g.title} role="group" aria-label={g.title}>
                <p className="mb-1.5 text-[12px] font-semibold text-muted">{g.title}</p>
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
        <Field label={t("রং", "Color")}><ColorPicker value={color} onChange={setColor} /></Field>
      </div>
    </Sheet>
  );
}

/* ============ shopping todo ============ */
function TodoSheet({ id }: { id?: string }) {
  const app = useApp();
  const { lang, t } = app;
  const item = id ? app.ledger.todos.find((x) => x.id === id) : undefined;
  const cats = app.ledger.categories.filter((c) => c.kind === "expense" && (!c.archived || c.id === item?.categoryId));
  const [title, setTitle] = useState(item?.title ?? "");
  const [qty, setQty] = useState(milliToInput(item?.qtyMilli));
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [estimate, setEstimate] = useState(poishaToInput(item?.estimate));
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? cats[0]?.id ?? "");
  const [priority, setPriority] = useState<Priority>(item?.priority ?? "normal");
  const [dueDate, setDueDate] = useState(item?.dueDate ?? "");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const q = qty.trim() ? parseQuantity(qty) : null;
    if (qty.trim() && q === null) return setError(t("পরিমাণ সঠিক নয়", "Invalid quantity"));
    const e = estimate.trim() ? parseTaka(estimate) : null;
    if (estimate.trim() && e === null) return setError(t("আনুমানিক দাম সঠিক নয়", "Invalid estimate"));
    const r = app.saveTodo({ id, title, qtyMilli: q, unit, estimate: e, categoryId, priority, dueDate: dueDate || null });
    if (!r.ok) return setError(r.error);
    app.toast(id ? t("আইটেম হালনাগাদ হয়েছে", "Item updated") : t("তালিকায় যোগ হয়েছে", "Added to bazar list"), { tone: "success" });
    app.closeSheet();
  };
  return (
    <Sheet title={id ? t("আইটেম সম্পাদনা", "Edit Item") : t("কেনার তালিকায় যোগ", "Add to Bazar List")} onClose={app.closeSheet} footer={<Button full icon="check" onClick={submit}>{t("সংরক্ষণ করুন", "Save")}</Button>}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {error && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{error}</p>}
        <Field label={t("কী কিনতে হবে", "Item name")}><TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={t("যেমন: মসুর ডাল, সয়াবিন তেল", "e.g. Red lentils, Cooking oil")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("পরিমাণ", "Quantity")}><TextInput inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={t("২", "2")} className="num" /></Field>
          <Field label={t("একক", "Unit")}><Select value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">—</option>{UNITS.map((u) => <option key={u} value={u}>{displayUnit(u, lang)}</option>)}</Select></Field>
        </div>
        <Field label={t("আনুমানিক মোট দাম", "Estimated price")}><MoneyInput value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder={t("০", "0")} /></Field>
        <Field label={t("অগ্রাধিকার", "Priority")}>
          <Segmented value={priority} onChange={setPriority} options={[{ value: "low", label: t("কম", "Low") }, { value: "normal", label: t("সাধারণ", "Normal") }, { value: "high", label: t("জরুরি", "Urgent") }]} />
        </Field>
        <Field label={t("ক্যাটাগরি", "Category")}>
          <ChipRow value={categoryId} onChange={setCategoryId} options={cats.map((c) => ({ value: c.id, label: displayCatName(c.name, lang), icon: c.icon, color: c.color }))} />
        </Field>
        <Field label={t("কবের মধ্যে (ঐচ্ছিক)", "Target date (optional)")}><TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="num" /></Field>
        <button type="submit" className="sr-only">{t("সংরক্ষণ", "Save")}</button>
      </form>
    </Sheet>
  );
}

/* ============ budget ============ */
function BudgetSheet({ monthKey, categoryId }: { monthKey: string; categoryId?: string }) {
  const app = useApp();
  const { lang, t } = app;
  const cat = categoryId ? app.ledger.categories.find((c) => c.id === categoryId) : undefined;
  const existing = categoryId
    ? app.ledger.categoryBudgets.find((b) => b.monthKey === monthKey && b.categoryId === categoryId)?.limit
    : app.ledger.budgets.find((b) => b.monthKey === monthKey)?.limit;
  const spentNow = categoryId
    ? app.derived.active.filter((x) => x.kind === "expense" && x.categoryId === categoryId && x.date.startsWith(monthKey)).reduce((s, x) => s + x.amount, 0)
    : monthSummary(app.derived, monthKey).expenseTotal;
  const [text, setText] = useState(poishaToInput(existing || null));
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const v = parseTaka(text);
    if (!v || v <= 0) return setError(t("সীমা শূন্যের বেশি হতে হবে", "Limit must be above zero"));
    if (categoryId) app.setCategoryBudget(monthKey, categoryId, v);
    else app.setBudget(monthKey, v);
    app.toast(t("বাজেট সংরক্ষিত", "Budget saved"), { tone: "success" });
    app.closeSheet();
  };
  const remove = () => {
    if (categoryId) app.setCategoryBudget(monthKey, categoryId, 0);
    else app.setBudget(monthKey, 0);
    app.toast(t("বাজেট সরানো হয়েছে", "Budget removed"));
    app.closeSheet();
  };
  return (
    <Sheet title={cat ? t(`${displayCatName(cat.name, lang)}-এর বাজেট`, `${displayCatName(cat.name, lang)} Budget`) : t("মাসিক বাজেট", "Monthly Budget")} subtitle={monthLabel(monthKey)} onClose={app.closeSheet}
      footer={<div className="flex gap-3">{existing ? <Button variant="outline" onClick={remove} className="w-28 !text-rose">{t("সরান", "Remove")}</Button> : null}<Button full icon="check" onClick={submit}>{t("সংরক্ষণ করুন", "Save")}</Button></div>}>
      <div className="space-y-4">
        {spentNow > 0 && (
          <p className="num rounded-[14px] bg-surface2 px-3.5 py-2.5 text-[13.5px] text-muted">
            {t(`${monthLabel(monthKey)}-এ ইতিমধ্যে খরচ হয়েছে`, `Already spent in ${monthLabel(monthKey)}:`)} <b className="text-ink">{formatMoney(spentNow)}</b>
          </p>
        )}
        <Field label={t("সীমা", "Spending limit")} error={error} hint={t("৮০% ও ১০০%-এ সতর্ক করা হবে; খরচ আটকানো হবে না।", "Alerts at 80% and 100%; never blocks recording expenses.")}>
          <MoneyInput value={text} onChange={(e) => setText(e.target.value)} className="!h-14 text-[26px]" placeholder={t("০", "0")} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {(cat ? [2000, 5000, 8000, 10000] : [10000, 20000, 30000, 50000]).map((v) => (
            <Button key={v} type="button" size="sm" variant="soft" onClick={() => setText(String(v))}>{formatMoney(v * 100)}</Button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

/* ============ item insight ============ */
function InsightSheet({ categoryId }: { categoryId: string }) {
  const { derived, month, closeSheet, lang, t } = useApp();
  const cat = derived.catById.get(categoryId);
  const rows = itemInsights(derived, categoryId, month);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <Sheet title={cat ? displayCatName(cat.name, lang) : t("ক্যাটাগরি", "Category")} subtitle={`${monthLabel(month)} · ${t("আইটেম অনুযায়ী", "By item")}`} onClose={closeSheet}>
      {rows.length === 0 ? <p className="py-10 text-center text-muted">{t("এই মাসে কোনো লেনদেন নেই।", "No entries this month.")}</p> : (
        <ul className="divide-y divide-line rounded-[16px] border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.title} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="truncate text-[16px] font-semibold">{r.title}</p>
                <Money value={r.amount} className="text-[16px] font-semibold" />
              </div>
              <div className="mt-0.5 flex justify-between text-[13px] text-muted">
                <span>{t(`${formatNumber(r.count)} বার · গড় ${formatMoney(r.average)}`, `${formatNumber(r.count)}× · avg ${formatMoney(r.average)}`)}</span>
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
  const { confirmState, closeConfirm, t } = useApp();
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
      <div role="alertdialog" aria-modal="true" aria-label={c.title} className="anim-pop paper relative w-full max-w-sm rounded-[24px] p-6 shadow-[0_24px_60px_-16px_rgba(6,24,16,.65)]">
        <span className={cx("mb-3 grid h-12 w-12 place-items-center rounded-[16px]", c.danger ? "bg-rosesoft text-rose" : "bg-primarysoft text-primary")}>
          <Icon name={c.danger ? "alert" : "info"} />
        </span>
        <h2 className="text-[20px] font-semibold leading-snug">{c.title}</h2>
        {c.body && <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{c.body}</p>}
        {c.typeToConfirm && (
          <div className="mt-4">
            <Field label={t(`নিশ্চিত করতে “${c.typeToConfirm}” লিখুন`, `Type “${c.typeToConfirm}” to confirm`)}><TextInput value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></Field>
          </div>
        )}
        <div className="mt-6 flex gap-3">
          <Button variant="outline" full onClick={close}>{t("থাক", "Cancel")}</Button>
          <Button variant={c.danger ? "danger" : "primary"} full disabled={locked} onClick={() => { const f = c.onConfirm; close(); f(); }}>{c.confirmLabel ?? t("নিশ্চিত", "Confirm")}</Button>
        </div>
      </div>
    </div>
  );
}

/* ============ toasts ============ */
export function Toasts() {
  const { toasts, dismissToast, t } = useApp();
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(5.8rem+var(--bottom))] z-[70] flex flex-col items-center gap-2 px-4 lg:bottom-8" aria-live="polite">
      {toasts.map((item) => (
        <div key={item.id} role={item.tone === "error" ? "alert" : "status"} className={cx("anim-toast pointer-events-auto flex max-w-md items-center gap-3 rounded-[16px] py-2 pl-4 pr-1.5 text-[14.5px] font-medium shadow-[0_14px_30px_-10px_rgba(6,24,16,.6)]",
          item.tone === "error" ? "bg-rose text-paper" : "bg-ink text-paper")}>
          {item.tone === "success" && <Icon name="check" size={18} />}
          <span className="flex-1 py-1">{item.message}</span>
          {item.action && (
            <button type="button" className="h-10 rounded-[14px] px-3 font-semibold text-gold hover:bg-white/10" style={{ color: "var(--gold)" }}
              onClick={() => { item.action!.run(); dismissToast(item.id); }}>{item.action.label}</button>
          )}
          <button type="button" aria-label={t("বন্ধ", "Dismiss")} className="grid h-10 w-10 place-items-center rounded-[14px] opacity-70 hover:bg-white/10" onClick={() => dismissToast(item.id)}><Icon name="close" size={16} /></button>
        </div>
      ))}
    </div>
  );
}
