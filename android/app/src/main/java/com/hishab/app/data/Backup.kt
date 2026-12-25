package com.hishab.app.data

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.time.Instant
import kotlin.math.max

/**
 * Web-compatible Schema v1 JSON Backup export, strict validation, import,
 * tombstone LWW merge & backup-age reminders (`src/lib/backup.ts`).
 */
data class ParseBackupResult(val ledger: Ledger? = null, val errors: List<String> = emptyList())

data class LedgerCounts(
    val transactions: Int,
    val wallets: Int,
    val categories: Int,
    val payments: Int,
    val todos: Int,
)

data class OverpaidTx(val txId: String, val title: String, val excess: Long)

object Backup {
    private val MONTH_KEY_RX = Regex("""^\d{4}-\d{2}$""")
    private val INT_RX = Regex("""^-?\d+$""")

    fun makeBackup(ledger: Ledger): BackupFile = BackupFile(
        app = "hishab",
        schema = 1,
        exportedAt = Instant.now().toString(),
        ledger = ledger.copy(schema = 1),
    )

    fun exportBackupJson(ledger: Ledger, pretty: Boolean = true): String =
        (if (pretty) HishabJson.pretty else HishabJson.strict)
            .encodeToString(BackupFile.serializer(), makeBackup(ledger))

    private fun JsonObject.str(key: String): String? {
        val el = this[key] as? JsonPrimitive ?: return null
        return if (el.isString) el.content else null
    }

    private fun JsonObject.nonEmptyStr(key: String): String? = str(key)?.takeIf { it.isNotEmpty() }

    /** Strict integer check (rejects floats like 1.5, strings, booleans, and unsafe ints). */
    private fun JsonObject.safeInt(key: String): Long? {
        val el = this[key] as? JsonPrimitive ?: return null
        if (el.isString) return null
        if (!INT_RX.matches(el.content)) return null
        val v = el.content.toLongOrNull() ?: return null
        return if (v in -Money.MAX_SAFE_INTEGER..Money.MAX_SAFE_INTEGER) v else null
    }

