export type Kind = "income" | "expense";
export type Direction = "payable" | "receivable";
export type Priority = "low" | "normal" | "high";
/** `time` follows the hour and the weather (the default); the other three are the fixed themes older installs saved. */
export type ThemeMode = "time" | "light" | "dark" | "system";
export type DigitMode = "bn" | "en";
export type WalletType = "cash" | "bkash" | "nagad" | "rocket" | "bank" | "custom";

/** All money values are integer poisha. Dates are strict ISO `YYYY-MM-DD`. */
export interface Wallet {
  id: string;
  name: string;
  type: WalletType;
  openingPoisha: number;
  color: string;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Category {
  id: string;
  name: string;
  kind: Kind;
  color: string;
  icon: string;
  sortOrder: number;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Tx {
  id: string;
  kind: Kind;
  title: string;
  amount: number;
  categoryId: string;
  walletId?: string | null;
  date: string;
  dueDirection?: Direction | null;
  dueDate?: string | null;
  party?: string | null;
  qtyMilli?: number | null;
  unit?: string | null;
  unitPrice?: number | null;
  note?: string | null;
  sourceTodoId?: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
}

export interface Payment {
  id: string;
  txId: string;
  walletId: string;
  amount: number;
  date: string;
  note?: string | null;
  createdAt: number;
  /**
   * Payments are soft-deleted (tombstoned) so that a cancellation survives merging
   * a backup file into the ledger. Both fields are optional: ledgers written before
   * v1.1 have neither, and `createdAt` is used as the effective `updatedAt`.
   */
  updatedAt?: number;
  deletedAt?: number | null;
}

export interface Transfer {
  id: string;
  fromWalletId: string;
  toWalletId: string;
  amount: number;
  date: string;
  note?: string | null;
  createdAt: number;
  /** Optional for ledgers written before v1.1; `createdAt` is used instead. */
  updatedAt?: number;
  deletedAt?: number | null;
}

export interface Todo {
  id: string;
  title: string;
  qtyMilli?: number | null;
  unit?: string | null;
  estimate?: number | null;
  categoryId: string;
  priority: Priority;
  dueDate?: string | null;
  done: boolean;
  convertedTxId?: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
}

export interface Budget {
  monthKey: string;
  limit: number;
  updatedAt: number;
}

export interface CategoryBudget {
  monthKey: string;
  categoryId: string;
  limit: number;
  updatedAt: number;
}

export interface Ledger {
  schema: 1;
  wallets: Wallet[];
  categories: Category[];
  transactions: Tx[];
  payments: Payment[];
  transfers: Transfer[];
  todos: Todo[];
  budgets: Budget[];
  categoryBudgets: CategoryBudget[];
  updatedAt: number;
}

export interface Settings {
  theme: ThemeMode;
  digits: DigitMode;
  /** Interface language. Optional in storage: installs from before v3 have none and stay in Bangla. */
  lang: "bn" | "en";
}
