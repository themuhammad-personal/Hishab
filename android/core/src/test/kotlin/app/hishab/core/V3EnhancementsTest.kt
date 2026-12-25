package app.hishab.core

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test

class V3EnhancementsTest {
    private val today = "2026-12-17"
    @Test fun editExistingShoppingItemInBanglaAndBanglish() {
        val l = Defaults.emptyLedger(); val todo = Todo(id = "todo-chal", title = "চাল", qtyMilli = 1000, unit = "কেজি", estimate = 10000, categoryId = l.categories.first { it.kind == "expense" }.id)
        val b = l.copy(todos = listOf(todo))
        val a = Munshi.parse("তালিকায় চালের দাম ৩৫০ টাকা করো", b, today).draft!!
        assertEquals("todo-edit", a.type); assertEquals("todo-chal", a.todoId); assertEquals(35000L, a.patch["estimate"]!!.jsonPrimitive.long)
        val c = Munshi.parse("shopping list e চাল 2 kg জরুরি koro", b, today).draft!!
        assertEquals("todo-edit", c.type); assertEquals(2000L, c.patch["qtyMilli"]!!.jsonPrimitive.long); assertEquals("কেজি", c.patch["unit"]!!.jsonPrimitive.content); assertEquals("high", c.patch["priority"]!!.jsonPrimitive.content)
    }
    @Test fun categoryInsightOpensInsightNotEditor() {
        val reply = Munshi.parse("বাজার খাতের বিস্তারিত দেখাও", Defaults.emptyLedger(), today)
        assertEquals("action", reply.draft!!.type); assertEquals("insight", reply.draft.action)
    }
    @Test fun banglishAgentCommands() {
        val l = Defaults.emptyLedger()
        assertEquals("/reports", Munshi.parse("report dekhao", l, today).draft?.path)
        assertEquals("/dues", Munshi.parse("baki khata kholo", l, today).draft?.path)
        assertEquals("dark", Munshi.parse("dark mode chalu koro", l, today).draft?.patch?.get("theme")?.jsonPrimitive?.content)
        assertEquals("en", Munshi.parse("english digit koro", l, today).draft?.patch?.get("digits")?.jsonPrimitive?.content)
        assertEquals("export-backup", Munshi.parse("backup download koro", l, today).draft?.action)
        assertTrue(Munshi.parse("ajke koto khoroch holo", l, today).text.contains("আজ খরচ"))
        assertTrue(Munshi.parse("e mashe koto bachlo", l, today).text.contains("উদ্বৃত্ত"))
        assertTrue(Munshi.parse("tomar shima ki", l, today).text.contains("ইন্টারনেট"))
    }
    @Test fun reviseWaitingVoucherInPlace() {
        val l = Defaults.emptyLedger(); val base = "আজ বাজারে ৫০০ টাকা খরচ"
        assertTrue(Munshi.reviseWaitingDraft("না, ৫৫০ হবে", base, l)!!.contains("550 টাকা"))
        assertTrue(Munshi.reviseWaitingDraft("বিকাশ থেকে", base, l)!!.contains("বিকাশ থেকে"))
        assertTrue(Munshi.reviseWaitingDraft("গতকাল ছিল", base, l)!!.contains("গতকাল"))
    }
    @Test fun banglishFollowupKeepsQueryScope() {
        val l = Defaults.emptyLedger(); val first = Munshi.converse("এই মাসে কত খরচ হলো", l, DialogueState(), today)
        val next = Munshi.converse("ar goto mashe?", l, first.state, today)
        assertTrue(next.said.contains("গত মাসে")); assertTrue(next.reply.answer)
    }
    @Test fun displayNamesNeverMutateCustomNames() {
        assertEquals("Groceries & Bazar", displayCatName("বাজার সদাই", "en")); assertEquals("বাজার সদাই", displayCatName("বাজার সদাই", "bn"))
        assertEquals("Cash in Hand", displayWalletName("নগদ টাকা", "en")); assertEquals("আমার সঞ্চয়", displayWalletName("আমার সঞ্চয়", "en"))
    }
    @Test fun araishoNegationCurrencyAndGivingReceivingSafety() {
        val l = Defaults.emptyLedger()
        assertEquals(25000L, Munshi.extractAmount("বাজারে আড়াইশ টাকা খরচ").poisha)
        assertNull(Munshi.parse("বাজারে ৫০০ টাকা খরচ করিনি", l, today).draft)
        assertNull(Munshi.parse("বাজারে ১০ USD খরচ", l, today).draft)
        val gave = Munshi.parse("রহিমকে ৫০০ টাকা ধার দিলাম", l, today).draft!!
        assertEquals("income", gave.kind); assertEquals(0L, gave.paidAmount)
        val took = Munshi.parse("রহিম থেকে ৫০০ টাকা ধার নিলাম", l, today).draft!!
        assertEquals("expense", took.kind); assertEquals(0L, took.paidAmount)
        assertEquals("income", Munshi.parse("বেতন পেলাম ৩৫০০০ টাকা", l, today).draft?.kind)
    }
}