    /** Strict structural + referential validation on raw JSON tree (rejects floats/nulls/bad refs). */
    fun validateLedgerElement(el: JsonElement?): List<String> {
        val errors = mutableListOf<String>()
        fun fail(m: String) {
            if (errors.size < 8) errors.add(m)
        }
        val obj = el as? JsonObject ?: return listOf(I18n.tr("ফাইলের গঠন সঠিক নয়"))
        val requiredArrays = listOf(
            "wallets", "categories", "transactions", "payments",
            "transfers", "todos", "budgets", "categoryBudgets",
        )
        for (k in requiredArrays) {
            if (obj[k] !is JsonArray) fail(I18n.tr("\"{0}\" তালিকা পাওয়া যায়নি", k))
        }
        if (errors.isNotEmpty()) return errors

        val wallets = obj["wallets"] as JsonArray
        val categories = obj["categories"] as JsonArray
        val transactions = obj["transactions"] as JsonArray
        val payments = obj["payments"] as JsonArray
        val transfers = obj["transfers"] as JsonArray
        val todos = obj["todos"] as JsonArray
        val budgets = obj["budgets"] as JsonArray
        val catBudgets = obj["categoryBudgets"] as JsonArray

        fun unique(name: String, ids: List<String?>) {
            if (ids.toSet().size != ids.size) fail(I18n.tr("{0}-এ ডুপ্লিকেট id আছে", name))
        }

        val walletIds = HashSet<String>()
        val catIds = HashMap<String, String>()

        val wIdList = mutableListOf<String?>()
        for (wEl in wallets) {
            val w = wEl as? JsonObject
            val id = w?.nonEmptyStr("id")
            wIdList.add(id)
            if (w == null || id == null || w.nonEmptyStr("name") == null || w.safeInt("openingPoisha") == null) {
                fail(I18n.tr("ওয়ালেটের তথ্য অসম্পূর্ণ"))
            } else {
                walletIds.add(id)
            }
        }

        val cIdList = mutableListOf<String?>()
        for (cEl in categories) {
            val c = cEl as? JsonObject
            val id = c?.nonEmptyStr("id")
            val kind = c?.str("kind")
            cIdList.add(id)
            if (c == null || id == null || c.nonEmptyStr("name") == null || (kind != "income" && kind != "expense")) {
                fail(I18n.tr("ক্যাটাগরির তথ্য অসম্পূর্ণ"))
            } else {
                catIds[id] = kind
            }
        }

        unique(I18n.tr("ওয়ালেট"), wIdList)
        unique(I18n.tr("ক্যাটাগরি"), cIdList)

        val txIdList = mutableListOf<String?>()
        val txAmount = HashMap<String, Long>()
        for (tEl in transactions) {
            val t = tEl as? JsonObject
            val id = t?.nonEmptyStr("id")
            txIdList.add(id)
            val title = t?.str("title")
            val amount = t?.safeInt("amount")
            val date = t?.str("date")
            val catId = t?.str("categoryId")
            val kind = t?.str("kind")
            val dueDateEl = t?.get("dueDate")
            val dueDate = if (dueDateEl == null || dueDateEl is JsonNull) null else t.str("dueDate")

            when {
                t == null || id == null || title == null -> fail(I18n.tr("লেনদেনের শিরোনাম নেই"))
                amount == null || amount <= 0L -> fail(I18n.tr("লেনদেন \"{0}\": পরিমাণ সঠিক নয়", title))
                !Dates.isValidDate(date) -> fail(I18n.tr("লেনদেন \"{0}\": তারিখ সঠিক নয়", title))
                catId == null || !catIds.containsKey(catId) -> fail(I18n.tr("লেনদেন \"{0}\": ক্যাটাগরি পাওয়া যায়নি", title))
                kind != catIds[catId] -> fail(I18n.tr("লেনদেন \"{0}\": ক্যাটাগরির ধরন মেলেনি", title))
                !dueDate.isNullOrEmpty() && !Dates.isValidDate(dueDate) -> fail(I18n.tr("লেনদেন \"{0}\": শেষ তারিখ সঠিক নয়", title))
                else -> txAmount[id] = amount
            }
        }
        unique(I18n.tr("লেনদেন"), txIdList)

        for (pEl in payments) {
            val p = pEl as? JsonObject
            val id = p?.nonEmptyStr("id")
            val amount = p?.safeInt("amount")
            val date = p?.str("date")
            val txId = p?.str("txId")
            val walletId = p?.str("walletId")
            when {
                p == null || id == null || amount == null || amount <= 0L -> fail(I18n.tr("পরিশোধের পরিমাণ সঠিক নয়"))
                !Dates.isValidDate(date) -> fail(I18n.tr("পরিশোধের তারিখ সঠিক নয়"))
                txId == null || !txAmount.containsKey(txId) -> fail(I18n.tr("পরিশোধ এমন লেনদেনের সাথে যুক্ত যা নেই"))
                walletId == null || !walletIds.contains(walletId) -> fail(I18n.tr("পরিশোধ এমন ওয়ালেটের সাথে যুক্ত যা নেই"))
            }
        }

        for (tEl in transfers) {
            val t = tEl as? JsonObject
            val id = t?.nonEmptyStr("id")
            val amount = t?.safeInt("amount")
            val date = t?.str("date")
            val fromW = t?.str("fromWalletId")
            val toW = t?.str("toWalletId")
            when {
                t == null || id == null || amount == null || amount <= 0L || !Dates.isValidDate(date) ->
                    fail(I18n.tr("স্থানান্তরের তথ্য সঠিক নয়"))
                fromW == null || toW == null || !walletIds.contains(fromW) || !walletIds.contains(toW) || fromW == toW ->
                    fail(I18n.tr("স্থানান্তরের ওয়ালেট সঠিক নয়"))
            }
        }

        for (tEl in todos) {
            val t = tEl as? JsonObject
            val id = t?.nonEmptyStr("id")
            val title = t?.str("title")
            val catId = t?.str("categoryId")
            if (t == null || id == null || title == null || catId == null || !catIds.containsKey(catId)) {
                fail(I18n.tr("কেনার তালিকার তথ্য সঠিক নয়"))
            }
        }

        for (bEl in budgets) {
            val b = bEl as? JsonObject
            val mk = b?.str("monthKey") ?: ""
            val limit = b?.safeInt("limit")
            if (b == null || !MONTH_KEY_RX.matches(mk) || limit == null || limit < 0L) {
                fail(I18n.tr("বাজেটের তথ্য সঠিক নয়"))
            }
        }

        for (bEl in catBudgets) {
            val b = bEl as? JsonObject
            val mk = b?.str("monthKey") ?: ""
            val limit = b?.safeInt("limit")
            val catId = b?.str("categoryId")
            if (b == null || !MONTH_KEY_RX.matches(mk) || limit == null || limit < 0L || catId == null || !catIds.containsKey(catId)) {
                fail(I18n.tr("ক্যাটাগরি বাজেটের তথ্য সঠিক নয়"))
            }
        }

        return errors
    }

