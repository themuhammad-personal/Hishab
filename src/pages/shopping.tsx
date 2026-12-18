import { useMemo } from "react";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, EmptyState, IconButton, Pill, SectionTitle, cx } from "@/components/ui";
import { dueLabel } from "@/lib/dates";
import { displayCatName, displayUnit } from "@/lib/i18n";
import { formatMoney, formatNumber, formatQuantity } from "@/lib/money";
import { useApp } from "@/lib/store";
import type { Todo } from "@/lib/types";

const WEIGHT = { high: 0, normal: 1, low: 2 } as const;

export default function ShoppingPage() {
  const app = useApp();
  const { t } = app;
  const todos = useMemo(() => app.ledger.todos.filter((x) => !x.deletedAt), [app.ledger.todos]);
  const open = todos.filter((x) => !x.done).sort((a, b) => WEIGHT[a.priority] - WEIGHT[b.priority] || a.createdAt - b.createdAt);
  const done = todos.filter((x) => x.done).sort((a, b) => b.updatedAt - a.updatedAt);
  const estimate = open.reduce((s, x) => s + (x.estimate ?? 0), 0);

  return (
    <div>
      <PageHeader
        scene="shopping"
        title={t("কেনার তালিকা", "Bazar & Shopping List")}
        subtitle={open.length
          ? t(`${formatNumber(open.length)}টি বাকি · আনুমানিক ${formatMoney(estimate)}`, `${formatNumber(open.length)} to buy · est. ${formatMoney(estimate)}`)
          : t("বাজারে যাওয়ার আগে লিখে রাখুন", "Jot down your market list before heading out")}
      />
      {open.length === 0 ? (
        <EmptyState
          art="bag"
          title={t("তালিকা ফাঁকা", "Your bazar basket is empty")}
          body={t(
            "নিচের ＋ চেপে বাজারের ফর্দ লিখুন, অথবা মুনশিকে বলুন — “কেনার তালিকায় ২ কেজি চাল”। কেনা হলে এক ট্যাপে খরচে তোলা যাবে।",
            "Tap ＋ below to add items, or ask Munshi. Convert bought items into real expenses in one tap.",
          )}
        />
      ) : (
        <ul className="space-y-2.5">{open.map((x) => <TodoRow key={x.id} todo={x} />)}</ul>
      )}
      {done.length > 0 && (
        <>
          <SectionTitle icon="check">{t("কেনা হয়েছে", "Bought")}</SectionTitle>
          <ul className="space-y-2">{done.map((x) => <TodoRow key={x.id} todo={x} />)}</ul>
        </>
      )}
    </div>
  );
}

function TodoRow({ todo: item }: { todo: Todo }) {
  const app = useApp();
  const { lang, t } = app;
  const cat = app.derived.catById.get(item.categoryId);
  const converted = Boolean(item.convertedTxId && app.derived.txById.get(item.convertedTxId) && !app.derived.txById.get(item.convertedTxId)!.deletedAt);
  const due = item.dueDate && !item.done ? dueLabel(item.dueDate) : null;
  return (
    <li className={cx("glass-card rounded-[16px] border border-line p-3.5 shadow-card", item.done && "opacity-70")}>
      <div className="flex items-center gap-3">
        <button
          type="button" role="checkbox" aria-checked={item.done} aria-label={item.done ? t(`${item.title} আবার খোলা করুন`, `Mark ${item.title} open`) : t(`${item.title} কেনা হয়েছে`, `Mark ${item.title} bought`)}
          onClick={() => app.toggleTodo(item.id)} disabled={converted}
          className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 transition active:scale-90", item.done ? "border-primary bg-primary text-onprimary" : "border-line text-transparent hover:border-primary")}
        >
          <Icon name="check" size={20} strokeWidth={2.6} />
        </button>
        <div className="min-w-0 flex-1">
          <p className={cx("truncate text-[17px] font-semibold", item.done && "line-through decoration-muted/60")}>{item.title}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted">
            {item.qtyMilli ? <span className="num">{formatQuantity(item.qtyMilli)} {displayUnit(item.unit, lang)}</span> : null}
            {item.estimate ? <span className="num">≈ {formatMoney(item.estimate)}</span> : null}
            {cat && <span>{displayCatName(cat.name, lang)}</span>}
          </p>
        </div>
        {!item.done && item.priority === "high" && <Pill tone="bad">{t("জরুরি", "Urgent")}</Pill>}
        {!item.done && item.priority === "low" && <Pill>{t("কম", "Low")}</Pill>}
        {converted && <Pill tone="good"><Icon name="check" size={13} /> {t("খরচে তোলা হয়েছে", "Logged")}</Pill>}
      </div>
      {(due || !item.done) && (
        <div className="mt-2.5 flex items-center justify-between gap-2 pl-14">
          {due ? <Pill tone={due.overdue ? "bad" : due.soon ? "warn" : "neutral"}><Icon name="calendar" size={13} /> {due.text}</Pill> : <span />}
          <div className="flex items-center gap-1">
            {!converted && <Button size="sm" variant="soft" onClick={() => app.openSheet({ type: "entry", todoId: item.id })}>{t("খরচে লিখুন", "Log expense")}</Button>}
            <IconButton icon="edit" label={t("সম্পাদনা", "Edit")} size={18} className="!h-10 !w-10" onClick={() => app.openSheet({ type: "todo", id: item.id })} />
            <IconButton icon="trash" label={t("সরান", "Remove")} size={18} className="!h-10 !w-10 !text-rose" onClick={() => app.deleteTodo(item.id)} />
          </div>
        </div>
      )}
      {item.done && !converted && !due && (
        <div className="mt-2 flex items-center justify-between pl-14">
          <Button size="sm" variant="soft" onClick={() => app.openSheet({ type: "entry", todoId: item.id })}>{t("খরচে লিখুন", "Log expense")}</Button>
          <IconButton icon="trash" label={t("সরান", "Remove")} size={18} className="!h-10 !w-10 !text-rose" onClick={() => app.deleteTodo(item.id)} />
        </div>
      )}
    </li>
  );
}
