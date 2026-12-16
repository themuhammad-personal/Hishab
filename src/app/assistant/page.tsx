"use client";

import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, cx } from "@/components/ui";
import { parseAssistant, type Draft } from "@/lib/assistant";
import { useApp } from "@/lib/store";

interface Msg {
  id: number;
  from: "user" | "bot";
  text: string;
  draft?: Draft;
  state?: "open" | "done" | "cancelled";
  suggest?: string[];
}

const KEY = "hishab:assistant";
const EXAMPLES = ["আজ বাজারে ৫০০ টাকা খরচ", "গতকাল বিকাশে ১২০ টাকা রিকশা ভাড়া", "বেতন পেলাম ৩৫০০০ টাকা", "মুদি দোকানে ৮০০ টাকা বাকি"];

export default function AssistantPage() {
  const app = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const seq = useRef(1);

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
    const t = text.trim();
    if (!t) return;
    const reply = parseAssistant(t, app.ledger, app.derived);
    setMsgs((m) => [
      ...m,
      { id: seq.current++, from: "user", text: t },
      { id: seq.current++, from: "bot", text: reply.text, draft: reply.draft, state: reply.draft ? "open" : undefined, suggest: reply.suggest },
    ]);
    setInput("");
  };

  const settle = (id: number, state: "done" | "cancelled") => setMsgs((m) => m.map((x) => (x.id === id ? { ...x, state } : x)));

  const confirm = (msg: Msg) => {
    const d = msg.draft;
    if (!d || msg.state !== "open") return; // a draft can only be consumed once
    settle(msg.id, "done");
    if (d.type === "add") {
      const r = app.addTransaction({ kind: d.kind, title: d.title, amount: d.amount, categoryId: d.categoryId, walletId: d.walletId, date: d.date, paidAmount: d.paid ? d.amount : 0 });
      app.toast(r.ok ? "খাতায় যোগ হয়েছে" : r.error, { tone: r.ok ? "success" : "error" });
    } else if (d.type === "pay") {
      const r = app.addPayment({ txId: d.txId, walletId: d.walletId, amount: d.amount, date: d.date });
      app.toast(r.ok ? "পরিশোধ যোগ হয়েছে" : r.error, { tone: r.ok ? "success" : "error" });
    } else {
      app.deleteTransaction(d.txId);
    }
  };

  return (
    <div className="flex min-h-[calc(100dvh-9rem)] flex-col">
      <PageHeader title="সহকারী" subtitle="লিখে বলুন, আমি খসড়া করে দিই — আপনি নিশ্চিত করলে তবেই খাতায় উঠবে" />

      <div className="mb-3 flex items-center gap-2 rounded-2xl bg-primarysoft px-3.5 py-2.5 text-[13px] font-medium text-primary">
        <Icon name="lock" size={16} /> অফলাইন মোড — আপনার লেখা কোথাও পাঠানো হয় না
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
            <p className="mt-4 text-[13px] leading-relaxed text-muted">বাকি শোধ করতে: “রহিম স্টোরে ৫০০ টাকা পরিশোধ বিকাশ থেকে”। মুছতে: “চা ৩০ টাকা মুছুন”। একাধিক সংখ্যা বা অস্পষ্ট নাম হলে আমি আন্দাজ না করে জিজ্ঞেস করব।</p>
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
              {m.draft && (
                <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-paper">
                  <p className="flex items-center gap-2 border-b border-line bg-surface2 px-3.5 py-2 text-[13px] font-bold">
                    <Icon name={m.draft.type === "delete" ? "trash" : "edit"} size={15} /> {m.draft.summary} · খসড়া
                  </p>
                  <dl className="divide-y divide-line/70">
                    {m.draft.lines.map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-4 px-3.5 py-2 text-[14.5px]"><dt className="text-muted">{k}</dt><dd className="num text-right font-semibold">{v}</dd></div>
                    ))}
                  </dl>
                  {m.state === "open" ? (
                    <div className="flex gap-2 p-3">
                      <Button size="sm" variant="outline" full onClick={() => settle(m.id, "cancelled")}>বাতিল</Button>
                      <Button size="sm" variant={m.draft.type === "delete" ? "danger" : "primary"} full icon="check" onClick={() => confirm(m)}>নিশ্চিত করুন</Button>
                    </div>
                  ) : (
                    <p className={cx("px-3.5 py-2.5 text-[13.5px] font-semibold", m.state === "done" ? "text-primary" : "text-muted")}>{m.state === "done" ? "✓ খাতায় প্রয়োগ হয়েছে" : "বাতিল করা হয়েছে — কিছু বদলায়নি"}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="sticky bottom-3 mt-4 flex items-end gap-2 rounded-[22px] border border-line bg-surface p-2 shadow-card">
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
