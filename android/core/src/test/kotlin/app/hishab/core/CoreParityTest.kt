package app.hishab.core

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

/** Direct ports of money/accounting/backup tests, with original input values. */
class CoreParityTest {
    private fun book() = Defaults.emptyLedger()
    private fun expense(l: Ledger, amount: Long = 30000, due: Boolean = false) = Tx(title = "চাল", amount = amount,
        categoryId = l.categories.first { it.kind == "expense" }.id, date = "2025-03-10", dueDirection = if (due) "payable" else null)
    @Test fun parsesAsciiAndBengaliExactly() {
        mapOf("১,২৫০.৫০" to 125050L, "0.1" to 10L, "19.99" to 1999L, "৳ 500" to 50000L, "1.15" to 115L, "8.2" to 820L, "4.35" to 435L).forEach { (s, v) -> assertEquals(s, v, Money.parseTaka(s)) }
    }
    @Test fun rejectsGarbageNegativeExponentsAndFractionsOfPoisha() {
        listOf("", "abc", "-5", "1e5", "1.234", "১২৩abc", "99999999999999999999", "1.005").forEach { assertNull(it, Money.parseTaka(it)) }
    }
    @Test fun formatsIndianGroupingAndSign() {
        assertEquals("12,34,567", Money.groupIndian(1234567)); assertEquals("১,২৫০.৫০", Money.format(125050, symbol = false)); assertEquals("৳০", Money.format(0)); assertEquals("−৳৫০০", Money.format(-50000))
    }
    @Test fun roundTripsEditableAndCsvMoney() {
        listOf(0L, 5L, 50L, 100L, 12345L, 99999999L).forEach { assertEquals(it, Money.parseTaka(Money.input(it))) }
        assertEquals("1250.05", Money.decimal(125005)); assertEquals("-0.05", Money.decimal(-5))
    }
    @Test fun exactQuantityHalfUpAndOverflow() {
        assertEquals(2500L, Money.parseQuantity("2.5")); assertEquals(30000L, Money.lineTotal(2500, 12000)); assertEquals(33L, Money.lineTotal(333, 100)); assertEquals(2L, Money.lineTotal(1500, 1)); assertNull(Money.lineTotal(Money.JS_MAX_SAFE, Money.JS_MAX_SAFE))
    }
    @Test fun scaledDecimalsNeverTouchFloatingPoint() {
        assertEquals(115000L, Money.scaleToPoisha("1", "15", 1000)); assertEquals(20000000L, Money.scaleToPoisha("2", "", 100000)); assertNull(Money.scaleToPoisha("1", "234", 1))
    }
    @Test fun actualPaymentsAloneChangeWallets() {
        var l = book(); val cash = l.wallets[0]; l = l.copy(wallets = l.wallets.map { if (it.id == cash.id) it.copy(openingPoisha = 100000) else it })
        val t = expense(l); l = l.copy(transactions = listOf(t), payments = listOf(Payment(txId = t.id, walletId = cash.id, amount = 10000, date = t.date)))
        val d = derive(l); assertEquals(90000L, d.balances[cash.id]); assertEquals("partial", statusOf(d, t)); assertEquals(20000L, remainingOf(d, t))
    }
    @Test fun transfersAreNeitherIncomeNorExpense() {
        var l = book(); l = l.copy(wallets = l.wallets.mapIndexed { i, w -> if (i == 0) w.copy(openingPoisha = 50000) else w })
        l = Mutations.transfer(l, Transfer(fromWalletId = l.wallets[0].id, toWalletId = l.wallets[1].id, amount = 20000, date = "2025-03-10"))
        val d = derive(l); assertEquals(30000L, d.balances[l.wallets[0].id]); assertEquals(20000L, d.balances[l.wallets[1].id]); assertEquals(50000L, totalBalance(l, d)); assertEquals(0L, monthSummary(d, "2025-03").expenseTotal)
    }
    @Test fun cancelledTransfersIgnored() {
        val b = book(); val t = Transfer(fromWalletId = b.wallets[0].id, toWalletId = b.wallets[1].id, amount = 20000, date = "2025-03-10", deletedAt = 5)
        assertEquals(0L, derive(b.copy(transfers = listOf(t))).balances[b.wallets[1].id])
    }
    @Test fun unpaidExpenseCountsInAccruedMonthNotWallet() {
        val l = book(); val t = expense(l, 50000, true); val d = derive(l.copy(transactions = listOf(t)))
        assertEquals(0L, d.balances[l.wallets[0].id]); assertEquals(50000L, openDueTotals(dueItems(d)).payable); assertEquals(50000L, monthSummary(d, "2025-03").expenseUnpaid); assertEquals("unpaid", statusOf(d, t))
    }
    @Test fun cancelledPaymentRestoresDue() {
        val l = book(); val t = expense(l, 50000, true)
        val p1 = Payment(txId = t.id, walletId = l.wallets[0].id, amount = 20000, date = t.date, deletedAt = 9999)
        val p2 = Payment(txId = t.id, walletId = l.wallets[0].id, amount = 30000, date = t.date)
        val d = derive(l.copy(transactions = listOf(t), payments = listOf(p1, p2)))
        assertEquals(20000L, remainingOf(d, t)); assertEquals(-30000L, d.balances[l.wallets[0].id]); assertEquals("partial", statusOf(d, t))
    }
    @Test fun receivablePaymentAddsToWallet() {
        val l = book(); val t = expense(l, 80000).copy(kind = "income", categoryId = l.categories.first { it.kind == "income" }.id, dueDirection = "receivable")
        val d = derive(l.copy(transactions = listOf(t), payments = listOf(Payment(txId = t.id, walletId = l.wallets[1].id, amount = 30000, date = t.date))))
        assertEquals(30000L, d.balances[l.wallets[1].id])
    }
    @Test fun deletedTransactionHasNoAccountingEffect() {
        val l = book(); val t = expense(l, 40000).copy(deletedAt = 5)
        val d = derive(l.copy(transactions = listOf(t), payments = listOf(Payment(txId = t.id, walletId = l.wallets[0].id, amount = 40000, date = t.date))))
        assertEquals(0L, d.balances[l.wallets[0].id]); assertEquals(0L, monthSummary(d, "2025-03").expenseTotal)
    }
    @Test fun overpaymentClampsDisplayButNotRealWalletMovement() {
        val l = book(); val t = expense(l, 10000, true)
        val b = l.copy(transactions = listOf(t), payments = (1..2).map { Payment(txId = t.id, walletId = l.wallets[0].id, amount = 10000, date = t.date) })
        val d = derive(b); assertEquals(10000L, paidOf(d, t)); assertEquals(0L, remainingOf(d, t)); assertEquals(-20000L, d.balances[l.wallets[0].id]); assertEquals(10000L, findOverpaid(b).single().excess); assertTrue(Backups.validate(b).isEmpty())
    }
    @Test fun categorySpendAddsToMonth() {
        val l = book(); val cats = l.categories.filter { it.kind == "expense" }
        val d = derive(l.copy(transactions = listOf(expense(l, 10001).copy(categoryId = cats[0].id), expense(l, 20002).copy(categoryId = cats[1].id), expense(l, 5).copy(date = "2025-04-01"))))
        assertEquals(monthSummary(d, "2025-03").expenseTotal, categorySpend(d, "2025-03").sumOf { it.amount })
    }
    @Test fun largestRemainderAlwaysOneHundred() {
        listOf(listOf(1L, 1, 1), listOf(33L, 33, 34), listOf(1L, 2, 3, 4, 5, 6, 7), listOf(999999L, 1)).forEach { assertEquals(100, largestRemainder(it).sum()) }
        assertEquals(listOf(0, 0), largestRemainder(listOf(0, 0)))
    }
    @Test fun integerBudgetBoundaries() {
        assertEquals("none", budgetState(10000, 7999).warning); assertEquals("eighty", budgetState(10000, 8000).warning); assertEquals("full", budgetState(10000, 10000).warning); assertEquals("none", budgetState(0, 500).warning)
    }
    @Test fun backupRoundTripAndBomLegacyFields() {
        val l = book(); val t = expense(l, 12345); val b = l.copy(transactions = listOf(t), payments = listOf(Payment(txId = t.id, walletId = l.wallets[0].id, amount = 12345, date = t.date)))
        val r = Backups.parse("\uFEFF" + makeBackup(b)); assertEquals(emptyList<String>(), r.errors); assertEquals(b, r.ledger)
    }
    @Test fun backupRejectsBrokenForeignFloatAndGhostReferences() {
        listOf("{not json", "[]", "{\"app\":\"other\"}", "{\"app\":\"hishab\",\"schema\":99,\"ledger\":{}}").forEach { assertTrue(Backups.parse(it).errors.isNotEmpty()) }
        val l = book(); val raw = makeBackup(l.copy(transactions = listOf(expense(l, 100))))
        assertTrue(Backups.parse(raw.replace("\"amount\":100", "\"amount\":1.5")).errors.isNotEmpty())
        assertTrue(Backups.parse(makeBackup(l.copy(transactions = listOf(expense(l, 100).copy(categoryId = "ghost"))))).errors.isNotEmpty())
        assertTrue(Backups.parse(raw.replace(Regex("\\\"wallets\\\":\\[\\{.*?\\}"), "\"wallets\":[null")).errors.isNotEmpty())
    }
    @Test fun tombstonesWinOnTimestampTiesAndSurviveStaleMerge() {
        val l = book(); val t = expense(l, 1000); val p = Payment(txId = t.id, walletId = l.wallets[0].id, amount = 1000, date = t.date, createdAt = 1, updatedAt = 5)
        val a = l.copy(transactions = listOf(t), payments = listOf(p)); val b = a.copy(payments = listOf(p.copy(deletedAt = 5)))
        assertNotNull(Backups.merge(a, b).payments.single().deletedAt); assertNotNull(Backups.merge(b, a).payments.single().deletedAt)
        assertEquals(1000L, remainingOf(derive(Backups.merge(a, b)), t))
    }
    @Test fun mergeKeepsRecordsFromBothSidesAndNewestBudget() {
        val l = book(); val a = l.copy(transactions = listOf(expense(l, 100)), budgets = listOf(Budget("2025-03", 10000, 1)))
        val b = l.copy(transactions = listOf(expense(l, 200)), budgets = listOf(Budget("2025-03", 20000, 2)))
        val merged = Backups.merge(a, b); assertEquals(2, merged.transactions.size); assertEquals(20000L, merged.budgets.single().limit)
    }
    @Test fun csvPreservesBengaliQuotesNewlinesAndGuardsFormula() {
        val l = book(); val t = expense(l, 125005).copy(title = "=SUM(1,2)", note = "প্রথম\n\"দ্বিতীয়\"")
        val b = l.copy(transactions = listOf(t), payments = listOf(Payment(txId = t.id, walletId = l.wallets[0].id, amount = t.amount, date = t.date)))
        val csv = Csv.export(b); assertTrue(csv.startsWith("\uFEFF")); assertTrue(csv.contains("1250.05")); assertTrue(csv.contains("'=SUM"))
        val parsed = Csv.parse(csv); assertTrue(parsed.errors.joinToString(), parsed.errors.isEmpty()); assertEquals(t.title, parsed.rows.single().title); assertEquals(t.note, parsed.rows.single().note)
        assertEquals(t.amount, parsed.rows.single().amount)
    }
    @Test fun csvEnglishHeadersPartialPaymentDuplicatesAndNewNames() {
        val csv = "Date,Type,Title,Category,Total,Paid,Wallet,Party,Note\r\n2025-03-10,Expense,চাল,নতুন খাত,1000.05,600.00,নতুন ব্যাংক,রহিম,নোট\r\n"
        val rows = Csv.parse(csv); assertTrue(rows.errors.isEmpty()); val a = Csv.merge(book(), rows.rows); assertEquals(1, a.added); assertEquals(1, a.newWallets); assertEquals(1, a.newCategories)
        assertEquals(40005L, remainingOf(derive(a.ledger), a.ledger.transactions.single())); assertEquals(1, Csv.merge(a.ledger, rows.rows).skipped)
    }
    @Test fun invalidCsvIsRejectedWhole() {
        val r = Csv.parse("date,type,total\n2025-03-10,expense,10.00\n2025-02-30,expense,5.00")
        assertTrue(r.rows.isEmpty()); assertTrue(r.errors.isNotEmpty())
        assertTrue(Csv.parse("date,type,total\n2025-03-10,expense,\"10").errors.isNotEmpty())
    }
    @Test fun failedDurableSaveCannotPublishOrLoseDraft() {
        val initial = book(); val session = LedgerSession(initial) { throw IOException("disk full") }
        val input = NewTx(title = "অপরিবর্তিত খসড়া", amount = 50000, categoryId = initial.categories.first { it.kind == "expense" }.id)
        assertTrue(session.commit { Mutations.add(it, input) }.isFailure); assertEquals(initial, session.ledger); assertEquals("অপরিবর্তিত খসড়া", input.title)
    }
    @Test fun successfulSavePublishesExactlyOnce() {
        val initial = book(); var writes = 0; val session = LedgerSession(initial) { writes++ }
        assertTrue(session.commit { Mutations.add(it, NewTx(title = "চাল", amount = 100, categoryId = it.categories.first { c -> c.kind == "expense" }.id)) }.isSuccess)
        assertEquals(1, writes); assertEquals(1, session.ledger.transactions.size)
    }
    @Test fun generatedWebMoneyContract() {
        val stream = javaClass.getResourceAsStream("/web-money.json") ?: return fail("Run tools/export-android-contract.mjs first")
        val root = ledgerJson.parseToJsonElement(stream.bufferedReader().readText()).jsonArray
        root.forEach { e -> val o = e.jsonObject; val expected = o["poisha"]?.jsonPrimitive?.longOrNull; assertEquals(o["input"].toString(), expected, Money.parseTaka(o.getValue("input").jsonPrimitive.content)) }
    }
}