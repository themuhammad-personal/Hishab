package app.hishab.core

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.abs

/** The Kotlin sky and colours against what the web computed for the same instants (tools/golden-env.ts). */
class EnvironmentTest {
    @Test fun matchesWeb() {
        @Suppress("UNCHECKED_CAST")
        val rows = Json.parse(javaClass.getResource("/env.json")!!.readText()) as List<Map<String, Any?>>
        var worstColor = 0
        var worstHour = 0.0
        var worstMoon = 0.0
        for (r in rows) {
            val now = (r["now"] as Number).toLong()
            val m = Environment.measure(now, 6 * 3_600_000, r["fixed"] as String?)
            worstHour = maxOf(worstHour, abs(m.skyHour - (r["skyHour"] as Number).toDouble()))
            worstMoon = maxOf(worstMoon, abs(m.moonFraction - (r["moon"] as Number).toDouble()))
            assertEquals("weather $now", r["weather"], m.weather)
            val p = Environment.paletteFor(m.light, r["mode"] as String, r["systemDark"] as Boolean)
            assertEquals("dark $now", r["dark"], p.dark)
            val web = r["vars"] as Map<*, *>
            val s = Environment.sceneColors(m.light)
            val pairs = p.vars.map { (k, v) -> Triple(k, v, web[k] as String) } +
                listOf(s.top, s.low, s.water, s.deep).mapIndexed { i, v -> Triple("scene$i", v, (r["scene"] as List<*>)[i] as String) }
            for ((k, mine, theirs) in pairs) {
                if (mine.startsWith("#")) {
                    val a = Environment.parse(mine)
                    val b = Environment.parse(theirs)
                    for (i in 0..2) worstColor = maxOf(worstColor, abs(a[i] - b[i]).toInt())
                } else assertEquals("$k $now", theirs.toDouble(), mine.toDouble(), 0.011)
            }
        }
        println("environment parity: rows=${rows.size} colour=$worstColor hour=$worstHour moon=$worstMoon")
        assertTrue("sky hour off by $worstHour", worstHour < 0.03)
        assertTrue("moon off by $worstMoon", worstMoon < 0.02)
        assertTrue("colour off by $worstColor", worstColor <= 3)
    }
}
