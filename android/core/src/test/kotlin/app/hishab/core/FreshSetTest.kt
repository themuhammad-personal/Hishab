package app.hishab.core

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.io.File

private const val FRESH_TODAY = "2026-12-17"

/**
 * Sentence sets written AFTER the parser, labelled from what the user means (not from parser output),
 * in Bangla, Banglish and misspelt Bangla. Expected types were written before the run.
 *
 * - munshi-fresh.tsv  : round 1. Its misses were used to fix the parser, so it is NO LONGER an unseen set.
 * - munshi-unseen.tsv : round 2. Never looked at while fixing the parser. This is the honest figure.
 *
 * Results are written as UTF-8 to build/reports/munshi-sets.txt. The test does not gate on the numbers,
 * so the honest figure stays visible.
 */
class FreshSetTest {
    private val l = Defaults.emptyLedger(1)
    @Before fun reset() { I18n.lang = "bn"; Money.digits = "bn" }

    private fun run(resource: String, title: String, out: StringBuilder) {
        val rows = javaClass.getResourceAsStream(resource)!!.readBytes().toString(Charsets.UTF_8)
            .lines().filter { it.isNotBlank() }
        assertTrue("$resource needs at least 200 sentences, have ${rows.size}", rows.size >= 200 || resource.contains("unseen"))
        val byType = LinkedHashMap<String, IntArray>() // type -> [right, total]
        val wrong = ArrayList<String>()
        for (row in rows) {
            val (s, type, taka) = row.split('|')
            val d = Munshi.parse(s, l, FRESH_TODAY)
            val ok = d.type == type && (taka.isEmpty() || d.amount == taka.toLong() * 100)
            val c = byType.getOrPut(type) { IntArray(2) }
            c[1]++
            if (ok) c[0]++ else wrong.add("[$type] $s → ${d.type} ${d.amount?.div(100)} (want $type ${taka.ifEmpty { "-" }})")
        }
        val right = rows.size - wrong.size
        out.append("$title: $right/${rows.size} = ${"%.1f".format(right * 100.0 / rows.size)}%\n")
        byType.forEach { (t, c) -> out.append("  by type $t: ${c[0]}/${c[1]}\n") }
        wrong.forEach { out.append("  MISS $it\n") }
        out.append("\n")
    }

    @Test fun sentenceSets() {
        val out = StringBuilder()
        run("/munshi-fresh.tsv", "ROUND 1 (seen while fixing, not unseen)", out)
        run("/munshi-unseen.tsv", "ROUND 2 (UNSEEN, honest figure)", out)
        File("build/reports").mkdirs()
        File("build/reports/munshi-sets.txt").writeText(out.toString(), Charsets.UTF_8)
        println(out)
    }
}
