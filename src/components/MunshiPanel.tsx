import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { remainingOf } from "@/lib/accounting";
import { useBackClose } from "@/lib/backstack";
import { downloadText, dueIcs } from "@/lib/csv";
import { formatDate, greeting } from "@/lib/dates";
import { converse, reviseWaitingDraft, startersFor, yesNo, type DialogueState } from "@/lib/dialogue";
import { learnExample, type Intent } from "@/lib/intent-model";
import { promptInstall } from "@/lib/install";
import { formatMoney, formatNumber, lineTotal } from "@/lib/money";
import type { Draft } from "@/lib/assistant";
import { useApp, type Result } from "@/lib/store";
import { Icon } from "./Icon";
import { MunshiFace } from "./Munshi";
import { Art, Button, cx } from "./ui";

interface DraftState {
  draft: Draft;
  state: "open" | "done" | "cancelled";
  note?: string;
}

export interface Msg {
  id: number;
  from: "user" | "bot";
  text: string;
  drafts?: DraftState[];
  suggest?: string[];
  intent?: Intent;
  userText?: string;
}

let lastId = 0;
const nextId = () => (lastId = Math.max(lastId + 1, Date.now()));

/** Categorized Bangla + Banglish examples shown on a clean Munshi desk. */
const SKILLS: { title: string; icon: string; items: string[] }[] = [
  { title: "হিসাব লেখা", icon: "pen", items: ["রিকশা ভাড়া ৬০ টাকা", "১০০০ টাকার বাজার, ৬০০ দিলাম", "২ কেজি চাল ১৬০ টাকা"] },
  { title: "বাকি ও শোধ", icon: "receipt", items: ["মুদি দোকানে ৮০০ টাকা বাকি ১৫ তারিখে দেব", "রহিম স্টোরে ৫০০ টাকা শোধ করলাম", "কোন বাকির তারিখ পেরিয়ে গেছে"] },
  { title: "ঠিক করা ও ফেরানো", icon: "edit", items: ["বাজারের হিসাবটা ৫৫০ টাকা করো", "শেষ হিসাবটা মুছে দাও", "মোছা হিসাবটা ফিরিয়ে আনো"] },
  { title: "ওয়ালেট, বাজেট, তালিকা", icon: "wallet", items: ["ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও", "এই মাসের বাজেট ৩০০০০ টাকা", "তালিকায় চালের দাম ১৬০ টাকা করো"] },
  { title: "জানা ও দেখা (Bangla / Banglish)", icon: "search", items: ["কোন খাতে সবচেয়ে বেশি খরচ", "gotokal koto khoroch holo", "চাল খুঁজে দাও"] },
  { title: "খাতার যত্ন", icon: "shield", items: ["ব্যাকআপ ডাউনলোড করো", "শেষ ব্যাকআপ কবে নিয়েছি", "তোমার সীমাবদ্ধতা কী"] },
];

const isDanger = (d: Draft) =>
  d.type === "delete" || d.type === "todo-delete" ||
  (d.type === "action" && (d.action.k === "reset" || d.action.k === "delete-payment" || d.action.k === "delete-transfer")) ||
  (d.type === "wallet-archive" && d.archived) || (d.type === "category-archive" && d.archived);

const confirmLabel = (d: Draft) =>
  isDanger(d) ? "হ্যাঁ, করুন" : d.type === "add" || d.type === "pay" || d.type === "transfer" || (d.type === "action" && d.action.k === "todo-convert") ? "খাতায় তুলুন" : "নিশ্চিত করুন";

function draftIcon(d: Draft): string {
  switch (d.type) {
    case "add": return "pen";
    case "pay": return "check";
    case "delete": case "todo-delete": return "trash";
    case "edit": case "todo-edit": case "wallet-save": case "category-save": return "edit";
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
        case "reset": return "alert";
        case "reminder": return "calendar";
        case "install": return "smartphone";
        case "copy-budget": return "copy";
        case "todo-convert": return "basket";
        default: return "arrow-up-right";
      }
  }
}

/**
 * মুনশি's accounting desk — NOT generic chat bubbles:
 * Ruled khata paper, bespoke brass dawat-kalam seal, right-aligned inked user notes,
 * perforated merchant vouchers with animated rubber stamps, and in-place voucher revision.
 */
