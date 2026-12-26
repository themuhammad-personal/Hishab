package app.hishab.core

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files

private fun Any?.m() = this as Map<*, *>
private fun Any?.a() = this as List<*>
private fun Any?.n() = (this as Number).toLong()
private fun Any?.nOrNull() = (this as Number?)?.toLong()

/** Same input, same answer as the web app (fixtures recorded by android/tools/golden.ts). */
class GoldenTest {
    private val g = Json.parse(javaClass.getResourceAsStream("/golden.json")!!.readBytes().toString(Charsets.UTF_8)).m()

    @Before fun reset() { I18n.lang = "bn"; Money.digits = "bn" }

    @Test fun ledgersMatchWeb() {
        for (c in g["ledgers"].a().map { it.m() }) {
            I18n.lang = c["lang"] as String
            val parsed = Backup.parse(c["backup"] as String)
            assertEquals(emptyList<String>(), parsed.errors)
            val l = parsed.ledger!!
            val d = Derived(l)
            assertEquals(c["balances"].m().mapValues { it.value.n() }, d.balances)
            assertEquals(c["total"].n(), Accounting.totalBalance(l, d))
            for (mo in c["months"].a().map { it.m() }) {
                val key = mo["m"] as String
                val s = Accounting.monthSummary(d, key)
                val w = mo["sum"].m()
                assertEquals(listOf("expenseTotal", "expensePaid", "expenseUnpaid", "incomeTotal", "incomeReceived", "incomeUnreceived", "count").map { w[it].n() },
                    listOf(s.expenseTotal, s.expensePaid, s.expenseUnpaid, s.incomeTotal, s.incomeReceived, s.incomeUnreceived, s.count.toLong()))
                assertEquals(mo["spend"], Accounting.categorySpend(d, key).map { listOf(it.categoryId, it.amount, it.paid, it.count.toLong()) })
                assertEquals(mo["income"], Accounting.categorySpend(d, key, "income").map { listOf(it.categoryId, it.amount) })
                assertEquals(mo["items"], Accounting.itemInsights(d, "c3", key).map { listOf(it.title, it.count.toLong(), it.amount, it.average) })
            }
            val t = Accounting.openDueTotals(Accounting.dueItems(d))
            assertEquals(listOf("payable", "payableCount", "receivable", "receivableCount").map { c["dues"].m()[it].n() },
                listOf(t.payable, t.payableCount.toLong(), t.receivable, t.receivableCount.toLong()))
            assertEquals(c["daily"], Accounting.dailyExpenses(d, "2026-03-31", 45).map { it.second })
            val csv = Csv.export(l, d)
            assertEquals(c["csv"], csv)
            val rows = Csv.parse(csv)
            assertEquals(c["csvErrors"], rows.errors)
            val merged = Csv.merge(Defaults.emptyLedger(1), rows.rows, 5000)
            assertEquals(c["csvAdded"].n(), merged.added.toLong())
            assertEquals(c["csvSkipped"].n(), merged.skipped.toLong())
            assertEquals(c["csvNewCats"].n(), merged.newCategories.toLong())
            assertEquals(c["csvAgainSkipped"].n(), Csv.merge(l, rows.rows, 5000).skipped.toLong())
            assertEquals(c["csvMergedBalances"], Derived(merged.ledger).balances.values.toList())
            assertEquals(c["mergedCount"].n(), Backup.merge(l, l).transactions.size.toLong())
            assertEquals(c["due"], listOf(Backup.due(l, 0), Backup.due(l, 1, 86_400_000L * 30), Backup.due(l, 10_000, 86_400_000L * 30)))
            // the app's own file must be readable again and carry the same records
            val again = Backup.parse(Backup.make(l))
            assertEquals(l, again.ledger)
        }
    }

    @Test fun moneyMatchesWeb() {
        for (c in g["money"].a().map { it.m() }) {
            I18n.lang = c["lang"] as String; Money.digits = c["digits"] as String
            val a = c["a"].n()
            val where = "${I18n.lang}/${Money.digits}/$a"
            assertEquals(where, c["f"], Money.format(a))
            assertEquals(where, c["s"], Money.format(a, sign = true, symbol = false))
            assertEquals(where, c["c"], Money.formatCompact(a))
            assertEquals(where, c["cs"], Money.formatCompact(a, true))
            if (a >= 0) assertEquals(where, c["i"], Money.poishaToInput(a))
        }
        for (c in g["parse"].a().map { it.m() }) {
            val s = c["s"] as String
            assertEquals("taka '$s'", c["taka"].nOrNull(), Money.parseTaka(s))
            assertEquals("qty '$s'", c["qty"].nOrNull(), Money.parseQuantity(s))
        }
        for (c in g["lines"].a().map { it.m() }) assertEquals(c["t"].nOrNull(), Money.lineTotal(c["q"].n(), c["p"].n()))
        for (c in g["scales"].a().map { it.m() }) assertEquals(c["v"].nOrNull(), Money.scaleToPoisha(c["w"] as String, c["f"] as String, c["k"].n()))
    }

