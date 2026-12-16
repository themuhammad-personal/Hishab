"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, cx } from "@/components/ui";
import { parseAssistant, type Draft } from "@/lib/assistant";
import { learnExample, type Intent } from "@/lib/intent-model";
import { useApp, type Result } from "@/lib/store";

interface DraftState {
  draft: Draft;
  state: "open" | "done" | "cancelled";
}

interface Msg {
  id: number;
  from: "user" | "bot";
  text: string;
  drafts?: DraftState[];
  suggest?: string[];
  intent?: Intent;
  userText?: string;
}

const KEY = "hishab:assistant:v2";
const EXAMPLES = [
  "আজ বাজারে ৫০০ টাকা খরচ",
  "বেতন পেলাম ৩৫০০০ টাকা",
  "মুদি দোকানে ৮০০ টাকা বাকি",
  "বিকাশে কত টাকা আছে",
  "ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও",
  "এই মাসে কত খরচ হলো",
];

export default function AssistantPage() {
  const app = useApp();
  const router = useRouter();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const seq = useRef(1);
  const lastTxId = useRef<string | null>(null);
  const pendingRef = useRef<string | null>(null); // slot-filling: awaiting just an amount

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as Msg[];
      if (saved.length) {
        // Mount-time hydration from sessionStorage: reading it during render would
        // mismatch the server-rendered empty chat, so state is set in this effect.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setMsgs(saved);
        seq.current = Math.max(...saved.map((m) => m.id)) + 1;
      }
    } catch { /* fresh chat */ }
  }, []);
  useEffect(() => {
    sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30)));
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs]);

  const send = (text: string) => {
    let t = text.trim();
    if (!t) return;
    // Slot-filling follow-up: previous turn asked "পরিমাণটা কত?" and the user
    // answered with just a number — combine with the original command.
    if (pendingRef.current && /^[০-৯0-9][০-৯0-9,.]*\s*(টাকা|taka|tk|হাজার|লাখ)?$/i.test(t)) {
      t = `${pendingRef.current} ${t} টাকা`;
      pendingRef.current = null;
    }
    const reply = parseAssistant(t, app.ledger, app.derived, undefined, { lastTxId: lastTxId.current });
    pendingRef.current = reply.text.startsWith("পরিমাণটা কত") ? t : null;
    const drafts = reply.drafts ?? (reply.draft ? [reply.draft] : []);
    setMsgs((m) => [
      ...m,
      { id: seq.current++, from: "user", text: t },
      {
        id: seq.current++, from: "bot", text: reply.text, suggest: reply.suggest,
        intent: reply.intent, userText: t,
        drafts: drafts.length ? drafts.map((draft) => ({ draft, state: "open" as const })) : undefined,
      },
    ]);
    setInput("");
  };

  const settle = (msgId: number, draftId: string, state: "done" | "cancelled") =>
    setMsgs((m) => m.map((x) => x.id === msgId
      ? { ...x, drafts: x.drafts?.map((ds) => (ds.draft.id === draftId ? { ...ds, state } : ds)) }
      : x));

  const execute = (d: Draft): Result => {
    switch (d.type) {
      case "add": {
        const r = app.addTransaction({
          kind: d.kind, title: d.title, amount: d.amount, categoryId: d.categoryId,
          walletId: d.walletId, date: d.date, paidAmount: d.paid ? d.amount : 0, party: d.party ?? null,
        });
        if (r.ok && r.id) lastTxId.current = r.id;
        return r;
      }
      case "pay": {
        const r = app.addPayment({ txId: d.txId, walletId: d.walletId, amount: d.amount, date: d.date });
        if (r.ok) lastTxId.current = d.txId;
        return r;
      }
      case "delete":
        app.deleteTransaction(d.txId); // store toast carries Undo
        return { ok: true };
      case "edit": {
        const r = app.updateTransaction(d.txId, d.patch);
        if (r.ok) lastTxId.current = d.txId;
        return r;
      }
      case "transfer":
        return app.addTransfer({ fromWalletId: d.fromWalletId, toWalletId: d.toWalletId, amount: d.amount, date: d.date });
      case "budget":
        if (d.categoryId) app.setCategoryBudget(d.monthKey, d.categoryId, d.limit);
        else app.setBudget(d.monthKey, d.limit);
        return { ok: true };
      case "todo-add":
        return app.saveTodo({ title: d.title, categoryId: d.categoryId, estimate: d.estimate, priority: "normal" });
      case "todo-toggle":
        app.toggleTodo(d.todoId);
        return { ok: true };
      case "todo-delete":
        app.deleteTodo(d.todoId);
        return { ok: true };
      case "wallet-save":
        return app.saveWallet({ id: d.walletId, name: d.name, type: d.walletType, openingPoisha: d.openingPoisha, color: d.color });
      case "wallet-archive":
        return app.setWalletArchived(d.walletId, d.archived);
      case "category-save":
        return app.saveCategory({ id: d.categoryId, name: d.name, kind: d.kind, color: d.color, icon: d.icon });
      case "category-archive":
        return app.setCategoryArchived(d.categoryId, d.archived);
      case "settings":
        app.setSettings(d.patch);
        return { ok: true };
      case "navigate":
        router.push(d.path);
        return { ok: true };
    }
  };

  const confirm = (msg: Msg, ds: DraftState) => {
    if (ds.state !== "open") return; // a draft can only be consumed once
    const r = execute(ds.draft);
    // Confirmed = correct understanding. Teach the on-device model this phrasing.
    if (r.ok && msg.intent && msg.userText) learnExample(msg.userText, msg.intent);
    settle(msg.id, ds.draft.id, r.ok ? "done" : "cancelled");
    if (ds.draft.type !== "delete") {
      app.toast(r.ok ? "খাতায় প্রয়োগ হয়েছে" : r.error, { tone: r.ok ? "success" : "error" });
    }
  };

  const danger = (d: Draft) => d.type === "delete" || d.type === "todo-delete";

  return (
    <div className="flex min-h-[calc(100dvh-9rem)] flex-col">
      <PageHeader title="সহকারী" subtitle="লিখে বলুন, আমি খসড়া করে দিই — আপনি নিশ্চিত করলে তবেই খাতায় উঠবে" />

      <div className="mb-3 flex items-center gap-2 rounded-2xl bg-primarysoft px-3.5 py-2.5 text-[13px] font-medium text-primary">
        <Icon name="lock" size={16} /> অফলাইন মোড — ছোট্ট মডেলটা আপনার ফোনেই চলে, লেখা কোথাও পাঠানো হয় না
      </div>

      <div className="flex-1 space-y-3" aria-live="polite">
        {msgs.length === 0 && (
          <div className="rounded-[22px] border border-dashed border-line p-5">
            <p className="text-[16px] font-bold">যেমন লিখতে পারেন</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => setInput(e)} className="min-h-11 rounded-[14px] border border-line bg-surface px-3.5 text-left text-[14.5px] hover:bg-surface2">{e}</button>
              ))}
            </div>
            <p className="mt-4 text-[13px] leading-relaxed text-muted">
              বাংলা, Banglish দুটোই চলবে। এডিট: “বাজারের হিসাবটা ৫৫০ টাকা করো”। বাকি শোধ: “রহিম স্টোরে ৫০০ টাকা পরিশোধ বিকাশ থেকে”।
              বাজেট: “এই মাসের বাজেট ৩০০০০ টাকা”। অস্পষ্ট হলে আমি আন্দাজ না করে জিজ্ঞেস করব।
            </p>
          </div>
        )}
        {msgs.map((m) => (
          <div key={m.id} className={cx("flex", m.from === "user" ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[88%] rounded-[20px] px-4 py-3 text-[15.5px] leading-relaxed", m.from === "user" ? "rounded-br-md bg-primary text-onprimary" : "rounded-bl-md border border-line bg-surface shadow-card")}>
              <p>{m.text}</p>
              {m.suggest && m.suggest.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {m.suggest.map((s) => <button key={s} type="button" onClick={() => send(s)} className="min-h-10 rounded-xl bg-primarysoft px-3 text-[13.5px] font-semibold text-primary">{s}</button>)}
                </div>
              )}
              {m.drafts?.map((ds) => (
                <div key={ds.draft.id} className="mt-3 overflow-hidden rounded-2xl border border-line bg-paper">
                  <p className="flex items-center gap-2 border-b border-line bg-surface2 px-3.5 py-2 text-[13px] font-bold">
                    <Icon name={danger(ds.draft) ? "trash" : "edit"} size={15} /> {ds.draft.summary} · খসড়া
                  </p>
                  <dl className="divide-y divide-line/70">
                    {ds.draft.lines.map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-4 px-3.5 py-2 text-[14.5px]"><dt className="text-muted">{k}</dt><dd className="num text-right font-semibold">{v}</dd></div>
                    ))}
                  </dl>
                  {ds.state === "open" ? (
                    <div className="flex gap-2 p-3">
                      <Button size="sm" variant="outline" full onClick={() => settle(m.id, ds.draft.id, "cancelled")}>বাতিল</Button>
                      <Button size="sm" variant={danger(ds.draft) ? "danger" : "primary"} full icon="check" onClick={() => confirm(m, ds)}>নিশ্চিত করুন</Button>
                    </div>
                  ) : (
                    <p className={cx("px-3.5 py-2.5 text-[13.5px] font-semibold", ds.state === "done" ? "text-primary" : "text-muted")}>{ds.state === "done" ? "✓ খাতায় প্রয়োগ হয়েছে" : "বাতিল করা হয়েছে — কিছু বদলায়নি"}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] mt-4 lg:bottom-3 flex items-end gap-2 rounded-[22px] border border-line bg-surface p-2 shadow-card">
        <textarea
          value={input} onChange={(e) => setInput(e.target.value)} rows={1} maxLength={300} aria-label="বার্তা লিখুন"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
          placeholder="যেমন: আজ বাজারে ৫০০ টাকা খরচ" className="max-h-32 min-h-12 flex-1 resize-none bg-transparent px-3 py-3 text-[16px] focus:outline-none"
        />
        <button type="submit" aria-label="পাঠান" disabled={!input.trim()} className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-onprimary transition active:scale-90 disabled:opacity-40">
          <Icon name="arrow-up-right" />
        </button>
      </form>
    </div>
  );
}
