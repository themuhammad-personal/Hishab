package app.hishab.core

import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class RemindersTest {
    private val zone = ZoneId.of("Asia/Dhaka")
    private fun at(s: String) = LocalDateTime.parse(s).atZone(zone).toInstant().toEpochMilli()
    private val empty = Defaults.emptyLedger(1)
    private fun due(dueDate: String?, deletedAt: Long? = null) = empty.copy(transactions = listOf(
        Tx("t1", "expense", "চাল", 50000, empty.categories.first { it.kind == "expense" }.id, date = "2026-12-01", dueDirection = "payable",
            dueDate = dueDate, createdAt = 1, updatedAt = 1, deletedAt = deletedAt)))

    @Test fun dayBeforeAndOnTheDay() {
        val plan = Reminders.plan(due("2026-12-20"), at("2026-12-10T12:00"), zone)
        assertEquals(listOf(at("2026-12-19T09:00"), at("2026-12-20T09:00")), plan.map { it.at })
    }
    @Test fun passedTimesAreNotReplayed() {
        assertEquals(listOf(0), Reminders.plan(due("2026-12-20"), at("2026-12-19T10:00"), zone).map { it.daysBefore })
        assertTrue(Reminders.plan(due("2026-12-20"), at("2026-12-21T08:00"), zone).isEmpty())
    }
    @Test fun nothingWithoutAnOpenDatedDue() {
        val now = at("2026-12-10T12:00")
        assertTrue(Reminders.plan(due(null), now, zone).isEmpty())
        assertTrue(Reminders.plan(due("2026-12-20", deletedAt = 5), now, zone).isEmpty())
    }
}
