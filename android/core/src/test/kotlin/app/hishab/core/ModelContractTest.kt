package app.hishab.core

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test

class ModelContractTest {
    private fun resource(s: String) = javaClass.getResourceAsStream("/$s")!!.bufferedReader().use { it.readText() }
    @Test fun tokenizerMatchesUnchangedWebTokenIdsAndNormalization() {
        val tokenizer = BigTokenizer(ledgerJson.decodeFromString<List<String>>(resource("model/vocab.json")), resource("model/normalizer.json"))
        ledgerJson.parseToJsonElement(resource("web-tokenizer.json")).jsonArray.forEach { e ->
            val o = e.jsonObject; val text = o.getValue("text").jsonPrimitive.content
            assertEquals(text, o.getValue("normalized").jsonPrimitive.content, tokenizer.normalize(text))
            assertArrayEquals(text, o.getValue("ids").jsonArray.map { it.jsonPrimitive.long }.toLongArray(), tokenizer.encode(text))
        }
    }
    @Test fun packagedSmallModelRunsAndProbabilitiesSumToOne() {
        val model = SmallIntentModel(resource("model/intent-model.json")); val guess = model.classify("আজ বাজারে ৫০০ টাকা খরচ")
        assertEquals("add_expense", guess.intent); assertEquals(1.0, guess.probs.sum(), 0.000000001)
    }
    @Test fun webBackupAndCsvImportGiveSameAccounting() {
        val parsed = Backups.parse(resource("web-backup.json")); assertEquals(emptyList<String>(), parsed.errors)
        val l = parsed.ledger!!; val d = derive(l); val expected = ledgerJson.parseToJsonElement(resource("web-accounting.json")).jsonObject
        val month = expected.getValue("month").jsonObject; val s = monthSummary(d, "2025-03")
        assertEquals(month.getValue("expenseTotal").jsonPrimitive.long, s.expenseTotal)
        assertEquals(month.getValue("expenseUnpaid").jsonPrimitive.long, s.expenseUnpaid)
        assertEquals(month.getValue("incomeReceived").jsonPrimitive.long, s.incomeReceived)
        expected.getValue("balances").jsonObject.forEach { (id, amount) -> assertEquals(amount.jsonPrimitive.long, d.balances[id]) }
        assertEquals(resource("web-transactions.csv"), Csv.export(l))
        val csv = Csv.parse(resource("web-transactions.csv")); assertTrue(csv.errors.isEmpty()); val imported = Csv.merge(Defaults.emptyLedger(), csv.rows).ledger
        assertEquals(s.expenseTotal, monthSummary(derive(imported), "2025-03").expenseTotal)
        assertEquals(s.expenseUnpaid, monthSummary(derive(imported), "2025-03").expenseUnpaid)
        assertEquals(l, Backups.parse(makeBackup(l)).ledger)
        java.io.File("build").mkdirs(); java.io.File("build/native-backup.json").writeText(makeBackup(l)); java.io.File("build/native-transactions.csv").writeText(Csv.export(l))
    }
}