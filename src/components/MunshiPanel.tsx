import { tb, tn, tr } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { remainingOf } from "@/lib/accounting";
import { useBackClose } from "@/lib/backstack";
import { downloadText, dueIcs } from "@/lib/csv";
import { formatDate, greeting } from "@/lib/dates";
import { startersFor, yesNo, type DialogueState } from "@/lib/dialogue";
import { converseHybrid } from "@/lib/hybrid";
import type { BigModelStatus } from "@/lib/big-model";
import { bigModelDownloaded } from "@/lib/big-model-status";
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
/** Monotonic, unique message id (survives reloads because it is time-based). */
const nextId = () => (lastId = Math.max(lastId + 1, Date.now()));

/** What মুনশি can do, shown on a blank page of the conversation. One example per kind of work. */
const skills = (): { title: string; icon: string; items: string[] }[] => [
  { title: tb("হিসাব লেখা", "Writing entries"), icon: "pen", items: ["রিকশা ভাড়া ৬০ টাকা", "১০০০ টাকার বাজার, ৬০০ দিলাম", "২ কেজি চাল ১৬০ টাকা"] },
  { title: tb("বাকি ও শোধ", "Dues & payments"), icon: "receipt", items: ["মুদি দোকানে ৮০০ টাকা বাকি ১৫ তারিখে দেব", "রহিম স্টোরে ৫০০ টাকা শোধ করলাম", "কোন বাকির তারিখ পেরিয়ে গেছে"] },
  { title: tb("ঠিক করা ও ফেরানো", "Fixing & undoing"), icon: "edit", items: ["বাজারের হিসাবটা ৫৫০ টাকা করো", "শেষ হিসাবটা মুছে দাও", "মোছা হিসাবটা ফিরিয়ে আনো"] },
  { title: tb("ওয়ালেট, বাজেট, তালিকা", "Wallets, budget, list"), icon: "wallet", items: ["ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও", "এই মাসের বাজেট ৩০০০০ টাকা", "কেনার তালিকায় ডিম যোগ করো"] },
  { title: tb("জানা ও দেখা", "Asking & viewing"), icon: "search", items: ["কোন খাতে সবচেয়ে বেশি খরচ", "গত মাসের রিপোর্ট দেখাও", "চাল খুঁজে দাও"] },
  { title: tb("খাতার যত্ন", "Looking after the books"), icon: "shield", items: ["ব্যাকআপ ডাউনলোড করো", "শেষ ব্যাকআপ কবে নিয়েছি", "তোমার সীমাবদ্ধতা কী"] },
];

const isDanger = (d: Draft) =>
  d.type === "delete" || d.type === "todo-delete" ||
  (d.type === "action" && (d.action.k === "reset" || d.action.k === "delete-payment" || d.action.k === "delete-transfer")) ||
  (d.type === "wallet-archive" && d.archived) || (d.type === "category-archive" && d.archived);

/** Verb on the confirm button: what the tap will do, in the book's own words. */
const confirmLabel = (d: Draft) =>
  isDanger(d) ? tr("হ্যাঁ, করুন") : d.type === "add" || d.type === "pay" || d.type === "transfer" || (d.type === "action" && d.action.k === "todo-convert") ? tr("খাতায় তুলুন") : tr("নিশ্চিত করুন");

function draftIcon(d: Draft): string {
  switch (d.type) {
    case "add": return "pen";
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
        case "reset": return "alert";
        case "reminder": return "calendar";
        case "install": return "smartphone";
        case "copy-budget": return "copy";
        case "todo-convert": return "basket";
        default: return "arrow-up-right";
      }
  }
}

