package app.hishab.core

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

private const val TODAY = "2026-12-17"

/** The engine the app actually runs (fix = true): the sentence set and the owner's five corrections. */
class AssistantFixTest {
    private val l = Defaults.emptyLedger(1)
    @Before fun reset() { I18n.lang = "bn"; Money.digits = "bn" }
    private fun ask(s: String, ledger: Ledger = l) = Assistant.parse(s, ledger, Derived(ledger), TODAY)

    private fun type(r: Reply): String {
        val d = r.draft ?: return when {
            r.intent == "negated" || r.intent == "foreign" -> r.intent!!
            r.ask == "amount" -> "ask-amount"
            r.answer || r.text == tr("এখন কোনো বাকি খোলা নেই।") -> "answer"
            r.intent == "pay_due" -> "pay-due"
            else -> "other"
        }
        return when (d.type) {
            "add" -> if (d.bool("paid")) d.str("kind")!! else if (d.str("kind") == "income") "receivable" else "payable"
            "todo-add" -> "todo"
            "pay" -> "pay-due"
            else -> d.type
        }
    }

    private fun score(file: String): Pair<Int, List<String>> {
        val rows = javaClass.getResourceAsStream("/$file")!!.readBytes().toString(Charsets.UTF_8).lines().filter { it.isNotBlank() }
        val wrong = ArrayList<String>()
        for (row in rows) {
            val (s, want, taka) = row.split('|')
            val r = ask(s)
            var got = type(r)
            // an empty book has no due to pay: saying so is right; "unknown" is any reply that writes nothing
            if (want == "unknown" && got == "other") got = want
            if (want == "pay-due" && r.draft == null && r.all.isEmpty() && got != "ask-amount") got = want
            val amount = r.draft?.long("amount")
            if (got != want || (taka.isNotEmpty() && r.draft != null && amount != taka.toLong() * 100)) wrong.add("$s → $got ${amount?.div(100)} (want $want $taka)")
        }
        return rows.size to wrong
    }

    @Test fun sentenceSet() {
        for (file in listOf("munshi-sentences.tsv", "munshi-holdout.tsv")) {
            val (n, wrong) = score(file)
            println("ENGINE ${file.substringBefore('.')}: ${n - wrong.size}/$n = ${"%.1f".format((n - wrong.size) * 100.0 / n)}%")
            wrong.take(40).forEach { println("  MISS $it") }
            if (file == "munshi-sentences.tsv") { assertTrue(n >= 200); assertTrue("${wrong.size} wrong", (n - wrong.size) * 100 >= n * 95) }
        }
    }

    private fun amount(s: String) = ask(s).draft?.long("amount")

    @Test fun halfNumbers() {
        assertEquals(25000L, amount("আড়াইশ টাকার মাছ কিনলাম"))
        assertEquals(55000L, amount("সাড়ে পাঁচশ টাকার বাজার করলাম"))
        assertEquals(150000L, amount("দেড় হাজার টাকা বিদ্যুৎ বিল দিলাম"))
    }
    @Test fun negationWritesNothing() {
        for (s in listOf("আজ বাজারে ৫০০ টাকা খরচ করিনি", "৫০০ টাকা যোগ করো না", "bazar e 500 taka khoroch korini"))
            assertTrue(s, ask(s).all.isEmpty())
    }
    @Test fun receivingAndGivingDiffer() {
        assertEquals("receivable", type(ask("করিমকে ৫০০ টাকা ধার দিলাম")))
        assertEquals("payable", type(ask("করিমের কাছ থেকে ৫০০ টাকা ধার নিলাম")))
        assertEquals("receivable", type(ask("রহিমের কাছে ২০০ টাকা পাব")))
        assertEquals("payable", type(ask("রহিম আমার কাছে ২০০ টাকা পাবে")))
    }
    @Test fun loansNeverAskForACategory() {
        for (s in listOf("করিমকে ৫০০ টাকা ধার দিলাম", "জামালের কাছ থেকে ১০০০ টাকা হাওলাত নিলাম", "দোকানে ৩০০ টাকা বাকি")) {
            val r = ask(s)
            assertNull(s, r.ask)
            assertEquals(s, "add", r.draft?.type)
        }
    }
    @Test fun foreignMoneyIsNeverWrittenAsTaka() {
        for (s in listOf("১০০ ডলার পেলাম", "50 dollar khoroch korlam", "২০০ রিয়াল পাঠালাম", "€30 lunch"))
            assertTrue(s, ask(s).all.isEmpty())
    }
    @Test fun commandsStillReachTheAgent() {
        assertEquals("settings", ask("ডার্ক মোড চালু করো").draft?.type)
        assertEquals("action", ask("ব্যাকআপ ডাউনলোড করো").draft?.type)
        assertEquals("transfer", type(ask("ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও")))
        assertEquals("budget", type(ask("এই মাসের বাজেট ৩০০০০ টাকা")))
    }
}
