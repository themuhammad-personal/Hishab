package app.hishab.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
import java.time.Instant
import java.time.LocalDate

val ledgerJson = Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = true; prettyPrint = false }
@Serializable data class BackupFile(val app: String = "hishab", val schema: Int = 1, val exportedAt: String = Instant.now().toString(), val ledger: Ledger)
data class BackupResult(val ledger: Ledger? = null, val errors: List<String> = emptyList())
data class Overpaid(val txId: String, val title: String, val excess: Long)
fun validDate(s: String): Boolean = s.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) && runCatching { LocalDate.parse(s).toString() == s }.getOrDefault(false)
fun makeBackup(l: Ledger): String = ledgerJson.encodeToString(BackupFile(ledger = l))

object Backups {
    val arrays = listOf("wallets", "categories", "transactions", "payments", "transfers", "todos", "budgets", "categoryBudgets")
    fun parse(text: String): BackupResult {
        if (text.length > 20_000_000) return BackupResult(errors = listOf("ফাইল অতিরিক্ত বড়"))
        return try {
            val root = ledgerJson.parseToJsonElement(text.removePrefix("\uFEFF")) as? JsonObject
                ?: return BackupResult(errors = listOf("এটি হিসাব অ্যাপের ব্যাকআপ ফাইল নয়"))
            if (root["app"]?.jsonPrimitive?.contentOrNull != "hishab") return BackupResult(errors = listOf("এটি হিসাব অ্যাপের ব্যাকআপ ফাইল নয়"))
            if (root["schema"]?.jsonPrimitive?.intOrNull != 1) return BackupResult(errors = listOf("ব্যাকআপের সংস্করণ সমর্থিত নয়"))
            parseLedger(root["ledger"] ?: JsonNull)
        } catch (_: Exception) { BackupResult(errors = listOf("এটি বৈধ JSON ফাইল নয় বা তথ্যের গঠন সঠিক নয়")) }
    }
    fun parseRaw(raw: String): BackupResult = try { parseLedger(ledgerJson.parseToJsonElement(raw.removePrefix("\uFEFF"))) }
        catch (_: Exception) { BackupResult(errors = listOf("খাতার JSON সঠিক নয়")) }
    private fun parseLedger(element: JsonElement): BackupResult {
        val raw = element as? JsonObject ?: return BackupResult(errors = listOf("ফাইলের গঠন সঠিক নয়"))
        val errors = mutableListOf<String>()
        fun fail(s: String) { if (errors.size < 8) errors += s }
        for (key in arrays) if (raw[key] !is JsonArray) fail("\"$key\" তালিকা পাওয়া যায়নি")
        if (errors.isNotEmpty()) return BackupResult(errors = errors)
        for (key in arrays.take(6)) {
            val records = raw.getValue(key).jsonArray
            if (records.any { it !is JsonObject }) { fail("$key তথ্যের গঠন সঠিক নয়"); continue }
            val ids = records.map { (it as JsonObject)["id"] as? JsonPrimitive }
            if (ids.any { it == null || !it.isString || it.content.isEmpty() }) fail("$key id নেই")
            if (ids.map { it?.content }.distinct().size != ids.size) fail("$key-এ ডুপ্লিকেট id আছে")
            val moneyKeys = when (key) { "wallets" -> listOf("openingPoisha"); "transactions", "payments", "transfers" -> listOf("amount"); else -> emptyList() }
            for (r in records.map { it.jsonObject }) for (field in moneyKeys) {
                val number = r[field] as? JsonPrimitive
                val v = number?.takeUnless { it.isString }?.longOrNull
                if (v == null || v !in -Money.JS_MAX_SAFE..Money.JS_MAX_SAFE) fail("$key: $field পূর্ণসংখ্যা পয়সা হতে হবে")
            }
        }
        if (errors.isNotEmpty()) return BackupResult(errors = errors)
        val l = try { ledgerJson.decodeFromJsonElement<Ledger>(raw) }
            catch (_: Exception) { return BackupResult(errors = listOf("খাতার তথ্য অসম্পূর্ণ বা টাকার পরিমাণ পূর্ণসংখ্যা নয়")) }
        return BackupResult(l.takeIf { validate(it).isEmpty() }, validate(l))
    }
    fun validate(l: Ledger): List<String> {
        val errors = mutableListOf<String>()
        fun fail(s: String) { if (errors.size < 8) errors += s }
        val wallets = l.wallets.map { it.id }.toSet(); val cats = l.categories.associateBy { it.id }; val txs = l.transactions.associateBy { it.id }
        if (l.schema != 1) fail("ব্যাকআপের সংস্করণ সমর্থিত নয়")
        for (w in l.wallets) if (w.id.isBlank() || w.name.isBlank() || w.openingPoisha !in -Money.JS_MAX_SAFE..Money.JS_MAX_SAFE) fail("ওয়ালেটের তথ্য অসম্পূর্ণ")
        for (c in l.categories) if (c.id.isBlank() || c.name.isBlank() || c.kind !in listOf("income", "expense")) fail("ক্যাটাগরির তথ্য অসম্পূর্ণ")
        listOf(l.wallets.map { it.id }, l.categories.map { it.id }, l.transactions.map { it.id }, l.payments.map { it.id }, l.transfers.map { it.id }, l.todos.map { it.id }).forEach {
            if (it.distinct().size != it.size) fail("ডুপ্লিকেট id আছে")
        }
        for (t in l.transactions) {
            if (t.id.isBlank() || t.amount !in 1..Money.JS_MAX_SAFE || !validDate(t.date) || cats[t.categoryId]?.kind != t.kind) fail("লেনদেন \"${t.title}\": পরিমাণ, তারিখ বা ক্যাটাগরি সঠিক নয়")
            if (t.dueDate != null && !validDate(t.dueDate)) fail("শেষ তারিখ সঠিক নয়")
            if (t.qtyMilli != null && t.qtyMilli !in 1..Money.JS_MAX_SAFE) fail("মাপ সঠিক নয়")
            if (t.unitPrice != null && t.unitPrice !in 0..Money.JS_MAX_SAFE) fail("একক দাম সঠিক নয়")
        }
        for (p in l.payments) if (p.id.isBlank() || p.amount !in 1..Money.JS_MAX_SAFE || !validDate(p.date) || p.txId !in txs || p.walletId !in wallets) fail("পরিশোধের তথ্য সঠিক নয়")
        for (t in l.transfers) if (t.id.isBlank() || t.amount !in 1..Money.JS_MAX_SAFE || !validDate(t.date) || t.fromWalletId !in wallets || t.toWalletId !in wallets || t.fromWalletId == t.toWalletId) fail("স্থানান্তরের তথ্য সঠিক নয়")
        for (t in l.todos) if (t.id.isBlank() || t.categoryId !in cats || (t.estimate != null && t.estimate !in 0..Money.JS_MAX_SAFE)) fail("কেনার তালিকার তথ্য সঠিক নয়")
        for (b in l.budgets) if (!b.monthKey.matches(Regex("\\d{4}-\\d{2}")) || b.limit !in 0..Money.JS_MAX_SAFE) fail("বাজেটের তথ্য সঠিক নয়")
        for (b in l.categoryBudgets) if (!b.monthKey.matches(Regex("\\d{4}-\\d{2}")) || b.limit !in 0..Money.JS_MAX_SAFE || b.categoryId !in cats) fail("ক্যাটাগরি বাজেটের তথ্য সঠিক নয়")
        return errors
    }
    private fun <T> merge(a: List<T>, b: List<T>, id: (T) -> String, time: (T) -> Long, deleted: (T) -> Long? = { null }): List<T> {
        val map = a.associateByTo(linkedMapOf(), id)
        for (next in b) {
            val cur = map[id(next)]
            if (cur == null || time(next) > time(cur) || (time(next) == time(cur) && deleted(next) != null && deleted(cur) == null)) map[id(next)] = next
        }
        return map.values.toList()
    }
    fun merge(base: Ledger, incoming: Ledger): Ledger = Ledger(
        wallets = merge(base.wallets, incoming.wallets, { it.id }, { it.updatedAt }),
        categories = merge(base.categories, incoming.categories, { it.id }, { it.updatedAt }),
        transactions = merge(base.transactions, incoming.transactions, { it.id }, { it.updatedAt }, { it.deletedAt }),
        payments = merge(base.payments, incoming.payments, { it.id }, { it.updatedAt ?: it.createdAt }, { it.deletedAt }),
        transfers = merge(base.transfers, incoming.transfers, { it.id }, { it.updatedAt ?: it.createdAt }, { it.deletedAt }),
        todos = merge(base.todos, incoming.todos, { it.id }, { it.updatedAt }, { it.deletedAt }),
        budgets = merge(base.budgets, incoming.budgets, { it.monthKey }, { it.updatedAt }),
        categoryBudgets = merge(base.categoryBudgets, incoming.categoryBudgets, { it.monthKey + "|" + it.categoryId }, { it.updatedAt }),
        updatedAt = maxOf(base.updatedAt, incoming.updatedAt, now()),
    )
}
fun findOverpaid(l: Ledger): List<Overpaid> {
    val d = derive(l)
    return d.active.mapNotNull { t -> ((d.paidByTx[t.id] ?: 0) - t.amount).takeIf { it > 0 }?.let { Overpaid(t.id, t.title, it) } }
}
fun backupAgeDays(at: Long, time: Long = now()): Long? = if (at > 0) maxOf(0, (time - at) / 86_400_000) else null
fun backupDue(l: Ledger, at: Long, time: Long = now()): Boolean {
    val count = l.transactions.size + l.transfers.size + l.todos.size
    if (count == 0) return false
    val age = backupAgeDays(at, time) ?: return count >= 5
    return age >= 14 && l.updatedAt > at
}