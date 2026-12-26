package app.hishab.core

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.nio.file.Files

/** Case-by-case port of the web's money, accounting and backup tests (src/lib/__tests__). */
class PortedWebTest {
    private var l = Defaults.emptyLedger(1)
    private var n = 0
    @Before fun reset() { I18n.lang = "bn"; Money.digits = "bn" }

    private val cash get() = l.wallets.first { it.type == "cash" }.id
    private val bkash get() = l.wallets.first { it.type == "bkash" }.id
    private fun cat(kind: String) = l.categories.first { it.kind == kind }.id
    private fun tx(amount: Long, kind: String = "expense", categoryId: String = cat(kind), due: String? = null, date: String = "2025-03-10",
                   title: String = "বাজার", note: String? = null): Tx {
        val t = Tx("tx-${++n}", kind, title, amount, categoryId, date = date, dueDirection = due, note = note, createdAt = 1000L + n, updatedAt = 1000L + n)
        l = l.copy(transactions = l.transactions + t); return t
    }
    private fun pay(txId: String, amount: Long, wallet: String, at: Long? = null): Payment {
        val p = Payment("pay-${++n}", txId, wallet, amount, "2025-03-11", createdAt = at ?: (2000L + n), updatedAt = at ?: (2000L + n))
        l = l.copy(payments = l.payments + p); return p
    }
    private fun open(wallet: String, v: Long) { l = l.copy(wallets = l.wallets.map { if (it.id == wallet) it.copy(openingPoisha = v) else it }) }
    private fun transfer(deleted: Long? = null) { l = l.copy(transfers = l.transfers + Transfer("t1", cash, bkash, 20000, "2025-03-10", createdAt = 1, updatedAt = 1, deletedAt = deleted)) }
    private fun Ledger.editPayment(id: String, deletedAt: Long?, at: Long) = copy(payments = payments.map { if (it.id == id) it.copy(deletedAt = deletedAt, updatedAt = at) else it })

    /* money.test.ts */
    @Test fun parsesExactly() {
        for ((s, p) in listOf("১,২৫০.৫০" to 125050L, "0.1" to 10L, "19.99" to 1999L, "৳ 500" to 50000L, "1.15" to 115L, "8.2" to 820L, "4.35" to 435L)) assertEquals(p, Money.parseTaka(s))
        for (bad in listOf("1.005", "", "abc", "-5", "1e5", "1.234", "১২৩abc", "99999999999999999999")) assertNull(bad, Money.parseTaka(bad))
    }
    @Test fun formatsIndian() {
        assertEquals("12,34,567", Money.groupIndian(1234567))
        assertEquals("১,২৫০.৫০", Money.format(125050, symbol = false))
        assertEquals("৳০", Money.format(0)); assertEquals("−৳৫০০", Money.format(-50000))
        for (p in listOf(0L, 5, 50, 100, 12345, 99999999)) assertEquals(p, Money.parseTaka(Money.poishaToInput(p)))
        assertEquals("1250.05", Money.poishaToDecimal(125005))
    }
    @Test fun quantityTimesPrice() {
        assertEquals(2500L, Money.parseQuantity("2.5")); assertEquals(30000L, Money.lineTotal(2500, 12000))
        assertEquals(33L, Money.lineTotal(333, 100)); assertEquals(2L, Money.lineTotal(1500, 1))
        assertNull(Money.lineTotal(MAX_SAFE_INTEGER, MAX_SAFE_INTEGER))
        assertEquals(115000L, Money.scaleToPoisha("1", "15", 1000)); assertEquals(20000000L, Money.scaleToPoisha("2", "", 100000)); assertNull(Money.scaleToPoisha("1", "234", 1))
    }

