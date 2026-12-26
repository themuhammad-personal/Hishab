/**
 * Runs the WEB implementation and records what it answers, so the Kotlin core can be checked
 * against the same inputs. Run from the repo root:  npx vite-node android/tools/golden.ts
 */
import { writeFileSync, readFileSync } from "node:fs";
import { derive, monthSummary, categorySpend, budgetState, largestRemainder, totalBalance, dueItems, openDueTotals, dailyExpenses, itemInsights } from "../../src/lib/accounting";
import { parseBackup, makeBackup, mergeLedgers, backupDue } from "../../src/lib/backup";
import { transactionsCsv, parseTransactionsCsv, mergeCsvRows } from "../../src/lib/csv";
import { emptyLedger } from "../../src/lib/defaults";
import { banglaDate, formatDate, formatDateLong, dueLabel, shiftMonth, monthEnd, monthLabel } from "../../src/lib/dates";
import { formatMoney, formatCompact, parseTaka, parseQuantity, lineTotal, poishaToInput, scaleToPoisha, setDigitMode } from "../../src/lib/money";
import { suggestIcon } from "../../src/lib/iconmap";
import { setLang } from "../../src/lib/i18n";
import { EN, EN_NAMES } from "../../src/lib/i18n-en";
import type { Ledger } from "../../src/lib/types";

// dictionary and icon rules come straight from the web sources
const src = readFileSync("src/lib/iconmap.ts", "utf8");
const iconRules = [...src.slice(src.indexOf("const RULES"), src.indexOf("export function suggestIcon")).matchAll(/\[\/((?:\\.|[^\/\\\n])+)\/(i?), "([\w-]+)"\]/g)].map((m) => [m[1], m[2], m[3]]);
writeFileSync("android/core/src/main/resources/i18n.json", JSON.stringify({ en: EN, names: EN_NAMES, iconRules }));

let seed = 7;
const rnd = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const pickOf = <T,>(a: T[]) => a[rnd(a.length)];
const date = () => `202${5 + rnd(2)}-${String(1 + rnd(12)).padStart(2, "0")}-${String(1 + rnd(28)).padStart(2, "0")}`;
const TITLES = ["চাল", "মাছ", "=SUM(A1)", "a, \"quoted\"", "রিকশা ভাড়া", "", "বেতন", "line\nbreak"];

function randomLedger(): Ledger {
  const l = emptyLedger();
  l.wallets.forEach((w, i) => { w.id = "w" + i; w.openingPoisha = rnd(5000000) - 1000000; });
  l.categories.forEach((c, i) => { c.id = "c" + i; });
  for (let i = 0; i < 60; i++) {
    const c = pickOf(l.categories);
    const amount = 1 + rnd(3000000);
    l.transactions.push({ id: "t" + i, kind: c.kind, title: pickOf(TITLES), amount, categoryId: c.id, walletId: pickOf([null, "w0", "w1"]), date: date(),
      dueDirection: rnd(3) === 0 ? pickOf(["payable", "receivable"] as const) : null, dueDate: rnd(4) === 0 ? date() : null, party: rnd(3) ? null : "রহিম স্টোর",
      note: rnd(5) ? null : "নোট; -5", createdAt: 1000 + i, updatedAt: 1000 + i, deletedAt: rnd(9) === 0 ? 5000 : null });
    if (rnd(4)) l.payments.push({ id: "p" + i, txId: "t" + i, walletId: "w" + rnd(3), amount: rnd(3) ? amount : 1 + rnd(amount), date: date(), createdAt: 2000 + i, updatedAt: 2000 + i, deletedAt: rnd(12) === 0 ? 6000 : null });
  }
  for (let i = 0; i < 8; i++) l.transfers.push({ id: "x" + i, fromWalletId: "w" + rnd(3), toWalletId: "w3", amount: 1 + rnd(100000), date: date(), createdAt: 1, deletedAt: rnd(5) ? null : 3 });
  l.transfers.forEach((t) => (t.toWalletId = t.fromWalletId === "w0" ? "w1" : "w0"));
  l.budgets.push({ monthKey: "2026-03", limit: 5000000, updatedAt: 1 });
  l.updatedAt = 9000;
  return l;
}