    fun validateLedger(ledger: Ledger): List<String> {
        val el = HishabJson.strict.encodeToJsonElement(Ledger.serializer(), ledger)
        return validateLedgerElement(el)
    }

    fun parseBackup(text: String): ParseBackupResult {
        if (text.length > 20_000_000) return ParseBackupResult(errors = listOf(I18n.tr("ফাইল অতিরিক্ত বড়")))
        val cleaned = text.removePrefix("\uFEFF")
        val root = try {
            HishabJson.strict.parseToJsonElement(cleaned)
        } catch (_: Exception) {
            return ParseBackupResult(errors = listOf(I18n.tr("এটি বৈধ JSON ফাইল নয়")))
        }
        val obj = root as? JsonObject ?: return ParseBackupResult(errors = listOf(I18n.tr("এটি হিসাব অ্যাপের ব্যাকআপ ফাইল নয়")))
        if (obj.str("app") != "hishab") return ParseBackupResult(errors = listOf(I18n.tr("এটি হিসাব অ্যাপের ব্যাকআপ ফাইল নয়")))
        if (obj.safeInt("schema") != 1L) return ParseBackupResult(errors = listOf(I18n.tr("ব্যাকআপের সংস্করণ সমর্থিত নয়")))
        val ledgerEl = obj["ledger"]
        val errors = validateLedgerElement(ledgerEl)
        if (errors.isNotEmpty()) return ParseBackupResult(errors = errors)
        return try {
            val ledger = HishabJson.strict.decodeFromJsonElement(Ledger.serializer(), ledgerEl!!)
            ParseBackupResult(ledger = ledger.copy(schema = 1), errors = emptyList())
        } catch (_: Exception) {
            ParseBackupResult(errors = listOf(I18n.tr("ফাইলের গঠন সঠিক নয়")))
        }
    }

    fun parseRawLedger(text: String): Ledger? {
        val cleaned = text.removePrefix("\uFEFF")
        val el = try {
            HishabJson.strict.parseToJsonElement(cleaned)
        } catch (_: Exception) {
            return null
        }
        if (validateLedgerElement(el).isNotEmpty()) return null
        return try {
            HishabJson.strict.decodeFromJsonElement(Ledger.serializer(), el).copy(schema = 1)
        } catch (_: Exception) {
            null
        }
    }

    fun ledgerCounts(l: Ledger): LedgerCounts = LedgerCounts(
        transactions = l.transactions.count { it.deletedAt == null },
        wallets = l.wallets.size,
        categories = l.categories.size,
        payments = l.payments.count { it.deletedAt == null },
        todos = l.todos.count { it.deletedAt == null },
    )

