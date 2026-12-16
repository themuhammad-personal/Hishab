"use client";

import { useMemo, useState } from "react";
import { UNITS } from "@/lib/defaults";
import { budgetState, monthSummary } from "@/lib/accounting";
import { addDays, monthKeyOf, todayISO } from "@/lib/dates";
import { formatMoney, lineTotal, milliToInput, parseQuantity, parseTaka, poishaToInput } from "@/lib/money";
import { useApp, type Sheet as SheetState } from "@/lib/store";
import { Icon } from "./Icon";
import { Button, ChipRow, Field, MoneyInput, Segmented, Select, Sheet, TextArea, TextInput } from "./ui";

type Entry = Extract<SheetState, { type: "entry" }>;
type PayMode = "full" | "partial" | "none";
const LAST_WALLET = "hishab:last-wallet";

export function EntrySheet({ sheet }: { sheet: Entry }) {
  const app = useApp();
  const { ledger, derived, closeSheet } = app;
  const editing = sheet.txId ? ledger.transactions.find((t) => t.id === sheet.txId) : undefined;
  const todo = sheet.todoId ? ledger.todos.find((t) => t.id === sheet.todoId) : undefined;
  const paidSoFar = editing ? derived.paidByTx.get(editing.id) ?? 0 : 0;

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
  const [categoryId, setCategoryId] = useState<string | null>(editing?.categoryId ?? todo?.categoryId ?? null);
  const [date, setDate] = useState(editing?.date ?? sheet.prefill?.date ?? todayISO());
  const [mode, setMode] = useState<PayMode>(sheet.direction ? "none" : "full");
  const [paidText, setPaidText] = useState("");
  const [walletId, setWalletId] = useState<string>(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem(LAST_WALLET) : null;
    return activeWallets.find((w) => w.id === saved)?.id ?? activeWallets[0]?.id ?? "";
  });
  const [party, setParty] = useState(editing?.party ?? "");
  const [dueDate, setDueDate] = useState(editing?.dueDate ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const cats = useMemo(
    () => ledger.categories.filter((c) => c.kind === kind && (!c.archived || c.id === editing?.categoryId)),
    [ledger.categories, kind, editing?.categoryId],
  );
  const effectiveCat = cats.some((c) => c.id === categoryId) ? categoryId : null;

  const calc = useMemo(() => {
    const q = parseQuantity(qty);
    const p = parseTaka(unitPrice);
    return q && p ? { q, p, total: lineTotal(q, p) } : null;
  }, [qty, unitPrice]);
  const amount = useCalc && calc ? calc.total : parseTaka(amountText);

  const suggestions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const t of derived.active) if (t.kind === kind) seen.set(t.title, (seen.get(t.title) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([t]) => t);
  }, [derived.active, kind]);

  const paid = !editing ? (mode === "full" ? amount ?? 0 : mode === "partial" ? parseTaka(paidText) ?? 0 : 0) : 0;
  const remaining = amount ? Math.max(amount - paid, 0) : 0;
  const incomeWord = kind === "income";

  const submit = () => {
    const e: Record<string, string> = {};
    if (!amount || amount <= 0) e.amount = "পরিমাণ লিখুন";
    if (!effectiveCat) e.category = "ক্যাটাগরি বেছে নিন";
    if (!date) e.date = "তারিখ দিন";
    if (!editing) {
      if (mode === "partial") {
        const p = parseTaka(paidText);
        if (!p) e.paid = "কত পরিশোধ হয়েছে লিখুন";
        else if (amount && p >= amount) e.paid = "আংশিক পরিশোধ মোট পরিমাণের কম হতে হবে";
      }
      if (paid > 0 && !walletId) e.wallet = "ওয়ালেট বেছে নিন";
    }
    if (dueDate && dueDate < date) e.due = "শেষ তারিখ লেনদেনের আগে হতে পারে না";
    setErrors(e);
    if (Object.keys(e).length) return;

    const common = {
      title, amount: amount!, categoryId: effectiveCat!, date, party, note,
      qtyMilli: useCalc && calc ? calc.q : null, unit: useCalc ? unit : null, unitPrice: useCalc && calc ? calc.p : null,
      dueDate: dueDate || null,
    };
    if (editing) {
      const r = app.updateTransaction(editing.id, common);
      if (!r.ok) return setErrors({ form: r.error });
      app.toast("পরিবর্তন সংরক্ষিত হয়েছে", { tone: "success" });
    } else {
      const r = app.addTransaction({ ...common, kind, walletId: paid > 0 ? walletId : null, paidAmount: paid, sourceTodoId: todo?.id ?? null });
      if (!r.ok) return setErrors({ form: r.error });
      if (paid > 0) localStorage.setItem(LAST_WALLET, walletId);
      // in-app budget warning at 80% / 100% (never blocks the entry)
      const mk = monthKeyOf(date);
      const limit = ledger.budgets.find((b) => b.monthKey === mk)?.limit ?? 0;
      let warned = false;
      if (kind === "expense" && limit > 0) {
        const before = budgetState(limit, monthSummary(derived, mk).expenseTotal);
        const after = budgetState(limit, before.spent + amount!);
        if (after.warning === "full" && before.warning !== "full") {
          app.toast(`সংরক্ষিত — মাসের বাজেট ছাড়িয়ে গেছে (${formatMoney(-after.remaining)} বেশি)`, { tone: "error" });
          warned = true;
        } else if (after.warning === "eighty" && before.warning === "none") {
          app.toast(`সংরক্ষিত — বাজেটের ৮০% খরচ হয়ে গেছে, আর ${formatMoney(after.remaining)} বাকি`);
          warned = true;
        }
      }
      if (!warned) app.toast(kind === "expense" ? "খরচ যোগ হয়েছে" : "আয় যোগ হয়েছে", { tone: "success" });
    }
    closeSheet();
  };

  const showDue = editing ? Boolean(editing.dueDirection) : remaining > 0;
  const title_ = editing ? "লেনদেন সম্পাদনা" : sheet.direction ? "নতুন বাকি" : todo ? "খরচে রূপান্তর" : "নতুন হিসাব";

  return (
    <Sheet
      title={title_}
      subtitle={todo ? `“${todo.title}” কেনা হয়ে গেলে খরচ হিসেবে লিখে রাখুন` : undefined}
      onClose={closeSheet}
      footer={
        <div className="flex gap-3">
          <Button variant="outline" onClick={closeSheet} className="w-28">বাতিল</Button>
          <Button onClick={submit} full icon="check">{editing ? "পরিবর্তন রাখুন" : "সংরক্ষণ করুন"}</Button>
        </div>
      }
    >
      <form onSubmit={(ev) => { ev.preventDefault(); submit(); }} className="space-y-5">
        {errors.form && <p role="alert" className="rounded-xl bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{errors.form}</p>}

        {!editing && !todo && (
          <Segmented
            value={kind}
            onChange={(v) => { setKind(v); setCategoryId(null); }}
            options={[{ value: "expense", label: "খরচ" }, { value: "income", label: "আয়" }]}
          />
        )}

        <Field label={useCalc ? "মোট পরিমাণ (হিসাব করা)" : "পরিমাণ"} error={errors.amount}>
          {useCalc ? (
            <div className="num flex h-14 items-center rounded-[14px] border border-line bg-surface2 px-4 text-[24px] font-bold">
              {amount ? formatMoney(amount) : "—"}
            </div>
          ) : (
            <MoneyInput
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              placeholder="০"
              autoFocus={!editing}
              invalid={!!errors.amount}
              className="!h-14 text-[24px]"
            />
          )}
        </Field>

        <button
          type="button"
          onClick={() => setUseCalc((v) => !v)}
          className="-mt-2 inline-flex min-h-10 items-center gap-1.5 text-[14px] font-semibold text-primary"
        >
          <Icon name={useCalc ? "close" : "plus"} size={16} />
          {useCalc ? "সরাসরি পরিমাণ লিখব" : "পরিমাণ × একক দাম দিয়ে হিসাব করব"}
        </button>

        {useCalc && (
          <div className="anim-rise grid grid-cols-[1fr_1fr] gap-3 rounded-[18px] border border-line bg-surface p-3">
            <Field label="পরিমাণ">
              <TextInput inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="২.৫" className="num" />
            </Field>
            <Field label="একক">
              <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="">—</option>
                {UNITS.map((u) => <option key={u}>{u}</option>)}
              </Select>
            </Field>
            <Field label="একক দাম" className="col-span-2">
              <MoneyInput value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} placeholder="০" />
            </Field>
          </div>
        )}

        <Field label="কী বাবদ (শিরোনাম)">
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === "expense" ? "যেমন: সবজি, রিকশা ভাড়া" : "যেমন: নভেম্বরের বেতন"} list="title-suggest" maxLength={80} />
          <datalist id="title-suggest">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        </Field>

        <Field label="ক্যাটাগরি" error={errors.category}>
          <ChipRow
            value={effectiveCat}
            onChange={(v) => setCategoryId(v)}
            options={cats.map((c) => ({ value: c.id, label: c.name, icon: c.icon, color: c.color }))}
          />
        </Field>

        <Field label="তারিখ" error={errors.date}>
          <div className="flex flex-wrap gap-2">
            <TextInput type="date" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value)} className="num min-w-[10rem] flex-1" />
            {!editing && (
              <>
                <Button type="button" variant="soft" size="md" onClick={() => setDate(todayISO())}>আজ</Button>
                <Button type="button" variant="soft" size="md" onClick={() => setDate(addDays(todayISO(), -1))}>গতকাল</Button>
              </>
            )}
          </div>
        </Field>

        {!editing && (
          <div className="space-y-3 rounded-[20px] border border-line bg-surface p-4">
            <p className="text-[13px] font-semibold text-muted">{incomeWord ? "টাকা কি পেয়েছেন?" : "টাকা কি দিয়েছেন?"}</p>
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: "full", label: incomeWord ? "পুরো পেয়েছি" : "পুরো দিয়েছি" },
                { value: "partial", label: "আংশিক" },
                { value: "none", label: "বাকি" },
              ]}
            />
            {mode === "partial" && (
              <Field label={incomeWord ? "এখন কত পেয়েছেন" : "এখন কত দিয়েছেন"} error={errors.paid}>
                <MoneyInput value={paidText} onChange={(e) => setPaidText(e.target.value)} placeholder="০" invalid={!!errors.paid} />
              </Field>
            )}
            {paid > 0 && (
              <Field label={incomeWord ? "কোন ওয়ালেটে জমা" : "কোন ওয়ালেট থেকে"} error={errors.wallet}>
                <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                  {activeWallets.map((w) => <option key={w.id} value={w.id}>{w.name} · {formatMoney(derived.balances.get(w.id) ?? 0)}</option>)}
                </Select>
              </Field>
            )}
            {amount && amount > 0 ? (
              <p className="rounded-xl bg-surface2 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-muted">
                {remaining > 0
                  ? <>বাকি থাকবে <b className="num text-rose">{formatMoney(remaining)}</b> — মাসের {incomeWord ? "আয়ে" : "খরচে"} ধরা হবে, ওয়ালেট বদলাবে শুধু <b className="num text-ink">{formatMoney(paid)}</b>।</>
                  : <>ওয়ালেট {incomeWord ? "বাড়বে" : "কমবে"} <b className="num text-ink">{formatMoney(amount)}</b>।</>}
              </p>
            ) : null}
          </div>
        )}

        {editing && paidSoFar > 0 && (
          <p className="rounded-xl bg-surface2 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-muted">
            এই লেনদেনে <b className="num text-ink">{formatMoney(paidSoFar)}</b> পরিশোধ হয়েছে। পরিশোধ বদলাতে বাকির খাতা ব্যবহার করুন; পরিমাণ এর নিচে নামানো যাবে না।
          </p>
        )}

        <Field label={kind === "expense" ? "দোকান / ব্যক্তি (ঐচ্ছিক)" : "কার কাছ থেকে (ঐচ্ছিক)"}>
          <TextInput value={party} onChange={(e) => setParty(e.target.value)} placeholder="যেমন: রহিম স্টোর" maxLength={60} />
        </Field>

        {showDue && (
          <Field label={kind === "expense" ? "কবে পরিশোধ করবেন" : "কবে পাওয়ার কথা"} error={errors.due} hint="ঐচ্ছিক — বাকির খাতায় দেরি হলে চিহ্নিত হবে">
            <TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="num" />
          </Field>
        )}

        <Field label="নোট (ঐচ্ছিক)">
          <TextArea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} />
        </Field>
        <button type="submit" className="sr-only">সংরক্ষণ</button>
      </form>
    </Sheet>
  );
}
