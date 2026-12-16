"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from "react";
import { derive, remainingOf, type Derived } from "./accounting";
import { mergeLedgers, validateLedger } from "./backup";
import { currentMonthKey, isValidDate } from "./dates";
import { SYNC_KEY_RE, emptyLedger, uid } from "./defaults";
import { pushSnapshot } from "./safety";
import { setDigitMode } from "./money";
import type {
  Category, Direction, Kind, Ledger, Priority, Settings, SyncState, Todo, Transfer, Tx, Wallet,
} from "./types";

const LS_LEDGER = "hishab:ledger:v1";
const LS_ID = "hishab:ledger-id";
const LS_SETTINGS = "hishab:settings";
const LS_VERSION = "hishab:server-version";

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
  month: string;
  setMonth: (m: string) => void;
  sync: SyncState;
  syncNow: () => void;
  ledgerId: string;
  connectLedger: (id: string) => Promise<Result>;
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
const clean = (s: string | null | undefined) => (s ?? "").trim();
const orNull = (s: string | null | undefined) => (clean(s) ? clean(s) : null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [ledger, setLedger] = useState<Ledger>(() => emptyLedger());
  const [settings, setSettingsState] = useState<Settings>({ theme: "system", digits: "bn" });
  const [month, setMonth] = useState(currentMonthKey());
  const [sync, setSync] = useState<SyncState>("local");
  const [ledgerId, setLedgerId] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [confirmState, setConfirm] = useState<ConfirmOptions | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantSeed, setAssistantSeed] = useState("");

  const dirty = useRef(false);
  const ledgerRef = useRef(ledger);
  const idRef = useRef("");
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pushing = useRef(false);
  const toastSeq = useRef(0);

  // keep module-level digit formatter in step with settings
  setDigitMode(settings.digits);

  const derived = useMemo(() => derive(ledger), [ledger]);

  /* ---------------- toasts / dialogs ---------------- */
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback<AppValue["toast"]>((message, opts) => {
    const id = ++toastSeq.current;
    setToasts((t) => [...t.slice(-2), { id, message, ...opts }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts?.action ? 7000 : 3800);
  }, []);

  /* ---------------- sync ---------------- */
  const push = useCallback(async function push() {
    const id = idRef.current;
    if (!id || pushing.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSync("offline");
      return;
    }
    pushing.current = true;
    setSync("syncing");
    try {
      let accepted = false;
      for (let attempt = 0; attempt < 4 && !accepted; attempt++) {
        dirty.current = false;
        const base = Number(localStorage.getItem(LS_VERSION) ?? 0);
        const res = await fetch(`/api/ledger/${id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ data: ledgerRef.current, baseVersion: base }),
        });
        if (id !== idRef.current) return; // sync key was switched while we were in flight
        if (res.status === 409) {
          const server = (await res.json()) as { data: Ledger; version: number };
          if (!validateLedger(server.data).length) {
            const merged = mergeLedgers(ledgerRef.current, server.data);
            ledgerRef.current = merged;
            setLedger(merged);
            localStorage.setItem(LS_LEDGER, JSON.stringify(merged));
          }
          localStorage.setItem(LS_VERSION, String(server.version));
          continue;
        }
        if (!res.ok) throw new Error(String(res.status));
        const out = (await res.json()) as { version: number };
        localStorage.setItem(LS_VERSION, String(out.version));
        accepted = true;
      }
      if (!accepted) throw new Error("conflict");
      setSync(dirty.current ? "local" : "synced");
      if (dirty.current) pushTimer.current = setTimeout(push, 400);
    } catch {
      dirty.current = true;
      setSync(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "failed");
    } finally {
      pushing.current = false;
    }
  }, []);

  const schedulePush = useCallback(() => {
    if (pushTimer.current) clearTimeout(pushTimer.current);
    setSync("local");
    pushTimer.current = setTimeout(push, 900);
  }, [push]);

  const syncNow = useCallback(() => {
    if (pushTimer.current) clearTimeout(pushTimer.current);
    dirty.current = true;
    push();
  }, [push]);

  /* ---------------- boot ---------------- */
  const lastPull = useRef(0);

  /** Pull the server copy, merge it into the local one and push the result if anything differs. */
  const reconcile = useCallback(async (opts?: { adoptServer?: boolean }) => {
    const id = idRef.current;
    if (!id) return;
    if (!navigator.onLine) return setSync("offline");
    try {
      setSync("syncing");
      const res = await fetch(`/api/ledger/${id}`, { cache: "no-store" });
      if (id !== idRef.current) return;
      if (res.status === 404) {
        dirty.current = true;
        return void push();
      }
      if (!res.ok) throw new Error();
      const server = (await res.json()) as { data: Ledger; version: number };
      const known = Number(localStorage.getItem(LS_VERSION) ?? 0);
      if (server.version !== known && !validateLedger(server.data).length) {
        // adopt wholesale only while the user has not typed anything yet; otherwise merge
        const merged = opts?.adoptServer && !dirty.current ? server.data : mergeLedgers(ledgerRef.current, server.data);
        ledgerRef.current = merged;
        setLedger(merged);
        localStorage.setItem(LS_LEDGER, JSON.stringify(merged));
        localStorage.setItem(LS_VERSION, String(server.version));
      }
      if (dirty.current || server.version !== known) {
        dirty.current = true;
        push();
      } else setSync("synced");
    } catch {
      setSync(navigator.onLine ? "failed" : "offline");
    }
  }, [push]);

  useEffect(() => {
    let l: Ledger | null = null;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(LS_LEDGER);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!validateLedger(parsed).length) l = parsed as Ledger;
      }
    } catch {
      /* handled below */
    }
    // A stored ledger that fails validation must never be silently replaced by an empty one:
    // park the raw text as a safety snapshot first so it can be inspected/exported later.
    let unreadable = false;
    if (raw && !l) {
      unreadable = pushSnapshot("অপঠনযোগ্য ডেটা (স্বয়ংক্রিয়)", raw);
    }
    const fresh = !l;
    const initial = l ?? emptyLedger();
    let id = localStorage.getItem(LS_ID);
    if (!id || !SYNC_KEY_RE.test(id)) {
      // Older builds could mint a non-UUID key over plain http; the server rejects those.
      id = uid();
      localStorage.setItem(LS_ID, id);
      localStorage.setItem(LS_VERSION, "0");
    }
    try {
      const s = JSON.parse(localStorage.getItem(LS_SETTINGS) ?? "null");
      if (s && typeof s === "object") {
        setSettingsState({
          theme: s.theme === "dark" || s.theme === "light" ? s.theme : "system",
          digits: s.digits === "en" ? "en" : "bn",
        });
      }
    } catch {
      /* ignore */
    }
    idRef.current = id;
    ledgerRef.current = initial;
    setLedger(initial);
    setLedgerId(id);
    if (fresh) localStorage.setItem(LS_LEDGER, JSON.stringify(initial));
    setReady(true);
    if (unreadable) {
      setTimeout(() => toast("সংরক্ষিত ডেটা পড়া যায়নি। কপিটি সেটিংসের “নিরাপত্তা কপি”-তে রাখা আছে।", { tone: "error" }), 600);
    }

    // First launch on this device with a server copy → adopt it instead of merging two seeds.
    reconcile({ adoptServer: fresh });

    const onStorage = (e: StorageEvent) => {
      if (e.key === LS_LEDGER && e.newValue) {
        try {
          const next = JSON.parse(e.newValue);
          if (!validateLedger(next).length) {
            ledgerRef.current = next;
            setLedger(next);
          }
        } catch {
          /* ignore */
        }
      }
    };
    const onOnline = () => {
      lastPull.current = Date.now();
      reconcile();
    };
    // Coming back to the app (tab/PWA focus) is the moment another device's changes matter.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastPull.current < 20_000) return;
      lastPull.current = Date.now();
      if (dirty.current) push();
      else reconcile();
    };
    const onOffline = () => setSync("offline");
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [push, reconcile, toast]);

  /* ---------------- theme ---------------- */
  useEffect(() => {
    const apply = () => {
      const dark = settings.theme === "dark" || (settings.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#101C17" : "#F7F8F3");
    };
    apply();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [settings.theme]);

  const setSettings = useCallback((p: Partial<Settings>) => {
    setSettingsState((s) => {
      const next = { ...s, ...p };
      localStorage.setItem(LS_SETTINGS, JSON.stringify(next));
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
        toast("ডিভাইসে জায়গা নেই — ডেটা সংরক্ষণ করা যায়নি", { tone: "error" });
      }
      dirty.current = true;
      schedulePush();
    },
    [schedulePush, toast],
  );

  const read = () => ledgerRef.current;
  const dnow = () => derive(ledgerRef.current);

  /* ---------------- actions ---------------- */
  const addTransaction: AppValue["addTransaction"] = useCallback((i) => {
    const l = read();
    const title = clean(i.title);
    if (!Number.isSafeInteger(i.amount) || i.amount <= 0) return fail("পরিমাণ শূন্যের বেশি হতে হবে");
    if (!isValidDate(i.date)) return fail("তারিখ সঠিক নয়");
    const cat = l.categories.find((c) => c.id === i.categoryId);
    if (!cat || cat.kind !== i.kind) return fail("ক্যাটাগরি বেছে নিন");
    if (i.paidAmount < 0 || i.paidAmount > i.amount) return fail("পরিশোধ মোট পরিমাণের বেশি হতে পারে না");
    if (i.paidAmount > 0 && !l.wallets.some((w) => w.id === i.walletId && !w.archived)) return fail("ওয়ালেট বেছে নিন");
    if (i.dueDate && !isValidDate(i.dueDate)) return fail("শেষ তারিখ সঠিক নয়");
    if (i.sourceTodoId) {
      const todo = l.todos.find((t) => t.id === i.sourceTodoId);
      if (!todo || todo.convertedTxId) return fail("এই তালিকাভুক্ত আইটেম আগেই খরচে রূপান্তরিত হয়েছে");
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
    if (!tx || tx.deletedAt) return fail("লেনদেন পাওয়া যায়নি");
    const d = dnow();
    const paid = d.paidByTx.get(id) ?? 0;
    const amount = p.amount ?? tx.amount;
    if (!Number.isSafeInteger(amount) || amount <= 0) return fail("পরিমাণ শূন্যের বেশি হতে হবে");
    if (amount < paid) return fail("পরিমাণ ইতিমধ্যে পরিশোধিত টাকার কম হতে পারে না");
    const date = p.date ?? tx.date;
    if (!isValidDate(date)) return fail("তারিখ সঠিক নয়");
    if (p.dueDate && !isValidDate(p.dueDate)) return fail("শেষ তারিখ সঠিক নয়");
    const categoryId = p.categoryId ?? tx.categoryId;
    const cat = l.categories.find((c) => c.id === categoryId);
    if (!cat || cat.kind !== tx.kind) return fail("ক্যাটাগরি বেছে নিন");
    const remaining = amount - paid;
    const dueDirection: Direction | null = remaining > 0 ? tx.dueDirection ?? (tx.kind === "expense" ? "payable" : "receivable") : tx.dueDirection ?? null;
    commit((cur) => ({
      ...cur,
      transactions: cur.transactions.map((t) =>
        t.id !== id ? t : {
          ...t,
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
    toast("লেনদেন মুছে ফেলা হয়েছে", { action: { label: "ফিরিয়ে আনুন", run: () => restoreTransaction(id) } });
  }, [commit, toast, restoreTransaction]);

  const addPayment: AppValue["addPayment"] = useCallback((i) => {
    const l = read();
    const tx = l.transactions.find((t) => t.id === i.txId && !t.deletedAt);
    if (!tx) return fail("লেনদেন পাওয়া যায়নি");
    if (!l.wallets.some((w) => w.id === i.walletId && !w.archived)) return fail("ওয়ালেট বেছে নিন");
    if (!isValidDate(i.date)) return fail("তারিখ সঠিক নয়");
    const remaining = remainingOf(dnow(), tx);
    if (!Number.isSafeInteger(i.amount) || i.amount <= 0) return fail("পরিমাণ শূন্যের বেশি হতে হবে");
    if (i.amount > remaining) return fail("পরিমাণ বাকির চেয়ে বেশি হতে পারে না");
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
    // Tombstone instead of removal: a cancelled payment must stay cancelled after a sync merge.
    const setDeleted = (deletedAt: number | null) => (cur: Ledger): Ledger => {
      const ts = stamp();
      return {
        ...cur,
        payments: cur.payments.map((x) => (x.id === id ? { ...x, deletedAt, updatedAt: ts } : x)),
        transactions: cur.transactions.map((t) => (t.id === p.txId ? { ...t, updatedAt: ts } : t)),
      };
    };
    commit(setDeleted(stamp()));
    toast("পরিশোধ বাতিল করা হয়েছে", {
      action: { label: "ফিরিয়ে আনুন", run: () => commit(setDeleted(null)) },
    });
  }, [commit, toast]);

  const saveWallet: AppValue["saveWallet"] = useCallback((i) => {
    const name = clean(i.name);
    if (!name) return fail("ওয়ালেটের নাম লিখুন");
    if (!Number.isSafeInteger(i.openingPoisha)) return fail("প্রারম্ভিক ব্যালেন্স সঠিক নয়");
    if (read().wallets.some((w) => w.id !== i.id && !w.archived && w.name === name)) return fail("এই নামে আরেকটি ওয়ালেট আছে");
    const ts = stamp();
    commit((cur) => i.id
      ? { ...cur, wallets: cur.wallets.map((w) => (w.id === i.id ? { ...w, name, type: i.type, openingPoisha: i.openingPoisha, color: i.color, updatedAt: ts } : w)) }
      : { ...cur, wallets: [...cur.wallets, { id: uid(), name, type: i.type, openingPoisha: i.openingPoisha, color: i.color, archived: false, createdAt: ts, updatedAt: ts }] });
    return { ok: true };
  }, [commit]);

  const setWalletArchived: AppValue["setWalletArchived"] = useCallback((id, archived) => {
    const l = read();
    if (archived && l.wallets.filter((w) => !w.archived).length <= 1) return fail("অন্তত একটি সক্রিয় ওয়ালেট থাকতে হবে");
    commit((cur) => ({ ...cur, wallets: cur.wallets.map((w) => (w.id === id ? { ...w, archived, updatedAt: stamp() } : w)) }));
    return { ok: true };
  }, [commit]);

  const addTransfer: AppValue["addTransfer"] = useCallback((i) => {
    const l = read();
    if (i.fromWalletId === i.toWalletId) return fail("একই ওয়ালেটে স্থানান্তর করা যায় না");
    if (!l.wallets.some((w) => w.id === i.fromWalletId) || !l.wallets.some((w) => w.id === i.toWalletId)) return fail("ওয়ালেট বেছে নিন");
    if (!Number.isSafeInteger(i.amount) || i.amount <= 0) return fail("পরিমাণ শূন্যের বেশি হতে হবে");
    if (!isValidDate(i.date)) return fail("তারিখ সঠিক নয়");
    commit((cur) => ({ ...cur, transfers: [...cur.transfers, { id: uid(), fromWalletId: i.fromWalletId, toWalletId: i.toWalletId, amount: i.amount, date: i.date, note: orNull(i.note), createdAt: stamp(), updatedAt: stamp(), deletedAt: null }] }));
    return { ok: true };
  }, [commit]);

  const deleteTransfer: AppValue["deleteTransfer"] = useCallback((id) => {
    const setDeleted = (deletedAt: number | null) => (cur: Ledger): Ledger => ({
      ...cur,
      transfers: cur.transfers.map((t: Transfer) => (t.id === id ? { ...t, deletedAt, updatedAt: stamp() } : t)),
    });
    commit(setDeleted(stamp()));
    toast("স্থানান্তর বাতিল হয়েছে", { action: { label: "ফিরিয়ে আনুন", run: () => commit(setDeleted(null)) } });
  }, [commit, toast]);

  const saveCategory: AppValue["saveCategory"] = useCallback((i) => {
    const name = clean(i.name);
    if (!name) return fail("ক্যাটাগরির নাম লিখুন");
    if (read().categories.some((c) => c.id !== i.id && !c.archived && c.kind === i.kind && c.name === name)) return fail("এই নামে ক্যাটাগরি আগেই আছে");
    const ts = stamp();
    commit((cur) => i.id
      ? { ...cur, categories: cur.categories.map((c) => (c.id === i.id ? { ...c, name, color: i.color, icon: i.icon, updatedAt: ts } : c)) }
      : { ...cur, categories: [...cur.categories, { id: uid(), name, kind: i.kind, color: i.color, icon: i.icon, sortOrder: cur.categories.length, archived: false, createdAt: ts, updatedAt: ts } as Category] });
    return { ok: true };
  }, [commit]);

  const setCategoryArchived: AppValue["setCategoryArchived"] = useCallback((id, archived) => {
    const l = read();
    const cat = l.categories.find((c) => c.id === id);
    if (!cat) return fail("ক্যাটাগরি পাওয়া যায়নি");
    if (archived && l.categories.filter((c) => c.kind === cat.kind && !c.archived).length <= 1) return fail("এই ধরনের অন্তত একটি ক্যাটাগরি সক্রিয় থাকতে হবে");
    commit((cur) => ({ ...cur, categories: cur.categories.map((c) => (c.id === id ? { ...c, archived, updatedAt: stamp() } : c)) }));
    return { ok: true };
  }, [commit]);

  const saveTodo: AppValue["saveTodo"] = useCallback((i) => {
    const title = clean(i.title);
    if (!title) return fail("কী কিনতে হবে লিখুন");
    if (i.dueDate && !isValidDate(i.dueDate)) return fail("তারিখ সঠিক নয়");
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
    toast("তালিকা থেকে সরানো হয়েছে", {
      action: { label: "ফিরিয়ে আনুন", run: () => commit((cur) => ({ ...cur, todos: cur.todos.map((t) => (t.id === id ? { ...t, deletedAt: null, updatedAt: stamp() } : t)) })) },
    });
  }, [commit, toast]);

  const setBudget: AppValue["setBudget"] = useCallback((monthKey, limit) => {
    commit((cur) => ({
      ...cur,
      // limit 0 is kept as a tombstone ('no budget') so that removal wins over a stale copy on merge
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

  const replaceLedger: AppValue["replaceLedger"] = useCallback((l) => {
    const errs = validateLedger(l);
    if (errs.length) return fail(errs[0]);
    pushSnapshot("প্রতিস্থাপনের আগে", JSON.stringify(read()));
    commit(() => ({ ...l, schema: 1 }));
    return { ok: true };
  }, [commit]);

  const mergeLedger: AppValue["mergeLedger"] = useCallback((incoming) => {
    const merged = mergeLedgers(read(), incoming);
    const errs = validateLedger(merged);
    if (errs.length) return fail("একত্র করা যায়নি: " + errs[0] + ". পূর্ণ ব্যাকআপ দিয়ে প্রতিস্থাপন করুন।");
    commit(() => merged);
    return { ok: true };
  }, [commit]);

  const resetAll = useCallback(() => {
    pushSnapshot("সব মুছে ফেলার আগে", JSON.stringify(read()));
    commit(() => emptyLedger());
  }, [commit]);

  const connectLedger: AppValue["connectLedger"] = useCallback(async (raw) => {
    const id = raw.trim().toLowerCase();
    if (!SYNC_KEY_RE.test(id)) return fail("সিঙ্ক কী সঠিক নয়");
    try {
      const res = await fetch(`/api/ledger/${id}`, { cache: "no-store" });
      if (res.status === 404) return fail("এই কী দিয়ে কোনো খাতা পাওয়া যায়নি");
      if (!res.ok) return fail("সার্ভারে সংযোগ ব্যর্থ");
      const server = (await res.json()) as { data: Ledger; version: number };
      if (validateLedger(server.data).length) return fail("সার্ভারের ডেটা পড়া যায়নি");
      pushSnapshot("অন্য সিঙ্ক কী যুক্ত করার আগে", JSON.stringify(read()));
      idRef.current = id;
      setLedgerId(id);
      localStorage.setItem(LS_ID, id);
      localStorage.setItem(LS_VERSION, String(server.version));
      ledgerRef.current = server.data;
      setLedger(server.data);
      localStorage.setItem(LS_LEDGER, JSON.stringify(server.data));
      dirty.current = false;
      setSync("synced");
      return { ok: true };
    } catch {
      return fail("ইন্টারনেট সংযোগ পাওয়া যায়নি");
    }
  }, []);

  const openAssistant = useCallback((seed = "") => {
    setAssistantSeed(seed);
    setMenuOpen(false);
    setAssistantOpen(true);
  }, []);
  const closeAssistant = useCallback(() => setAssistantOpen(false), []);

  const value: AppValue = {
    ready, ledger, derived, settings, setSettings, month, setMonth, sync, syncNow, ledgerId, connectLedger,
    sheet, openSheet: setSheet, closeSheet: () => setSheet(null),
    confirmState, askConfirm: setConfirm, closeConfirm: () => setConfirm(null),
    toasts, toast, dismissToast, menuOpen, setMenuOpen,
    assistantOpen, assistantSeed,
    openAssistant, closeAssistant,
    restoreTransaction,
    addTransaction, updateTransaction, deleteTransaction, addPayment, deletePayment,
    saveWallet, setWalletArchived, addTransfer, deleteTransfer, saveCategory, setCategoryArchived,
    saveTodo, toggleTodo, deleteTodo, setBudget, setCategoryBudget, replaceLedger, mergeLedger, resetAll,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
