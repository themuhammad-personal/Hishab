package app.hishab.core

import org.junit.Assert.*
import org.junit.Test

/** Port of src/lib/__tests__/environment.test.ts — same formulas, same assertions. */
class EnvironmentTest {
    private val weather = listOf("clear", "fair", "cloudy", "rain", "mist")
    private fun on(vars: Map<String, String>, key: String, surface: String = "paper") =
        Environment.contrast(Environment.hexToRgb(vars.getValue(key)), Environment.hexToRgb(vars.getValue(surface)))

    @Test fun sunIsStretchedForDhakaInEverySeason() {
        assertEquals(6.0, Environment.solarTime(Environment.dateAt(Environment.at(2026, 12, 16, 6, 34))).first, 0.5)
        assertEquals(18.0, Environment.solarTime(Environment.dateAt(Environment.at(2026, 12, 16, 17, 15))).first, 0.5)
        assertEquals(6.0, Environment.solarTime(Environment.dateAt(Environment.at(2026, 6, 21, 5, 12))).first, 0.5)
        assertEquals(18.0, Environment.solarTime(Environment.dateAt(Environment.at(2026, 6, 21, 18, 48))).first, 0.5)
        assertEquals(-1.0, Environment.solarTime(Environment.dateAt(Environment.at(2026, 6, 21, 12))).second, 0.0)
    }

    @Test fun walksThroughAllPhases() {
        assertEquals("night", Environment.phaseOf(Environment.measure(Environment.at(2026, 3, 20, 2), "clear").light))
        assertEquals("dawn", Environment.phaseOf(Environment.measure(Environment.at(2026, 3, 20, 6, 30), "clear").light))
        assertEquals("day", Environment.phaseOf(Environment.measure(Environment.at(2026, 3, 20, 12), "clear").light))
        assertEquals("gold", Environment.phaseOf(Environment.measure(Environment.at(2026, 3, 20, 17), "clear").light))
        assertEquals("dusk", Environment.phaseOf(Environment.measure(Environment.at(2026, 3, 20, 18, 30), "clear").light))
        assertEquals("night", Environment.phaseOf(Environment.measure(Environment.at(2026, 3, 20, 22), "clear").light))
    }

    @Test fun weatherIsDeterministicAndSeasonal() {
        val a = Environment.forecast(Environment.dateAt(Environment.at(2026, 7, 10, 15)))
        assertEquals(a, Environment.forecast(Environment.dateAt(Environment.at(2026, 7, 10, 15))))
        fun count(month: Int, kind: String, hours: List<Int>): Int {
            var n = 0
            for (d in 1..28) for (h in hours) if (Environment.forecast(Environment.dateAt(Environment.at(2026, month, d, h))).now == kind) n++
            return n
        }
        val day = listOf(0, 3, 6, 9, 12, 15, 18, 21)
        assertTrue(count(7, "rain", day) > count(1, "rain", day) * 3)
        assertTrue(count(1, "mist", listOf(5, 6)) > 0)
        assertEquals(0, count(7, "mist", day))
        for (w in weather) assertEquals(w, Environment.measure(Environment.at(2026, 5, 5, 9), w).weather)
    }

    @Test fun lightChangesSmoothly() {
        var prev = Environment.measure(Environment.at(2026, 12, 16, 0), "clear").light
        for (min in 1 until 24 * 60) {
            val next = Environment.measure(Environment.at(2026, 12, 16, 0, min), "clear").light
            for (tone in Environment.tones) assertEquals("minute $min $tone", 0.06, abs(next[tone] - prev[tone]), 10.0)
            prev = next
        }
    }

    @Test fun everyTextIsReadableInEveryHourAndWeather() {
        for (w in weather) for (min in 0 until 24 * 60 step 7) {
            val vars = Environment.paletteFor(Environment.measure(Environment.at(2026, 12, 16, 0, min), w).light, "time", false).vars
            val where = "$w ${min / 60}:${min % 60}"
            assertTrue("$where ink", on(vars, "ink") >= 7.0)
            for (key in listOf("muted", "primary", "leaf", "rose", "blue")) assertTrue("$where $key", on(vars, key) >= 4.4)
            assertTrue("$where card", on(vars, "ink", "solid") >= 6.5)
            assertTrue("$where button", on(vars, "onprimary", "primary") >= 4.4)
        }
    }

    @Test fun moneyColoursKeepTheirMeaning() {
        for (h in 0 until 24) {
            val v = Environment.paletteFor(Environment.measure(Environment.at(2026, 8, 2, h), "rain").light, "time", false).vars
            val leaf = Environment.hexToRgb(v.getValue("leaf")); val rose = Environment.hexToRgb(v.getValue("rose"))
            assertTrue(leaf[1] > leaf[0] && leaf[1] > leaf[2])
            assertTrue(rose[0] > rose[1] && rose[0] > rose[2])
        }
    }

    @Test fun fourModesAndSceneAlwaysFollowsRealTime() {
        val noon = Environment.measure(Environment.at(2026, 12, 16, 12), "clear").light
        val night = Environment.measure(Environment.at(2026, 12, 16, 23), "clear").light
        assertFalse(Environment.paletteFor(noon, "time", true).dark)
        assertTrue(Environment.paletteFor(night, "time", false).dark)
        assertEquals(Environment.paletteFor(noon, "light", false), Environment.paletteFor(night, "light", true))
        assertTrue(Environment.paletteFor(noon, "dark", false).dark)
        assertEquals("#0d151a", Environment.paletteFor(noon, "dark", false).vars["paper"])
        assertEquals("#f6f2e9", Environment.paletteFor(noon, "light", false).vars["paper"])
        assertEquals(Environment.paletteFor(noon, "dark", false).vars, Environment.paletteFor(noon, "system", true).vars)
        assertEquals(Environment.paletteFor(noon, "light", false).vars, Environment.paletteFor(noon, "system", false).vars)
        assertNotEquals(Environment.paletteFor(Environment.measure(Environment.at(2026, 12, 16, 12), "rain").light, "time", false).vars["paper"],
            Environment.paletteFor(noon, "time", false).vars["paper"])
        assertTrue(Environment.sceneColors(night).lamps > 0.9)
        assertTrue(Environment.sceneColors(noon).lamps < 0.05)
        assertNotEquals(Environment.sceneColors(night).top, Environment.sceneColors(noon).top)
    }
}
