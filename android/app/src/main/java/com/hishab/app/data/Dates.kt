package com.hishab.app.data

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import kotlin.math.abs

/**
 * Date helpers & revised Bangladesh Bangla calendar (বঙ্গাব্দ, 2019 revision).
 * Exact port of `src/lib/dates.ts`.
 */
object Dates {
    val MONTHS_BN = listOf(
        "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
        "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
    )
    val WEEKDAYS_BN = listOf("রবি", "সোম", "মঙ্গল", "বুধ", "বৃহস্পতি", "শুক্র", "শনি")
    private val MONTHS_EN = listOf(
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December",
    )
    private val WEEKDAYS_EN = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
    private val WEEKDAYS_EN_LONG = listOf("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
    private val BN_MONTHS = listOf(
        "বৈশাখ", "জ্যৈষ্ঠ", "আষাঢ়", "শ্রাবণ", "ভাদ্র", "আশ্বিন",
        "কার্তিক", "অগ্রহায়ণ", "পৌষ", "মাঘ", "ফাল্গুন", "চৈত্র",
    )
    private val BN_MONTHS_EN = listOf(
        "Boishakh", "Joishtho", "Asharh", "Srabon", "Bhadro", "Ashwin",
        "Kartik", "Ogrohayon", "Poush", "Magh", "Falgun", "Choitro",
    )

    private val ISO_RX = Regex("""^(\d{4})-(\d{2})-(\d{2})$""")

    private fun monthNames(): List<String> = if (I18n.isEn()) MONTHS_EN else MONTHS_BN

    /** Sun=0 .. Sat=6 (same index convention as JS Date.getDay()). */
    fun dayOfWeekIndex(date: LocalDate): Int = when (date.dayOfWeek) {
        DayOfWeek.SUNDAY -> 0
        DayOfWeek.MONDAY -> 1
        DayOfWeek.TUESDAY -> 2
        DayOfWeek.WEDNESDAY -> 3
        DayOfWeek.THURSDAY -> 4
        DayOfWeek.FRIDAY -> 5
        DayOfWeek.SATURDAY -> 6
    }

    fun weekday(i: Int): String = (if (I18n.isEn()) WEEKDAYS_EN else WEEKDAYS_BN)[i.coerceIn(0, 6)]

    fun isValidDate(s: String?): Boolean {
        if (s == null) return false
        val m = ISO_RX.matchEntire(s) ?: return false
        val y = m.groupValues[1].toInt()
        val mo = m.groupValues[2].toInt()
        val d = m.groupValues[3].toInt()
        return try {
            val ld = LocalDate.of(y, mo, d)
            ld.year == y && ld.monthValue == mo && ld.dayOfMonth == d
        } catch (_: Exception) {
            false
        }
    }

    fun parseISO(s: String): LocalDate {
        val m = ISO_RX.matchEntire(s) ?: throw IllegalArgumentException("Invalid ISO date: $s")
        return LocalDate.of(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt())
    }

    fun toISO(d: LocalDate): String =
        "${d.year.toString().padStart(4, '0')}-${d.monthValue.toString().padStart(2, '0')}-${d.dayOfMonth.toString().padStart(2, '0')}"

    fun todayISO(): String = toISO(LocalDate.now())

    fun addDays(s: String, n: Long): String = toISO(parseISO(s).plusDays(n))

    fun daysBetween(a: String, b: String): Long = ChronoUnit.DAYS.between(parseISO(a), parseISO(b))

    fun monthKeyOf(date: String): String = date.take(7)

    fun currentMonthKey(): String = monthKeyOf(todayISO())

    fun shiftMonth(key: String, delta: Long): String {
        val parts = key.split('-')
        val ym = YearMonth.of(parts[0].toInt(), parts[1].toInt()).plusMonths(delta)
        return "${ym.year.toString().padStart(4, '0')}-${ym.monthValue.toString().padStart(2, '0')}"
    }

    fun monthLabel(key: String): String {
        val parts = key.split('-')
        val y = parts[0].toInt()
        val m = parts[1].toInt()
        return Money.localizeDigits("${monthNames()[m - 1]} $y")
    }

    fun monthName(key: String): String = monthNames()[key.split('-')[1].toInt() - 1]

    fun monthEnd(key: String): String = addDays("${shiftMonth(key, 1)}-01", -1)

    fun formatDate(s: String, withYear: Boolean? = null): String {
        if (!isValidDate(s)) return ""
        val ld = parseISO(s)
        val showYear = withYear ?: (ld.year != LocalDate.now().year)
        return Money.localizeDigits("${ld.dayOfMonth} ${monthNames()[ld.monthValue - 1]}${if (showYear) " ${ld.year}" else ""}")
    }

    fun formatDateLong(s: String): String {
        if (!isValidDate(s)) return ""
        val ld = parseISO(s)
        val dow = dayOfWeekIndex(ld)
        return if (I18n.isEn()) "${WEEKDAYS_EN_LONG[dow]}, ${formatDate(s, true)}"
        else "${WEEKDAYS_BN[dow]}বার, ${formatDate(s, true)}"
    }

    fun relativeDate(s: String, today: String = todayISO()): String {
        val diff = daysBetween(today, s)
        val en = I18n.isEn()
        return when (diff) {
            0L -> if (en) "Today" else "আজ"
            -1L -> if (en) "Yesterday" else "গতকাল"
            1L -> if (en) "Tomorrow" else "আগামীকাল"
            else -> formatDate(s)
        }
    }

    data class DueLabelInfo(val text: String, val overdue: Boolean, val soon: Boolean)

    fun dueLabel(due: String, today: String = todayISO()): DueLabelInfo {
        val diff = daysBetween(today, due)
        val en = I18n.isEn()
        val n = Money.localizeDigits(abs(diff).toString())
        return when {
            diff < 0L -> DueLabelInfo(
                text = if (en) "$n ${if (diff == -1L) "day" else "days"} late" else "$n দিন দেরি",
                overdue = true,
                soon = false,
            )
            diff == 0L -> DueLabelInfo(if (en) "Due today" else "আজই শেষ দিন", overdue = false, soon = true)
            diff == 1L -> DueLabelInfo(if (en) "Tomorrow" else "আগামীকাল", overdue = false, soon = true)
            diff <= 3L -> DueLabelInfo(if (en) "$n days left" else "$n দিন বাকি", overdue = false, soon = true)
            else -> DueLabelInfo(formatDate(due), overdue = false, soon = false)
        }
    }

    fun greeting(hour: Int = LocalDateTime.now().hour): String {
        val en = I18n.isEn()
        return when {
            hour < 4 -> if (en) "Good night" else "শুভ রাত্রি"
            hour < 12 -> if (en) "Good morning" else "শুভ সকাল"
            hour < 16 -> if (en) "Good afternoon" else "শুভ দুপুর"
            hour < 18 -> if (en) "Good afternoon" else "শুভ বিকেল"
            hour < 20 -> if (en) "Good evening" else "শুভ সন্ধ্যা"
            else -> if (en) "Good night" else "শুভ রাত্রি"
        }
    }

    data class BanglaDateInfo(val day: Int, val month: String, val year: Int, val text: String)

    /** Revised 2019 Bangladesh Bangla Calendar (বঙ্গাব্দ). */
    fun banglaDate(s: String): BanglaDateInfo {
        val ld = parseISO(s)
        val y = ld.year
        val m = ld.monthValue // 1..12
        val d = ld.dayOfMonth
        val startYear = if (m > 4 || (m == 4 && d >= 14)) y else y - 1
        var rest = ChronoUnit.DAYS.between(LocalDate.of(startYear, 4, 14), ld).toInt()
        fun isLeap(n: Int) = (n % 4 == 0 && n % 100 != 0) || n % 400 == 0
        val lengths = intArrayOf(31, 31, 31, 31, 31, 31, 30, 30, 30, 30, if (isLeap(startYear + 1)) 30 else 29, 30)
        var i = 0
        while (i < 11 && rest >= lengths[i]) {
            rest -= lengths[i]
            i++
        }
        val year = startYear - 593
        val day = rest + 1
        val text = Money.localizeDigits(
            if (I18n.isEn()) "$day ${BN_MONTHS_EN[i]} $year BS"
            else "$day ${BN_MONTHS[i]} $year বঙ্গাব্দ",
        )
        return BanglaDateInfo(day = day, month = BN_MONTHS[i], year = year, text = text)
    }

    fun isNight(hour: Int = LocalDateTime.now().hour): Boolean = hour >= 19 || hour < 5
}