    @Test fun datesBudgetsIconsMatchWeb() {
        for (c in g["dates"].a().map { it.m() }) {
            I18n.lang = c["lang"] as String
            val s = c["s"] as String
            assertEquals(c["bangla"], Dates.banglaDate(s))
            assertEquals(c["f"], Dates.format(s, true))
            assertEquals(c["long"], Dates.formatLong(s))
            assertEquals(c["next"], Dates.shiftMonth(s.take(7), 1))
            assertEquals(c["end"], Dates.monthEnd(s.take(7)))
            assertEquals(c["label"], Dates.monthLabel(s.take(7)))
        }
        for (c in g["budgets"].a().map { it.m() }) {
            val r = Accounting.budgetState(c["l"].n(), c["s"].n()); val w = c["r"].m()
            assertEquals(listOf(w["percent"].n(), w["remaining"].n(), w["warning"]), listOf(r.percent, r.remaining, r.warning))
        }
        for (c in g["remainders"].a().map { it.m() }) assertEquals(c["r"].a().map { it.n().toInt() }, Accounting.largestRemainder(c["v"].a().map { it.n() }))
        for (c in g["icons"].a().map { it.m() }) assertEquals("icon for ${c["n"]}", c["i"], Icons.suggest(c["n"] as String))
    }

    @Test fun tamperedBackupsRejectedLikeWeb() {
        for ((i, c) in g["tampered"].a().map { it.m() }.withIndex()) assertEquals("case $i", c["errors"], Backup.parse(c["text"] as String).errors)
    }
}

/** Behaviour of the write operations and of the file on disk. */
class OpsTest {
    private val l = Defaults.emptyLedger(1)
    private val cash = l.wallets.first().id
    private val exp = l.categories.first { it.kind == "expense" }
    private fun add(base: Ledger, amount: Long, paid: Long) =
        Ops.addTransaction(base, NewTx("expense", "বাজার", amount, exp.id, cash, "2026-01-05", paid)) as Outcome.Ok

    @Before fun reset() { I18n.lang = "bn"; Money.digits = "bn" }

    @Test fun partialPaymentMakesDueAndMovesBalance() {
        val r = add(l, 10_000, 4_000)
        val d = Derived(r.ledger)
        val tx = d.active.single()
        assertEquals("payable", tx.dueDirection)
        assertEquals(6_000L, d.remainingOf(tx))
        assertEquals(-4_000L, d.balances[cash])
        assertTrue(Ops.addPayment(r.ledger, tx.id, cash, 6_001, "2026-01-06") is Outcome.Fail)
        val paid = (Ops.addPayment(r.ledger, tx.id, cash, 6_000, "2026-01-06") as Outcome.Ok).ledger
        assertEquals("paid", Derived(paid).statusOf(tx))
    }

    @Test fun cancelledPaymentStaysCancelledAfterMergingOldBackup() {
        val r = add(l, 500, 500).ledger
        val cancelled = Ops.setPaymentDeleted(r, r.payments.single().id, true, System.currentTimeMillis() + 1000)
        assertEquals(500L, Derived(Backup.merge(cancelled, r)).remainingOf(r.transactions.single()))
    }

    @Test fun rejectsBadInput() {
        assertTrue(Ops.addTransaction(l, NewTx("expense", "x", 0, exp.id, cash, "2026-01-05", 0)) is Outcome.Fail)
        assertTrue(Ops.addTransaction(l, NewTx("income", "x", 5, exp.id, cash, "2026-01-05", 0)) is Outcome.Fail)
        assertTrue(Ops.addTransfer(l, cash, cash, 5, "2026-01-05") is Outcome.Fail)
    }

    @Test fun failedSaveLosesNothing() {
        val dir = Files.createTempDirectory("hishab").toFile()
        val file = LedgerFile(dir)
        val one = add(l, 100, 100).ledger
        file.save(one)
        // make the temp path unwritable (a directory sits there): the save throws, the old file is intact
        File(dir, "ledger.tmp").mkdir()
        assertThrows(Exception::class.java) { file.save(add(one, 200, 200).ledger) }
        assertEquals(one, file.load())
    }

    @Test fun corruptFileIsKeptAndPreviousCopyUsed() {
        val dir = Files.createTempDirectory("hishab").toFile()
        val file = LedgerFile(dir)
        val one = add(l, 100, 100).ledger
        file.save(one); file.save(add(one, 200, 200).ledger)
        File(dir, "ledger.json").writeText("{half")
        assertEquals(one, file.load())
        assertTrue(dir.list()!!.any { it.startsWith("ledger.unreadable") })
    }

    @Test fun unknownKeysSurviveRoundTrip() {
        val text = Backup.make(l).replace("\"archived\": false", "\"archived\": false, \"future\": 7")
        assertTrue(Backup.make(Backup.parse(text).ledger!!).contains("\"future\": 7"))
    }
}
