package com.hishab.app

import com.hishab.app.data.Accounting
import com.hishab.app.data.BudgetWarning
import com.hishab.app.data.Defaults
import com.hishab.app.data.I18n
import com.hishab.app.data.Ledger
import com.hishab.app.data.LedgerRepository
import com.hishab.app.data.MemoryVaultStorage
import com.hishab.app.data.Money
import com.hishab.app.data.NewTxInput
import com.hishab.app.data.OpResult
import com.hishab.app.data.PayStatus
import com.hishab.app.data.Payment
import com.hishab.app.data.Transfer
import com.hishab.app.data.Tx
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Port of `src/lib/__tests__/money.test.ts` and `accounting.test.ts`
 * + save-failure rollback / data-preservation test.
 */
class MoneyAndAccountingTest {

    @Before
    fun setup() {
        I18n.ensureLoadedForTest()
        I18n.setLang("bn")
        Money.setDigitMode("bn")
    }

    // ---- money.test.ts ----

    @Test
    fun parseTaka_parsesAsciiAndBengaliDigitsExactly() {
        assertEquals(125050L, Money.parseTaka("১,২৫০.৫০"))
        assertEquals(10L, Money.parseTaka("0.1"))
        assertEquals(1999L, Money.parseTaka("19.99"))
        assertEquals(50000L, Money.parseTaka("৳ 500"))
    }

    @Test
    fun parseTaka_neverTouchesBinaryFloats() {
        assertEquals(115L, Money.parseTaka("1.15"))
        assertEquals(820L, Money.parseTaka("8.2"))
        assertEquals(435L, Money.parseTaka("4.35"))
        assertNull(Money.parseTaka("1.005"))
    }

    @Test
    fun parseTaka_rejectsGarbageNegativesAndHugeValues() {
        val bad = listOf("", "abc", "-5", "1e5", "1.234", "১২৩abc", "99999999999999999999")
        for (s in bad) assertNull("Should reject: $s", Money.parseTaka(s))
    }

    @Test
    fun formatting_usesIndianGroupingAndCompactWholeTaka() {
        assertEquals("12,34,567", Money.groupIndian(1234567L))
        assertEquals("১,২৫০.৫০", Money.formatMoney(125050L, symbol = false))
        assertEquals("৳০", Money.formatMoney(0L))
        assertEquals("−৳৫০০", Money.formatMoney(-50000L))
    }

    @Test
    fun formatting_roundTripsInputTextAndDecimal() {
        for (p in listOf(0L, 5L, 50L, 100L, 12345L, 99999999L)) {
            assertEquals(p, Money.parseTaka(Money.poishaToInput(p)))
        }
        assertEquals("1250.05", Money.poishaToDecimal(125005L))
    }

    @Test
    fun quantityTimesPrice_exactHalfUpRoundingAndOverflowProtection() {
        assertEquals(2500L, Money.parseQuantity("2.5"))
        assertEquals(30000L, Money.lineTotal(2500L, 12000L))
        assertEquals(33L, Money.lineTotal(333L, 100L))
        assertEquals(2L, Money.lineTotal(1500L, 1L))
        assertNull(Money.lineTotal(Money.MAX_SAFE_INTEGER, Money.MAX_SAFE_INTEGER))
    }

    @Test
    fun scaleToPoisha_exactHajarAndLakhDecimals() {
        assertEquals(115000L, Money.scaleToPoisha("1", "15", 1000L))
        assertEquals(20000000L, Money.scaleToPoisha("2", "", 100000L))
        assertNull(Money.scaleToPoisha("1", "234", 1L))
    }

    // ---- accounting.test.ts ----

    private fun testLedger(): Ledger = Defaults.emptyLedger(1000L)
    private fun cash(l: Ledger) = l.wallets.first { it.type == "cash" }
    private fun bkash(l: Ledger) = l.wallets.first { it.type == "bkash" }
    private fun expCat(l: Ledger) = l.categories.first { it.kind == "expense" }
    private fun incCat(l: Ledger) = l.categories.first { it.kind == "income" }

    @Test
    fun walletBalances_onlyPaidAffectsWallet() {
        var l = testLedger()
        val cw = cash(l)
        l = l.copy(wallets = l.wallets.map { if (it.id == cw.id) it.copy(openingPoisha = 100000L) else it })
        val e = Tx(Defaults.uid(), "expense", "বাজার", 30000L, expCat(l).id, cw.id, "2025-03-10", "payable", createdAt = 1, updatedAt = 1)
        val p = Payment(Defaults.uid(), e.id, cw.id, 10000L, "2025-03-10", createdAt = 1, updatedAt = 1)
        l = l.copy(transactions = listOf(e), payments = listOf(p))

        val d = Accounting.derive(l)
        assertEquals(90000L, d.balances[cw.id])
        assertEquals(PayStatus.PARTIAL, Accounting.statusOf(d, e))
        assertEquals(20000L, Accounting.remainingOf(d, e))
    }