    /* accounting.test.ts */
    @Test fun balancesFollowWhatWasPaid() {
        open(cash, 100000); val e = tx(30000); pay(e.id, 10000, cash)
        val d = Derived(l)
        assertEquals(90000L, d.balances[cash]); assertEquals("partial", d.statusOf(e)); assertEquals(20000L, d.remainingOf(e))
    }
    @Test fun transfersAreNeitherIncomeNorExpense() {
        open(cash, 50000); transfer()
        val d = Derived(l)
        assertEquals(30000L, d.balances[cash]); assertEquals(20000L, d.balances[bkash]); assertEquals(50000L, Accounting.totalBalance(l, d))
        val s = Accounting.monthSummary(d, "2025-03"); assertEquals(0L, s.expenseTotal + s.incomeTotal)
    }
    @Test fun cancelledTransferIgnored() { transfer(deleted = 5); assertEquals(0L, Derived(l).balances[bkash]) }
    @Test fun unpaidExpenseIsPayable() {
        val e = tx(50000, due = "payable"); val d = Derived(l)
        assertEquals(0L, d.balances[cash]); assertEquals(DueTotals(50000, 1, 0, 0), Accounting.openDueTotals(Accounting.dueItems(d)))
        assertEquals("unpaid", d.statusOf(e)); assertEquals(50000L, Accounting.monthSummary(d, "2025-03").expenseUnpaid)
    }
    @Test fun cancellingPaymentRestoresDueAndWallet() {
        open(cash, 100000); val e = tx(50000, due = "payable"); val p1 = pay(e.id, 20000, cash); pay(e.id, 30000, cash)
        assertEquals("paid", Derived(l).statusOf(e))
        l = l.editPayment(p1.id, 9999, 9999); val d = Derived(l)
        assertEquals(20000L, d.remainingOf(e)); assertEquals(70000L, d.balances[cash]); assertEquals("partial", d.statusOf(e))
    }
    @Test fun receivablePaymentsAdd() { val i = tx(80000, "income", due = "receivable"); pay(i.id, 30000, bkash); assertEquals(30000L, Derived(l).balances[bkash]) }
    @Test fun deletedTransactionHasNoEffect() {
        val e = tx(40000); pay(e.id, 40000, cash); l = Ops.setTransactionDeleted(l, e.id, true, 5)
        val d = Derived(l); assertEquals(0L, d.balances[cash]); assertEquals(0L, Accounting.monthSummary(d, "2025-03").expenseTotal)
    }
    @Test fun overPaymentIsClampedButReported() {
        val e = tx(1000, due = "payable"); pay(e.id, 1000, cash); pay(e.id, 1000, cash)
        val d = Derived(l)
        assertEquals(1000L, d.paidOf(e)); assertEquals(0L, d.remainingOf(e)); assertEquals(-2000L, d.balances[cash])
        assertEquals(emptyList<String>(), Backup.validate(l)); assertEquals(listOf(Overpaid(e.id, e.title, 1000)), Backup.overpaid(l))
    }
    @Test fun reportsAddUp() {
        val (a, b) = l.categories.filter { it.kind == "expense" }
        tx(10001, categoryId = a.id); tx(20002, categoryId = b.id); tx(5, categoryId = b.id, date = "2025-04-01")
        val d = Derived(l)
        assertEquals(Accounting.monthSummary(d, "2025-03").expenseTotal, Accounting.categorySpend(d, "2025-03").sumOf { it.amount })
        for (v in listOf(listOf(1L, 1, 1), listOf(33L, 33, 34), listOf(1L, 2, 3, 4, 5, 6, 7), listOf(999999L, 1))) assertEquals(100, Accounting.largestRemainder(v).sum())
        assertEquals(listOf(0, 0), Accounting.largestRemainder(listOf(0, 0)))
        assertEquals(listOf("none", "eighty", "full", "none"), listOf(10000L to 7999L, 10000L to 8000L, 10000L to 10000L, 0L to 500L).map { Accounting.budgetState(it.first, it.second).warning })
    }

