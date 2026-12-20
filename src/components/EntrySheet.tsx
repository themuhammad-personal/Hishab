import { useMemo, useRef, useState } from "react";
import { UNITS } from "@/lib/defaults";
import { budgetState, monthSummary } from "@/lib/accounting";
import { monthKeyOf, todayISO } from "@/lib/dates";
import { tb, tn } from "@/lib/i18n";
import { formatMoney, formatNumber, lineTotal, milliToInput, parseQuantity, parseTaka, poishaToInput } from "@/lib/money";
import { useApp, type Sheet as SheetState } from "@/lib/store";
import type { Kind } from "@/lib/types";
import { Icon } from "./Icon";
import { flourish } from "./material";
import { AmountField, Button, CategoryBadge, DateField, Field, MoneyInput, Segmented, Select, Sheet, TextArea, TextInput, WalletPicker, cx, haptic } from "./ui";

type Entry = Extract<SheetState, { type: "entry" }>;
type PayMode = "full" | "partial" | "none";
const LAST_WALLET = "hishab:last-wallet";

/**
 * The entry form, in the order the hand already moves: how much → what for → which head →
 * when → paid or owed. Everything that can be answered with a tap is a tap; the keyboard is
 * only needed for the amount and, sometimes, a name. Rarely used details stay folded away.
 */
