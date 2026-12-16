"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useBackClose } from "@/lib/backstack";
import { makeBackup } from "@/lib/backup";
import { downloadText, dueIcs, transactionsCsv } from "@/lib/csv";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { parseAssistant, type Draft } from "@/lib/assistant";
import { learnExample, type Intent } from "@/lib/intent-model";
import { promptInstall } from "@/lib/install";
import { useApp, type Result } from "@/lib/store";
import { remainingOf } from "@/lib/accounting";
import { Icon } from "./Icon";
import { Button, cx } from "./ui";

interface DraftState {
  draft: Draft;
  state: "open" | "done" | "cancelled";
  note?: string;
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

const KEY = "hishab:assistant:v3";
let lastId = 0;
/** Monotonic, unique message id (survives reloads because it is time-based). */
const nextId = () => (lastId = Math.max(lastId + 1, Date.now()));
const STARTERS = [
  "আজ বাজারে ৫০০ টাকা খরচ",
  "বেতন পেলাম ৩৫০০০ টাকা",
  "মুদি দোকানে ৮০০ টাকা বাকি ১৫ তারিখে দেব",
  "এই মাসে কত খরচ হলো",
  "গত মাসের রিপোর্ট দেখাও",
  "বিকাশে কত টাকা আছে",
];

const GROUPS: { title: string; icon: string; items: string[] }[] = [
  { title: "হিসাব লেখা", icon: "plus", items: ["রিকশা ভাড়া ৬০ টাকা", "বাজার ২০০০ টাকা নোট: মাসের বাজার", "রহিম স্টোরে ৫০০ টাকা শোধ করলাম"] },
  { title: "ঠিক করা ও ফেরানো", icon: "edit", items: ["বাজারের হিসাবটা ৫৫০ টাকা করো", "শেষ হিসাবটা মুছে দাও", "মোছা হিসাবটা ফিরিয়ে আনো"] },
  { title: "ওয়ালেট ও বাজেট", icon: "wallet", items: ["ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও", "নগদের ব্যালান্স ৩২০০ টাকা ঠিক করো", "এই মাসের বাজেট ৩০০০০ টাকা"] },
  { title: "খোঁজা ও দেখা", icon: "search", items: ["চাল খুঁজে দাও", "বাকির খাতা খোলো", "সর্বশেষ ৫টি লেনদেন দেখাও"] },
  { title: "অ্যাপ নিয়ন্ত্রণ", icon: "settings", items: ["ডার্ক মোড চালু করো", "ব্যাকআপ ডাউনলোড করো", "এখনই সিঙ্ক করো"] },
];

type SR = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void;
};

const isDanger = (d: Draft) =>
  d.type === "delete" || d.type === "todo-delete" ||
  (d.type === "action" && (d.action.k === "reset" || d.action.k === "delete-payment" || d.action.k === "delete-transfer")) ||
  (d.type === "wallet-archive" && d.archived) || (d.type === "category-archive" && d.archived);

function draftIcon(d: Draft): string {
  switch (d.type) {
    case "add": return "plus";
    case "pay": return "check";
    case "delete": case "todo-delete": return "trash";
    case "edit": case "wallet-save": case "category-save": return "edit";
    case "transfer": return "swap";
    case "budget": return "target";
    case "todo-add": case "todo-toggle": return "basket";
    case "wallet-archive": case "category-archive": return "shield";
    case "settings": return "settings";
    case "navigate": return "arrow-up-right";
    case "action":
      switch (d.action.k) {
        case "restore-tx": return "undo";
        case "export": return "download";
        case "sync": return "refresh";
        case "reset": return "alert";
        case "reminder": return "calendar";
        case "copy-key": return "key";
        case "install": return "smartphone";
        default: return "sparkle";
      }
  }
}

