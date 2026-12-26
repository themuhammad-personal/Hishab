package app.hishab.core

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

/** Examples from the web bug list (W-2, W-4, W-8) that no other test names. */
class WebBugListTest {
    private val l = Defaults.emptyLedger(1)
    @Before fun reset() { I18n.lang = "bn"; Money.digits = "bn" }
    private fun ask(s: String) = Assistant.parse(s, l, Derived(l), "2026-12-17")

    @Test fun spokenNumbers() {
        val wrong = listOf("দেড়শ টাকা রিকশা ভাড়া" to 15000L, "পাঁচশ টাকার বাজার করলাম" to 50000L, "সাড়ে তিনশ টাকার মাছ কিনলাম" to 35000L,
            "পঁচিশ টাকার চা খেলাম" to 2500L, "পঁচানব্বই টাকা রিকশা ভাড়া" to 9500L)
            .map { (s, want) -> Triple(s, want, ask(s).draft?.long("amount")) }.filter { it.second != it.third }
        assertTrue("$wrong", wrong.isEmpty())
    }
    @Test fun moneyGivenToMeIsIncome() {
        assertEquals("income", ask("করিম আমাকে ৫০০ টাকা দিল").draft?.str("kind"))
    }
    @Test fun banglishQuestions() {
        val wrong = ArrayList<String>()
        if (ask("baki khata kholo").draft?.type != "navigate") wrong.add("baki khata kholo")
        for (s in listOf("ajke koto khoroch holo", "e mashe koto bachlo")) if (!ask(s).answer) wrong.add(s)
        if (ask("tomar shima ki").all.isNotEmpty()) wrong.add("tomar shima ki")
        assertTrue("$wrong", wrong.isEmpty())
    }
}
