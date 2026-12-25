package app.hishab.core

import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import java.util.Locale

object DateText {
    private val bnMonths = listOf("বৈশাখ", "জ্যৈষ্ঠ", "আষাঢ়", "শ্রাবণ", "ভাদ্র", "আশ্বিন", "কার্তিক", "অগ্রহায়ণ", "পৌষ", "মাঘ", "ফাল্গুন", "চৈত্র")
    private val bnMonthsEn = listOf("Boishakh", "Joishtho", "Asharh", "Srabon", "Bhadro", "Ashwin", "Kartik", "Ogrohayon", "Poush", "Magh", "Falgun", "Choitro")
    fun month(key: String, settings: Settings): String {
        val m = YearMonth.parse(key)
        val name = if (settings.lang == "en") m.month.getDisplayName(java.time.format.TextStyle.FULL, Locale.ENGLISH) else Munshi.months[m.monthValue - 1]
        return Money.localize("$name ${m.year}", settings.digits)
    }
    fun date(iso: String, settings: Settings, year: Boolean = true): String {
        val d = runCatching { LocalDate.parse(iso) }.getOrNull() ?: return ""
        val name = if (settings.lang == "en") d.month.getDisplayName(java.time.format.TextStyle.FULL, Locale.ENGLISH) else Munshi.months[d.monthValue - 1]
        return Money.localize("${d.dayOfMonth} $name" + if (year) " ${d.year}" else "", settings.digits)
    }
    fun bangla(iso: String, settings: Settings): String {
        val d = LocalDate.parse(iso); val startYear = d.year - if (d < LocalDate.of(d.year, 4, 14)) 1 else 0
        var rest = ChronoUnit.DAYS.between(LocalDate.of(startYear, 4, 14), d)
        val lengths = listOf(31, 31, 31, 31, 31, 31, 30, 30, 30, 30, if (java.time.Year.isLeap((startYear + 1).toLong())) 30 else 29, 30)
        var i = 0; while (i < 11 && rest >= lengths[i]) { rest -= lengths[i]; i++ }
        return Money.localize(if (settings.lang == "en") "${rest + 1} ${bnMonthsEn[i]} ${startYear - 593} BS" else "${rest + 1} ${bnMonths[i]} ${startYear - 593} বঙ্গাব্দ", settings.digits)
    }
    fun due(iso: String, settings: Settings, today: String = LocalDate.now().toString()): String {
        val days = ChronoUnit.DAYS.between(LocalDate.parse(today), LocalDate.parse(iso))
        val t = if (settings.lang == "en") when { days < 0 -> "${-days} days late"; days == 0L -> "Due today"; days == 1L -> "Tomorrow"; days <= 3 -> "$days days left"; else -> date(iso, settings) }
        else when { days < 0 -> "${-days} দিন দেরি"; days == 0L -> "আজই শেষ দিন"; days == 1L -> "আগামীকাল"; days <= 3 -> "$days দিন বাকি"; else -> date(iso, settings) }
        return Money.localize(t, settings.digits)
    }
}