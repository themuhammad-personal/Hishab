package app.hishab.core

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import java.io.File

@RunWith(Parameterized::class)
class MunshiCorpusTest(private val id: String, private val record: JsonObject) {
    companion object {
        private val model = SmallIntentModel(MunshiCorpusTest::class.java.getResourceAsStream("/model/intent-model.json")!!.bufferedReader().readText())
        private val results = mutableListOf<JsonObject>()
        @JvmStatic @Parameterized.Parameters(name = "{0}") fun data(): Collection<Array<Any>> {
            val root = ledgerJson.parseToJsonElement(MunshiCorpusTest::class.java.getResourceAsStream("/munshi-corpus.json")!!.bufferedReader().readText()).jsonObject
            return root.getValue("cases").jsonArray.map { arrayOf(it.jsonObject.getValue("id").jsonPrimitive.content, it.jsonObject) }
        }
    }
    @Test fun exactIntentMoneyDirectionAndSafety() {
        val text = record.getValue("text").jsonPrimitive.content; val expected = record.getValue("expected").jsonObject
        val reply = Munshi.parse(text, Defaults.emptyLedger(), "2026-12-17", model); val v = reply.draft
        val errors = mutableListOf<String>()
        val type = expected["type"]?.takeUnless { it == JsonNull }?.jsonPrimitive?.content
        if (type != v?.type) errors += "type expected=$type actual=${v?.type}"
        expected["amount"]?.jsonPrimitive?.longOrNull?.let { if (it != v?.amount) errors += "amount expected=$it actual=${v?.amount}" }
        expected["kind"]?.jsonPrimitive?.content?.let { if (it != v?.kind) errors += "kind expected=$it actual=${v?.kind}" }
        expected["paidAmount"]?.jsonPrimitive?.longOrNull?.let { if (it != v?.paidAmount) errors += "paidAmount expected=$it actual=${v?.paidAmount}" }
        synchronized(results) {
            results += buildJsonObject { put("id", id); put("text", text); put("language", record.getValue("language")); put("category", record.getValue("category")); put("passed", errors.isEmpty()); put("expected", expected); put("actualType", v?.type?.let(::JsonPrimitive) ?: JsonNull); put("reply", reply.text); put("errors", JsonArray(errors.map(::JsonPrimitive))) }
            File("build/reports").mkdirs(); File("build/reports/munshi-corpus-results.json").writeText(Json { prettyPrint = true }.encodeToString(JsonArray.serializer(), JsonArray(results)))
        }
        assertTrue("$id: $text\n${errors.joinToString()}\n${reply.text}", errors.isEmpty())
    }
}