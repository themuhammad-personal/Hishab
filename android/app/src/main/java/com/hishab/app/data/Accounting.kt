package com.hishab.app.data

import kotlin.math.max
import kotlin.math.min

/**
 * Pure integer-poisha accounting & reporting calculations (`src/lib/accounting.ts`).
 * Identical outputs to the web app for identical ledgers.
 */
data class Derived(
    val active: List<Tx>,
    val txById: Map<String, Tx>,
    val paymentsByTx: Map<String, List<Payment>>,
    val paidByTx: Map<String, Long>,
    val balances: Map<String, Long>,
    val catById: Map<String, Category>,
)

enum class PayStatus { PAID, PARTIAL, UNPAID }
enum class BudgetWarning { NONE, EIGHTY, FULL }

data class MonthSummary(
    val monthKey: String,
    val expenseTotal: Long,
    val expensePaid: Long,
    val expenseUnpaid: Long,
    val incomeTotal: Long,
    val incomeReceived: Long,
    val incomeUnreceived: Long,
    val count: Int,
)

data class CategorySpend(
    val categoryId: String,
    val amount: Long,
    val paid: Long,
    val unpaid: Long,
    val count: Int,
)

data class ItemInsight(
    val title: String,
    val count: Int,
    val amount: Long,
    val average: Long,
)

data class BudgetState(
    val limit: Long,
    val spent: Long,
    val remaining: Long,
    val percent: Int,
    val warning: BudgetWarning,
)

data class DailyPoint(val date: String, val amount: Long)

data class DueItem(
    val tx: Tx,
    val direction: String, // "payable" | "receivable"
    val remaining: Long,
    val paid: Long,
)

data class OpenDueTotals(
    val payable: Long,
    val payableCount: Int,
    val receivable: Long,
    val receivableCount: Int,
)

object Accounting {
    fun derive(l: Ledger): Derived {
        val active = l.transactions.filter { it.deletedAt == null }
        val txById = l.transactions.associateBy { it.id }
        val paymentsByTx = HashMap<String, MutableList<Payment>>()
        val paidByTx = HashMap<String, Long>()
        for (p in l.payments) {
            if (p.deletedAt != null) continue
            paymentsByTx.getOrPut(p.txId) { mutableListOf() }.add(p)
            paidByTx[p.txId] = (paidByTx[p.txId] ?: 0L) + p.amount
        }
        val balances = HashMap<String, Long>()
        for (w in l.wallets) balances[w.id] = w.openingPoisha
        for (p in l.payments) {
            if (p.deletedAt != null) continue
            val tx = txById[p.txId]
            if (tx == null || tx.deletedAt != null) continue
            val cur = balances[p.walletId] ?: continue
            balances[p.walletId] = cur + if (tx.kind == "income") p.amount else -p.amount
        }
        for (t in l.transfers) {
            if (t.deletedAt != null) continue
            balances[t.fromWalletId]?.let { balances[t.fromWalletId] = it - t.amount }
            balances[t.toWalletId]?.let { balances[t.toWalletId] = it + t.amount }
        }
        return Derived(
            active = active,
            txById = txById,
            paymentsByTx = paymentsByTx,
            paidByTx = paidByTx,
            balances = balances,
            catById = l.categories.associateBy { it.id },
        )
    }

    fun paidOf(d: Derived, tx: Tx): Long = min(d.paidByTx[tx.id] ?: 0L, tx.amount)

    fun remainingOf(d: Derived, tx: Tx): Long = max(tx.amount - (d.paidByTx[tx.id] ?: 0L), 0L)

    fun statusOf(d: Derived, tx: Tx): PayStatus {
        val paid = paidOf(d, tx)
        return when {
            paid <= 0L -> PayStatus.UNPAID
            paid >= tx.amount -> PayStatus.PAID
            else -> PayStatus.PARTIAL
        }
    }

    fun totalBalance(l: Ledger, d: Derived): Long =
        l.wallets.filter { !it.archived }.sumOf { d.balances[it.id] ?: 0L }

