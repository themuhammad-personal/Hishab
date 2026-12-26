/** npx vite-node android/tools/golden-munshi.ts — the web assistant's data tables and its answers. */
import { writeFileSync, readFileSync, copyFileSync } from "node:fs";

const FIXED = new Date(2026, 11, 17, 12, 0, 0).getTime();
const Real = Date;
globalThis.Date = class extends Real {
  constructor(...a: unknown[]) { super(...((a.length ? a : [FIXED]) as [number])); }
  static now() { return FIXED; }
} as DateConstructor;

const { KNOWLEDGE, CHAT_REPLIES } = await import("../../src/lib/brain");
const agent = await import("../../src/lib/agent");
const { converse, startersFor } = await import("../../src/lib/dialogue");
const { emptyLedger } = await import("../../src/lib/defaults");
const { derive } = await import("../../src/lib/accounting");
const { makeBackup } = await import("../../src/lib/backup");
const { setLang } = await import("../../src/lib/i18n");
const { setDigitMode } = await import("../../src/lib/money");

const src = readFileSync("src/lib/iconmap.ts", "utf8");
const block = src.slice(src.indexOf("const RULES"), src.indexOf("export function suggestIcon"));
const icons = [...block.matchAll(/\[\s*\/(.+?)\/[a-z]*\s*,\s*"([^"]+)"\s*\]/g)].map((m) => [m[1], m[2]]);
const starters: Record<string, string[]> = {};
for (const p of ["/", "/dues", "/wallets", "/shopping", "/budget", "/reports", "/settings", "/transactions", "/categories"]) starters[p] = startersFor(p);
writeFileSync("android/core/src/main/resources/assistant-data.json", JSON.stringify({
  knowledge: KNOWLEDGE, chat: CHAT_REPLIES, icons, starters,
  capabilities: agent.CAPABILITIES, limits: agent.LIMITS, noSync: agent.NO_SYNC, pageHelp: agent.PAGE_HELP,
}));
copyFileSync("src/lib/intent-model.json", "android/core/src/main/resources/intent-model.json");

const l = emptyLedger();
const cat = (kind: string, i: number) => l.categories.filter((c) => c.kind === kind)[i].id;
const [cash, bkash] = [l.wallets[0].id, l.wallets[1].id];
const at = (n: number) => FIXED - 1_000_000 + n;
const tx = (id: string, title: string, amount: number, o: Record<string, unknown> = {}) => l.transactions.push({
  id, kind: "expense", title, amount, categoryId: cat("expense", 0), walletId: null, date: "2026-12-10", dueDirection: null, dueDate: null,
  party: null, qtyMilli: null, unit: null, unitPrice: null, note: null, sourceTodoId: null, createdAt: at(l.transactions.length), updatedAt: at(l.transactions.length), deletedAt: null, ...o,
} as never);
tx("t1", "চাল", 50000);
tx("t2", "মুদি দোকান", 80000, { dueDirection: "payable", party: "মুদি দোকান", dueDate: "2026-12-12" });
tx("t3", "করিম", 120000, { kind: "income", categoryId: cat("income", 0), dueDirection: "receivable", party: "করিম", dueDate: "2026-12-25" });
tx("t4", "রিকশা ভাড়া", 8000, { categoryId: cat("expense", 2), date: "2026-12-17" });
tx("t5", "বেতন", 3000000, { kind: "income", categoryId: cat("income", 0), date: "2026-12-01" });
tx("t6", "মাছ", 45000, { date: "2026-11-14" });
tx("t7", "বই", 30000, { deletedAt: at(50), date: "2026-12-02" });
for (const [txId, amount] of [["t1", 50000], ["t4", 8000], ["t5", 3000000], ["t6", 45000], ["t2", 20000]] as const)
  l.payments.push({ id: "p-" + txId, txId, walletId: cash, amount, date: "2026-12-11", note: null, createdAt: at(100 + l.payments.length), updatedAt: at(100), deletedAt: null } as never);
l.transfers.push({ id: "tr1", fromWalletId: cash, toWalletId: bkash, amount: 100000, date: "2026-12-05", note: null, createdAt: at(1), updatedAt: at(1), deletedAt: null } as never);
const todo = (id: string, title: string, done: boolean, estimate: number | null) => l.todos.push({
  id, title, qtyMilli: null, unit: null, estimate, categoryId: cat("expense", 0), priority: "normal", dueDate: null, done, convertedTxId: null, createdAt: at(1), updatedAt: at(1), deletedAt: null,
} as never);
todo("d1", "সাবান", false, 12000);
todo("d2", "ডাল", true, null);
l.budgets.push({ monthKey: "2026-11", limit: 2500000, updatedAt: at(1) } as never);
l.budgets.push({ monthKey: "2026-12", limit: 100000, updatedAt: at(1) } as never);

const tsv = (f: string) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((r) => r.split("|")[0]);
const sentences = [...tsv("android/core/src/test/resources/munshi-sentences.tsv"), ...tsv("android/core/src/test/resources/munshi-holdout.tsv"),
  ...tsv("android/core/src/test/resources/munshi-commands.tsv")];
const talks = [
  ["বাজারে খরচ করলাম", "৫০০"], ["এই মাসে কত খরচ হলো", "আর গত মাসে?"], ["বিকাশে কত টাকা আছে", "আর ক্যাশে?"],
  ["রিকশা ভাড়া ৮০ টাকা", "আবার"], ["ওষুধ কিনলাম", "২৫০ টাকা"], ["১০০০ টাকার বাজার, ৬০০ দিলাম"],
];
const clean = (dr: Record<string, unknown>) => { const { id: _id, ...rest } = dr; return rest; };
const rows: unknown[] = [];
function run(turns: string[], lang: "bn" | "en") {
  setLang(lang); setDigitMode(lang);
  let state = {};
  const out = turns.map((said) => {
    const t = converse(said, l, derive(l), state, "2026-12-17");
    state = t.state;
    const r = t.reply;
    const drafts = r.drafts ?? (r.draft ? [r.draft] : []);
    return { input: said, said: t.said, text: r.intent === "chat_datetime" ? "" : r.text, intent: r.intent ?? null, ask: r.ask ?? null,
      answer: !!r.answer, suggest: r.suggest ?? null, drafts: drafts.map((d) => clean(d as never)) };
  });
  rows.push({ lang, turns: out });
}
for (const s of sentences) run([s], "bn");
for (const t of talks) run(t, "bn");
for (const s of sentences.filter((_, i) => i % 5 === 0)) run([s], "en");
writeFileSync("android/core/src/test/resources/assistant-golden.json", JSON.stringify({ backup: JSON.stringify(makeBackup(l)), rows }));
console.log(rows.length, "conversations;", icons.length, "icon rules");