export function EntrySheet({ sheet }: { sheet: Entry }) {
  const app = useApp();
  const { ledger, derived, closeSheet } = app;
  const editing = sheet.txId ? ledger.transactions.find((t) => t.id === sheet.txId) : undefined;
  const todo = sheet.todoId ? ledger.todos.find((t) => t.id === sheet.todoId) : undefined;
  const paidSoFar = editing ? derived.paidByTx.get(editing.id) ?? 0 : 0;

  const initKind: Kind = editing?.kind ?? sheet.kind ?? (sheet.direction === "receivable" ? "income" : "expense");
  const activeWallets = ledger.wallets.filter((w) => !w.archived);

  const [kind, setKind] = useState<Kind>(initKind);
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
    const saved = localStorage.getItem(LAST_WALLET);
    return activeWallets.find((w) => w.id === saved)?.id ?? activeWallets[0]?.id ?? "";
  });
  const [party, setParty] = useState(editing?.party ?? "");
  const [dueDate, setDueDate] = useState(editing?.dueDate ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [more, setMore] = useState(Boolean(editing?.note || (editing?.party && !editing.dueDirection)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [added, setAdded] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  const cats = ledger.categories.filter((c) => c.kind === kind && (!c.archived || c.id === editing?.categoryId));
  const effectiveCat = cats.some((c) => c.id === categoryId) ? categoryId : null;

  const calc = useMemo(() => {
    const q = parseQuantity(qty);
    const p = parseTaka(unitPrice);
    return q && p ? { q, p, total: lineTotal(q, p) } : null;
  }, [qty, unitPrice]);
  const amount = useCalc && calc ? calc.total : parseTaka(amountText);

  // what has been written before, most often first: a tap fills the name and its head
  const history = useMemo(() => {
    const seen = new Map<string, { count: number; categoryId: string; amount: number; at: number }>();
    for (const t of derived.active) {
      if (t.kind !== kind) continue;
      const cur = seen.get(t.title);
      if (!cur) seen.set(t.title, { count: 1, categoryId: t.categoryId, amount: t.amount, at: t.createdAt });
      else { cur.count++; if (t.createdAt > cur.at) { cur.categoryId = t.categoryId; cur.amount = t.amount; cur.at = t.createdAt; } }
    }
    return [...seen.entries()].sort((a, b) => b[1].count - a[1].count).map(([name, v]) => ({ name, ...v }));
  }, [derived.active, kind]);
  const needle = title.trim().toLowerCase();
  const suggestions = editing || todo ? [] : history.filter((h) => h.name.toLowerCase() !== needle && (!needle || h.name.toLowerCase().includes(needle))).slice(0, 6);

  const pickSuggestion = (h: (typeof history)[number]) => {
    haptic();
    setTitle(h.name);
    if (cats.some((c) => c.id === h.categoryId)) setCategoryId(h.categoryId);
    if (!amountText.trim() && !useCalc) setAmountText(poishaToInput(h.amount));
  };
  /** A name typed exactly as before brings its head with it. */
  const adoptCategory = () => {
    if (effectiveCat) return;
    const known = history.find((h) => h.name.toLowerCase() === needle);
    if (known && cats.some((c) => c.id === known.categoryId)) setCategoryId(known.categoryId);
  };

  const paid = !editing ? (mode === "full" ? amount ?? 0 : mode === "partial" ? parseTaka(paidText) ?? 0 : 0) : 0;
  const remaining = amount ? Math.max(amount - paid, 0) : 0;
  const income = kind === "income";
  const showDue = editing ? Boolean(editing.dueDirection) : remaining > 0;

  const submit = (again = false) => {
    const e: Record<string, string> = {};
    if (!amount || amount <= 0) e.amount = tb("পরিমাণ লিখুন", "Enter the amount");
    if (!effectiveCat) e.category = tb("ক্যাটাগরি বেছে নিন", "Choose a category");
    if (!date) e.date = tb("তারিখ দিন", "Pick a date");
    if (!editing) {
      if (mode === "partial") {
        const p = parseTaka(paidText);
        if (!p) e.paid = tb("কত পরিশোধ হয়েছে লিখুন", "Enter how much was paid");
        else if (amount && p >= amount) e.paid = tb("আংশিক পরিশোধ মোট পরিমাণের কম হতে হবে", "A part-payment must be less than the total");
      }
      if (paid > 0 && !walletId) e.wallet = tb("ওয়ালেট বেছে নিন", "Choose a wallet");
    }
    if (dueDate && dueDate < date) e.due = tb("শেষ তারিখ লেনদেনের আগে হতে পারে না", "The due date cannot be before the entry date");
    setErrors(e);
    if (Object.keys(e).length) {
      // bring the first problem into view instead of leaving the user hunting for it
      window.setTimeout(() => formRef.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: "center", behavior: "smooth" }), 30);
      return;
    }

    const common = {
      title, amount: amount!, categoryId: effectiveCat!, date, party, note,
      qtyMilli: useCalc && calc ? calc.q : null, unit: useCalc ? unit : null, unitPrice: useCalc && calc ? calc.p : null,
      dueDate: showDue ? dueDate || null : null,
    };
    if (editing) {
      const r = app.updateTransaction(editing.id, { ...common, dueDate: dueDate || null });
      if (!r.ok) return setErrors({ form: r.error });
      app.toast(tb("পরিবর্তন সংরক্ষিত হয়েছে", "Changes saved"), { tone: "success" });
      return closeSheet();
    }
    const r = app.addTransaction({ ...common, kind, walletId: paid > 0 ? walletId : null, paidAmount: paid, sourceTodoId: todo?.id ?? null });
    if (!r.ok) return setErrors({ form: r.error });
    haptic(14);
    flourish("coin"); // a coin lands on the table
    if (paid > 0) localStorage.setItem(LAST_WALLET, walletId);
    // in-app budget warning at 80% / 100% (never blocks the entry)
    const mk = monthKeyOf(date);
    const limit = ledger.budgets.find((b) => b.monthKey === mk)?.limit ?? 0;
    let warned = false;
    if (kind === "expense" && limit > 0) {
      const before = budgetState(limit, monthSummary(derived, mk).expenseTotal);
      const after = budgetState(limit, before.spent + amount!);
      if (after.warning === "full" && before.warning !== "full") {
        app.toast(tb(`সংরক্ষিত — মাসের বাজেট ছাড়িয়ে গেছে (${formatMoney(-after.remaining)} বেশি)`, `Saved — the month's budget is exceeded (by ${formatMoney(-after.remaining)})`), { tone: "error" });
        warned = true;
      } else if (after.warning === "eighty" && before.warning === "none") {
        app.toast(tb(`সংরক্ষিত — বাজেটের ৮০% খরচ হয়ে গেছে, আর ${formatMoney(after.remaining)} বাকি`, `Saved — 80% of the budget is spent, ${formatMoney(after.remaining)} left`));
        warned = true;
      }
    }
    if (!warned) app.toast(kind === "expense" ? tb("খরচ যোগ হয়েছে", "Expense added") : tb("আয় যোগ হয়েছে", "Income added"), { tone: "success" });
    if (!again) return closeSheet();
    // keep the sheet, the day and the wallet; clear what belongs to the entry just written
    setAdded((n) => n + 1);
    setTitle(""); setAmountText(""); setQty(""); setUnitPrice(""); setCategoryId(null); setPaidText(""); setParty(""); setDueDate(""); setNote(""); setErrors({});
    window.setTimeout(() => {
      formRef.current?.closest("[role=dialog]")?.querySelector<HTMLElement>(".overflow-y-auto")?.scrollTo({ top: 0, behavior: "smooth" });
      formRef.current?.querySelector<HTMLInputElement>("input[inputmode=decimal]")?.focus();
    }, 60);
  };

  const heading = editing ? tb("লেনদেন সম্পাদনা", "Edit entry") : sheet.direction ? tb("নতুন বাকি", "New due") : todo ? tb("খরচে লিখুন", "Write as expense") : tb("নতুন হিসাব", "New entry");
  const amountLabel = useCalc ? tb("মোট (মাপ × একক দাম)", "Total (quantity × unit price)") : income ? tb("কত টাকা এলো", "How much came in") : tb("কত টাকা গেল", "How much went out");

  return (
    <Sheet
      title={heading}
      subtitle={todo ? tb(`“${todo.title}” কেনা হয়ে গেলে খরচ হিসেবে লিখে রাখুন`, `Once “${todo.title}” is bought, write it down as an expense`) : added > 0 ? tb(`এই দফায় ${formatNumber(added)}টি লেখা হয়েছে`, `${formatNumber(added)} written this round`) : undefined}
      onClose={closeSheet}
      footer={
        <div className="flex gap-2.5">
          {!editing && !todo && <Button variant="outline" icon="plus" onClick={() => submit(true)} className="shrink-0 !px-4" aria-label={tb("সংরক্ষণ করে আরেকটি লিখুন", "Save and write another")}>{tb("আরেকটি", "Another")}</Button>}
          <Button onClick={() => submit()} full icon="check">{editing ? tb("পরিবর্তন রাখুন", "Save changes") : tb("সংরক্ষণ করুন", "Save")}</Button>
        </div>
      }
    >
      <form ref={formRef} onSubmit={(ev) => { ev.preventDefault(); submit(); }} className="space-y-5">
        {errors.form && <p role="alert" className="rounded-[14px] bg-rosesoft px-4 py-3 text-[14px] font-medium text-rose">{errors.form}</p>}

        {!editing && !todo && (
          <div role="tablist" aria-label={tb("ধরন", "Type")} className="grid grid-cols-2 gap-2">
            {([["expense", tb("খরচ", "Expense"), "arrow-up-right", "rose"], ["income", tb("আয়", "Income"), "arrow-down-left", "leaf"]] as const).map(([k, label, icon, c]) => (
              <button
                key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => { haptic(); setKind(k); setCategoryId(null); }}
                style={{ ["--c" as string]: `var(--${c})` }}
                className={cx("press flex h-12 items-center justify-center gap-2 rounded-[16px] border text-[15.5px] font-semibold", kind === k ? "border-[var(--c)] bg-[color-mix(in_srgb,var(--c)_13%,var(--solid))] text-[var(--c)] shadow-[inset_0_0_0_1px_var(--c)]" : "border-line bg-solid text-muted")}
              >
                <Icon name={icon} size={18} strokeWidth={2.3} /> {label}
              </button>
            ))}
          </div>
        )}

        <div>
          <AmountField
            label={amountLabel} value={amountText} onChange={setAmountText} error={errors.amount}
            tone={income ? "leaf" : "rose"} autoFocus={!editing}
            display={useCalc ? (amount ? formatMoney(amount, { symbol: false }) : "—") : undefined}
          />
          <button type="button" onClick={() => setUseCalc((v) => !v)} aria-expanded={useCalc} className="mt-1 inline-flex min-h-10 items-center gap-1.5 text-[13.5px] font-semibold text-primary">
            <Icon name={useCalc ? "close" : "scale"} size={16} />
            {useCalc ? tb("সরাসরি পরিমাণ লিখব", "Enter the total directly") : tb("মাপ × একক দাম দিয়ে হিসাব করব", "Work it out from quantity × unit price")}
          </button>
          {useCalc && (
            <div className="anim-rise mt-1 grid grid-cols-[1fr_1fr] gap-3 rounded-[18px] border border-line bg-surface p-3">
              <Field label={tb("মাপ", "Quantity")}>
                <TextInput inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={tb("২.৫", "2.5")} className="num" />
              </Field>
              <Field label={tb("একক", "Unit")}>
                <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
                  <option value="">—</option>
                  {UNITS.map((u) => <option key={u} value={u}>{tn(u)}</option>)}
                </Select>
              </Field>
              <Field label={tb("একক দাম", "Unit price")} className="col-span-2">
                <MoneyInput value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} placeholder="০" />
              </Field>
            </div>
          )}
        </div>

        <Field label={tb("কী বাবদ", "What for")}>
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} onBlur={adoptCategory} enterKeyHint="next" autoCapitalize="sentences"
            placeholder={income ? tb("যেমন: এ মাসের বেতন", "e.g. this month's salary") : tb("যেমন: সবজি, রিকশা ভাড়া", "e.g. vegetables, rickshaw fare")} maxLength={80} />
          {suggestions.length > 0 && (
            <span className="no-scrollbar -mx-5 mt-2 flex gap-1.5 overflow-x-auto px-5" role="group" aria-label={tb("আগে লেখা", "Written before")}>
              {suggestions.map((h) => (
                <button key={h.name} type="button" onClick={() => pickSuggestion(h)} className="press h-9 shrink-0 rounded-full border border-line bg-solid px-3 text-[13.5px] font-medium">{h.name}</button>
              ))}
            </span>
          )}
        </Field>

        <div role="radiogroup" aria-label={tb("ক্যাটাগরি", "Category")}>
          <p className="mb-2 text-[13px] font-semibold text-muted">{tb("ক্যাটাগরি", "Category")}</p>
          <div className="grid grid-cols-4 gap-x-1.5 gap-y-2.5 sm:grid-cols-5">
            {cats.map((c) => {
              const on = effectiveCat === c.id;
              return (
                <button key={c.id} type="button" role="radio" aria-checked={on} onClick={() => { haptic(); setCategoryId(c.id); }} className="press group flex flex-col items-center gap-1 rounded-[16px] px-0.5 py-1.5 text-center">
                  <span className={cx("relative rounded-full transition-shadow", on && "shadow-[0_0_0_2.5px_var(--solid),0_0_0_4.5px_var(--primary)]")}>
                    <CategoryBadge color={c.color} icon={c.icon} size={46} />
                    {on && <span className="absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full bg-primary text-onprimary"><Icon name="check" size={12} strokeWidth={3} /></span>}
                  </span>
                  <span className={cx("line-clamp-2 text-[11.5px] leading-tight", on ? "font-semibold text-primary" : "text-muted")}>{tn(c.name)}</span>
                </button>
              );
            })}
          </div>
          {errors.category && <p role="alert" className="mt-1.5 flex items-center gap-1 text-[13px] font-medium text-rose"><Icon name="alert" size={14} /> {errors.category}</p>}
        </div>

        <DateField label={tb("তারিখ", "Date")} value={date} onChange={setDate} error={errors.date} quick={!editing} />

        {!editing && (
          <div className="space-y-3.5 rounded-[20px] border border-line bg-surface p-4">
            <p className="text-[13px] font-semibold text-muted">{income ? tb("টাকা কি পেয়েছেন?", "Has the money come in?") : tb("টাকা কি দিয়েছেন?", "Has it been paid?")}</p>
            <Segmented
              value={mode}
              onChange={(v) => { haptic(); setMode(v); }}
              options={[
                { value: "full", label: income ? tb("পুরো পেয়েছি", "In full") : tb("পুরো দিয়েছি", "In full") },
                { value: "partial", label: tb("আংশিক", "Part") },
                { value: "none", label: tb("বাকি", "On credit") },
              ]}
            />
            {mode === "partial" && (
              <Field label={income ? tb("এখন কত পেয়েছেন", "Received so far") : tb("এখন কত দিয়েছেন", "Paid so far")} error={errors.paid}>
                <MoneyInput value={paidText} onChange={(e) => setPaidText(e.target.value)} placeholder="০" invalid={!!errors.paid} />
              </Field>
            )}
            {mode !== "none" && (
              <WalletPicker label={income ? tb("কোন ওয়ালেটে জমা", "Into which wallet") : tb("কোন ওয়ালেট থেকে", "From which wallet")} wallets={activeWallets} balances={derived.balances} value={walletId} onChange={setWalletId} error={errors.wallet} />
            )}
            {showDue && (
              <div className="anim-rise grid gap-3 sm:grid-cols-2">
                <Field label={income ? tb("কার কাছে পাবেন", "Who owes you") : tb("কোন দোকান / কাকে দেবেন", "Shop / person you owe")}>
                  <TextInput value={party} onChange={(e) => setParty(e.target.value)} placeholder={tb("যেমন: রহিম স্টোর", "e.g. Rahim Store")} maxLength={60} />
                </Field>
                <Field label={income ? tb("কবে পাওয়ার কথা", "Expected by") : tb("কবে পরিশোধ করবেন", "To be paid by")} error={errors.due}>
                  <TextInput type="date" value={dueDate} min={date} onChange={(e) => setDueDate(e.target.value)} className="num" />
                </Field>
              </div>
            )}
            {amount && amount > 0 ? (
              <p className="rounded-[14px] bg-surface2/70 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-muted" aria-live="polite">
                {remaining > 0
                  ? <>{tb("বাকি থাকবে", "Still owed:")} <b className="num text-rose">{formatMoney(remaining)}</b>{tb(income ? " — মাসের আয়ে পুরোটাই ধরা হবে; ওয়ালেট বদলাবে শুধু " : " — মাসের খরচে পুরোটাই ধরা হবে; ওয়ালেট বদলাবে শুধু ", " — the month counts the full amount; the wallet changes by only ")}<b className="num text-ink">{formatMoney(paid)}</b>{tb("।", ".")}</>
                  : <>{income ? tb("ওয়ালেট বাড়বে", "The wallet goes up by") : tb("ওয়ালেট কমবে", "The wallet goes down by")} <b className="num text-ink">{formatMoney(amount)}</b>{tb("।", ".")}</>}
              </p>
            ) : null}
          </div>
        )}

        {editing && paidSoFar > 0 && (
          <p className="rounded-[14px] bg-surface2/70 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-muted">
            {tb("এই লেনদেনে পরিশোধ হয়েছে", "Paid on this entry so far:")} <b className="num text-ink">{formatMoney(paidSoFar)}</b>{tb("। পরিশোধ বদলাতে বাকির খাতা ব্যবহার করুন; পরিমাণ এর নিচে নামানো যাবে না।", ". Change payments from Dues; the amount cannot go below this.")}
          </p>
        )}

        {editing && showDue && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={income ? tb("কার কাছে পাবেন", "Who owes you") : tb("কোন দোকান / কাকে দেবেন", "Shop / person you owe")}>
              <TextInput value={party} onChange={(e) => setParty(e.target.value)} maxLength={60} />
            </Field>
            <Field label={income ? tb("কবে পাওয়ার কথা", "Expected by") : tb("কবে পরিশোধ করবেন", "To be paid by")} error={errors.due}>
              <TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="num" />
            </Field>
          </div>
        )}

        <div className="rounded-[20px] border border-line bg-surface">
          <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left text-[14.5px] font-semibold">
            <span>{tb("আরও তথ্য", "More details")} <span className="font-normal text-muted">· {showDue ? tb("নোট", "note") : tb("দোকান/ব্যক্তি, নোট", "shop/person, note")}</span></span>
            <Icon name="chevron-down" size={18} className={cx("text-muted transition-transform", more && "rotate-180")} />
          </button>
          {more && (
            <div className="anim-rise space-y-4 px-4 pb-4">
              {!showDue && (
                <Field label={income ? tb("কার কাছ থেকে", "From whom") : tb("দোকান / ব্যক্তি", "Shop / person")}>
                  <TextInput value={party} onChange={(e) => setParty(e.target.value)} placeholder={tb("যেমন: রহিম স্টোর", "e.g. Rahim Store")} maxLength={60} />
                </Field>
              )}
              <Field label={tb("নোট", "Note")}>
                <TextArea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} />
              </Field>
            </div>
          )}
        </div>
        <button type="submit" className="sr-only" tabIndex={-1}>{tb("সংরক্ষণ", "Save")}</button>
      </form>
    </Sheet>
  );
}