    fun monthSummary(d: Derived, monthKey: String): MonthSummary {
        var expTotal = 0L
        var expPaid = 0L
        var incTotal = 0L
        var incRec = 0L
        var count = 0
        for (t in d.active) {
            if (Dates.monthKeyOf(t.date) != monthKey) continue
            count++
            val paid = paidOf(d, t)
            if (t.kind == "expense") {
                expTotal += t.amount
                expPaid += paid
            } else {
                incTotal += t.amount
                incRec += paid
            }
        }
        return MonthSummary(
            monthKey = monthKey,
            expenseTotal = expTotal,
            expensePaid = expPaid,
            expenseUnpaid = expTotal - expPaid,
            incomeTotal = incTotal,
            incomeReceived = incRec,
            incomeUnreceived = incTotal - incRec,
            count = count,
        )
    }

    fun categorySpend(d: Derived, monthKey: String, kind: String = "expense"): List<CategorySpend> {
        val map = LinkedHashMap<String, Triple<Long, Long, Int>>() // amount, paid, count
        for (t in d.active) {
            if (t.kind != kind || Dates.monthKeyOf(t.date) != monthKey) continue
            val prev = map[t.categoryId] ?: Triple(0L, 0L, 0)
            map[t.categoryId] = Triple(prev.first + t.amount, prev.second + paidOf(d, t), prev.third + 1)
        }
        return map.entries
            .map { (catId, v) -> CategorySpend(catId, v.first, v.second, v.first - v.second, v.third) }
            .sortedByDescending { it.amount }
    }

    fun itemInsights(d: Derived, categoryId: String, monthKey: String): List<ItemInsight> {
        val map = LinkedHashMap<String, Pair<Int, Long>>() // count, amount
        for (t in d.active) {
            if (t.categoryId != categoryId || Dates.monthKeyOf(t.date) != monthKey) continue
            val key = t.title.trim().ifEmpty { "শিরোনামহীন" }
            val prev = map[key] ?: (0 to 0L)
            map[key] = (prev.first + 1) to (prev.second + t.amount)
        }
        return map.entries
            .map { (title, v) ->
                val avg = (v.second + v.first / 2) / v.first
                ItemInsight(title, v.first, v.second, avg)
            }
            .sortedByDescending { it.amount }
    }

    fun budgetState(limit: Long, spent: Long): BudgetState {
        val percent = if (limit <= 0L) 0 else max(0, ((spent * 100L) / limit).toInt())
        val warning = when {
            limit <= 0L -> BudgetWarning.NONE
            spent >= limit -> BudgetWarning.FULL
            spent * 100L >= limit * 80L -> BudgetWarning.EIGHTY
            else -> BudgetWarning.NONE
        }
        return BudgetState(limit = limit, spent = spent, remaining = limit - spent, percent = percent, warning = warning)
    }

    /** Largest-remainder rounding on exact integer remainders so percentages always add up to 100. */
    fun largestRemainder(values: List<Long>): List<Int> {
        val total = values.sum()
        if (total <= 0L) return values.map { 0 }
        val floors = values.map { ((it * 100L) / total).toInt() }.toMutableList()
        val rems = values.map { (it * 100L) % total }
        var left = 100 - floors.sum()
        val order = values.indices.sortedByDescending { rems[it] }
        for (idx in order) {
            if (left <= 0) break
            floors[idx]++
            left--
        }
        return floors
    }

    fun dailyExpenses(d: Derived, endDate: String, days: Int): List<DailyPoint> {
        val dates = (days - 1 downTo 0).map { Dates.addDays(endDate, -it.toLong()) }
        val sums = dates.associateWith { 0L }.toMutableMap()
        for (t in d.active) {
            if (t.kind != "expense") continue
            val cur = sums[t.date] ?: continue
            sums[t.date] = cur + t.amount
        }
        return dates.map { DailyPoint(it, sums[it] ?: 0L) }
    }

    fun dueItems(d: Derived): List<DueItem> = d.active
        .filter { it.dueDirection != null }
        .map { tx -> DueItem(tx, tx.dueDirection!!, remainingOf(d, tx), paidOf(d, tx)) }

    fun openDueTotals(items: List<DueItem>): OpenDueTotals {
        val pay = items.filter { it.direction == "payable" && it.remaining > 0L }
        val rec = items.filter { it.direction == "receivable" && it.remaining > 0L }
        return OpenDueTotals(
            payable = pay.sumOf { it.remaining },
            payableCount = pay.size,
            receivable = rec.sumOf { it.remaining },
            receivableCount = rec.size,
        )
    }
}
