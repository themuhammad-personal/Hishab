package com.hishab.app

import com.hishab.app.data.Accounting
import com.hishab.app.data.Backup
import com.hishab.app.data.Budget
import com.hishab.app.data.Csv
import com.hishab.app.data.Defaults
import com.hishab.app.data.I18n
import com.hishab.app.data.Money
import com.hishab.app.data.Payment
import com.hishab.app.data.Transfer
import com.hishab.app.data.Tx
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Port of `src/lib/__tests__/backup.test.ts` + CSV round-trip tests.
 */
class BackupAndCsvTest {

    @Before
    fun setup() {
        I18n.ensureLoadedForTest()
        I18n.setLang("bn")
        Money.setDigitMode("bn")
    }

    @Test
    fun backup_roundTripsExportAndAcceptsUtf8BomAndLegacyPayments() {
        var l = Defaults.emptyLedger(1000L)
        val cw = l.wallets.first { it.type == "cash" }
        val cat = l.categories.first { it.kind == "expense" }
        val e = Tx("tx1", "expense", "চাল", 12345L, cat.id, cw.id, "2025-03-10", createdAt = 1, updatedAt = 1)
        val p = Payment("p1", e.id, cw.id, 12345L, "2025-03-10", createdAt = 1, updatedAt = null, deletedAt = null)
        l = l.copy(transactions = listOf(e), payments = listOf(p))

        val json = "\uFEFF" + Backup.exportBackupJson(l)
        val parsed = Backup.parseBackup(json)
        assertEquals(emptyList<String>(), parsed.errors)
        assertEquals(1, parsed.ledger?.transactions?.size)
        val d = Accounting.derive(parsed.ledger!!)
        assertEquals(0L, Accounting.remainingOf(d, d.active[0]))
    }

    @Test
    fun backup_rejectsBrokenForeignAndFloatMoneyFiles() {
        assertTrue(Backup.parseBackup("{not json").errors[0].contains("JSON"))
        assertTrue(Backup.parseBackup("[]").errors.isNotEmpty())
        assertTrue(Backup.parseBackup("""{"app":"other"}""").errors.isNotEmpty())
        assertTrue(Backup.parseBackup("""{"app":"hishab","schema":99,"ledger":{}}""").errors[0].contains("সংস্করণ"))

        var l = Defaults.emptyLedger(1000L)
        val cat = l.categories.first { it.kind == "expense" }
        l = l.copy(transactions = listOf(Tx("t1", "expense", "x", 100L, cat.id, null, "2025-03-10", createdAt = 1, updatedAt = 1)))

        // Tamper amount to float 1.5 -> must reject!
        val floatJson = Backup.exportBackupJson(l, pretty = false).replace("\"amount\":100", "\"amount\":1.5")
        assertTrue("Float money must be rejected", Backup.parseBackup(floatJson).errors.isNotEmpty())

        // Ghost categoryId -> must reject!
        val ghostCat = Backup.exportBackupJson(l, pretty = false).replace("\"categoryId\":\"${cat.id}\"", "\"categoryId\":\"ghost\"")
        assertTrue(Backup.parseBackup(ghostCat).errors.isNotEmpty())
    }

    @Test
    fun merge_preservesTombstonesAndUndosAndBudgetLimitZero() {
        val base = Defaults.emptyLedger(1000L)
        val cw = base.wallets.first { it.type == "cash" }
        val bw = base.wallets.first { it.type == "bkash" }
        val cat = base.categories.first { it.kind == "expense" }
        val e = Tx("e1", "expense", "মুদি", 50000L, cat.id, null, "2025-03-10", "payable", createdAt = 1, updatedAt = 1)
        val p = Payment("p1", e.id, cw.id, 20000L, "2025-03-10", createdAt = 10, updatedAt = 10)
        val start = base.copy(transactions = listOf(e), payments = listOf(p))

        // Device A cancels payment at t=500; Device B is stale at t=10
        val devA = start.copy(payments = listOf(p.copy(deletedAt = 500L, updatedAt = 500L)))
        val devB = start
        for (merged in listOf(Backup.mergeLedgers(devA, devB), Backup.mergeLedgers(devB, devA))) {
            val d = Accounting.derive(merged)
            assertEquals(0L, d.paidByTx[e.id] ?: 0L)
            assertEquals(0L, d.balances[cw.id])
        }

        // Device A restores payment later at t=900
        val devARestored = start.copy(payments = listOf(p.copy(deletedAt = null, updatedAt = 900L)))
        val devBCancelled = start.copy(payments = listOf(p.copy(deletedAt = 500L, updatedAt = 500L)))
        assertEquals(20000L, Accounting.derive(Backup.mergeLedgers(devBCancelled, devARestored)).paidByTx[e.id])

        // Transfer tombstone & restore
        val tr = Transfer("tr1", cw.id, bw.id, 100L, "2025-03-01", createdAt = 1, updatedAt = 1)
        val ta = base.copy(transfers = listOf(tr.copy(deletedAt = 10L, updatedAt = 10L)))
        val tb = base.copy(transfers = listOf(tr))
        assertEquals(10L, Backup.mergeLedgers(tb, ta).transfers[0].deletedAt)
        val tbUndo = base.copy(transfers = listOf(tr.copy(deletedAt = null, updatedAt = 20L)))
        assertNull(Backup.mergeLedgers(ta, tbUndo).transfers[0].deletedAt)

        // Budget removal (limit 0 tombstone) beats older limit
        val ba = base.copy(budgets = listOf(Budget("2025-03", 0L, 9L)))
        val bb = base.copy(budgets = listOf(Budget("2025-03", 100000L, 5L)))
        assertEquals(0L, Backup.mergeLedgers(bb, ba).budgets[0].limit)
    }

    @Test
    fun csv_exactAmountsFormulaInjectionGuardAndRoundTrip() {
        var l = Defaults.emptyLedger(1000L)
        val cw = l.wallets.first { it.type == "cash" }
        val cat = l.categories.first { it.kind == "expense" }
        val e = Tx("tx1", "expense", """=HYPERLINK("x"),বাজার""", 12345678901L, cat.id, cw.id, "2025-03-10", note = "line1\nline2", createdAt = 1, updatedAt = 1)
        val p = Payment("p1", e.id, cw.id, 5L, "2025-03-10", createdAt = 1, updatedAt = 1)
        l = l.copy(transactions = listOf(e), payments = listOf(p))

        val csv = Csv.transactionsCsv(l, Accounting.derive(l))
        assertTrue(csv.startsWith("\uFEFF"))
        assertTrue(csv.contains("123456789.01"))
        assertTrue(csv.contains("0.05"))
        assertTrue(csv.contains("\"'=HYPERLINK(\"\"x\"\"),বাজার\""))
        assertTrue(csv.contains("\"line1\nline2\""))

        // Round-trip CSV import into fresh ledger + duplicate skip on second import
        val parsed = Csv.parseTransactionsCsv(csv)
        assertEquals(emptyList<String>(), parsed.errors)
        assertEquals(1, parsed.rows.size)
        assertEquals("""=HYPERLINK("x"),বাজার""", parsed.rows[0].title)
        assertEquals(12345678901L, parsed.rows[0].amount)
        assertEquals(5L, parsed.rows[0].paid)

        val fresh = Defaults.emptyLedger(2000L)
        val m1 = Csv.mergeCsvRows(fresh, parsed.rows)
        assertEquals(1, m1.added)
        assertEquals(0, m1.skipped)
        val m2 = Csv.mergeCsvRows(m1.ledger, parsed.rows)
        assertEquals(0, m2.added)
        assertEquals(1, m2.skipped)
    }
}