const ledgers = [randomLedger(), randomLedger(), randomLedger()].map((l, n) => {
  const d = derive(l);
  const months = [...new Set(l.transactions.map((t) => t.date.slice(0, 7)))].sort();
  const lang: "bn" | "en" = n === 2 ? "en" : "bn";
  setLang(lang);
  const csv = transactionsCsv(l, d);
  const parsed = parseTransactionsCsv(csv);
  const merged = mergeCsvRows({ ...emptyLedger(), updatedAt: 1 }, parsed.rows, 5000);
  const again = mergeCsvRows(l, parsed.rows, 5000);
  const out = {
    lang, backup: JSON.stringify(makeBackup(l)),
    balances: Object.fromEntries(d.balances), total: totalBalance(l, d),
    months: months.map((m) => ({ m, sum: monthSummary(d, m), spend: categorySpend(d, m).map((r) => [r.categoryId, r.amount, r.paid, r.count]), income: categorySpend(d, m, "income").map((r) => [r.categoryId, r.amount]), items: itemInsights(d, "c3", m).map((r) => [r.title, r.count, r.amount, r.average]) })),
    dues: openDueTotals(dueItems(d)), daily: dailyExpenses(d, "2026-03-31", 45).map((r) => r.amount),
    csv, csvErrors: parsed.errors, csvAdded: merged.added, csvSkipped: merged.skipped, csvNewCats: merged.newCategories, csvAgainSkipped: again.skipped,
    csvMergedBalances: [...derive(merged.ledger).balances.values()], mergedCount: mergeLedgers(l, l).transactions.length,
    due: [backupDue(l, 0), backupDue(l, 1, 86400000 * 30), backupDue(l, 10000, 86400000 * 30)],
  };
  setLang("bn");
  return out;
});

const amounts = [0, 1, 5, 50, 99, 100, 12345, 99900, 100000, 105000, 125050, 1234567, 10000000, 15000000, 99999999, 1000000000, 12345678900, -50000, -1];
const money = [] as unknown[];
for (const lang of ["bn", "en"] as const) for (const digits of ["bn", "en"] as const) {
  setLang(lang); setDigitMode(digits);
  for (const a of amounts) money.push({ lang, digits, a, f: formatMoney(a), s: formatMoney(a, { sign: true, symbol: false }), c: formatCompact(a), cs: formatCompact(a, true), i: a >= 0 ? poishaToInput(a) : null });
}
const inputs = ["১,২৫০.৫০", "0.1", "19.99", "৳ 500", "1.15", "1.005", "", "abc", "-5", "1e5", "1.234", "১২৩abc", "99999999999999999999", "5.", ".5", "0", "007", "2.5", "1.2345", "0.000", " 12 000 ", "৯৯৯৯৯৯৯৯৯৯৯.৯৯"];
const parse = inputs.map((s) => ({ s, taka: parseTaka(s), qty: parseQuantity(s) }));
const lines = [[2500, 8000], [1, 1], [500, 1], [499, 1], [333, 10000], [99999999999, 99999999999]].map(([q, p]) => ({ q, p, t: lineTotal(q, p) }));
const scales = [["1", "15", 100000], ["2", "", 1000], ["1", "000001", 100], ["0", "5", 1]].map(([w, f, k]) => ({ w, f, k, v: scaleToPoisha(w as string, f as string, k as number) }));

const dates = [] as unknown[];
for (const lang of ["bn", "en"] as const) {
  setLang(lang); setDigitMode("bn");
  for (const s of ["2025-04-13", "2025-04-14", "2026-12-16", "2027-02-14", "2028-03-14", "2024-02-29", "2026-01-01", "2026-09-30"])
    dates.push({ lang, s, bangla: banglaDate(s).text, f: formatDate(s, true), long: formatDateLong(s), next: shiftMonth(s.slice(0, 7), 1), end: monthEnd(s.slice(0, 7)), label: monthLabel(s.slice(0, 7)) });
}
setLang("bn");
const budgets = [[0, 500], [1000, 799], [1000, 800], [1000, 1000], [1000, 2500], [-1, 5], [3, 1]].map(([l, s]) => ({ l, s, r: budgetState(l, s) }));
const remainders = [[1, 1, 1], [5, 3, 2], [0, 0], [999, 1], [333, 333, 334], [7, 7, 7, 7, 7, 7, 7]].map((v) => ({ v, r: largestRemainder(v) }));
const icons = ["মাছ", "মুরগি", "বাজার সদাই", "চা", "চা-নাস্তা", "বাস ভাড়া", "বাসা ভাড়া", "ফি", "ডাক্তার", "ঈদ", "xyz", "", "রিকশা", "ইন্টারনেট বিল", "গবাদি পশু"].map((n) => ({ n, i: suggestIcon(n) }));

