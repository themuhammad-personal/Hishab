package app.hishab.core

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

private const val TODAY = "2026-12-17"

class MunshiTest {
    private val l = Defaults.emptyLedger(1)
    @Before fun reset() { I18n.lang = "bn"; Money.digits = "bn" }
    private fun parse(s: String, ledger: Ledger = l) = Munshi.parse(s, ledger, TODAY)
    private fun cat(d: Sketch) = l.categories.find { it.id == d.categoryId }?.name

    /** Type and amount of every sentence in the set. Prints the accuracy; a regression below the floor fails. */
    @Test fun sentenceSet() {
        val rows = javaClass.getResourceAsStream("/munshi-sentences.tsv")!!.readBytes().toString(Charsets.UTF_8).lines().filter { it.isNotBlank() }
        val wrong = ArrayList<String>()
        for (row in rows) {
            val (s, type, taka) = row.split('|')
            val d = parse(s)
            if (d.type != type || (taka.isNotEmpty() && d.amount != taka.toLong() * 100)) wrong.add("$s → ${d.type} ${d.amount?.div(100)} (want $type $taka)")
        }
        val right = rows.size - wrong.size
        println("MUNSHI ACCURACY: $right/${rows.size} = ${"%.1f".format(right * 100.0 / rows.size)}%")
        wrong.forEach { println("  MISS $it") }
        assertTrue(rows.size >= 200)
        assertTrue("accuracy fell to $right/${rows.size}", right * 100 >= rows.size * 95)
    }

    /** Sentences written after the parser and first run without tuning; reported, not used as a gate. */
    @Test fun holdout() {
        val rows = javaClass.getResourceAsStream("/munshi-holdout.tsv")!!.readBytes().toString(Charsets.UTF_8).lines().filter { it.isNotBlank() }
        val wrong = rows.mapNotNull { row ->
            val (s, type, taka) = row.split('|')
            val d = parse(s)
            if (d.type != type || (taka.isNotEmpty() && d.amount != taka.toLong() * 100)) "$s → ${d.type} ${d.amount?.div(100)} (want $type $taka)" else null
        }
        println("MUNSHI HOLDOUT: ${rows.size - wrong.size}/${rows.size}")
        wrong.forEach { println("  HMISS $it") }
    }

    @Test fun wordsThatMustNotHijack() {
        assertEquals("dues", parse("বাকির তালিকা দেখাও").target)
        assertEquals("transactions", parse("লেনদেনের তালিকা দেখাও").target)
        assertEquals("todo", parse("লাইট কিনতে হবে").type)
    }
    @Test fun halfNumbers() {
        assertEquals(25_000L, parse("আড়াইশ টাকার মাছ").amount)
        assertEquals(250_000L, parse("আড়াই হাজার টাকা খরচ").amount)
    }
    @Test fun negationWritesNothing() = assertEquals("negated", parse("আজ বাজারে ৫০০ টাকা খরচ করিনি").type)
    @Test fun receivingAndGivingDiffer() {
        assertEquals("income", parse("রহিম আমাকে ৫০০ টাকা দিল").type)
        assertEquals("expense", parse("রহিমকে ৫০০ টাকা দিলাম").type)
    }
    @Test fun loansNeverAskForACategory() {
        for (s in listOf("রহিমকে ১০০০ টাকা ধার দিলাম", "ধার করলাম ৫০০০ টাকা")) assertNotNull(parse(s).categoryId)
    }
    @Test fun foreignMoneyIsNeverWrittenAsTaka() {
        for (s in listOf("১০০ ডলার পেলাম", "spent 30 usd", "৫০০ রুপি খরচ হলো")) { val d = parse(s); assertEquals("foreign", d.type); assertNull(d.amount) }
    }
    @Test fun categoriesAndDates() {
        assertEquals("মাছ ও মাংস", cat(parse("মাছ কিনলাম ৪২০ টাকা")))
        assertEquals("যাতায়াত ও ভাড়া", cat(parse("rickshaw vara 60 taka")))
        assertEquals("বেতন", cat(parse("বেতন পেলাম ৩০০০০ টাকা")))
        assertEquals("2026-12-16", parse("গতকাল ওষুধ ৩৫০ টাকা").date)
        assertEquals(l.wallets[1].id, parse("বিকাশ থেকে ৩০০ টাকা বিল দিলাম").walletId)
    }

    /* The features the web's v3-enhancements test expects. */
    @Test fun editsShoppingItem() {
        val c = l.categories.first { it.kind == "expense" }
        val led = l.copy(todos = listOf(Todo("todo-chal", "চাল", 1000, "কেজি", 10000, c.id, createdAt = 1, updatedAt = 1)))
        val a = parse("তালিকায় চালের দাম ৩৫০ টাকা করো", led)
        assertEquals(listOf("todo-edit", "todo-chal", 35000L), listOf(a.type, a.target, a.amount))
        val b = parse("shopping list e চাল 2 kg জরুরি koro", led)
        assertEquals(listOf("todo-edit", 2000L, "কেজি", "high"), listOf(b.type, b.qtyMilli, b.unit, b.priority))
    }
    @Test fun banglishCommands() {
        assertEquals("reports", parse("report dekhao").target)
        assertEquals("dues", parse("baki khata kholo").target)
        assertEquals("theme=dark", parse("dark mode chalu koro").target)
        assertEquals("digits=en", parse("english digit koro").target)
        assertEquals("backup", parse("backup download koro").type)
        assertTrue(parse("ajke koto khoroch holo").text.contains("আজ খরচ"))
        assertTrue(Regex("উদ্বৃত্ত|ঘাটতি").containsMatchIn(parse("e mashe koto bachlo").text))
        assertTrue(parse("tomar shima ki").text.let { "মুনশি" in it && "ইন্টারনেট" in it })
        assertEquals("insight", parse("বাজার খাতের বিস্তারিত দেখাও").type)
    }
    @Test fun revisesTheOpenVoucher() {
        val base = "আজ বাজারে ৫০০ টাকা খরচ"
        assertEquals(55_000L, parse(Munshi.revise("না, ৫৫০ হবে", base, l)!!).amount)
        assertEquals(l.wallets[1].id, parse(Munshi.revise("বিকাশ থেকে", base, l)!!).walletId)
        assertEquals("2026-12-16", parse(Munshi.revise("গতকাল ছিল", base, l)!!).date)
    }
    @Test fun followsUpForLastMonth() {
        val again = Munshi.followUp("ar goto mashe?", "এই মাসে কত খরচ হলো")
        assertTrue("গত মাসে" in again)
        assertEquals("answer", parse(again).type)
    }
    @Test fun builtInNamesInEnglish() {
        assertEquals("Groceries & Bazar", I18n.displayCatName("বাজার সদাই", "en"))
        assertEquals("Cash in Hand", I18n.displayWalletName("নগদ টাকা", "en"))
        assertEquals("আমার সঞ্চয়", I18n.displayWalletName("আমার সঞ্চয়", "en"))
    }
}