    /* backup.test.ts: merge and CSV */
    private fun two(): Triple<Ledger, Payment, Tx> { val e = tx(50000, due = "payable"); val p = pay(e.id, 20000, cash, 10); return Triple(l, p, e) }
    @Test fun cancelledPaymentStaysCancelled() {
        val (b, p, _) = two(); val a = b.editPayment(p.id, 500, 500)
        for (m in listOf(Backup.merge(a, b), Backup.merge(b, a))) { val d = Derived(m); assertEquals(0L, d.paidByTx[p.txId] ?: 0); assertEquals(0L, d.balances[cash]) }
    }
    @Test fun laterRestoreWins() {
        val (base, p, _) = two()
        assertEquals(20000L, Derived(Backup.merge(base.editPayment(p.id, 500, 500), base.editPayment(p.id, null, 900))).paidByTx[p.txId])
    }
    @Test fun legacyPaymentsAreNeverDropped() {
        val (b, _, e) = two()
        val extra = Payment("legacy", e.id, bkash, 5000, "2025-03-11", createdAt = 30)
        assertTrue(Backup.merge(b, b.copy(payments = b.payments + extra)).payments.any { it.id == "legacy" })
    }
    @Test fun transferCancelAndRestorePropagate() {
        transfer(); val base = l
        fun Ledger.set(del: Long?, at: Long) = copy(transfers = transfers.map { it.copy(deletedAt = del, updatedAt = at) })
        val a = base.set(10, 10)
        assertEquals(10L, Backup.merge(base, a).transfers[0].deletedAt); assertEquals(10L, Backup.merge(a, base).transfers[0].deletedAt)
        assertNull(Backup.merge(a, base.set(null, 20)).transfers[0].deletedAt)
    }
    @Test fun bothDevicesSettle() {
        val (base, _, e) = two()
        l = base; pay(e.id, 30000, cash); val a = l
        l = base; pay(e.id, 30000, bkash); val b = l
        val m = Backup.merge(a, b)
        assertEquals(emptyList<String>(), Backup.validate(m)); assertEquals(0L, Derived(m).remainingOf(e)); assertEquals(1, Backup.overpaid(m).size)
    }
    @Test fun budgetRemovalBeatsOlderLimit() {
        val b = l.copy(budgets = listOf(Budget("2025-03", 100000, 5))); val a = l.copy(budgets = listOf(Budget("2025-03", 0, 9)))
        assertEquals(0L, Backup.merge(b, a).budgets[0].limit)
    }
    @Test fun mergeIsIdempotent() {
        val (base, _, _) = two()
        l = base; tx(111); val a = l
        l = base; tx(222); val b = l
        val m1 = Backup.merge(a, b); val m2 = Backup.merge(m1, b)
        assertEquals(3, m1.transactions.size); assertEquals(3, m2.transactions.size); assertEquals(m1.payments.size, m2.payments.size)
    }
    @Test fun csvIsExactAndSafe() {
        val e = tx(12345678901, title = "=HYPERLINK(\"x\"),বাজার", note = "line1\nline2"); pay(e.id, 5, cash)
        val csv = Csv.export(l, Derived(l))
        for (s in listOf("123456789.01", "0.05", "\"'=HYPERLINK(\"\"x\"\"),বাজার\"", "\"line1\nline2\"")) assertTrue(s, s in csv)
        assertTrue(csv.startsWith("\uFEFF"))
    }

    @Test fun dailyCopyIsUsedWhenBothLiveFilesAreBroken() {
        val dir = Files.createTempDirectory("hishab").toFile()
        val file = LedgerFile(dir)
        file.save(l, "2026-01-01")
        java.io.File(dir, "ledger.json").writeText("x"); java.io.File(dir, "ledger.prev.json").writeText("x")
        assertEquals(l, file.load())
    }

    @Test fun dailyCopiesKeepSevenDays() {
        val dir = Files.createTempDirectory("hishab").toFile()
        val file = LedgerFile(dir)
        for (i in 1..10) file.save(l.copy(updatedAt = i.toLong()), "2026-01-%02d".format(i))
        assertEquals((10 downTo 4).map { "2026-01-%02d".format(it) }, file.days())
        assertEquals(5L, file.readDay("2026-01-05")!!.updatedAt)
    }
}