    fun findOverpaid(l: Ledger): List<OverpaidTx> {
        val paid = HashMap<String, Long>()
        for (p in l.payments) {
            if (p.deletedAt == null) paid[p.txId] = (paid[p.txId] ?: 0L) + p.amount
        }
        return l.transactions.mapNotNull { t ->
            val sum = paid[t.id] ?: 0L
            if (t.deletedAt == null && sum > t.amount) OverpaidTx(t.id, t.title, sum - t.amount) else null
        }
    }

    private fun <T> mergeById(
        a: List<T>,
        b: List<T>,
        idOf: (T) -> String,
        stampOf: (T) -> Long,
        deletedOf: (T) -> Long?,
    ): List<T> {
        val map = LinkedHashMap<String, T>()
        for (x in a) map[idOf(x)] = x
        for (x in b) {
            val cur = map[idOf(x)]
            if (cur == null) {
                map[idOf(x)] = x
            } else {
                val sa = stampOf(cur)
                val sb = stampOf(x)
                val picked = when {
                    sb > sa -> x
                    sb == sa && deletedOf(x) != null && deletedOf(cur) == null -> x
                    else -> cur
                }
                map[idOf(x)] = picked
            }
        }
        return map.values.toList()
    }

    /** Last-writer-wins per id with tombstone preservation (`src/lib/backup.ts`). */
    fun mergeLedgers(base: Ledger, incoming: Ledger, now: Long = System.currentTimeMillis()): Ledger {
        val bud = LinkedHashMap<String, Budget>()
        for (x in base.budgets) bud[x.monthKey] = x
        for (x in incoming.budgets) {
            val cur = bud[x.monthKey]
            if (cur == null || x.updatedAt > cur.updatedAt) bud[x.monthKey] = x
        }
        val cb = LinkedHashMap<String, CategoryBudget>()
        for (x in base.categoryBudgets) cb["${x.monthKey}|${x.categoryId}"] = x
        for (x in incoming.categoryBudgets) {
            val k = "${x.monthKey}|${x.categoryId}"
            val cur = cb[k]
            if (cur == null || x.updatedAt > cur.updatedAt) cb[k] = x
        }
        return Ledger(
            schema = 1,
            wallets = mergeById(base.wallets, incoming.wallets, { it.id }, { it.updatedAt }, { null }),
            categories = mergeById(base.categories, incoming.categories, { it.id }, { it.updatedAt }, { null }),
            transactions = mergeById(base.transactions, incoming.transactions, { it.id }, { it.updatedAt }, { it.deletedAt }),
            payments = mergeById(base.payments, incoming.payments, { it.id }, { it.updatedAt ?: it.createdAt }, { it.deletedAt }),
            transfers = mergeById(base.transfers, incoming.transfers, { it.id }, { it.updatedAt ?: it.createdAt }, { it.deletedAt }),
            todos = mergeById(base.todos, incoming.todos, { it.id }, { it.updatedAt }, { it.deletedAt }),
            budgets = bud.values.toList(),
            categoryBudgets = cb.values.toList(),
            updatedAt = max(max(base.updatedAt, incoming.updatedAt), now),
        )
    }

    fun backupAgeDays(lastBackupAt: Long, now: Long = System.currentTimeMillis()): Long? =
        if (lastBackupAt > 0L) max(0L, (now - lastBackupAt) / 86_400_000L) else null

    fun backupDue(l: Ledger, lastBackupAt: Long, now: Long = System.currentTimeMillis()): Boolean {
        val records = l.transactions.size + l.transfers.size + l.todos.size
        if (records == 0) return false
        val age = backupAgeDays(lastBackupAt, now) ?: return records >= 5
        return age >= 14L && l.updatedAt > lastBackupAt
    }
}