/** মুনশি: one conversation reachable from every screen; it stays as you left it while you move around the app. */
export default function MunshiPanel({ msgs, setMsgs, onClose }: {
  msgs: Msg[]; setMsgs: React.Dispatch<React.SetStateAction<Msg[]>>; onClose: () => void;
}) {
  const app = useApp();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [input, setInput] = useState(app.assistantSeed);
  const [thinking, setThinking] = useState(false);
  const [bigStatus, setBigStatus] = useState<string | null>(null);
  const [showSkills, setShowSkills] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const dialogue = useRef<DialogueState>({ lastTxId: null, pending: null, lastQuery: null, lastEntry: null });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useBackClose(true, onClose);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    lastId = Math.max(lastId, ...msgs.map((m) => m.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed the id counter once from the restored conversation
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
    // with a real keyboard the cursor is ready; on phones the keyboard only comes when asked for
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

  /** Runs a draft against the app. Everything the UI can do goes through the same store functions. */
  const execute = useCallback((d: Draft): Result & { note?: string; later?: () => void } => {
    const ctx = dialogue.current;
    switch (d.type) {
      case "add": {
        const unitPrice = d.qtyMilli ? Math.round((d.amount * 1000) / d.qtyMilli) : null;
        const r = app.addTransaction({
          kind: d.kind, title: d.title, amount: d.amount, categoryId: d.categoryId,
          walletId: d.walletId, date: d.date, paidAmount: d.paidAmount ?? (d.paid ? d.amount : 0), party: d.party ?? null,
          dueDate: d.dueDate ?? null, note: d.note ?? null, qtyMilli: d.qtyMilli ?? null, unit: d.unit ?? null,
          // keep "qty × unit price" only when it reproduces the amount exactly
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
      case "todo-toggle": {
        const todo = app.ledger.todos.find((t) => t.id === d.todoId);
        if (!todo) return { ok: false, error: tr("আইটেমটি পাওয়া যায়নি") };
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
            // the panel closes first, then the form opens — two overlays never fight over Back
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
            if (!todo) return { ok: false, error: tr("আইটেমটি পাওয়া যায়নি") };
            const r = app.addTransaction({
              kind: "expense", title: todo.title, amount: a.amount, categoryId: todo.categoryId, walletId: a.walletId,
              date: a.date, paidAmount: a.paid ? a.amount : 0, qtyMilli: todo.qtyMilli ?? null, unit: todo.unit ?? null, sourceTodoId: todo.id,
            });
            if (r.ok && r.id) ctx.lastTxId = r.id;
            return r;
          }
          case "copy-budget": {
            const n = app.copyBudget(a.from, a.to);
            return n ? { ok: true, note: tr("{0}টি সীমা কপি হয়েছে", formatNumber(n)) } : { ok: false, error: tr("কপি করার মতো বাজেট পাওয়া যায়নি") };
          }
          case "export":
            if (a.what === "backup") app.exportBackup();
            else app.exportCsv(a.what === "csv-all" ? undefined : app.month);
            return { ok: true, note: tr("ফাইল নামানো হয়েছে") };
          case "reminder": {
            const tx = app.derived.txById.get(a.txId);
            if (!tx?.dueDate) return { ok: false, error: tr("শেষ তারিখ পাওয়া যায়নি") };
            const income = tx.kind === "income";
            downloadText(`hishab-due-${tx.dueDate}.ics`, "text/calendar",
              dueIcs(`${income ? tr("পাওনা আদায়") : tr("বাকি পরিশোধ")}: ${tx.party || tx.title}`, tx.dueDate,
                tr("বাকি {0} · শেষ তারিখ {1}", formatMoney(remainingOf(app.derived, tx)), formatDate(tx.dueDate))));
            return { ok: true, note: tr("ক্যালেন্ডার ফাইল তৈরি হয়েছে") };
          }
          case "install":
            // the browser's own prompt if it offered one; otherwise the how-to in Settings
            return { ok: true, later: () => { void promptInstall().then((ok) => { if (!ok) navigate("/settings?do=install"); }); } };
          case "clear-chat":
            return { ok: true, later: () => setMsgs([]) };
          case "reset":
            return {
              ok: true, note: tr("শেষ ধাপটি আপনার হাতে"),
              later: () => app.askConfirm({
                title: tr("সব ডেটা মুছে ফেলবেন?"),
                body: tr("খাতা সম্পূর্ণ খালি হবে। মোছার আগে একটি নিরাপত্তা কপি রাখা হবে (সেটিংস থেকে ফেরানো যায়)।"),
                confirmLabel: tr("সব মুছুন"), danger: true, typeToConfirm: tr("মুছুন"),
                onConfirm: () => { app.resetAll(); app.toast(tr("খাতা খালি করা হয়েছে"), { tone: "success" }); },
              }),
            };
        }
      }
    }
  }, [app, navigate, setMsgs]);

  const run = useCallback((msg: Msg, ds: DraftState) => {
    const r = execute(ds.draft);
    // Confirmed = correct understanding. Teach the on-device model this phrasing.
    if (r.ok && msg.intent && msg.userText && !ds.draft.auto) learnExample(msg.userText, msg.intent);
    if (r.ok && ds.draft.type === "add" && msg.userText) dialogue.current.lastEntry = msg.userText;
    settle(msg.id, ds.draft.id, r.ok ? "done" : "cancelled", r.ok ? r.note : r.error);
    if (!r.ok) app.toast(r.error, { tone: "error" });
    if (r.ok && r.later) {
      const later = r.later;
      const stays = ds.draft.type === "action" && ds.draft.action.k === "clear-chat";
      if (stays) return later();
      onClose();
      setTimeout(later, 280); // deliberately untracked: it must outlive the panel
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

    // a bare “হ্যাঁ / না” answers the voucher that is waiting
    const verdict = yesNo(t);
    const waiting = [...msgs].reverse().find((m) => m.from === "bot");
    const open = (waiting?.drafts ?? []).filter((x) => x.state === "open");
    if (verdict && waiting && open.length) {
      setMsgs((m) => [...m, { id: nextId(), from: "user", text: t }]);
      if (verdict === "yes") for (const ds of open) run(waiting, ds);
      else {
        for (const ds of open) settle(waiting.id, ds.draft.id, "cancelled");
        say(tr("ঠিক আছে, খসড়াটা ছিঁড়ে ফেললাম। খাতায় কিছু ওঠেনি।"));
      }
      return;
    }

    const state: DialogueState = { ...dialogue.current, page: pathname, month: app.month, lastBackupAt: app.lastBackupAt };
    const userId = nextId();
    const botId = nextId();
    setMsgs((m) => [...m, { id: userId, from: "user", text: t }]);
    setThinking(true);
    // Hybrid: small model first; the big model is asked only when unsure, and
    // its first download reports progress here instead of blocking silently.
    const onBigStatus = (st: BigModelStatus) => {
      if (st.phase === "downloading") setBigStatus(tr("বড় মডেল নামছে… {0}% (একবারই, তারপর অফলাইনেও চলবে)", st.pct));
      else if (st.phase === "preparing") setBigStatus(tr("বড় মডেল তৈরি হচ্ছে…"));
      else setBigStatus(null);
    };
    const started = Date.now();
    void converseHybrid(t, app.ledger, app.derived, state, undefined, onBigStatus)
      .catch(() => null)
      .then((turn) => {
        if (!turn) { setThinking(false); setBigStatus(null); return; }
        dialogue.current = turn.state;
        const reply = turn.reply;
        const drafts = reply.drafts ?? (reply.draft ? [reply.draft] : []);
        const wait = Math.max(0, 360 - (Date.now() - started));
        timers.current.push(setTimeout(() => {
          const bot: Msg = {
            id: botId, from: "bot", text: reply.text, suggest: reply.suggest, intent: reply.intent, userText: turn.said,
            drafts: drafts.length ? drafts.map((draft) => ({ draft, state: "open" as const })) : undefined,
          };
          setMsgs((m) => [...m, bot]);
          setThinking(false);
          setBigStatus(null);
          // harmless, reversible commands just happen — no extra tap
          for (const ds of bot.drafts ?? []) if (ds.draft.auto) runRef.current(bot, ds);
        }, wait));
      });
  }, [app.ledger, app.derived, app.month, app.lastBackupAt, pathname, msgs, setMsgs, thinking, run, settle, say]);

  const confirmAll = (msg: Msg) => {
    for (const ds of msg.drafts ?? []) if (ds.state === "open") run(msg, ds);
  };

  const newPage = () => {
    setMsgs([]);
    dialogue.current = { lastTxId: null, pending: null, lastQuery: null, lastEntry: null };
  };

  const lastBot = [...msgs].reverse().find((m) => m.from === "bot");
  const chips = (lastBot?.suggest?.length ? lastBot.suggest : startersFor(pathname)).slice(0, 6);
  const empty = msgs.length === 0;

  return (
    <div className="no-print fixed inset-0 z-[55]">
      <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={onClose} aria-hidden="true" />
      <section
        ref={panelRef} role="dialog" aria-modal="true" aria-label={tr("মুনশি — হিসাবের সহকারী")} tabIndex={-1}
        className="anim-panel paper absolute inset-x-0 bottom-0 flex h-[92dvh] flex-col overflow-hidden rounded-t-[24px] shadow-[0_-10px_40px_-12px_rgba(24,12,5,.55)] outline-none md:inset-y-3 md:left-auto md:right-3 md:h-auto md:w-[440px] md:rounded-[22px]"
      >
        <header className="flex items-center gap-3 border-b border-line px-4 pb-3 pt-3.5">
          <MunshiFace size={48} />
          <div className="min-w-0 flex-1">
            <h2 className="text-[20px] font-semibold leading-tight">{tr("মুনশি")}</h2>
            <p className="flex items-center gap-1.5 truncate text-[12.5px] text-muted"><Icon name="wifi-off" size={13} />{" "}{tr("আপনার হিসাবরক্ষক · এই ফোনেই থাকেন, নেট লাগে না")}</p>
          </div>
          {!empty && (
            <button type="button" onClick={newPage} aria-label={tr("নতুন পাতায় আলাপ শুরু করুন")} title={tr("নতুন পাতা")} className="press grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-surface2">
              <Icon name="refresh" size={19} />
            </button>
          )}
          <button type="button" onClick={onClose} aria-label={tr("মুনশির খাতা বন্ধ করুন")} className="press grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-surface2"><Icon name="close" /></button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5" aria-live="polite">
          {empty && (
            <div className="anim-rise">
              <Art name="desk" width={132} className="-ml-1 mb-3 drop-shadow-[0_8px_8px_rgba(12,44,32,.2)]" />
              <p className="serif text-[21px] font-semibold leading-snug">{greeting()}{tr("! আমি মুনশি।")}</p>
              <p className="mt-1 text-[15.5px] leading-relaxed">{tr("আপনার টাকা-পয়সার হিসাব আমিই টুকে রাখি। যা করার, সহজ বাংলায় বলুন — খাতায় তোলার আগে খসড়াটা আপনাকে দেখিয়ে নেব।")}</p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{tr("আমি ছোট একটা অফলাইন মডেল: হিসাবের কথা ভালো বুঝি; খবর, বাজারদর বা সাধারণ জ্ঞান জানি না। মুখে বলতে চাইলে কিবোর্ডের মাইক ব্যবহার করুন।")}{" "}
              {bigModelDownloaded()
                ? tr("কঠিন বাক্যে বড় মডেলের মতামতও নিই — সেটা এই ফোনে নামানো আছে, অফলাইনেও চলে।")
                : tr("কঠিন বাক্যে বড় মডেলের মতামত নিই; প্রথমবার সেটা একবার নামাতে হবে (প্রায় ১৯ MB), তারপর অফলাইনেও চলবে।")}</p>
              <button type="button" onClick={() => setShowSkills((v) => !v)} aria-expanded={showSkills} className="press mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-[14px] text-[14.5px] font-semibold text-primary">
                <Icon name={showSkills ? "chevron-down" : "chevron-right"} size={17} />{" "}{tr("কী কী বলা যায়")}
              </button>
              {showSkills && (
                <div className="anim-rise mt-1 space-y-4">
                  {skills().map((g) => (
                    <div key={g.title}>
                      <p className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-muted"><Icon name={g.icon} size={14} /> {g.title}</p>
                      <div className="flex flex-col items-start gap-1.5">
                        {g.items.map((e) => (
                          <button key={e} type="button" onClick={() => send(e)} className="press min-h-10 rounded-[14px] border border-line bg-surface px-3 text-left text-[14.5px] hover:bg-paper">“{e}”</button>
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
                  <p className="max-w-[86%] whitespace-pre-line rounded-[20px] rounded-br-[6px] bg-primary px-4 py-2.5 text-[15.5px] leading-relaxed text-onprimary">{m.text}</p>
                </div>
              );
            }
            const firstOfRun = i === 0 || msgs[i - 1].from !== "bot";
            return (
              <div key={m.id} className="anim-rise relative pl-10">
                {firstOfRun && <MunshiFace size={30} className="absolute left-0 top-0.5" />}
                <p className="whitespace-pre-line text-[16px] leading-[1.7]">{m.text}</p>
                {m.drafts?.map((ds) => <Voucher key={ds.draft.id} ds={ds} onConfirm={() => run(m, ds)} onCancel={() => settle(m.id, ds.draft.id, "cancelled")} />)}
                {open.length > 1 && (
                  <Button size="sm" full className="mt-3" icon="check" onClick={() => confirmAll(m)}>{tr("সবগুলো খাতায় তুলুন (")}{formatNumber(open.length)})</Button>
                )}
              </div>
            );
          })}

          {thinking && (
            <div className="relative flex h-8 items-center gap-2 pl-10 text-[13.5px] text-muted" role="status" aria-label={tr("মুনশি লিখছেন")}>
              <MunshiFace size={30} className="absolute left-0 top-0" />
              <span className="coin nib grid h-5 w-5 place-items-center rounded-full"><Icon name="coins" size={11} strokeWidth={2.4} /></span>
              {bigStatus ? <span>{bigStatus}</span> : <span className="ink-line h-px w-16 bg-primary/70" />}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t border-line px-3 pb-[max(0.75rem,var(--bottom))] pt-2.5">
          <div className="no-scrollbar -mx-3 mb-2 flex gap-1.5 overflow-x-auto px-3">
            {chips.map((c) => (
              <button key={c} type="button" onClick={() => send(c)} className="press min-h-10 shrink-0 rounded-full border border-line bg-surface px-3.5 text-[13.5px] font-medium text-ink hover:bg-paper">{c}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-end gap-1.5 rounded-[20px] border border-line bg-surface p-1.5 pl-3.5 shadow-[inset_0_1px_2px_rgba(34,20,10,.07)] transition focus-within:border-primary">
            <textarea
              ref={inputRef} value={input} rows={1} enterKeyHint="send"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } }}
              placeholder={tr("মুনশিকে বলুন — যেমন: বাজারে ৫০০ টাকা খরচ")}
              aria-label={tr("মুনশিকে লিখুন")}
              className="max-h-[132px] min-h-11 flex-1 resize-none bg-transparent py-2.5 text-[16px] leading-snug outline-none placeholder:text-muted focus-visible:outline-none"
            />
            <button type="submit" disabled={!input.trim() || thinking} aria-label={tr("পাঠান")}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-primary text-onprimary transition enabled:active:scale-90 disabled:opacity-35">
              <Icon name="arrow-up" size={21} strokeWidth={2.4} />
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}

/** A draft is a voucher torn from the pad: nothing is in the book until it is stamped. */
function Voucher({ ds, onConfirm, onCancel }: { ds: DraftState; onConfirm: () => void; onCancel: () => void }) {
  const d = ds.draft;
  const danger = isDanger(d);
  return (
    <div className="mt-3 drop-shadow-[0_6px_8px_rgba(34,20,10,.14)]">
      <div className={cx("perforated rounded-b-[14px] border-x border-b bg-surface pt-2.5", danger ? "border-rose/45" : "border-line")}>
        <div className="flex items-center gap-2 px-3.5 pb-2">
          <Icon name={draftIcon(d)} size={16} className={danger ? "text-rose" : "text-primary"} />
          <p className={cx("serif flex-1 text-[15px] font-semibold", danger && "text-rose")}>{d.summary}</p>
          {ds.state === "open" ? (
            <span className="rounded-[5px] border border-dashed border-muted/60 px-1.5 text-[11.5px] font-semibold text-muted">{tr("খসড়া")}</span>
          ) : ds.state === "done" ? (
            <span className="stamp anim-stamp text-[12.5px] text-primary">{d.auto ? tr("হয়ে গেছে") : d.type === "add" || d.type === "pay" || d.type === "transfer" ? tr("খাতায় উঠল") : tr("সম্পন্ন")}</span>
          ) : (
            <span className={cx("stamp text-[12.5px]", ds.note ? "text-rose" : "text-muted")}>{ds.note ? tr("হয়নি") : tr("বাতিল")}</span>
          )}
        </div>
        <dl className={cx("border-t border-dashed", danger ? "border-rose/30" : "border-line", ds.state === "cancelled" && "opacity-55")}>
          {d.lines.map(([k, v], i) => (
            <div key={`${k}-${i}`} className="flex items-baseline justify-between gap-4 border-b border-line/60 px-3.5 py-1.5 text-[14.5px] last:border-b-0">
              <dt className="shrink-0 text-muted">{k}</dt>
              <dd className="num text-right font-semibold">{tn(v)}</dd>
            </div>
          ))}
        </dl>
        {ds.state === "open" ? (
          <div className="flex gap-2 border-t border-line/70 p-2.5">
            <Button size="sm" variant="outline" className="w-24" onClick={onCancel}>{tr("থাক")}</Button>
            <Button size="sm" variant={danger ? "danger" : "primary"} full icon="check" onClick={onConfirm}>{confirmLabel(d)}</Button>
          </div>
        ) : ds.note ? (
          <p className={cx("border-t border-line/70 px-3.5 py-2 text-[13px] font-medium", ds.state === "done" ? "text-primary" : "text-rose")}>{ds.note}</p>
        ) : null}
      </div>
    </div>
  );
}
