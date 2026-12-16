import { useMemo } from "react";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, EmptyState, IconButton, Pill, SectionTitle, cx } from "@/components/ui";
import { dueLabel } from "@/lib/dates";
import { formatMoney, formatNumber, formatQuantity } from "@/lib/money";
import { useApp } from "@/lib/store";
import type { Todo } from "@/lib/types";

const WEIGHT = { high: 0, normal: 1, low: 2 } as const;

export default function ShoppingPage() {
  const app = useApp();
  const todos = useMemo(() => app.ledger.todos.filter((t) => !t.deletedAt), [app.ledger.todos]);
  const open = todos.filter((t) => !t.done).sort((a, b) => WEIGHT[a.priority] - WEIGHT[b.priority] || a.createdAt - b.createdAt);
  const done = todos.filter((t) => t.done).sort((a, b) => b.updatedAt - a.updatedAt);
  const estimate = open.reduce((s, t) => s + (t.estimate ?? 0), 0);

  return (
    <div>
      <PageHeader scene="shopping" title="কেনার তালিকা" subtitle={open.length ? `${formatNumber(open.length)}টি বাকি · আনুমানিক ${formatMoney(estimate)}` : "বাজারে যাওয়ার আগে লিখে রাখুন"} />
      {open.length === 0 ? (
        <EmptyState icon="basket" title="তালিকা ফাঁকা" body="বাজারের ফর্দ এখানে লিখুন। কেনা হলে এক চাপে খরচের খাতায় তুলে ফেলা যাবে।" action={<Button icon="plus" onClick={() => app.openSheet({ type: "todo" })}>আইটেম যোগ করুন</Button>} />
      ) : (
        <ul className="space-y-2.5">{open.map((t) => <TodoRow key={t.id} todo={t} />)}</ul>
      )}
      {done.length > 0 && (
        <>
          <SectionTitle>কেনা হয়েছে</SectionTitle>
          <ul className="space-y-2">{done.map((t) => <TodoRow key={t.id} todo={t} />)}</ul>
        </>
      )}
    </div>
  );
}

function TodoRow({ todo: t }: { todo: Todo }) {
  const app = useApp();
  const cat = app.derived.catById.get(t.categoryId);
  const converted = Boolean(t.convertedTxId && app.derived.txById.get(t.convertedTxId) && !app.derived.txById.get(t.convertedTxId)!.deletedAt);
  const due = t.dueDate && !t.done ? dueLabel(t.dueDate) : null;
  return (
    <li className={cx("rounded-[14px] border border-line bg-surface p-3.5 shadow-card", t.done && "opacity-70")}>
      <div className="flex items-center gap-3">
        <button
          type="button" role="checkbox" aria-checked={t.done} aria-label={t.done ? `${t.title} আবার খোলা করুন` : `${t.title} কেনা হয়েছে`}
          onClick={() => app.toggleTodo(t.id)} disabled={converted}
          className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 transition active:scale-90", t.done ? "border-primary bg-primary text-onprimary" : "border-line text-transparent hover:border-primary")}
        >
          <Icon name="check" size={20} strokeWidth={2.6} />
        </button>
        <div className="min-w-0 flex-1">
          <p className={cx("truncate text-[17px] font-semibold", t.done && "line-through decoration-muted/60")}>{t.title}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted">
            {t.qtyMilli ? <span className="num">{formatQuantity(t.qtyMilli)} {t.unit ?? ""}</span> : null}
            {t.estimate ? <span className="num">≈ {formatMoney(t.estimate)}</span> : null}
            {cat && <span>{cat.name}</span>}
          </p>
        </div>
        {!t.done && t.priority === "high" && <Pill tone="bad">জরুরি</Pill>}
        {!t.done && t.priority === "low" && <Pill>কম</Pill>}
        {converted && <Pill tone="good"><Icon name="check" size={13} /> খরচে তোলা হয়েছে</Pill>}
      </div>
      {(due || !t.done) && (
        <div className="mt-2.5 flex items-center justify-between gap-2 pl-14">
          {due ? <Pill tone={due.overdue ? "bad" : due.soon ? "warn" : "neutral"}><Icon name="calendar" size={13} /> {due.text}</Pill> : <span />}
          <div className="flex items-center gap-1">
            {!converted && <Button size="sm" variant="soft" onClick={() => app.openSheet({ type: "entry", todoId: t.id })}>খরচে লিখুন</Button>}
            <IconButton icon="edit" label="সম্পাদনা" size={18} className="!h-10 !w-10" onClick={() => app.openSheet({ type: "todo", id: t.id })} />
            <IconButton icon="trash" label="সরান" size={18} className="!h-10 !w-10 !text-rose" onClick={() => app.deleteTodo(t.id)} />
          </div>
        </div>
      )}
      {t.done && !converted && !due && (
        <div className="mt-2 flex items-center justify-between pl-14">
          <Button size="sm" variant="soft" onClick={() => app.openSheet({ type: "entry", todoId: t.id })}>খরচে লিখুন</Button>
          <IconButton icon="trash" label="সরান" size={18} className="!h-10 !w-10 !text-rose" onClick={() => app.deleteTodo(t.id)} />
        </div>
      )}
    </li>
  );
}
