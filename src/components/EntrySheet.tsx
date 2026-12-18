import { useMemo, useState } from "react";
import { UNITS, WALLET_TYPES } from "@/lib/defaults";
import { budgetState, monthSummary } from "@/lib/accounting";
import { addDays, monthKeyOf, todayISO } from "@/lib/dates";
import { displayCatName, displayUnit, displayWalletName } from "@/lib/i18n";
import { formatMoney, formatNumber, lineTotal, milliToInput, parseQuantity, parseTaka, poishaToInput } from "@/lib/money";
import { useApp, type Sheet as SheetState } from "@/lib/store";
import { Icon } from "./Icon";
import { Button, ChipRow, Field, MoneyInput, Segmented, Select, Sheet, TextArea, TextInput, cx } from "./ui";

type Entry = Extract<SheetState, { type: "entry" }>;
type PayMode = "full" | "partial" | "none";
const LAST_WALLET = "hishab:last-wallet";
const QUICK_AMOUNTS = [50, 100, 500, 1000];

export function EntrySheet({ sheet }: { sheet: Entry }) {
  const app = useApp();
  const { ledger, derived, closeSheet, lang, t } = app;
  const editing = sheet.txId ? ledger.transactions.find((x) => x.id === sheet.txId) : undefined;
  const todo = sheet.todoId ? ledger.todos.find((x) => x.id === sheet.todoId) : undefined;
  const paidSoFar = editing ? derived.paidByTx.get(editing.id) ?? 0 : 0;
  const editingPayments = editing ? derived.paymentsByTx.get(editing.id) ?? [] : [];
  const editingWallet = editing?.walletId ?? editingPayments[editingPayments.length - 1]?.walletId ?? "";

  const initKind = editing?.kind ?? sheet.kind ?? (sheet.direction === "receivable" ? "income" : "expense");
  const activeWallets = ledger.wallets.filter((w) => !w.archived);

  const [kind, setKind] = useState(initKind);
  const [title, setTitle] = useState(editing?.title ?? todo?.title ?? sheet.prefill?.title ?? "");
  const [amountText, setAmountText] = useState(
    editing ? poishaToInput(editing.amount) : todo?.estimate ? poishaToInput(todo.estimate) : sheet.prefill?.amount ? poishaToInput(sheet.prefill.amount) : "",
  );
  const [useCalc, setUseCalc] = useState(Boolean(editing?.qtyMilli && editing?.unitPrice) || Boolean(todo?.qtyMilli));
  const [qty, setQty] = useState(editing?.qtyMilli ? milliToInput(editing.qtyMilli) : todo?.qtyMilli ? milliToInput(todo.qtyMilli) : "");
  const [unit, setUnit] = useState(editing?.unit ?? todo?.unit ?? "");
  const [unitPrice, setUnitPrice] = useState(editing?.unitPrice ? poishaToInput(editing.unitPrice) : "");
  const [categoryId, setCategoryId] = useState<string | null>(editing?.categoryId ?? todo?.categoryId ?? sheet.prefill?.categoryId ?? null);
  const [date, setDate] = useState(editing?.date ?? sheet.prefill?.date ?? todayISO());
  const [mode, setMode] = useState<PayMode>(sheet.direction ? "none" : "full");
  const [paidText, setPaidText] = useState("");
  const [walletId, setWalletId] = useState<string>(() => {
    if (editing && editingWallet && activeWallets.some((w) => w.id === editingWallet)) return editingWallet;
    const saved = typeof window !== "undefined" ? localStorage.getItem(LAST_WALLET) : null;
    return activeWallets.find((w) => w.id === saved)?.id ?? activeWallets[0]?.id ?? "";
  });
  const [party, setParty] = useState(editing?.party ?? "");
  const [dueDate, setDueDate] = useState(editing?.dueDate ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [showMore, setShowMore] = useState(Boolean(editing?.party || editing?.dueDate || editing?.note || sheet.direction));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const cats = ledger.categories.filter((c) => c.kind === kind && (!c.archived || c.id === editing?.categoryId));
  const effectiveCat = cats.some((c) => c.id === categoryId) ? categoryId : null;

  const calc = useMemo(() => {
    const q = parseQuantity(qty);
    const p = parseTaka(unitPrice);
    return q && p ? { q, p, total: lineTotal(q, p) } : null;
  }, [qty, unitPrice]);
  const amount = useCalc && calc ? calc.total : parseTaka(amountText);

  const suggestions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const x of derived.active) if (x.kind === kind) seen.set(x.title, (seen.get(x.title) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([s]) => s);
  }, [derived.active, kind]);

  const paid = !editing ? (mode === "full" ? amount ?? 0 : mode === "partial" ? parseTaka(paidText) ?? 0 : 0) : paidSoFar;
  const remaining = amount ? Math.max(amount - paid, 0) : 0;
  const incomeWord = kind === "income";
  const today = todayISO();
  const yesterday = addDays(today, -1);

  const bumpAmount = (deltaTaka: number) => {
    const cur = parseTaka(amountText) ?? 0;
    const next = cur + deltaTaka * 100;
    setAmountText(poishaToInput(next));
    setErrors((prev) => ({ ...prev, amount: "" }));
  };

  const submit = () => {
    const e: Record<string, string> = {};
    if (!amount || amount <= 0) e.amount = t("পরিমাণ লিখুন", "Enter an amount");
    if (!effectiveCat) e.category = t("ক্যাটাগরি বেছে নিন", "Choose a category");
    if (!date) e.date = t("তারিখ দিন", "Choose a date");
    if (!editing) {
      if (mode === "partial") {
        const p = parseTaka(paidText);
        if (!p) e.paid = t("কত পরিশোধ হয়েছে লিখুন", "Enter paid amount");
        else if (amount && p >= amount) e.paid = t("আংশিক পরিশোধ মোট পরিমাণের কম হতে হবে", "Partial payment must be less than total");
      }
      if (paid > 0 && !walletId) e.wallet = t("ওয়ালেট বেছে নিন", "Choose a wallet");
    }
    if (dueDate && dueDate < date) e.due = t("শেষ তারিখ লেনদেনের আগে হতে পারে না", "Due date cannot be before entry date");
    setErrors(e);
    if (Object.keys(e).length) return;

    const common = {
      title, amount: amount!, categoryId: effectiveCat!, date, party, note,
      qtyMilli: useCalc && calc ? calc.q : null, unit: useCalc ? unit : null, unitPrice: useCalc && calc ? calc.p : null,
      dueDate: dueDate || null,
    };
    if (editing) {
      const r = app.updateTransaction(editing.id, { ...common, ...(paidSoFar > 0 && walletId ? { walletId } : {}) });
      if (!r.ok) return setErrors({ form: r.error });
      app.toast(t("পরিবর্তন সংরক্ষিত হয়েছে", "Changes saved"), { tone: "success" });
    } else {
      const r = app.addTransaction({ ...common, kind, walletId: paid > 0 ? walletId : null, paidAmount: paid, sourceTodoId: todo?.id ?? null });
      if (!r.ok) return setErrors({ form: r.error });
      if (paid > 0) localStorage.setItem(LAST_WALLET, walletId);
      const mk = monthKeyOf(date);
      const limit = ledger.budgets.find((b) => b.monthKey === mk)?.limit ?? 0;
      let warned = false;
      if (kind === "expense" && limit > 0) {
        const before = budgetState(limit, monthSummary(derived, mk).expenseTotal);
        const after = budgetState(limit, before.spent + amount!);
        if (after.warning === "full" && before.warning !== "full") {
          app.toast(t(`সংরক্ষিত — মাসের বাজেট ছাড়িয়ে গেছে (${formatMoney(-after.remaining)} বেশি)`, `Saved — monthly budget exceeded by ${formatMoney(-after.remaining)}`), { tone: "error" });
          warned = true;
        } else if (after.warning === "eighty" && before.warning === "none") {
          app.toast(t(`সংরক্ষিত — বাজেটের ৮০% খরচ হয়ে গেছে, আর ${formatMoney(after.remaining)} বাকি`, `Saved — 80% of budget used, ${formatMoney(after.remaining)} left`));
          warned = true;
        }
      }
      if (!warned) app.toast(kind === "expense" ? t("খরচ যোগ হয়েছে", "Expense recorded") : t("আয় যোগ হয়েছে", "Income recorded"), { tone: "success" });
    }
    closeSheet();
  };

  const showDue = editing ? Boolean(editing.dueDirection) || remaining > 0 : remaining > 0;
  const title_ = editing
    ? t("লেনদেন সম্পাদনা", "Edit Entry")
    : sheet.direction
      ? t("নতুন বাকি", "New Due")
      : todo
        ? t("খরচে রূপান্তর", "Convert to Expense")
        : t("নতুন হিসাব", "New Entry");

  return (
    <Sheet
      title={title_}
      subtitle={todo ? t(`“${todo.title}” কেনা হয়ে গেলে খরচ হিসেবে লিখে রাখুন`, `Log “${todo.title}” into your expense ledger`) : undefined}
      onClose={closeSheet}
      footer={
        <div className="flex gap-3">
          <Button variant="outline" onClick={closeSheet} className="w-28">{t("বাতিল", "Cancel")}</Button>
          <Button onClick={submit} full icon="check">{editing ? t("পরিবর্তন রাখুন", "Save changes") : t("খাতায় তুলুন", "Save to ledger")}</Button>
        </div>
      }
    >
      <form onSubmit={(ev) => { ev.preventDefault(); submit(); }} className="space-y-5">
        {errors.form && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{errors.form}</p>}

        {!editing && !todo && (
          <Segmented
            value={kind}
            onChange={(v) => { setKind(v); setCategoryId(null); }}
            options={[{ value: "expense", label: t("খরচ", "Expense") }, { value: "income", label: t("আয়", "Income") }]}
          />
        )}

        {/* Premium banknote-serif amount hero panel */}
        <div className={cx(
          "rounded-[20px] border p-4 transition",
          errors.amount ? "border-rose bg-rosesoft/25" : kind === "income" ? "border-primary/30 bg-primarysoft/35" : "border-line bg-surface shadow-card",
        )}>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-muted">{useCalc ? t("মোট পরিমাণ (হিসাব করা)", "Calculated total") : t("টাকার পরিমাণ", "Amount")}</span>
            <button
              type="button"
              onClick={() => setUseCalc((v) => !v)}
              className="inline-flex min-h-8 items-center gap-1 rounded-full bg-surface2 px-2.5 text-[12px] font-semibold text-primary hover:brightness-95"
            >
              <Icon name={useCalc ? "close" : "calculator"} size={13} />
              {useCalc ? t("সরাসরি লিখুন", "Direct amount") : t("মাপ × দর", "Qty × Rate")}
            </button>
          </div>
          {useCalc ? (
            <div className="num flex h-14 items-center rounded-[14px] bg-paper/70 px-4 text-[28px] font-bold text-primary">
              {amount ? formatMoney(amount) : formatMoney(0)}
            </div>
          ) : (
            <MoneyInput
              value={amountText}
              onChange={(e) => { setAmountText(e.target.value); if (errors.amount) setErrors((p) => ({ ...p, amount: "" })); }}
              placeholder={t("০", "0")}
              invalid={!!errors.amount}
              className="!h-14 text-[28px]"
            />
          )}
          {errors.amount && (
            <p role="alert" className="mt-1.5 flex items-center gap-1 text-[13px] font-medium text-rose">
              <Icon name="alert" size={14} /> {errors.amount}
            </p>
          )}
          {!useCalc && !editing && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {QUICK_AMOUNTS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => bumpAmount(v)}
                  className="press num min-h-9 rounded-full border border-line bg-paper px-3 text-[12.5px] font-semibold text-ink hover:border-primary hover:bg-primarysoft hover:text-primary"
                >
                  +৳{formatNumber(v)}
                </button>
              ))}
              {amountText && (
                <button
                  type="button"
                  onClick={() => setAmountText("")}
                  aria-label={t("পরিমাণ মুছুন", "Clear amount")}
                  className="press ml-auto min-h-9 rounded-full px-2.5 text-[12px] font-semibold text-muted hover:bg-surface2"
                >
                  {t("মুছুন", "Clear")}
                </button>
              )}
            </div>
          )}
        </div>

        {useCalc && (
          <div className="anim-rise grid grid-cols-2 gap-3 rounded-[18px] border border-line bg-surface p-3.5 shadow-card">
            <Field label={t("পরিমাণ", "Quantity")}>
              <TextInput inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={t("২.৫", "2.5")} className="num" />
            </Field>
            <Field label={t("একক", "Unit")}>
              <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="">—</option>
                {UNITS.map((u) => <option key={u} value={u}>{displayUnit(u, lang)}</option>)}
              </Select>
            </Field>
            <Field label={t("একক দাম (প্রতি এককে ৳)", "Unit price (৳)")} className="col-span-2">
              <MoneyInput value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} placeholder={t("০", "0")} />
            </Field>
          </div>
        )}

        <Field label={t("কী বাবদ (শিরোনাম)", "Description / Title")}>
          <TextInput
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={kind === "expense" ? t("যেমন: সবজি, রিকশা ভাড়া, বিদ্যুৎ বিল", "e.g. Vegetables, Rickshaw fare, Electricity") : t("যেমন: মাসের বেতন, ফ্রিল্যান্স কাজ", "e.g. Monthly salary, Freelance project")}
            list="title-suggest"
            maxLength={80}
          />
          <datalist id="title-suggest">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        </Field>

        <Field label={t("ক্যাটাগরি", "Category")} error={errors.category}>
          <ChipRow
            value={effectiveCat}
            onChange={(v) => { setCategoryId(v); if (errors.category) setErrors((p) => ({ ...p, category: "" })); }}
            options={cats.map((c) => ({ value: c.id, label: displayCatName(c.name, lang), icon: c.icon, color: c.color }))}
          />
        </Field>

        <Field label={t("তারিখ", "Date")} error={errors.date}>
          <div className="flex flex-wrap gap-2">
            <TextInput type="date" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value)} className="num min-w-[10rem] flex-1" />
            {!editing && (
              <>
                <Button type="button" variant={date === today ? "primary" : "soft"} size="md" onClick={() => setDate(today)}>{t("আজ", "Today")}</Button>
                <Button type="button" variant={date === yesterday ? "primary" : "soft"} size="md" onClick={() => setDate(yesterday)}>{t("গতকাল", "Yesterday")}</Button>
              </>
            )}
          </div>
        </Field>

        {!editing && (
          <div className="space-y-3.5 rounded-[18px] border border-line bg-surface p-4 shadow-card">
            <p className="text-[13px] font-semibold text-muted">{incomeWord ? t("টাকা কি পেয়েছেন?", "Payment received?") : t("টাকা কি দিয়েছেন?", "Payment status")}</p>
            <Segmented
              value={mode}
              onChange={(m) => { setMode(m); if (m !== "full") setShowMore(true); }}
              options={[
                { value: "full", label: incomeWord ? t("পুরো পেয়েছি", "Full") : t("পুরো দিয়েছি", "Paid") },
                { value: "partial", label: t("আংশিক", "Partial") },
                { value: "none", label: t("বাকি", "Due") },
              ]}
            />
            {mode === "partial" && (
              <Field label={incomeWord ? t("এখন কত পেয়েছেন", "Received now") : t("এখন কত দিয়েছেন", "Paid now")} error={errors.paid}>
                <MoneyInput value={paidText} onChange={(e) => setPaidText(e.target.value)} placeholder={t("০", "0")} invalid={!!errors.paid} />
              </Field>
            )}
            {paid > 0 && (
              <div>
                <p className="mb-2 text-[13px] font-semibold text-muted">{incomeWord ? t("কোন ওয়ালেটে জমা", "Deposit to wallet") : t("কোন ওয়ালেট থেকে", "Pay from wallet")}</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {activeWallets.map((w) => {
                    const selected = walletId === w.id;
                    const wt = WALLET_TYPES.find((x) => x.value === w.type);
                    const bal = derived.balances.get(w.id) ?? 0;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setWalletId(w.id)}
                        className={cx(
                          "press flex items-center gap-2 rounded-[14px] border p-2.5 text-left transition",
                          selected ? "border-primary bg-primarysoft text-primary shadow-[0_2px_8px_-4px_var(--primary)]" : "border-line bg-paper/60 text-ink hover:bg-surface2",
                        )}
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white" style={{ background: w.color }}>
                          <Icon name={wt?.icon ?? "wallet"} size={15} />
                        </span>
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="block truncate text-[13px] font-semibold">{displayWalletName(w.name, lang)}</span>
                          <span className="num block truncate text-[11.5px] opacity-80">{formatMoney(bal)}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {errors.wallet && <p role="alert" className="mt-1.5 text-[13px] font-medium text-rose">{errors.wallet}</p>}
              </div>
            )}
            {amount && amount > 0 ? (
              <p className="rounded-[14px] bg-surface2 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-muted">
                {remaining > 0
                  ? t(
                      `বাকি থাকবে ${formatMoney(remaining)} — মাসের ${incomeWord ? "আয়ে" : "খরচে"} ধরা হবে, ওয়ালেট বদলাবে শুধু ${formatMoney(paid)}।`,
                      `Due remaining: ${formatMoney(remaining)} — full amount counts toward monthly ${incomeWord ? "income" : "expense"}, wallet changes by ${formatMoney(paid)}.`,
                    )
                  : t(
                      `ওয়ালেট ${incomeWord ? "বাড়বে" : "কমবে"} ${formatMoney(amount)}।`,
                      `Wallet will ${incomeWord ? "increase" : "decrease"} by ${formatMoney(amount)}.`,
                    )}
              </p>
            ) : null}
          </div>
        )}

        {editing && paidSoFar > 0 && (
          <div className="space-y-3 rounded-[18px] border border-line bg-surface p-4 shadow-card">
            <p className="text-[13px] leading-relaxed text-muted">
              {t(`এই লেনদেনে ${formatMoney(paidSoFar)} পরিশোধ হয়েছে। চাইলে ওয়ালেট বদলাতে পারেন।`, `${formatMoney(paidSoFar)} already paid on this entry. You can reassign its wallet below.`)}
            </p>
            <Field label={t("ওয়ালেট", "Wallet")}>
              <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>{displayWalletName(w.name, lang)} · {formatMoney(derived.balances.get(w.id) ?? 0)}</option>
                ))}
              </Select>
            </Field>
          </div>
        )}

        {!showMore && !showDue ? (
          <button
            type="button"
            onClick={() => setShowMore(true)}
            className="press flex w-full items-center justify-center gap-2 rounded-[14px] border border-dashed border-line py-3 text-[14px] font-semibold text-muted hover:border-primary hover:text-primary"
          >
            <Icon name="plus" size={16} /> {t("দোকান / ব্যক্তি বা নোট যোগ করুন (ঐচ্ছিক)", "Add shop / person or note (optional)")}
          </button>
        ) : (
          <div className="anim-rise space-y-4 rounded-[18px] border border-line bg-surface p-4">
            <Field label={kind === "expense" ? t("দোকান / ব্যক্তি (ঐচ্ছিক)", "Shop / Person (optional)") : t("কার কাছ থেকে (ঐচ্ছিক)", "From whom (optional)")}>
              <TextInput value={party} onChange={(e) => setParty(e.target.value)} placeholder={t("যেমন: রহিম স্টোর", "e.g. Rahim Store")} maxLength={60} />
            </Field>

            {showDue && (
              <Field label={kind === "expense" ? t("কবে পরিশোধ করবেন", "Due date to pay") : t("কবে পাওয়ার কথা", "Expected date")} error={errors.due} hint={t("ঐচ্ছিক — বাকির খাতায় দেরি হলে লাল চিহ্ন দেখাবে", "Optional — overdue items highlight in Dues")}>
                <TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="num" />
              </Field>
            )}

            <Field label={t("নোট (ঐচ্ছিক)", "Note (optional)")}>
              <TextArea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("কোনো বাড়তি কথা থাকলে লিখুন…", "Any extra detail…")} maxLength={300} rows={2} />
            </Field>
          </div>
        )}

        <button type="submit" className="sr-only">{t("সংরক্ষণ", "Save")}</button>
      </form>
    </Sheet>
  );
}
