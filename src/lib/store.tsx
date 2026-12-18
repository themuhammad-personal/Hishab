import { tr } from "./i18n";
import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ReactNode,
} from "react";
import { derive, remainingOf, type Derived } from "./accounting";
import { makeBackup, mergeLedgers, validateLedger } from "./backup";
import { downloadText, mergeCsvRows, transactionsCsv, type CsvMergeResult, type CsvRow } from "./csv";
import { currentMonthKey, isValidDate, todayISO } from "./dates";
import { emptyLedger, uid } from "./defaults";
import { pushSnapshot } from "./safety";
import { setDigitMode } from "./money";
import { isDark, setThemeMode, stopEnvironment, subscribeDark } from "./environment";
import { setLang } from "./i18n";
import { mirrorLedger, readMirror, requestPersistence } from "./vault";
import type {
  Category, Direction, Kind, Ledger, Priority, Settings, Todo, Transfer, Tx, Wallet,
} from "./types";

/** Storage keys are unchanged since v1, so every earlier install opens with its data intact. */
const LS_LEDGER = "hishab:ledger:v1";
const LS_SETTINGS = "hishab:settings";
const LS_BACKUP_AT = "hishab:last-backup";
/** Keys of the removed cloud sync. They held a private key and a server version; both are deleted on boot. */
const LEGACY_SYNC_KEYS = ["hishab:ledger-id", "hishab:server-version"];

export type Result = { ok: true; id?: string } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });

export interface NewTx {
  kind: Kind;
  title: string;
  amount: number;
  categoryId: string;
  walletId?: string | null;
  date: string;
  paidAmount: number;
  dueDate?: string | null;
  party?: string | null;
  qtyMilli?: number | null;
  unit?: string | null;
  unitPrice?: number | null;
  note?: string | null;
  sourceTodoId?: string | null;
}

export type Sheet =
  | { type: "entry"; txId?: string; kind?: Kind; todoId?: string; prefill?: Partial<NewTx>; direction?: Direction }
  | { type: "pay"; txId: string }
  | { type: "history"; txId: string }
  | { type: "transfer"; from?: string }
  | { type: "wallet"; id?: string }
  | { type: "category"; id?: string; kind?: Kind }
  | { type: "todo"; id?: string }
  | { type: "budget"; monthKey: string; categoryId?: string }
  | { type: "insight"; categoryId: string };

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  danger?: boolean;
  /** Require typing this word before the confirm button works. */
  typeToConfirm?: string;
  onConfirm: () => void;
}

export interface Toast {
  id: number;
  message: string;
  tone?: "default" | "error" | "success";
  action?: { label: string; run: () => void };
}

interface AppValue {
  ready: boolean;
  ledger: Ledger;
  derived: Derived;
  settings: Settings;
  setSettings: (s: Partial<Settings>) => void;
  /** The theme actually on screen ("system" resolved). */
  dark: boolean;
  month: string;
  setMonth: (m: string) => void;
  /** When the user last saved a full backup file from this device (0 = never). */
  lastBackupAt: number;
  /** Downloads the full JSON backup and remembers the moment. */
  exportBackup: () => void;
  exportCsv: (monthKey?: string) => void;
  /** Adds rows of a transactions CSV; duplicates are skipped. */
  importCsv: (rows: CsvRow[]) => Result & Partial<CsvMergeResult>;
  sheet: Sheet | null;
  openSheet: (s: Sheet) => void;
  closeSheet: () => void;
  confirmState: ConfirmOptions | null;
  askConfirm: (c: ConfirmOptions) => void;
  closeConfirm: () => void;
  toasts: Toast[];
  toast: (message: string, opts?: Partial<Omit<Toast, "id" | "message">>) => void;
  dismissToast: (id: number) => void;
  menuOpen: boolean;
  setMenuOpen: (b: boolean) => void;
  /** The assistant is a global panel, reachable from every screen. */
  assistantOpen: boolean;
  assistantSeed: string;
  openAssistant: (seed?: string) => void;
  closeAssistant: () => void;
  restoreTransaction: (id: string) => void;

