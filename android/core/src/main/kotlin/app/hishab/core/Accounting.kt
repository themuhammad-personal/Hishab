package app.hishab.core

import java.math.BigInteger
import java.time.LocalDate

data class Derived(
    val active: List<Tx>, val txById: Map<String, Tx>, val paymentsByTx: Map<String, List<Payment>>,
    val paidByTx: Map<String, Long>, val balances: Map<String, Long>, val catById: Map<String, Category>,
)
data class MonthSummary(val monthKey: String, val expenseTotal: Long, val expensePaid: Long, val expenseUnpaid: Long,
    val incomeTotal: Long, val incomeReceived: Long, val incomeUnreceived: Long, val count: Int)
data class CategorySpend(val categoryId: String, val amount: Long, val paid: Long, val unpaid: Long, val count: Int)
data class ItemInsight(val title: String, val count: Int, val amount: Long, val average: Long)
data class BudgetState(val limit: Long, val spent: Long, val remaining: Long, val percent: Long, val warning: String)
data class DueItem(val tx: Tx, val direction: String, val remaining: Long, val paid: Long)
data class DueTotals(val payable: Long, val payableCount: Int, val receivable: Long, val receivableCount: Int)

fun derive(l: Ledger): Derived {
    val txs = l.transactions.associateBy { it.id }
    val pays = l.payments.filter { it.deletedAt == null || it.deletedAt == 0L }.groupBy { it.txId }
    val balances = l.wallets.associate { it.id to it.openingPoisha }.toMutableMap()
    pays.values.flatten().forEach { p ->
        val t = txs[p.txId]
        if (t != null && t.deletedAt == null && balances.containsKey(p.walletId))
            balances[p.walletId] = Math.addExact(balances.getValue(p.walletId), if (t.kind == "income") p.amount else -p.amount)
    }
    l.transfers.filter { it.deletedAt == null }.forEach {
        if (balances.containsKey(it.fromWalletId)) balances[it.fromWalletId] = Math.subtractExact(balances.getValue(it.fromWalletId), it.amount)
        if (balances.containsKey(it.toWalletId)) balances[it.toWalletId] = Math.addExact(balances.getValue(it.toWalletId), it.amount)
    }
    return Derived(l.transactions.filter { it.deletedAt == null }, txs, pays,
        pays.mapValues { (_, list) -> exactSum(list.map { it.amount }) }, balances, l.categories.associateBy { it.id })
}
fun exactSum(values: Iterable<Long>): Long = values.fold(0L, Math::addExact)
fun paidOf(d: Derived, t: Tx): Long = minOf(d.paidByTx[t.id] ?: 0, t.amount)
fun remainingOf(d: Derived, t: Tx): Long = maxOf(t.amount - (d.paidByTx[t.id] ?: 0), 0)
fun statusOf(d: Derived, t: Tx): String = when { paidOf(d, t) <= 0 -> "unpaid"; paidOf(d, t) >= t.amount -> "paid"; else -> "partial" }
fun totalBalance(l: Ledger, d: Derived): Long = exactSum(l.wallets.filterNot { it.archived }.map { d.balances[it.id] ?: 0 })
fun monthSummary(d: Derived, month: String): MonthSummary {
    val list = d.active.filter { it.date.startsWith(month) }
    val out = list.filter { it.kind == "expense" }; val inc = list.filter { it.kind == "income" }
    val expense = exactSum(out.map { it.amount }); val income = exactSum(inc.map { it.amount })
    val paid = exactSum(out.map { paidOf(d, it) }); val received = exactSum(inc.map { paidOf(d, it) })
    return MonthSummary(month, expense, paid, expense - paid, income, received, income - received, list.size)
}
fun categorySpend(d: Derived, month: String, kind: String = "expense"): List<CategorySpend> =
    d.active.filter { it.kind == kind && it.date.startsWith(month) }.groupBy { it.categoryId }.map { (id, list) ->
        val amount = exactSum(list.map { it.amount }); val paid = exactSum(list.map { paidOf(d, it) })
        CategorySpend(id, amount, paid, amount - paid, list.size)
    }.sortedByDescending { it.amount }
fun itemInsights(d: Derived, categoryId: String, month: String): List<ItemInsight> =
    d.active.filter { it.categoryId == categoryId && it.date.startsWith(month) }.groupBy { it.title.trim().ifEmpty { "শিরোনামহীন" } }.map { (title, list) ->
        val amount = exactSum(list.map { it.amount }); val count = list.size.toLong()
        ItemInsight(title, list.size, amount, (BigInteger.valueOf(amount) * BigInteger.TWO + BigInteger.valueOf(count)).divide(BigInteger.valueOf(count * 2)).toLong())
    }.sortedByDescending { it.amount }
fun budgetState(limit: Long, spent: Long): BudgetState {
    val a = BigInteger.valueOf(spent) * BigInteger.valueOf(100)
    val warning = when { limit <= 0 -> "none"; spent >= limit -> "full"; a >= BigInteger.valueOf(limit) * BigInteger.valueOf(80) -> "eighty"; else -> "none" }
    return BudgetState(limit, spent, limit - spent, if (limit <= 0) 0 else maxOf(0, a.divide(BigInteger.valueOf(limit)).toLong()), warning)
}
fun largestRemainder(values: List<Long>): List<Int> {
    val total = values.fold(BigInteger.ZERO) { a, b -> a + BigInteger.valueOf(b) }
    if (total <= BigInteger.ZERO) return values.map { 0 }
    val qr = values.map { (BigInteger.valueOf(it) * BigInteger.valueOf(100)).divideAndRemainder(total) }
    val result = qr.map { it[0].toInt() }.toMutableList()
    val left = 100 - result.sum()
    qr.indices.sortedWith(compareByDescending<Int> { qr[it][1] }.thenBy { it }).take(left).forEach { result[it]++ }
    return result
}
fun dailyExpenses(d: Derived, end: String, days: Int): List<Pair<String, Long>> = (days - 1 downTo 0).map { i ->
    val date = LocalDate.parse(end).minusDays(i.toLong()).toString()
    date to exactSum(d.active.filter { it.kind == "expense" && it.date == date }.map { it.amount })
}
fun dueItems(d: Derived): List<DueItem> = d.active.filter { it.dueDirection != null }.map { DueItem(it, it.dueDirection!!, remainingOf(d, it), paidOf(d, it)) }
fun openDueTotals(items: List<DueItem>): DueTotals {
    val pay = items.filter { it.direction == "payable" && it.remaining > 0 }; val rec = items.filter { it.direction == "receivable" && it.remaining > 0 }
    return DueTotals(exactSum(pay.map { it.remaining }), pay.size, exactSum(rec.map { it.remaining }), rec.size)
}