package app.hishab.core

import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** When to remind about an open due: 9 in the morning, the day before and on the day itself. */
object Reminders {
    data class Alarm(val txId: String, val dueDate: String, val daysBefore: Int, val at: Long)

    fun plan(ledger: Ledger, now: Long, zone: ZoneId = ZoneId.systemDefault()): List<Alarm> =
        Accounting.dueItems(Derived(ledger)).filter { it.remaining > 0 }.flatMap { item ->
            val due = item.tx.dueDate?.takeIf { Dates.isValid(it) } ?: return@flatMap emptyList()
            listOf(1, 0).map { before ->
                val at = LocalDate.parse(due).minusDays(before.toLong()).atTime(LocalTime.of(9, 0)).atZone(zone).toInstant().toEpochMilli()
                Alarm(item.tx.id, due, before, at)
            }
        }.filter { it.at > now } // a time that has passed is never replayed
            .sortedBy { it.at }.take(200) // Android caps how many alarms one app may hold
}