export default function MunshiPanel({ msgs, setMsgs, onClose }: {
  msgs: Msg[]; setMsgs: React.Dispatch<React.SetStateAction<Msg[]>>; onClose: () => void;
}) {
  const app = useApp();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [input, setInput] = useState(app.assistantSeed);
  const [thinking, setThinking] = useState(false);
  const [showSkills, setShowSkills] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const dialogue = useRef<DialogueState>({ lastTxId: null, pending: null, lastQuery: null, lastEntry: null, lastDraftText: null });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useBackClose(true, onClose);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    lastId = Math.max(lastId, ...msgs.map((m) => m.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed monotonic id once
  }, []);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return closeRef.current();
      const panel = panelRef.current;
      if (e.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>("button:not([disabled]), textarea, a[href]")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => { if (window.matchMedia("(pointer:fine)").matches) inputRef.current?.focus(); else panelRef.current?.focus(); }, 120);
    const pending = timers.current;
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      clearTimeout(t);
      pending.forEach(clearTimeout);
      previous?.focus?.({ preventScroll: true });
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

  const execute = useCallback((d: Draft): Result & { note?: string; later?: () => void } => {
    const ctx = dialogue.current;
    switch (d.type) {
      case "add": {
        const unitPrice = d.qtyMilli ? Math.round((d.amount * 1000) / d.qtyMilli) : null;
        const r = app.addTransaction({
          kind: d.kind, title: d.title, amount: d.amount, categoryId: d.categoryId,
          walletId: d.walletId, date: d.date, paidAmount: d.paidAmount ?? (d.paid ? d.amount : 0), party: d.party ?? null,
          dueDate: d.dueDate ?? null, note: d.note ?? null, qtyMilli: d.qtyMilli ?? null, unit: d.unit ?? null,
          unitPrice: d.qtyMilli && unitPrice && lineTotal(d.qtyMilli, unitPrice) === d.amount ? unitPrice : null,
        });
        if (r.ok && r.id) ctx.lastTxId = r.id;
        return r;
      }
      case "pay": {
        const r = app.addPayment({ txId: d.txId, walletId: d.walletId, amount: d.amount, date: d.date });
        if (r.ok) ctx.lastTxId = d.txId;
        return r;
      }
      case "delete":
        app.deleteTransaction(d.txId);
        return { ok: true };
      case "edit": {
        const r = app.updateTransaction(d.txId, d.patch);
        if (r.ok) ctx.lastTxId = d.txId;
        return r;
      }
      case "transfer":
        return app.addTransfer({ fromWalletId: d.fromWalletId, toWalletId: d.toWalletId, amount: d.amount, date: d.date });
      case "budget":
        if (d.categoryId) app.setCategoryBudget(d.monthKey, d.categoryId, d.limit);
        else app.setBudget(d.monthKey, d.limit);
        return { ok: true };
      case "todo-add":
        return app.saveTodo({ title: d.title, categoryId: d.categoryId, estimate: d.estimate, priority: d.priority ?? "normal", qtyMilli: d.qtyMilli ?? null, unit: d.unit ?? null });
      case "todo-edit": {
        const cur = app.ledger.todos.find((t) => t.id === d.todoId);
        if (!cur) return { ok: false, error: "আইটেমটি পাওয়া যায়নি" };
        return app.saveTodo({
          id: cur.id,
          title: d.patch.title ?? cur.title,
          qtyMilli: d.patch.qtyMilli !== undefined ? d.patch.qtyMilli : cur.qtyMilli,
          unit: d.patch.unit !== undefined ? d.patch.unit : cur.unit,
          estimate: d.patch.estimate !== undefined ? d.patch.estimate : cur.estimate,
          categoryId: cur.categoryId,
          priority: d.patch.priority ?? cur.priority,
          dueDate: d.patch.dueDate !== undefined ? d.patch.dueDate : cur.dueDate,
        });
      }
      case "todo-toggle": {
        const todo = app.ledger.todos.find((t) => t.id === d.todoId);
        if (!todo) return { ok: false, error: "আইটেমটি পাওয়া যায়নি" };
        if (todo.done !== d.done) app.toggleTodo(d.todoId);
        return { ok: true };
      }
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
        return { ok: true, later: () => navigate(d.path) };
      case "action": {
        const a = d.action;
        switch (a.k) {
          case "month":
            return { ok: true, later: () => { app.setMonth(a.monthKey); navigate(a.path); } };
          case "sheet":
            return {
              ok: true,
              later: () => {
                switch (a.sheet) {
                  case "entry": return app.openSheet({ type: "entry", txId: a.id, kind: a.kind, direction: a.direction });
                  case "history": case "pay": return a.id ? app.openSheet({ type: a.sheet, txId: a.id }) : undefined;
                  case "insight": return a.id ? app.openSheet({ type: "insight", categoryId: a.id }) : undefined;
                  case "budget": return app.openSheet({ type: "budget", monthKey: a.monthKey ?? app.month, categoryId: a.id });
                  default: return app.openSheet({ type: a.sheet, id: a.id });
                }
              },
            };
          case "restore-tx":
            app.restoreTransaction(a.txId);
            ctx.lastTxId = a.txId;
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
            if (r.ok && r.id) ctx.lastTxId = r.id;
            return r;
          }
          case "copy-budget": {
            const n = app.copyBudget(a.from, a.to);
            return n ? { ok: true, note: `${formatNumber(n)}টি সীমা কপি হয়েছে` } : { ok: false, error: "কপি করার মতো বাজেট পাওয়া যায়নি" };
          }
          case "export":
            if (a.what === "backup") app.exportBackup();
            else app.exportCsv(a.what === "csv-all" ? undefined : app.month);
            return { ok: true, note: "ফাইল নামানো হয়েছে" };
          case "reminder": {
            const tx = app.derived.txById.get(a.txId);
            if (!tx?.dueDate) return { ok: false, error: "শেষ তারিখ পাওয়া যায়নি" };
            const income = tx.kind === "income";
            downloadText(`hishab-due-${tx.dueDate}.ics`, "text/calendar",
              dueIcs(`${income ? "পাওনা আদায়" : "বাকি পরিশোধ"}: ${tx.party || tx.title}`, tx.dueDate,
                `বাকি ${formatMoney(remainingOf(app.derived, tx))} · শেষ তারিখ ${formatDate(tx.dueDate)}`));
            return { ok: true, note: "ক্যালেন্ডার ফাইল তৈরি হয়েছে" };
          }
          case "install":
            return { ok: true, later: () => { void promptInstall().then((ok) => { if (!ok) navigate("/settings?do=install"); }); } };
          case "clear-chat":
            return { ok: true, later: () => setMsgs([]) };
          case "reset":
            return {
              ok: true, note: "শেষ ধাপটি আপনার হাতে",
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
  }, [app, navigate, setMsgs]);

  const run = useCallback((msg: Msg, ds: DraftState) => {
    const r = execute(ds.draft);
    if (r.ok && msg.intent && msg.userText && !ds.draft.auto) learnExample(msg.userText, msg.intent);
    if (r.ok && ds.draft.type === "add" && msg.userText) dialogue.current.lastEntry = msg.userText;
    if (r.ok) dialogue.current.lastDraftText = null;
    settle(msg.id, ds.draft.id, r.ok ? "done" : "cancelled", r.ok ? r.note : r.error);
    if (!r.ok) app.toast(r.error, { tone: "error" });
    if (r.ok && r.later) {
      const later = r.later;
      const stays = ds.draft.type === "action" && ds.draft.action.k === "clear-chat";
      if (stays) return later();
      onClose();
      setTimeout(later, 280);
    }
  }, [app, execute, settle, onClose]);

  const runRef = useRef(run);
  useEffect(() => { runRef.current = run; });

  const say = useCallback((text: string, suggest?: string[]) => {
    setMsgs((m) => [...m, { id: nextId(), from: "bot", text, suggest }]);
  }, [setMsgs]);

  const send = useCallback((raw: string) => {
    const t = raw.trim();
    if (!t || thinking) return;
    setInput("");
    setShowSkills(false);

    const waiting = [...msgs].reverse().find((m) => m.from === "bot");
    const open = (waiting?.drafts ?? []).filter((x) => x.state === "open");

    // 1. Bare “হ্যাঁ / না” confirms or cancels the waiting voucher
    const verdict = yesNo(t);
    if (verdict && waiting && open.length) {
      setMsgs((m) => [...m, { id: nextId(), from: "user", text: t }]);
      if (verdict === "yes") for (const ds of open) run(waiting, ds);
      else {
        for (const ds of open) settle(waiting.id, ds.draft.id, "cancelled");
        dialogue.current.lastDraftText = null;
        say("ঠিক আছে, খসড়াটা ছিঁড়ে ফেললাম। খাতায় কিছু ওঠেনি।");
      }
      return;
    }

    // 2. Short correction while a voucher is waiting (“না, ৫৫০ হবে” / “বিকাশ থেকে” / “গতকাল ছিল”)
    let effectiveInput = t;
    if (waiting && open.length === 1 && dialogue.current.lastDraftText) {
      const revised = reviseWaitingDraft(t, dialogue.current.lastDraftText, app.ledger);
      if (revised) {
        settle(waiting.id, open[0].draft.id, "cancelled", "সংশোধিত");
        effectiveInput = revised;
      }
    }

    const state: DialogueState = { ...dialogue.current, page: pathname, month: app.month, lastBackupAt: app.lastBackupAt };
    const turn = converse(effectiveInput, app.ledger, app.derived, state);
    dialogue.current = turn.state;
    const reply = turn.reply;
    const drafts = reply.drafts ?? (reply.draft ? [reply.draft] : []);
    const userId = nextId();
    const botId = nextId();
    setMsgs((m) => [...m, { id: userId, from: "user", text: t }]);
    setThinking(true);
    timers.current.push(setTimeout(() => {
      const bot: Msg = {
        id: botId, from: "bot", text: reply.text, suggest: reply.suggest, intent: reply.intent, userText: turn.said,
        drafts: drafts.length ? drafts.map((draft) => ({ draft, state: "open" as const })) : undefined,
      };
      setMsgs((m) => [...m, bot]);
      setThinking(false);
      for (const ds of bot.drafts ?? []) if (ds.draft.auto) runRef.current(bot, ds);
    }, 340));
  }, [app.ledger, app.derived, app.month, app.lastBackupAt, pathname, msgs, setMsgs, thinking, run, settle, say]);

  const confirmAll = (msg: Msg) => {
    for (const ds of msg.drafts ?? []) if (ds.state === "open") run(msg, ds);
  };

  const newPage = () => {
    setMsgs([]);
    dialogue.current = { lastTxId: null, pending: null, lastQuery: null, lastEntry: null, lastDraftText: null };
  };

  const lastBot = [...msgs].reverse().find((m) => m.from === "bot");
  const chips = (lastBot?.suggest?.length ? lastBot.suggest : startersFor(pathname)).slice(0, 6);
  const empty = msgs.length === 0;

  return (
    <div className="no-print fixed inset-0 z-[55]">
      <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={onClose} aria-hidden="true" />
      <section
        ref={panelRef} role="dialog" aria-modal="true" aria-label="মুনশি — হিসাবের সহকারী" tabIndex={-1}
        className="anim-panel paper absolute inset-x-0 bottom-0 flex h-[92dvh] flex-col overflow-hidden rounded-t-[26px] border-t border-line/60 shadow-[0_-12px_44px_-12px_rgba(6,24,16,.58)] outline-none md:inset-y-3 md:left-auto md:right-3 md:h-auto md:w-[448px] md:rounded-[24px] md:border"
      >
        <header className="flex items-center gap-3 border-b border-line bg-surface/90 px-4 pb-3 pt-3.5 backdrop-blur">
          <MunshiFace size={46} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="display text-[23px] leading-none text-primary">{app.t("মুনশি", "Munshi")}</h2>
              <span className="rounded-full bg-goldsoft px-2 py-0.5 text-[10.5px] font-semibold text-goldink">{app.t("অফলাইন খাতা-লেখক", "Offline Bookkeeper")}</span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 truncate text-[12px] text-muted">
              <Icon name="wifi-off" size={12} /> {app.t("শুধু এই ডিভাইসে · বাংলা ও Banglish", "On-device only · Bangla, Banglish & English")}
            </p>
          </div>
          {!empty && (
            <button type="button" onClick={newPage} aria-label={app.t("নতুন পাতায় আলাপ শুরু করুন", "Start fresh page")} title={app.t("নতুন পাতা", "New page")} className="press grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-surface2">
              <Icon name="refresh" size={19} />
            </button>
          )}
          <button type="button" onClick={onClose} aria-label={app.t("মুনশির খাতা বন্ধ করুন", "Close Munshi")} className="press grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-surface2"><Icon name="close" /></button>
        </header>

        {/* Ruled Munshi Ledger Desk — bespoke correspondence, NOT generic chat bubbles */}
        <div className="munshi-desk flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5" aria-live="polite">
          {empty && (
            <div className="anim-rise">
              <Art name="munshi" width={116} className="-ml-1 mb-2 drop-shadow-[0_10px_12px_rgba(12,44,32,.2)]" />
              <p className="serif text-[22px] font-semibold leading-snug text-ink">{greeting()}! আমি মুনশি।</p>
              <p className="mt-1.5 text-[15px] leading-relaxed">আপনার টাকা-পয়সার হিসাব আমিই টুকে রাখি। সহজ বাংলায় বা Banglish-এ বলুন — খাতায় তোলার আগে রসিদ-খসড়াটা আপনাকে দেখিয়ে নেব।</p>
              <p className="mt-2 rounded-[14px] border border-line/70 bg-surface/80 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-muted">
                আমি ছোট্ট একটি অফলাইন মডেল: হিসাব, বাকি, ওয়ালেট, বাজেট, তালিকা আর ব্যাকআপ বুঝি। ইন্টারনেটের খবর, লাইভ বাজারদর বা সাধারণ জ্ঞান জানি না — অস্পষ্ট হলে আন্দাজ না করে আপনাকে জিজ্ঞেস করি।
              </p>
              <button type="button" onClick={() => setShowSkills((v) => !v)} aria-expanded={showSkills} className="press mt-3.5 inline-flex min-h-11 items-center gap-1.5 rounded-[14px] text-[14.5px] font-semibold text-primary">
                <Icon name={showSkills ? "chevron-down" : "chevron-right"} size={17} /> কী কী বলা যায়
              </button>
              {showSkills && (
                <div className="anim-rise mt-1 space-y-4">
                  {SKILLS.map((g) => (
                    <div key={g.title}>
                      <p className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-muted"><Icon name={g.icon} size={14} /> {g.title}</p>
                      <div className="flex flex-col items-start gap-1.5">
                        {g.items.map((e) => (
                          <button key={e} type="button" onClick={() => send(e)} className="press min-h-10 rounded-[12px] border border-line bg-surface px-3 text-left text-[14px] hover:border-primary hover:bg-primarysoft/40">“{e}”</button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {msgs.map((m, i) => {
            const open = (m.drafts ?? []).filter((x) => x.state === "open");
            if (m.from === "user") {
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[86%] rounded-[14px] rounded-tr-[4px] border border-primary/25 bg-primarysoft/85 px-3.5 py-2 text-[15px] font-medium leading-relaxed text-ink shadow-[0_2px_8px_-6px_var(--primary)]">
                    <span className="mb-0.5 block text-[10.5px] font-semibold tracking-wide text-primary/80">আপনি লিখেছেন</span>
                    <p className="whitespace-pre-line">{m.text}</p>
                  </div>
                </div>
              );
            }
            const firstOfRun = i === 0 || msgs[i - 1].from !== "bot";
            return (
              <div key={m.id} className="anim-rise relative border-l-2 border-gold/45 pl-4">
                {firstOfRun && (
                  <div className="mb-1.5 flex items-center gap-2">
                    <MunshiFace size={24} />
                    <span className="serif text-[12.5px] font-semibold text-goldink">মুনশির উত্তর</span>
                  </div>
                )}
                <p className="whitespace-pre-line text-[15.5px] leading-[1.72] text-ink">{m.text}</p>
                {m.drafts?.map((ds) => <Voucher key={ds.draft.id} ds={ds} onConfirm={() => run(m, ds)} onCancel={() => { dialogue.current.lastDraftText = null; settle(m.id, ds.draft.id, "cancelled"); }} />)}
                {open.length > 1 && (
                  <Button size="sm" full className="mt-3" icon="check" onClick={() => confirmAll(m)}>সবগুলো খাতায় তুলুন ({formatNumber(open.length)})</Button>
                )}
              </div>
            );
          })}

          {thinking && (
            <div className="relative flex h-9 items-center gap-2.5 border-l-2 border-gold/45 pl-4 text-[13.5px] text-muted" role="status" aria-label="মুনশি লিখছেন">
              <span className="coin nib grid h-5 w-5 place-items-center rounded-full"><Icon name="coins" size={11} strokeWidth={2.4} /></span>
              <span className="serif text-[13.5px]">মুনশি খাতা মিলিয়ে দেখছেন…</span>
              <span className="ink-line h-px w-12 bg-primary/70" />
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t border-line bg-surface/95 px-3 pb-[max(0.75rem,var(--bottom))] pt-2.5 backdrop-blur">
          <div className="no-scrollbar -mx-3 mb-2 flex gap-1.5 overflow-x-auto px-3">
            {chips.map((c) => (
              <button key={c} type="button" onClick={() => send(c)} className="press min-h-9 shrink-0 rounded-full border border-line bg-paper px-3.5 text-[13px] font-medium text-ink hover:border-primary hover:bg-primarysoft/50">{c}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-end gap-1.5 rounded-[18px] border border-line bg-paper p-1.5 pl-3.5 shadow-[inset_0_1px_2px_rgba(12,44,32,.07)] transition focus-within:border-primary">
            <textarea
              ref={inputRef} value={input} rows={1} enterKeyHint="send"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } }}
              placeholder="মুনশিকে বলুন — যেমন: বাজারে ৫০০ টাকা খরচ"
              aria-label="মুনশিকে লিখুন"
              className="max-h-[132px] min-h-11 flex-1 resize-none bg-transparent py-2.5 text-[16px] leading-snug outline-none placeholder:text-muted focus-visible:outline-none"
            />
            <button type="submit" disabled={!input.trim() || thinking} aria-label="পাঠান"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] bg-primary text-onprimary transition enabled:active:scale-90 disabled:opacity-35">
              <Icon name="arrow-up" size={21} strokeWidth={2.4} />
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}

/** A draft is a perforated merchant voucher: nothing enters the ledger until stamped. */
function Voucher({ ds, onConfirm, onCancel }: { ds: DraftState; onConfirm: () => void; onCancel: () => void }) {
  const d = ds.draft;
  const danger = isDanger(d);
  return (
    <div className="mt-3 drop-shadow-[0_8px_12px_rgba(12,44,32,.14)]">
      <div className={cx("perforated rounded-b-[14px] border-x border-b bg-surface pt-3", danger ? "border-rose/45" : "border-line")}>
        <div className="flex items-center gap-2 px-3.5 pb-2">
          <Icon name={draftIcon(d)} size={16} className={danger ? "text-rose" : "text-primary"} />
          <p className={cx("serif flex-1 text-[15.5px] font-semibold", danger && "text-rose")}>{d.summary}</p>
          {ds.state === "open" ? (
            <span className="rounded-[5px] border border-dashed border-muted/60 px-1.5 text-[11px] font-semibold text-muted">খসড়া</span>
          ) : ds.state === "done" ? (
            <span className="stamp anim-stamp text-[12px] text-primary">{d.auto ? "হয়ে গেছে" : d.type === "add" || d.type === "pay" || d.type === "transfer" ? "খাতায় উঠল" : "সম্পন্ন"}</span>
          ) : (
            <span className={cx("stamp text-[12px]", ds.note && ds.note !== "সংশোধিত" ? "text-rose" : "text-muted")}>{ds.note === "সংশোধিত" ? "সংশোধিত" : ds.note ? "হয়নি" : "বাতিল"}</span>
          )}
        </div>
        <dl className={cx("border-t border-dashed", danger ? "border-rose/30" : "border-line", ds.state === "cancelled" && "opacity-55")}>
          {d.lines.map(([k, v], i) => (
            <div key={`${k}-${i}`} className="flex items-baseline justify-between gap-4 border-b border-line/60 px-3.5 py-1.5 text-[14.5px] last:border-b-0">
              <dt className="shrink-0 text-muted">{k}</dt>
              <dd className="num text-right font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        {ds.state === "open" ? (
          <div className="flex gap-2 border-t border-line/70 p-2.5">
            <Button size="sm" variant="outline" className="w-24" onClick={onCancel}>থাক</Button>
            <Button size="sm" variant={danger ? "danger" : "primary"} full icon="check" onClick={onConfirm}>{confirmLabel(d)}</Button>
          </div>
        ) : ds.note && ds.note !== "সংশোধিত" ? (
          <p className={cx("border-t border-line/70 px-3.5 py-2 text-[13px] font-medium", ds.state === "done" ? "text-primary" : "text-rose")}>{ds.note}</p>
        ) : null}
      </div>
    </div>
  );
}