    @Test
    fun walletTransfers_moveMoneyWithoutAffectingIncomeOrExpense() {
        var l = testLedger()
        val cw = cash(l)
        val bw = bkash(l)
        l = l.copy(
            wallets = l.wallets.map { if (it.id == cw.id) it.copy(openingPoisha = 50000L) else it },
            transfers = listOf(Transfer("t1", cw.id, bw.id, 20000L, "2025-03-10", createdAt = 1, updatedAt = 1)),
        )
        val d = Accounting.derive(l)
        assertEquals(30000L, d.balances[cw.id])
        assertEquals(20000L, d.balances[bw.id])
        assertEquals(50000L, Accounting.totalBalance(l, d))
        val s = Accounting.monthSummary(d, "2025-03")
        assertEquals(0L, s.expenseTotal + s.incomeTotal)
    }

    @Test
    fun cancelledTransfer_isIgnored() {
        var l = testLedger()
        l = l.copy(
            transfers = listOf(Transfer("t1", cash(l).id, bkash(l).id, 20000L, "2025-03-10", createdAt = 1, updatedAt = 5, deletedAt = 5)),
        )
        assertEquals(0L, Accounting.derive(l).balances[bkash(l).id])
    }

    @Test
    fun duesPartialPaymentCancellationAndOverpaymentClamp() {
        var l = testLedger()
        val cw = cash(l)
        l = l.copy(wallets = l.wallets.map { if (it.id == cw.id) it.copy(openingPoisha = 100000L) else it })
        val e = Tx(Defaults.uid(), "expense", "মুদি", 50000L, expCat(l).id, null, "2025-03-10", "payable", createdAt = 1, updatedAt = 1)
        val p1 = Payment("p1", e.id, cw.id, 20000L, "2025-03-10", createdAt = 1, updatedAt = 1)
        val p2 = Payment("p2", e.id, cw.id, 30000L, "2025-03-10", createdAt = 2, updatedAt = 2)
        l = l.copy(transactions = listOf(e), payments = listOf(p1, p2))
        assertEquals(PayStatus.PAID, Accounting.statusOf(Accounting.derive(l), e))

        // Cancel p1 via tombstone
        l = l.copy(payments = listOf(p1.copy(deletedAt = 9999L), p2))
        val d = Accounting.derive(l)
        assertEquals(20000L, Accounting.remainingOf(d, e))
        assertEquals(70000L, d.balances[cw.id])
        assertEquals(PayStatus.PARTIAL, Accounting.statusOf(d, e))

        // Overpayment clamp after two-device merge
        val base2 = testLedger()
        val cw2 = cash(base2)
        val e2 = Tx("e2", "expense", "দোকান", 10000L, expCat(base2).id, null, "2025-03-10", "payable", createdAt = 3, updatedAt = 3)
        val l2 = base2.copy(
            transactions = listOf(e2),
            payments = listOf(
                Payment("op1", e2.id, cw2.id, 10000L, "2025-03-10", createdAt = 1),
                Payment("op2", e2.id, cw2.id, 10000L, "2025-03-10", createdAt = 2),
            ),
        )
        val d2 = Accounting.derive(l2)
        assertEquals(10000L, Accounting.paidOf(d2, e2))
        assertEquals(0L, Accounting.remainingOf(d2, e2))
        assertEquals(-20000L, d2.balances[cw2.id])
    }

    @Test
    fun reports_largestRemainderAndBudgetWarnings() {
        for (v in listOf(listOf(1L, 1L, 1L), listOf(33L, 33L, 34L), listOf(1L, 2L, 3L, 4L, 5L, 6L, 7L), listOf(999999L, 1L))) {
            assertEquals(100, Accounting.largestRemainder(v).sum())
        }
        assertEquals(listOf(0, 0), Accounting.largestRemainder(listOf(0L, 0L)))
        assertEquals(BudgetWarning.NONE, Accounting.budgetState(10000L, 7999L).warning)
        assertEquals(BudgetWarning.EIGHTY, Accounting.budgetState(10000L, 8000L).warning)
        assertEquals(BudgetWarning.FULL, Accounting.budgetState(10000L, 10000L).warning)
        assertEquals(BudgetWarning.NONE, Accounting.budgetState(0L, 500L).warning)
    }

    @Test
    fun saveFailure_neverMutatesStateAndSignalsStorageErrorSoUiPreservesInput() {
        val storage = MemoryVaultStorage()
        val repo = LedgerRepository(storage)
        val cw = repo.ledger.wallets.first { it.type == "cash" }
        val cat = repo.ledger.categories.first { it.kind == "expense" }

        storage.failNextSave = true
        val res = repo.addTransaction(
            NewTxInput(
                kind = "expense",
                title = "জরুরি বাজার",
                amount = 50000L,
                categoryId = cat.id,
                walletId = cw.id,
                date = "2025-03-10",
                paidAmount = 50000L,
            ),
        )
        assertTrue(res is OpResult.Fail && res.isStorageError)
        assertEquals(0, repo.ledger.transactions.size)

        // Retry once space is available — succeeds cleanly!
        storage.failNextSave = false
        val res2 = repo.addTransaction(
            NewTxInput(
                kind = "expense",
                title = "জরুরি বাজার",
                amount = 50000L,
                categoryId = cat.id,
                walletId = cw.id,
                date = "2025-03-10",
                paidAmount = 50000L,
            ),
        )
        assertTrue(res2.isOk)
        assertEquals(1, repo.ledger.transactions.size)
        assertEquals("জরুরি বাজার", repo.ledger.transactions[0].title)
    }
}