  addTransaction: (i: NewTx) => Result;
  /** `walletId` in the patch moves the transaction's existing payments to that wallet. */
  updateTransaction: (id: string, p: Partial<NewTx>) => Result;
  deleteTransaction: (id: string) => void;
  addPayment: (i: { txId: string; walletId: string; amount: number; date: string; note?: string | null }) => Result;
  deletePayment: (id: string) => void;
  saveWallet: (i: { id?: string; name: string; type: Wallet["type"]; openingPoisha: number; color: string }) => Result;
  setWalletArchived: (id: string, archived: boolean) => Result;
  addTransfer: (i: { fromWalletId: string; toWalletId: string; amount: number; date: string; note?: string | null }) => Result;
  deleteTransfer: (id: string) => void;
  saveCategory: (i: { id?: string; name: string; kind: Kind; color: string; icon: string }) => Result;
  setCategoryArchived: (id: string, archived: boolean) => Result;
  saveTodo: (i: { id?: string; title: string; qtyMilli?: number | null; unit?: string | null; estimate?: number | null; categoryId: string; priority: Priority; dueDate?: string | null }) => Result;
  toggleTodo: (id: string) => void;
  deleteTodo: (id: string) => void;
  setBudget: (monthKey: string, limit: number) => void;
  setCategoryBudget: (monthKey: string, categoryId: string, limit: number) => void;
  /** Copies the month limit and every category limit from one month to another. Returns how many were copied. */
  copyBudget: (fromMonth: string, toMonth: string) => number;
  replaceLedger: (l: Ledger) => Result;
  mergeLedger: (l: Ledger) => Result;
  resetAll: () => void;
}

const Ctx = createContext<AppValue | null>(null);

export function useApp(): AppValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside <AppProvider>");
  return v;
}

const stamp = () => Date.now();

const parseLedger = (raw: string | null | undefined): Ledger | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return validateLedger(parsed).length ? null : (parsed as Ledger);
  } catch {
    return null;
  }
};

/** Everything kept in localStorage, read once before the first paint. */
function loadStored() {
  let raw: string | null = null;
  // a new install follows the hour and the weather; a saved choice (light, dark, system) is always kept
  let settings: Settings = { theme: "time", digits: "bn", lang: "bn" };
  let lastBackupAt = 0;
  try {
    raw = localStorage.getItem(LS_LEDGER);
    const s = JSON.parse(localStorage.getItem(LS_SETTINGS) ?? "null");
    if (s && typeof s === "object") {
      settings = { theme: s.theme === "dark" || s.theme === "light" || s.theme === "time" ? s.theme : "system", digits: s.digits === "en" ? "en" : "bn", lang: s.lang === "en" ? "en" : "bn" };
    }
    lastBackupAt = Number(localStorage.getItem(LS_BACKUP_AT) ?? 0) || 0;
  } catch {
    /* storage blocked: the app still runs for this session */
  }
  return { raw, ledger: parseLedger(raw), settings, lastBackupAt };
}

