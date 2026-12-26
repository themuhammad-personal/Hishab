package app.hishab.core

import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit

/* ---------------- dates ---------------- */

object Dates {
    private val MONTHS = listOf("জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর")
    private val MONTHS_EN = listOf("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
    private val WEEKDAYS = listOf("রবি", "সোম", "মঙ্গল", "বুধ", "বৃহস্পতি", "শুক্র", "শনি")
    private val WEEKDAYS_EN = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
    private val WEEKDAYS_EN_LONG = listOf("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
    private val ISO = Regex("\\d{4}-\\d{2}-\\d{2}")

    private fun months() = if (I18n.isEn) MONTHS_EN else MONTHS
    fun weekday(i: Int) = (if (I18n.isEn) WEEKDAYS_EN else WEEKDAYS)[i]
    fun parse(s: String?): LocalDate? = if (s == null || !ISO.matches(s)) null else try { LocalDate.parse(s) } catch (_: DateTimeParseException) { null }
    fun isValid(s: String?) = parse(s) != null
    private fun d(s: String) = parse(s) ?: error("bad date $s")
    fun today(): String = LocalDate.now().toString()
    fun addDays(s: String, n: Int): String = d(s).plusDays(n.toLong()).toString()
    fun daysBetween(a: String, b: String): Int = ChronoUnit.DAYS.between(d(a), d(b)).toInt()
    fun monthKeyOf(date: String) = date.take(7)
    fun currentMonthKey() = monthKeyOf(today())
    fun shiftMonth(key: String, delta: Int): String = d("$key-01").plusMonths(delta.toLong()).toString().take(7)
    fun monthLabel(key: String) = Money.localizeDigits("${months()[key.substring(5).toInt() - 1]} ${key.take(4).toInt()}")
    fun monthName(key: String) = months()[key.substring(5).toInt() - 1]
    fun monthEnd(key: String) = addDays("${shiftMonth(key, 1)}-01", -1)

    fun format(s: String?, withYear: Boolean? = null): String {
        val x = parse(s) ?: return ""
        val show = withYear ?: (x.year != LocalDate.now().year)
        return Money.localizeDigits("${x.dayOfMonth} ${months()[x.monthValue - 1]}${if (show) " ${x.year}" else ""}")
    }

    fun formatLong(s: String): String {
        val dow = d(s).dayOfWeek.value % 7
        return if (I18n.isEn) "${WEEKDAYS_EN_LONG[dow]}, ${format(s, true)}" else "${WEEKDAYS[dow]}বার, ${format(s, true)}"
    }

    fun relative(s: String, today: String = today()): String = when (daysBetween(today, s)) {
        0 -> if (I18n.isEn) "Today" else "আজ"
        -1 -> if (I18n.isEn) "Yesterday" else "গতকাল"
        1 -> if (I18n.isEn) "Tomorrow" else "আগামীকাল"
        else -> format(s)
    }

    data class Due(val text: String, val overdue: Boolean, val soon: Boolean)
    fun dueLabel(due: String, today: String = today()): Due {
        val diff = daysBetween(today, due)
        val en = I18n.isEn
        val n = Money.localizeDigits(Math.abs(diff).toString())
        return when {
            diff < 0 -> Due(if (en) "$n ${if (diff == -1) "day" else "days"} late" else "$n দিন দেরি", true, false)
            diff == 0 -> Due(if (en) "Due today" else "আজই শেষ দিন", false, true)
            diff == 1 -> Due(if (en) "Tomorrow" else "আগামীকাল", false, true)
            diff <= 3 -> Due(if (en) "$n days left" else "$n দিন বাকি", false, true)
            else -> Due(format(due), false, false)
        }
    }

    fun greeting(hour: Int): String {
        val (bn, en) = when {
            hour < 4 -> "শুভ রাত্রি" to "Good night"
            hour < 12 -> "শুভ সকাল" to "Good morning"
            hour < 16 -> "শুভ দুপুর" to "Good afternoon"
            hour < 18 -> "শুভ বিকেল" to "Good afternoon"
            hour < 20 -> "শুভ সন্ধ্যা" to "Good evening"
            else -> "শুভ রাত্রি" to "Good night"
        }
        return if (I18n.isEn) en else bn
    }

    private val BN_MONTHS_EN = listOf("Boishakh", "Joishtho", "Asharh", "Srabon", "Bhadro", "Ashwin", "Kartik", "Ogrohayon", "Poush", "Magh", "Falgun", "Choitro")
    private val BN_MONTHS = listOf("বৈশাখ", "জ্যৈষ্ঠ", "আষাঢ়", "শ্রাবণ", "ভাদ্র", "আশ্বিন", "কার্তিক", "অগ্রহায়ণ", "পৌষ", "মাঘ", "ফাল্গুন", "চৈত্র")

    /** Bangladesh's 2019 revised Bangla calendar: the year starts on 14 April. */
    fun banglaDate(s: String): String {
        val x = d(s)
        val startYear = if (x.monthValue > 4 || (x.monthValue == 4 && x.dayOfMonth >= 14)) x.year else x.year - 1
        var rest = ChronoUnit.DAYS.between(LocalDate.of(startYear, 4, 14), x).toInt()
        val lengths = intArrayOf(31, 31, 31, 31, 31, 31, 30, 30, 30, 30, if (java.time.Year.isLeap(startYear + 1L)) 30 else 29, 30)
        var i = 0
        while (i < 11 && rest >= lengths[i]) rest -= lengths[i++]
        val year = startYear - 593
        return Money.localizeDigits(if (I18n.isEn) "${rest + 1} ${BN_MONTHS_EN[i]} $year BS" else "${rest + 1} ${BN_MONTHS[i]} $year বঙ্গাব্দ")
    }
}

/* ---------------- accounting ---------------- */

class Derived(l: Ledger) {
    val active = l.transactions.filter { !it.deleted }
    val txById = l.transactions.associateBy { it.id }
    val catById = l.categories.associateBy { it.id }
    val paymentsByTx = l.payments.filter { !it.deleted }.groupBy { it.txId }
    val paidByTx = paymentsByTx.mapValues { e -> e.value.sumOf { it.amount } }
    val balances: Map<String, Long> = LinkedHashMap<String, Long>().also { b ->
        l.wallets.forEach { b[it.id] = it.openingPoisha }
        for (p in l.payments) {
            val tx = txById[p.txId]
            if (p.deleted || tx == null || tx.deleted) continue
            val cur = b[p.walletId] ?: continue
            b[p.walletId] = cur + if (tx.kind == "income") p.amount else -p.amount
        }
        for (t in l.transfers) {
            if (t.deleted) continue
            b[t.fromWalletId]?.let { b[t.fromWalletId] = it - t.amount }
            b[t.toWalletId]?.let { b[t.toWalletId] = it + t.amount }
        }
    }
    fun paidOf(t: Tx) = minOf(paidByTx[t.id] ?: 0, t.amount)
    fun remainingOf(t: Tx) = maxOf(t.amount - (paidByTx[t.id] ?: 0), 0)
    fun statusOf(t: Tx): String { val p = paidOf(t); return if (p <= 0) "unpaid" else if (p >= t.amount) "paid" else "partial" }
}

data class MonthSummary(val monthKey: String, val expenseTotal: Long, val expensePaid: Long, val incomeTotal: Long, val incomeReceived: Long, val count: Int) {
    val expenseUnpaid get() = expenseTotal - expensePaid
    val incomeUnreceived get() = incomeTotal - incomeReceived
}
data class CategorySpend(val categoryId: String, val amount: Long, val paid: Long, val count: Int) { val unpaid get() = amount - paid }
data class ItemInsight(val title: String, val count: Int, val amount: Long, val average: Long)
data class BudgetState(val limit: Long, val spent: Long, val remaining: Long, val percent: Long, val warning: String)
data class DueItem(val tx: Tx, val direction: String, val remaining: Long, val paid: Long)
data class DueTotals(val payable: Long, val payableCount: Int, val receivable: Long, val receivableCount: Int)

object Accounting {
    fun totalBalance(l: Ledger, d: Derived) = l.wallets.filter { !it.archived }.sumOf { d.balances[it.id] ?: 0 }

    fun monthSummary(d: Derived, month: String): MonthSummary {
        val rows = d.active.filter { Dates.monthKeyOf(it.date) == month }
        val (e, i) = rows.partition { it.kind == "expense" }
        return MonthSummary(month, e.sumOf { it.amount }, e.sumOf { d.paidOf(it) }, i.sumOf { it.amount }, i.sumOf { d.paidOf(it) }, rows.size)
    }

    fun categorySpend(d: Derived, month: String, kind: String = "expense") =
        d.active.filter { it.kind == kind && Dates.monthKeyOf(it.date) == month }.groupBy { it.categoryId }
            .map { (id, l) -> CategorySpend(id, l.sumOf { it.amount }, l.sumOf { d.paidOf(it) }, l.size) }
            .sortedByDescending { it.amount }

    fun itemInsights(d: Derived, categoryId: String, month: String) =
        d.active.filter { it.categoryId == categoryId && Dates.monthKeyOf(it.date) == month }
            .groupBy { it.title.trim().ifEmpty { "শিরোনামহীন" } }
            .map { (t, l) -> val sum = l.sumOf { it.amount }; ItemInsight(t, l.size, sum, (sum * 2 + l.size) / (2 * l.size)) }
            .sortedByDescending { it.amount }

    fun budgetState(limit: Long, spent: Long): BudgetState {
        val percent = if (limit <= 0) 0 else maxOf(0, Math.floorDiv(spent * 100, limit))
        val warning = if (limit <= 0) "none" else if (spent >= limit) "full" else if (spent * 100 >= limit * 80) "eighty" else "none"
        return BudgetState(limit, spent, limit - spent, percent, warning)
    }

    /** Largest-remainder rounding, in integers, so shown percentages add up to 100. */
    fun largestRemainder(values: List<Long>): List<Int> {
        val total = values.sum()
        if (total <= 0) return values.map { 0 }
        val floors = values.map { (it * 100 / total).toInt() }.toMutableList()
        var left = 100 - floors.sum()
        for (i in values.indices.sortedByDescending { values[it] * 100 % total }) {
            if (left <= 0) break
            floors[i]++; left--
        }
        return floors
    }

    fun dailyExpenses(d: Derived, end: String, days: Int): List<Pair<String, Long>> {
        val sums = d.active.filter { it.kind == "expense" }.groupBy { it.date }.mapValues { e -> e.value.sumOf { it.amount } }
        return (days - 1 downTo 0).map { val date = Dates.addDays(end, -it); date to (sums[date] ?: 0L) }
    }

    fun dueItems(d: Derived) = d.active.filter { !it.dueDirection.isNullOrEmpty() }.map { DueItem(it, it.dueDirection!!, d.remainingOf(it), d.paidOf(it)) }

    fun openDueTotals(items: List<DueItem>): DueTotals {
        val pay = items.filter { it.direction == "payable" && it.remaining > 0 }
        val rec = items.filter { it.direction == "receivable" && it.remaining > 0 }
        return DueTotals(pay.sumOf { it.remaining }, pay.size, rec.sumOf { it.remaining }, rec.size)
    }
}
