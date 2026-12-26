package app.hishab.core

import org.junit.Assert.*
import org.junit.Test

/** The ported assistant (fix = false) against the web's own answers (tools/golden-munshi.ts). */
class AssistantParityTest {
    private fun canon(v: Any?): String = when (v) {
        null -> "null"
        is Map<*, *> -> v.entries.filter { it.value != null && it.value != false }.sortedBy { it.key as String }.joinToString(",", "{", "}") { "${it.key}:${canon(it.value)}" }
        is List<*> -> v.joinToString(",", "[", "]") { canon(it) }
        is Pair<*, *> -> canon(listOf(v.first, v.second))
        is Number -> if (v.toDouble() == Math.floor(v.toDouble())) v.toLong().toString() else v.toString()
        else -> v.toString()
    }
    private fun draft(d: Draft) = mapOf("type" to d.type, "summary" to d.summary, "lines" to d.lines) + d.p

    @Test fun answersLikeTheWeb() {
        val root = Json.parse(javaClass.getResource("/assistant-golden.json")!!.readText()) as Map<*, *>
        val ledger = Backup.parse(root["backup"] as String).ledger!!
        val misses = ArrayList<String>()
        var total = 0
        for (row in root["rows"] as List<*>) {
            row as Map<*, *>
            I18n.lang = row["lang"] as String; Money.digits = row["lang"] as String
            var state = DialogueState()
            for (t in row["turns"] as List<*>) {
                t as Map<*, *>
                total++
                val turn = Dialogue.converse(t["input"] as String, ledger, Derived(ledger), state, "2026-12-17", fix = false)
                state = turn.state
                val r = turn.reply
                val mine = canon(mapOf("said" to turn.said, "text" to if (r.intent == "chat_datetime") "" else r.text, "intent" to r.intent, "ask" to r.ask, "answer" to r.answer, "suggest" to r.suggest, "drafts" to r.all.map { draft(it) }))
                val web = canon(t.filterKeys { it != "input" })
                if (mine != web) {
                    var i = 0
                    while (i < mine.length && i < web.length && mine[i] == web[i]) i++
                    misses.add("[${row["lang"]}] ${t["input"]}\n     app …${mine.substring(maxOf(0, i - 40), minOf(mine.length, i + 90))}\n     web …${web.substring(maxOf(0, i - 40), minOf(web.length, i + 90))}")
                }
            }
        }
        I18n.lang = "bn"; Money.digits = "bn"
        println("ASSISTANT PARITY: ${total - misses.size}/$total")
        misses.take(12).forEach { println("  DIFF $it") }
        assertTrue("${misses.size} of $total differ from the web", misses.isEmpty())
    }
}