const clean = (s: string | null | undefined) => (s ?? "").trim();
const orNull = (s: string | null | undefined) => (clean(s) ? clean(s) : null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [boot] = useState(loadStored);
  // With a readable ledger in localStorage the app is ready on the very first frame.
  const [ready, setReady] = useState(() => Boolean(boot.ledger));
  const [ledger, setLedger] = useState<Ledger>(() => boot.ledger ?? emptyLedger());
  const [settings, setSettingsState] = useState<Settings>(boot.settings);
  const [month, setMonth] = useState(currentMonthKey());
  const [lastBackupAt, setLastBackupAt] = useState(boot.lastBackupAt);
  // the colours of the whole app come from the environment engine; React only needs to know light from dark
  const dark = useSyncExternalStore(subscribeDark, isDark, () => false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [confirmState, setConfirm] = useState<ConfirmOptions | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantSeed, setAssistantSeed] = useState("");

  const ledgerRef = useRef(ledger);
  const toastSeq = useRef(0);
  const mirrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mirrorDirty = useRef(false);

  // keep module-level digit formatter in step with settings
  setDigitMode(settings.digits);
  setLang(settings.lang);

  const derived = useMemo(() => derive(ledger), [ledger]);

  /* ---------------- toasts / dialogs ---------------- */
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback<AppValue["toast"]>((message, opts) => {
    const id = ++toastSeq.current;
    setToasts((t) => [...t.slice(-2), { id, message, ...opts }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts?.action ? 7000 : 3800);
  }, []);

  /* ---------------- storage: localStorage (live) + IndexedDB (second copy) ---------------- */
  const flushMirror = useCallback(() => {
    if (mirrorTimer.current) clearTimeout(mirrorTimer.current);
    mirrorTimer.current = null;
    if (!mirrorDirty.current) return;
    mirrorDirty.current = false;
    void mirrorLedger(JSON.stringify(ledgerRef.current), todayISO());
  }, []);

  const scheduleMirror = useCallback(() => {
    mirrorDirty.current = true;
    if (mirrorTimer.current) clearTimeout(mirrorTimer.current);
    mirrorTimer.current = setTimeout(flushMirror, 1200);
  }, [flushMirror]);

  /* ---------------- boot ---------------- */
  useEffect(() => {
    let cancelled = false;
    try {
      for (const k of LEGACY_SYNC_KEYS) localStorage.removeItem(k);
    } catch { /* nothing to clean */ }
    // A stored ledger that fails validation must never be silently replaced by an empty one:
    // park the raw text as a safety snapshot first so it can be inspected/exported later.
    const unreadable = boot.raw && !boot.ledger ? pushSnapshot(tr("অপঠনযোগ্য ডেটা (স্বয়ংক্রিয়)"), boot.raw) : false;

    if (boot.ledger) {
      // make sure the second copy exists for installs that predate it
      const raw = boot.raw!;
      void readMirror().then((m) => { if (!m && !cancelled) void mirrorLedger(raw, todayISO()); });
    } else {
      // localStorage is empty or unreadable: before starting a blank book, look for the second copy.
      let settled = false;
      const finish = (mirror: Ledger | null) => {
        if (settled || cancelled) return;
        settled = true;
        const initial = mirror ?? ledgerRef.current;
        ledgerRef.current = initial;
        setLedger(initial);
        try { localStorage.setItem(LS_LEDGER, JSON.stringify(initial)); } catch { /* reported on the first save */ }
        setReady(true);
        const note = mirror ? tr("খাতাটি এই ডিভাইসের দ্বিতীয় কপি থেকে ফিরিয়ে আনা হয়েছে")
          : unreadable ? tr("সংরক্ষিত ডেটা পড়া যায়নি। কপিটি সেটিংসের “নিরাপত্তা কপি”-তে রাখা আছে।") : "";
        if (note) setTimeout(() => toast(note, { tone: mirror ? "success" : "error" }), 600);
      };
      void readMirror().then((m) => finish(parseLedger(m?.raw)));
      setTimeout(() => finish(null), 1500);
    }
    void requestPersistence();

    // another tab of the app changed the ledger
    const onStorage = (e: StorageEvent) => {
      if (e.key !== LS_LEDGER || !e.newValue) return;
      const next = parseLedger(e.newValue);
      if (next) {
        ledgerRef.current = next;
        setLedger(next);
      }
    };
    // the app is being hidden or closed: write the second copy now
    const onHide = () => { if (document.visibilityState === "hidden") flushMirror(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", flushMirror);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pagehide", flushMirror);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [boot, toast, flushMirror]);

  /* ---------------- theme ---------------- */
  useLayoutEffect(() => {
    setThemeMode(settings.theme);
  }, [settings.theme]);
  useEffect(() => stopEnvironment, []);
  useEffect(() => {
    document.documentElement.lang = settings.lang;
  }, [settings.lang]);

  const setSettings = useCallback((p: Partial<Settings>) => {
    setSettingsState((s) => {
      const next = { ...s, ...p };
      try { localStorage.setItem(LS_SETTINGS, JSON.stringify(next)); } catch { /* kept for this session */ }
      return next;
    });
  }, []);

  /* ---------------- mutation core ---------------- */
  const commit = useCallback(
    (fn: (l: Ledger) => Ledger) => {
      const next = { ...fn(ledgerRef.current), updatedAt: stamp() };
      ledgerRef.current = next;
      setLedger(next);
      try {
        localStorage.setItem(LS_LEDGER, JSON.stringify(next));
      } catch {
        toast(tr("ডিভাইসে জায়গা নেই — ডেটা সংরক্ষণ করা যায়নি"), { tone: "error" });
      }
      scheduleMirror();
    },
    [scheduleMirror, toast],
  );

  const read = () => ledgerRef.current;
  const dnow = () => derive(ledgerRef.current);

  /* ---------------- actions ---------------- */
  const addTransaction: AppValue["addTransaction"] = useCallback((i) => {
    const l = read();
    const title = clean(i.title);
    if (!Number.isSafeInteger(i.amount) || i.amount <= 0) return fail(tr("পরিমাণ শূন্যের বেশি হতে হবে"));
    if (!isValidDate(i.date)) return fail(tr("তারিখ সঠিক নয়"));
    const cat = l.categories.find((c) => c.id === i.categoryId);
    if (!cat || cat.kind !== i.kind) return fail(tr("ক্যাটাগরি বেছে নিন"));
    if (i.paidAmount < 0 || i.paidAmount > i.amount) return fail(tr("পরিশোধ মোট পরিমাণের বেশি হতে পারে না"));
    if (i.paidAmount > 0 && !l.wallets.some((w) => w.id === i.walletId && !w.archived)) return fail(tr("ওয়ালেট বেছে নিন"));
    if (i.dueDate && !isValidDate(i.dueDate)) return fail(tr("শেষ তারিখ সঠিক নয়"));
    if (i.sourceTodoId) {
      const todo = l.todos.find((t) => t.id === i.sourceTodoId);
      if (!todo || todo.convertedTxId) return fail(tr("এই তালিকাভুক্ত আইটেম আগেই খরচে রূপান্তরিত হয়েছে"));
    }
    const id = uid();
    const ts = stamp();
    const remaining = i.amount - i.paidAmount;
    const tx: Tx = {
      id, kind: i.kind, title: title || cat.name, amount: i.amount, categoryId: i.categoryId,
      walletId: i.paidAmount > 0 ? i.walletId : null, date: i.date,
      dueDirection: remaining > 0 ? (i.kind === "expense" ? "payable" : "receivable") : null,
      dueDate: remaining > 0 ? i.dueDate ?? null : null,
      party: orNull(i.party), qtyMilli: i.qtyMilli ?? null, unit: orNull(i.unit), unitPrice: i.unitPrice ?? null,
      note: orNull(i.note), sourceTodoId: i.sourceTodoId ?? null, createdAt: ts, updatedAt: ts, deletedAt: null,
    };
    commit((cur) => ({
      ...cur,
      transactions: [...cur.transactions, tx],
      payments: i.paidAmount > 0
        ? [...cur.payments, { id: uid(), txId: id, walletId: i.walletId!, amount: i.paidAmount, date: i.date, note: null, createdAt: ts }]
        : cur.payments,
      todos: i.sourceTodoId
        ? cur.todos.map((t) => (t.id === i.sourceTodoId ? { ...t, done: true, convertedTxId: id, updatedAt: ts } : t))
        : cur.todos,
    }));
    return { ok: true, id };
  }, [commit]);

  const updateTransaction: AppValue["updateTransaction"] = useCallback((id, p) => {
    const l = read();
    const tx = l.transactions.find((t) => t.id === id);
    if (!tx || tx.deletedAt) return fail(tr("লেনদেন পাওয়া যায়নি"));
    const d = dnow();
    const paid = d.paidByTx.get(id) ?? 0;
    const amount = p.amount ?? tx.amount;
    if (!Number.isSafeInteger(amount) || amount <= 0) return fail(tr("পরিমাণ শূন্যের বেশি হতে হবে"));
    if (amount < paid) return fail(tr("পরিমাণ ইতিমধ্যে পরিশোধিত টাকার কম হতে পারে না"));
    const date = p.date ?? tx.date;
    if (!isValidDate(date)) return fail(tr("তারিখ সঠিক নয়"));
    if (p.dueDate && !isValidDate(p.dueDate)) return fail(tr("শেষ তারিখ সঠিক নয়"));
    const categoryId = p.categoryId ?? tx.categoryId;
    const cat = l.categories.find((c) => c.id === categoryId);
    if (!cat || cat.kind !== tx.kind) return fail(tr("ক্যাটাগরি বেছে নিন"));
    const moveTo = p.walletId && p.walletId !== tx.walletId ? l.wallets.find((w) => w.id === p.walletId && !w.archived) : undefined;
    if (p.walletId && p.walletId !== tx.walletId && !moveTo) return fail(tr("ওয়ালেট বেছে নিন"));
    const remaining = amount - paid;
    const dueDirection: Direction | null = remaining > 0 ? tx.dueDirection ?? (tx.kind === "expense" ? "payable" : "receivable") : tx.dueDirection ?? null;
    commit((cur) => ({
      ...cur,
      payments: moveTo
        ? cur.payments.map((x) => (x.txId === id && !x.deletedAt ? { ...x, walletId: moveTo.id, updatedAt: stamp() } : x))
        : cur.payments,
      transactions: cur.transactions.map((t) =>
        t.id !== id ? t : {
          ...t,
          walletId: moveTo && paid > 0 ? moveTo.id : t.walletId,
          title: p.title !== undefined ? clean(p.title) || cat.name : t.title,
          amount, categoryId, date, dueDirection,
          dueDate: p.dueDate !== undefined ? p.dueDate : t.dueDate,
          party: p.party !== undefined ? orNull(p.party) : t.party,
          qtyMilli: p.qtyMilli !== undefined ? p.qtyMilli : t.qtyMilli,
          unit: p.unit !== undefined ? orNull(p.unit) : t.unit,
          unitPrice: p.unitPrice !== undefined ? p.unitPrice : t.unitPrice,
          note: p.note !== undefined ? orNull(p.note) : t.note,
          updatedAt: stamp(),
        },
      ),
    }));
    return { ok: true, id };
  }, [commit]);

  const restoreTransaction = useCallback((id: string) => {
    commit((cur) => ({ ...cur, transactions: cur.transactions.map((t) => (t.id === id ? { ...t, deletedAt: null, updatedAt: stamp() } : t)) }));
  }, [commit]);

  const deleteTransaction: AppValue["deleteTransaction"] = useCallback((id) => {
    commit((cur) => ({ ...cur, transactions: cur.transactions.map((t) => (t.id === id ? { ...t, deletedAt: stamp(), updatedAt: stamp() } : t)) }));
    toast(tr("লেনদেন মুছে ফেলা হয়েছে"), { action: { label: tr("ফিরিয়ে আনুন"), run: () => restoreTransaction(id) } });
  }, [commit, toast, restoreTransaction]);

  const addPayment: AppValue["addPayment"] = useCallback((i) => {
    const l = read();
    const tx = l.transactions.find((t) => t.id === i.txId && !t.deletedAt);
    if (!tx) return fail(tr("লেনদেন পাওয়া যায়নি"));
    if (!l.wallets.some((w) => w.id === i.walletId && !w.archived)) return fail(tr("ওয়ালেট বেছে নিন"));
    if (!isValidDate(i.date)) return fail(tr("তারিখ সঠিক নয়"));
    const remaining = remainingOf(dnow(), tx);
    if (!Number.isSafeInteger(i.amount) || i.amount <= 0) return fail(tr("পরিমাণ শূন্যের বেশি হতে হবে"));
    if (i.amount > remaining) return fail(tr("পরিমাণ বাকির চেয়ে বেশি হতে পারে না"));
    commit((cur) => ({
      ...cur,
      payments: [...cur.payments, { id: uid(), txId: i.txId, walletId: i.walletId, amount: i.amount, date: i.date, note: orNull(i.note), createdAt: stamp(), updatedAt: stamp(), deletedAt: null }],
      transactions: cur.transactions.map((t) => (t.id === i.txId ? { ...t, updatedAt: stamp() } : t)),
    }));
    return { ok: true };
  }, [commit]);

  const deletePayment: AppValue["deletePayment"] = useCallback((id) => {
    const p = read().payments.find((x) => x.id === id && !x.deletedAt);
    if (!p) return;
    // Tombstone instead of removal: a cancelled payment must stay cancelled after a backup merge.
    const setDeleted = (deletedAt: number | null) => (cur: Ledger): Ledger => {
      const ts = stamp();
      return {
        ...cur,
        payments: cur.payments.map((x) => (x.id === id ? { ...x, deletedAt, updatedAt: ts } : x)),
        transactions: cur.transactions.map((t) => (t.id === p.txId ? { ...t, updatedAt: ts } : t)),
      };
    };
    commit(setDeleted(stamp()));
    toast(tr("পরিশোধ বাতিল করা হয়েছে"), {
      action: { label: tr("ফিরিয়ে আনুন"), run: () => commit(setDeleted(null)) },
    });
  }, [commit, toast]);

  const saveWallet: AppValue["saveWallet"] = useCallback((i) => {
    const name = clean(i.name);
    if (!name) return fail(tr("ওয়ালেটের নাম লিখুন"));
    if (!Number.isSafeInteger(i.openingPoisha)) return fail(tr("প্রারম্ভিক ব্যালেন্স সঠিক নয়"));
    if (read().wallets.some((w) => w.id !== i.id && !w.archived && w.name === name)) return fail(tr("এই নামে আরেকটি ওয়ালেট আছে"));
    const ts = stamp();
    commit((cur) => i.id
      ? { ...cur, wallets: cur.wallets.map((w) => (w.id === i.id ? { ...w, name, type: i.type, openingPoisha: i.openingPoisha, color: i.color, updatedAt: ts } : w)) }
      : { ...cur, wallets: [...cur.wallets, { id: uid(), name, type: i.type, openingPoisha: i.openingPoisha, color: i.color, archived: false, createdAt: ts, updatedAt: ts }] });
    return { ok: true };
  }, [commit]);

  const setWalletArchived: AppValue["setWalletArchived"] = useCallback((id, archived) => {
    const l = read();
    if (archived && l.wallets.filter((w) => !w.archived).length <= 1) return fail(tr("অন্তত একটি সক্রিয় ওয়ালেট থাকতে হবে"));
    commit((cur) => ({ ...cur, wallets: cur.wallets.map((w) => (w.id === id ? { ...w, archived, updatedAt: stamp() } : w)) }));
    return { ok: true };
  }, [commit]);

  const addTransfer: AppValue["addTransfer"] = useCallback((i) => {
    const l = read();
    if (i.fromWalletId === i.toWalletId) return fail(tr("একই ওয়ালেটে স্থানান্তর করা যায় না"));
    if (!l.wallets.some((w) => w.id === i.fromWalletId) || !l.wallets.some((w) => w.id === i.toWalletId)) return fail(tr("ওয়ালেট বেছে নিন"));
    if (!Number.isSafeInteger(i.amount) || i.amount <= 0) return fail(tr("পরিমাণ শূন্যের বেশি হতে হবে"));
    if (!isValidDate(i.date)) return fail(tr("তারিখ সঠিক নয়"));
    commit((cur) => ({ ...cur, transfers: [...cur.transfers, { id: uid(), fromWalletId: i.fromWalletId, toWalletId: i.toWalletId, amount: i.amount, date: i.date, note: orNull(i.note), createdAt: stamp(), updatedAt: stamp(), deletedAt: null }] }));
    return { ok: true };
  }, [commit]);

  const deleteTransfer: AppValue["deleteTransfer"] = useCallback((id) => {
    const setDeleted = (deletedAt: number | null) => (cur: Ledger): Ledger => ({
      ...cur,
      transfers: cur.transfers.map((t: Transfer) => (t.id === id ? { ...t, deletedAt, updatedAt: stamp() } : t)),
    });
    commit(setDeleted(stamp()));
    toast(tr("স্থানান্তর বাতিল হয়েছে"), { action: { label: tr("ফিরিয়ে আনুন"), run: () => commit(setDeleted(null)) } });
  }, [commit, toast]);

  const saveCategory: AppValue["saveCategory"] = useCallback((i) => {
    const name = clean(i.name);
    if (!name) return fail(tr("ক্যাটাগরির নাম লিখুন"));
    if (read().categories.some((c) => c.id !== i.id && !c.archived && c.kind === i.kind && c.name === name)) return fail(tr("এই নামে ক্যাটাগরি আগেই আছে"));
    const ts = stamp();
    commit((cur) => i.id
      ? { ...cur, categories: cur.categories.map((c) => (c.id === i.id ? { ...c, name, color: i.color, icon: i.icon, updatedAt: ts } : c)) }
      : { ...cur, categories: [...cur.categories, { id: uid(), name, kind: i.kind, color: i.color, icon: i.icon, sortOrder: cur.categories.length, archived: false, createdAt: ts, updatedAt: ts } as Category] });
    return { ok: true };
  }, [commit]);

  const setCategoryArchived: AppValue["setCategoryArchived"] = useCallback((id, archived) => {
    const l = read();
    const cat = l.categories.find((c) => c.id === id);
    if (!cat) return fail(tr("ক্যাটাগরি পাওয়া যায়নি"));
    if (archived && l.categories.filter((c) => c.kind === cat.kind && !c.archived).length <= 1) return fail(tr("এই ধরনের অন্তত একটি ক্যাটাগরি সক্রিয় থাকতে হবে"));
    commit((cur) => ({ ...cur, categories: cur.categories.map((c) => (c.id === id ? { ...c, archived, updatedAt: stamp() } : c)) }));
    return { ok: true };
  }, [commit]);

  const saveTodo: AppValue["saveTodo"] = useCallback((i) => {
    const title = clean(i.title);
    if (!title) return fail(tr("কী কিনতে হবে লিখুন"));
    if (i.dueDate && !isValidDate(i.dueDate)) return fail(tr("তারিখ সঠিক নয়"));
    const ts = stamp();
    commit((cur) => i.id
      ? { ...cur, todos: cur.todos.map((t) => (t.id === i.id ? { ...t, title, qtyMilli: i.qtyMilli ?? null, unit: orNull(i.unit), estimate: i.estimate ?? null, categoryId: i.categoryId, priority: i.priority, dueDate: i.dueDate ?? null, updatedAt: ts } : t)) }
      : { ...cur, todos: [...cur.todos, { id: uid(), title, qtyMilli: i.qtyMilli ?? null, unit: orNull(i.unit), estimate: i.estimate ?? null, categoryId: i.categoryId, priority: i.priority, dueDate: i.dueDate ?? null, done: false, convertedTxId: null, createdAt: ts, updatedAt: ts, deletedAt: null } as Todo] });
    return { ok: true };
  }, [commit]);

  const toggleTodo: AppValue["toggleTodo"] = useCallback((id) => {
    commit((cur) => ({ ...cur, todos: cur.todos.map((t) => (t.id === id ? { ...t, done: !t.done, updatedAt: stamp() } : t)) }));
  }, [commit]);

  const deleteTodo: AppValue["deleteTodo"] = useCallback((id) => {
    commit((cur) => ({ ...cur, todos: cur.todos.map((t) => (t.id === id ? { ...t, deletedAt: stamp(), updatedAt: stamp() } : t)) }));
    toast(tr("তালিকা থেকে সরানো হয়েছে"), {
      action: { label: tr("ফিরিয়ে আনুন"), run: () => commit((cur) => ({ ...cur, todos: cur.todos.map((t) => (t.id === id ? { ...t, deletedAt: null, updatedAt: stamp() } : t)) })) },
    });
  }, [commit, toast]);

  const setBudget: AppValue["setBudget"] = useCallback((monthKey, limit) => {
    commit((cur) => ({
      ...cur,
      // limit 0 is kept as a tombstone ('no budget') so that removal wins over a stale copy when a backup is merged
      budgets: [...cur.budgets.filter((b) => b.monthKey !== monthKey), ...(limit > 0 || cur.budgets.some((b) => b.monthKey === monthKey) ? [{ monthKey, limit: Math.max(0, limit), updatedAt: stamp() }] : [])],
    }));
  }, [commit]);

  const setCategoryBudget: AppValue["setCategoryBudget"] = useCallback((monthKey, categoryId, limit) => {
    commit((cur) => ({
      ...cur,
      categoryBudgets: [
        ...cur.categoryBudgets.filter((b) => !(b.monthKey === monthKey && b.categoryId === categoryId)),
        ...(limit > 0 || cur.categoryBudgets.some((b) => b.monthKey === monthKey && b.categoryId === categoryId) ? [{ monthKey, categoryId, limit: Math.max(0, limit), updatedAt: stamp() }] : []),
      ],
    }));
  }, [commit]);

  const copyBudget: AppValue["copyBudget"] = useCallback((fromMonth, toMonth) => {
    const l = read();
    const total = l.budgets.find((b) => b.monthKey === fromMonth)?.limit ?? 0;
    const perCat = l.categoryBudgets.filter((b) => b.monthKey === fromMonth && b.limit > 0);
    if (!total && !perCat.length) return 0;
    const ts = stamp();
    commit((cur) => ({
      ...cur,
      budgets: total ? [...cur.budgets.filter((b) => b.monthKey !== toMonth), { monthKey: toMonth, limit: total, updatedAt: ts }] : cur.budgets,
      categoryBudgets: [
        ...cur.categoryBudgets.filter((b) => !(b.monthKey === toMonth && perCat.some((x) => x.categoryId === b.categoryId))),
        ...perCat.map((b) => ({ monthKey: toMonth, categoryId: b.categoryId, limit: b.limit, updatedAt: ts })),
      ],
    }));
    return (total ? 1 : 0) + perCat.length;
  }, [commit]);

  const replaceLedger: AppValue["replaceLedger"] = useCallback((l) => {
    const errs = validateLedger(l);
    if (errs.length) return fail(errs[0]);
    pushSnapshot(tr("প্রতিস্থাপনের আগে"), JSON.stringify(read()));
    commit(() => ({ ...l, schema: 1 }));
    return { ok: true };
  }, [commit]);

  const mergeLedger: AppValue["mergeLedger"] = useCallback((incoming) => {
    const merged = mergeLedgers(read(), incoming);
    const errs = validateLedger(merged);
    if (errs.length) return fail(tr("একত্র করা যায়নি: ") + errs[0] + tr(". পূর্ণ ব্যাকআপ দিয়ে প্রতিস্থাপন করুন।"));
    commit(() => merged);
    return { ok: true };
  }, [commit]);

  const resetAll = useCallback(() => {
    pushSnapshot(tr("সব মুছে ফেলার আগে"), JSON.stringify(read()));
    commit(() => emptyLedger());
  }, [commit]);

  /* ---------------- files: the only way data leaves or enters this device ---------------- */
  const exportBackup = useCallback(() => {
    const l = read();
    downloadText(`hishab-backup-${todayISO()}.json`, "application/json", JSON.stringify(makeBackup(l), null, 2));
    const at = stamp();
    setLastBackupAt(at);
    try { localStorage.setItem(LS_BACKUP_AT, String(at)); } catch { /* reminder only */ }
  }, []);

  const exportCsv = useCallback((monthKey?: string) => {
    const l = read();
    downloadText(monthKey ? `hishab-${monthKey}.csv` : "hishab-all.csv", "text/csv", transactionsCsv(l, derive(l), monthKey));
  }, []);

  const importCsv: AppValue["importCsv"] = useCallback((rows) => {
    const out = mergeCsvRows(read(), rows);
    const errs = validateLedger(out.ledger);
    if (errs.length) return fail(tr("CSV যোগ করা যায়নি: ") + errs[0]);
    if (!out.added) return { ok: true, ...out };
    pushSnapshot(tr("CSV যোগ করার আগে"), JSON.stringify(read()));
    commit(() => out.ledger);
    return { ok: true, ...out };
  }, [commit]);

  const openAssistant = useCallback((seed = "") => {
    setAssistantSeed(seed);
    setMenuOpen(false);
    setAssistantOpen(true);
  }, []);
  const closeAssistant = useCallback(() => setAssistantOpen(false), []);

  const value: AppValue = {
    ready, ledger, derived, settings, setSettings, dark, month, setMonth,
    lastBackupAt, exportBackup, exportCsv, importCsv,
    sheet, openSheet: setSheet, closeSheet: () => setSheet(null),
    confirmState, askConfirm: setConfirm, closeConfirm: () => setConfirm(null),
    toasts, toast, dismissToast, menuOpen, setMenuOpen,
    assistantOpen, assistantSeed,
    openAssistant, closeAssistant,
    restoreTransaction,
    addTransaction, updateTransaction, deleteTransaction, addPayment, deletePayment,
    saveWallet, setWalletArchived, addTransfer, deleteTransfer, saveCategory, setCategoryArchived,
    saveTodo, toggleTodo, deleteTodo, setBudget, setCategoryBudget, copyBudget, replaceLedger, mergeLedger, resetAll,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