// tampered backups: both sides must reject (or accept) the same files with the same first message
const base = () => { const l = emptyLedger(); l.wallets.forEach((w, i) => (w.id = "w" + i)); l.categories.forEach((c, i) => (c.id = "c" + i));
  l.transactions.push({ id: "t", kind: "expense", title: "চাল", amount: 100, categoryId: "c3", date: "2026-01-01", createdAt: 1, updatedAt: 1 });
  l.payments.push({ id: "p", txId: "t", walletId: "w0", amount: 100, date: "2026-01-01", createdAt: 1 }); return JSON.parse(JSON.stringify(makeBackup(l))); };
const muts: ((b: any) => void)[] = [
  () => {}, (b) => (b.app = "x"), (b) => (b.schema = 2), (b) => delete b.ledger.todos, (b) => (b.ledger.transactions[0].amount = 1.5), (b) => (b.ledger.transactions[0].amount = -1),
  (b) => (b.ledger.transactions[0].categoryId = "ghost"), (b) => (b.ledger.transactions[0].kind = "income"), (b) => (b.ledger.transactions[0].date = "2026-02-30"),
  (b) => (b.ledger.wallets[0] = null), (b) => (b.ledger.wallets[1].id = "w0"), (b) => (b.ledger.payments[0].walletId = "no"), (b) => (b.ledger.payments[0].txId = "no"),
  (b) => (b.ledger.payments[0].amount = 500), (b) => b.ledger.transfers.push({ id: "z", fromWalletId: "w0", toWalletId: "w0", amount: 5, date: "2026-01-01", createdAt: 1 }),
  (b) => b.ledger.budgets.push({ monthKey: "26-1", limit: 5, updatedAt: 1 }), (b) => (b.ledger = null),
];
const tampered = muts.map((m) => { const b = base(); m(b); const text = JSON.stringify(b); return { text, errors: parseBackup(text).errors }; });
tampered.push({ text: "{not json", errors: parseBackup("{not json").errors }, { text: "[]", errors: parseBackup("[]").errors });

writeFileSync("android/core/src/test/resources/golden.json", JSON.stringify({ ledgers, money, parse, lines, scales, dates, budgets, remainders, icons, tampered }));
console.log("golden written");

// ---- big model: tokenizer tables, token ids and logits from the web implementation ----
const tk = readFileSync("src/lib/big-tokenizer.ts", "utf8");
const tables = tk.split("\n").find((l) => l.startsWith("const DATA"))!;
writeFileSync("android/core/src/main/resources/tokenizer.json", tables.slice(tables.indexOf("= {") + 2).trim().replace(/;$/, ""));
const { makeTokenizer } = await import("../../src/lib/big-tokenizer");
const ort = await import("onnxruntime-web");
ort.env.wasm.numThreads = 1;
const tokenizer = makeTokenizer(JSON.parse(readFileSync("public/model/vocab.json", "utf8")));
const session = await ort.InferenceSession.create(new Uint8Array(readFileSync("public/model/model_int8.onnx")), { executionProviders: ["wasm"] });
const texts = ["আজ বাজারে ৫০০ টাকা খরচ", "বেতন পেলাম ৩০,০০০", "রহিমের কাছে ২০০ টাকা পাব", "ajke rickshaw vara 60 taka", "dhar nilam 1000", "ফর্দে ২ কেজি চাল যোগ করো",
  "হাতে কত টাকা আছে?", "কেমন আছো", "আড়াইশ টাকার মাছ কিনলাম", "“quoted” — [SEP] test… ড়ো য়", "বিকাশে ৫০০ টাকা পাঠালাম", ""];
const model = [] as unknown[];
for (const t of texts) {
  const ids = tokenizer.encode(t);
  const big = (a: number[]) => new ort.Tensor("int64", BigInt64Array.from(a.map(BigInt)), [1, a.length]);
  const out = await session.run({ input_ids: big(ids), attention_mask: big(ids.map(() => 1)) });
  const logits = Array.from(out.logits.data as Float32Array);
  model.push({ t, ids, best: logits.indexOf(Math.max(...logits)), logits: logits.map((v) => v.toFixed(4)) });
}
writeFileSync("android/core/src/test/resources/model-golden.json", JSON.stringify(model));
console.log("model golden written", model.length);