/** The assistant: one panel reachable from every screen, state kept while you move around the app. */
export function AssistantHost() {
  const app = useApp();
  const { assistantOpen, closeAssistant } = app;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Msg[];
      if (Array.isArray(saved) && saved.length) {
        // Mount-time hydration from localStorage: reading it during render would
        // mismatch the server-rendered empty chat, so it is applied in this effect.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setMsgs(saved);
        lastId = Math.max(lastId, ...saved.map((m) => m.id));
      }
    } catch { /* fresh chat */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify(msgs.slice(-40))); } catch { /* storage full: chat is disposable */ }
  }, [msgs, loaded]);

  if (!assistantOpen) return null;
  return <Panel msgs={msgs} setMsgs={setMsgs} onClose={closeAssistant} />;
}

function Panel({ msgs, setMsgs, onClose }: {
  msgs: Msg[]; setMsgs: React.Dispatch<React.SetStateAction<Msg[]>>; onClose: () => void;
}) {
  const app = useApp();
  const router = useRouter();
  const [input, setInput] = useState(app.assistantSeed);
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastTxId = useRef<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const recRef = useRef<SR | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [voiceOk] = useState(() => typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window));

  useBackClose(true, onClose);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => { if (window.matchMedia("(pointer:fine)").matches) inputRef.current?.focus(); }, 120);
    const pending = timers.current;
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      clearTimeout(t);
      pending.forEach(clearTimeout);
      recRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, thinking]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [input]);

  const settle = useCallback((msgId: number, draftId: string, state: "done" | "cancelled", note?: string) =>
    setMsgs((m) => m.map((x) => x.id === msgId
      ? { ...x, drafts: x.drafts?.map((ds) => (ds.draft.id === draftId ? { ...ds, state, note } : ds)) }
      : x)), [setMsgs]);

  /** Runs a draft against the app. Everything the UI can do goes through the same store functions. */
  const execute = useCallback((d: Draft): Result & { leave?: boolean; note?: string; later?: () => void } => {
    switch (d.type) {
      case "add": {
        const r = app.addTransaction({
          kind: d.kind, title: d.title, amount: d.amount, categoryId: d.categoryId,
          walletId: d.walletId, date: d.date, paidAmount: d.paid ? d.amount : 0, party: d.party ?? null,
          dueDate: d.dueDate ?? null, note: d.note ?? null,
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
        app.deleteTransaction(d.txId);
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
        return app.saveTodo({ title: d.title, categoryId: d.categoryId, estimate: d.estimate, priority: d.priority ?? "normal" });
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
        return { ok: true, later: () => router.push(d.path) };
      case "action": {
        const a = d.action;
        switch (a.k) {
          case "month":
            return { ok: true, later: () => { app.setMonth(a.monthKey); router.push(a.path); } };
          case "sheet":
            // the panel closes first, then the form opens — two overlays never fight over Back
            return { ok: true, later: () => (a.sheet === "entry" ? app.openSheet({ type: "entry", kind: a.kind, direction: a.direction }) : app.openSheet({ type: a.sheet })) };
          case "restore-tx":
            app.restoreTransaction(a.txId);
            lastTxId.current = a.txId;
            return { ok: true };
          case "delete-payment":
            app.deletePayment(a.paymentId);
            return { ok: true };
          case "delete-transfer":
            app.deleteTransfer(a.transferId);
            return { ok: true };
          case "todo-convert": {
            const todo = app.ledger.todos.find((t) => t.id === a.todoId);
            if (!todo) return { ok: false, error: "আইটেমটি পাওয়া যায়নি" };
            const r = app.addTransaction({
              kind: "expense", title: todo.title, amount: a.amount, categoryId: todo.categoryId, walletId: a.walletId,
              date: a.date, paidAmount: a.paid ? a.amount : 0, qtyMilli: todo.qtyMilli ?? null, unit: todo.unit ?? null, sourceTodoId: todo.id,
            });
            if (r.ok && r.id) lastTxId.current = r.id;
            return r;
          }
          case "export": {
            const stamp = new Date().toISOString().slice(0, 10);
            if (a.what === "backup") downloadText(`hishab-backup-${stamp}.json`, "application/json", JSON.stringify(makeBackup(app.ledger), null, 2));
            else if (a.what === "csv-all") downloadText("hishab-all.csv", "text/csv", transactionsCsv(app.ledger, app.derived));
            else downloadText(`hishab-${app.month}.csv`, "text/csv", transactionsCsv(app.ledger, app.derived, app.month));
            return { ok: true, note: "ডাউনলোড শুরু হয়েছে" };
          }
          case "reminder": {
            const tx = app.derived.txById.get(a.txId);
            if (!tx?.dueDate) return { ok: false, error: "শেষ তারিখ পাওয়া যায়নি" };
            const income = tx.kind === "income";
            downloadText(`hishab-due-${tx.dueDate}.ics`, "text/calendar",
              dueIcs(`${income ? "পাওনা আদায়" : "বাকি পরিশোধ"}: ${tx.party || tx.title}`, tx.dueDate,
                `বাকি ${formatMoney(remainingOf(app.derived, tx))} · শেষ তারিখ ${formatDate(tx.dueDate)}`));
            return { ok: true, note: "ক্যালেন্ডার ফাইল তৈরি হয়েছে" };
          }
          case "sync":
            app.syncNow();
            return { ok: true, note: "সিঙ্ক শুরু হয়েছে" };
          case "copy-key":
            navigator.clipboard?.writeText(app.ledgerId).then(
              () => app.toast("সিঙ্ক কী কপি হয়েছে", { tone: "success" }),
              () => app.toast("কপি করা যায়নি — সেটিংস থেকে দেখে নিন", { tone: "error" }),
            );
            return { ok: true };
          case "install":
            void promptInstall();
            return { ok: true };
          case "clear-chat":
            setMsgs([]);
            return { ok: true };
          case "reset":
            return {
              ok: true, note: "নিশ্চিতকরণ ডায়ালগ খুলেছে",
              later: () => app.askConfirm({
                title: "সব ডেটা মুছে ফেলবেন?",
                body: "খাতা সম্পূর্ণ খালি হবে। মোছার আগে একটি নিরাপত্তা কপি রাখা হবে (সেটিংস থেকে ফেরানো যায়)।",
                confirmLabel: "সব মুছুন", danger: true, typeToConfirm: "মুছুন",
                onConfirm: () => { app.resetAll(); app.toast("খাতা খালি করা হয়েছে", { tone: "success" }); },
              }),
            };
        }
      }
    }
  }, [app, router, setMsgs]);

  const run = useCallback((msg: Msg, ds: DraftState) => {
    const r = execute(ds.draft);
    // Confirmed = correct understanding. Teach the on-device model this phrasing.
    if (r.ok && msg.intent && msg.userText && !ds.draft.auto) learnExample(msg.userText, msg.intent);
    settle(msg.id, ds.draft.id, r.ok ? "done" : "cancelled", r.ok ? r.note : r.error);
    if (!r.ok) app.toast(r.error, { tone: "error" });
    else if (!ds.draft.auto && ds.draft.type !== "delete") app.toast("খাতায় প্রয়োগ হয়েছে", { tone: "success" });
    if (r.ok && r.leave) timers.current.push(setTimeout(onClose, 380));
    if (r.ok && r.later) {
      const later = r.later;
      onClose();
      setTimeout(later, 280); // deliberately untracked: it must outlive the panel
    }
  }, [app, execute, settle, onClose]);

  const runRef = useRef(run);
  useEffect(() => { runRef.current = run; });

  const send = useCallback((raw: string) => {
    let t = raw.trim();
    if (!t || thinking) return;
    if (pendingRef.current && /^[০-৯0-9][০-৯0-9,.]*\s*(টাকা|taka|tk|হাজার|লাখ)?$/i.test(t)) {
      t = `${pendingRef.current} ${t} টাকা`;
      pendingRef.current = null;
    }
    const reply = parseAssistant(t, app.ledger, app.derived, undefined, { lastTxId: lastTxId.current });
    pendingRef.current = reply.text.startsWith("পরিমাণটা কত") ? t : null;
    const drafts = reply.drafts ?? (reply.draft ? [reply.draft] : []);
    const userId = nextId();
    const botId = nextId();
    setMsgs((m) => [...m, { id: userId, from: "user", text: t }]);
    setInput("");
    setThinking(true);
    timers.current.push(setTimeout(() => {
      const bot: Msg = {
        id: botId, from: "bot", text: reply.text, suggest: reply.suggest, intent: reply.intent, userText: t,
        drafts: drafts.length ? drafts.map((draft) => ({ draft, state: "open" as const })) : undefined,
      };
      setMsgs((m) => [...m, bot]);
      setThinking(false);
      // harmless, reversible commands just happen — no extra tap
      for (const ds of bot.drafts ?? []) if (ds.draft.auto) runRef.current(bot, ds);
    }, 340));
  }, [app.ledger, app.derived, setMsgs, thinking]);

  const confirmAll = (msg: Msg) => {
    for (const ds of msg.drafts ?? []) if (ds.state === "open") run(msg, ds);
  };

  const toggleMic = () => {
    if (listening) return recRef.current?.stop();
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "bn-BD";
    rec.interimResults = true;
    rec.continuous = false;
    let finalText = "";
    rec.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      finalText = text;
      setInput(text);
    };
    rec.onerror = () => { setListening(false); app.toast("মাইক্রোফোন ব্যবহার করা যায়নি", { tone: "error" }); };
    rec.onend = () => { setListening(false); if (finalText.trim()) send(finalText); };
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const lastSuggest = [...msgs].reverse().find((m) => m.from === "bot")?.suggest;
  const chips = (lastSuggest && lastSuggest.length ? lastSuggest : STARTERS).slice(0, 6);

  return (
    <div className="fixed inset-0 z-[55]">
      <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={onClose} aria-hidden="true" />
      <section
        role="dialog" aria-modal="true" aria-label="হিসাব সহকারী"
        className="anim-sheet assistant-panel absolute inset-x-0 bottom-0 flex h-[92dvh] flex-col overflow-hidden rounded-t-[28px] bg-paper shadow-2xl md:inset-y-4 md:left-auto md:right-4 md:h-auto md:w-[440px] md:rounded-[28px]"
      >
        <header className="flex items-center gap-3 border-b border-line px-4 pb-3 pt-4">
          <span className="assistant-orb grid h-11 w-11 shrink-0 place-items-center rounded-full text-onprimary"><Icon name="sparkle" size={21} /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[18px] font-bold leading-tight">সহকারী</h2>
            <p className="flex items-center gap-1 truncate text-[12.5px] text-muted"><Icon name="lock" size={12} /> ফোনেই চলে · আপনার লেখা বাইরে যায় না</p>
          </div>
          {msgs.length > 0 && (
            <button type="button" onClick={() => { setMsgs([]); pendingRef.current = null; }} aria-label="নতুন চ্যাট শুরু করুন" title="নতুন চ্যাট" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface2">
              <Icon name="refresh" size={19} />
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="সহকারী বন্ধ করুন" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface2"><Icon name="close" /></button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
          {msgs.length === 0 && (
            <div className="anim-rise">
              <p className="text-[22px] font-bold leading-snug tracking-tight">কী করতে চান?<br /><span className="text-muted">বাংলায় বলুন, আমি করে দিচ্ছি।</span></p>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted">অ্যাপে হাতে যা যা করা যায় — সবই এখানে লিখে বা বলে করা যায়। টাকার অঙ্ক বদলের মতো কাজ আগে খসড়া হয়ে আপনার সম্মতির অপেক্ষায় থাকে।</p>
              <div className="mt-5 space-y-4">
                {GROUPS.map((g) => (
                  <div key={g.title}>
                    <p className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold uppercase tracking-wide text-muted"><Icon name={g.icon} size={14} /> {g.title}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {g.items.map((e) => (
                        <button key={e} type="button" onClick={() => send(e)} className="min-h-10 rounded-full border border-line bg-surface px-3.5 text-left text-[14px] transition hover:bg-surface2 active:scale-[0.97]">{e}</button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {msgs.map((m) => {
            const open = (m.drafts ?? []).filter((x) => x.state === "open");
            return (
              <div key={m.id} className={cx("flex", m.from === "user" ? "justify-end" : "justify-start")}>
                <div className={cx("max-w-[90%] px-4 py-2.5 text-[15.5px] leading-relaxed", m.from === "user" ? "rounded-[20px] rounded-br-md bg-primary text-onprimary" : "rounded-[20px] rounded-bl-md border border-line bg-surface shadow-card")}>
                  <p className="whitespace-pre-line">{m.text}</p>
                  {m.drafts?.map((ds) => (
                    <div key={ds.draft.id} className={cx("mt-3 overflow-hidden rounded-2xl border bg-paper", isDanger(ds.draft) ? "border-rose/40" : "border-line")}>
                      <p className={cx("flex items-center gap-2 border-b px-3.5 py-2 text-[13px] font-bold", isDanger(ds.draft) ? "border-rose/30 bg-rosesoft text-rose" : "border-line bg-surface2")}>
                        <Icon name={draftIcon(ds.draft)} size={15} /> {ds.draft.summary}
                      </p>
                      <dl className="divide-y divide-line/70">
                        {ds.draft.lines.map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-4 px-3.5 py-2 text-[14.5px]"><dt className="text-muted">{k}</dt><dd className="num text-right font-semibold">{v}</dd></div>
                        ))}
                      </dl>
                      {ds.state === "open" ? (
                        <div className="flex gap-2 p-3">
                          <Button size="sm" variant="outline" full onClick={() => settle(m.id, ds.draft.id, "cancelled")}>বাতিল</Button>
                          <Button size="sm" variant={isDanger(ds.draft) ? "danger" : "primary"} full icon="check" onClick={() => run(m, ds)}>নিশ্চিত করুন</Button>
                        </div>
                      ) : (
                        <p className={cx("px-3.5 py-2.5 text-[13.5px] font-semibold", ds.state === "done" ? "text-primary" : "text-muted")}>
                          {ds.state === "done" ? `✓ ${ds.note ?? "সম্পন্ন হয়েছে"}` : ds.note ? `✕ ${ds.note}` : "বাতিল করা হয়েছে"}
                        </p>
                      )}
                    </div>
                  ))}
                  {open.length > 1 && (
                    <Button size="sm" full className="mt-3" icon="check" onClick={() => confirmAll(m)}>সবগুলো নিশ্চিত করুন ({open.length})</Button>
                  )}
                </div>
              </div>
            );
          })}

          {thinking && (
            <div className="flex justify-start" aria-label="সহকারী ভাবছে">
              <div className="flex items-center gap-1.5 rounded-[20px] rounded-bl-md border border-line bg-surface px-4 py-3.5">
                {[0, 1, 2].map((i) => <span key={i} className="typing-dot h-2 w-2 rounded-full bg-muted" style={{ animationDelay: `${i * 0.16}s` }} />)}
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t border-line bg-paper px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
          <div className="no-scrollbar -mx-3 mb-2 flex gap-1.5 overflow-x-auto px-3">
            {chips.map((c) => (
              <button key={c} type="button" onClick={() => send(c)} className="min-h-9 shrink-0 rounded-full bg-primarysoft px-3.5 text-[13.5px] font-semibold text-primary transition active:scale-95">{c}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-end gap-2 rounded-[24px] border border-line bg-surface p-1.5 pl-4 transition focus-within:border-primary">
            <textarea
              ref={inputRef} value={input} rows={1} enterKeyHint="send"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } }}
              placeholder={listening ? "শুনছি… বলুন" : "যেমন: আজ বাজারে ৫০০ টাকা খরচ"}
              aria-label="সহকারীকে লিখুন"
              className="max-h-[132px] min-h-11 flex-1 resize-none bg-transparent py-2.5 text-[16px] leading-snug outline-none placeholder:text-muted"
            />
            {voiceOk && (
              <button type="button" onClick={toggleMic} aria-label={listening ? "শোনা বন্ধ করুন" : "বলে লিখুন"} aria-pressed={listening}
                className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-full transition", listening ? "mic-live bg-rose text-paper" : "text-muted hover:bg-surface2")}>
                <Icon name={listening ? "stop" : "mic"} size={20} />
              </button>
            )}
            <button type="submit" disabled={!input.trim() || thinking} aria-label="পাঠান"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-onprimary transition enabled:active:scale-90 disabled:opacity-35">
              <Icon name="arrow-up" size={21} strokeWidth={2.4} />
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
