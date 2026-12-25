package app.hishab.core

import java.time.Instant
import java.time.temporal.ChronoUnit

/* ---------------- category icon suggestion (rules generated from the web's iconmap.ts) ---------------- */

object Icons {
    private const val JS_B = "(?:(?<![A-Za-z0-9_])(?=[A-Za-z0-9_])|(?<=[A-Za-z0-9_])(?![A-Za-z0-9_]))"
    private val rules: List<Pair<Regex, String>> by lazy {
        val j = Json.parse(Icons::class.java.getResourceAsStream("/i18n.json")!!.readBytes().toString(Charsets.UTF_8)) as Map<*, *>
        (j["iconRules"] as List<*>).map { val (src, flags, icon) = (it as List<*>).map { x -> x as String }
            val s = src.replace("\\b", JS_B)
            (if (flags == "i") Regex(s, RegexOption.IGNORE_CASE) else Regex(s)) to icon }
    }
    fun suggest(name: String): String? {
        val n = name.trim()
        return if (n.isEmpty()) null else rules.firstOrNull { it.first.containsMatchIn(n) }?.second
    }
}

/* ---------------- JSON backup ---------------- */

data class ParsedBackup(val ledger: Ledger?, val errors: List<String>)
data class Overpaid(val txId: String, val title: String, val excess: Long)

object Backup {
    fun make(l: Ledger, now: Instant = Instant.now()): String = Json.write(
        linkedMapOf("app" to "hishab", "schema" to 1L, "exportedAt" to now.truncatedTo(ChronoUnit.MILLIS).toString(), "ledger" to l.json()), 2)

    private fun isInt(n: Any?) = n is Long && Math.abs(n) <= MAX_SAFE_INTEGER
    private fun isStr(s: Any?) = s is String && s.isNotEmpty()
    private val MONTH = Regex("\\d{4}-\\d{2}")

    /** Strict structural + referential validation on raw JSON, the same checks and messages as the web. */
    fun validate(input: Any?): List<String> {
        val errors = ArrayList<String>()
        fun fail(m: String) { if (errors.size < 8) errors.add(m) }
        val l = input as? Map<*, *> ?: return listOf(tr("ফাইলের গঠন সঠিক নয়"))
        val keys = listOf("wallets", "categories", "transactions", "payments", "transfers", "todos", "budgets", "categoryBudgets")
        for (k in keys) if (l[k] !is List<*>) fail(tr("\"{0}\" তালিকা পাওয়া যায়নি", k))
        if (errors.isNotEmpty()) return errors
        val empty = emptyMap<String, Any?>()
        fun rows(k: String) = (l[k] as List<*>).map { it as? Map<*, *> ?: empty }

        val walletIds = HashSet<Any?>()
        val catIds = HashMap<Any?, Any?>()
        for (w in rows("wallets")) if (!isStr(w["id"]) || !isStr(w["name"]) || !isInt(w["openingPoisha"])) fail(tr("ওয়ালেটের তথ্য অসম্পূর্ণ")) else walletIds.add(w["id"])
        for (c in rows("categories")) if (!isStr(c["id"]) || !isStr(c["name"]) || (c["kind"] != "income" && c["kind"] != "expense")) fail(tr("ক্যাটাগরির তথ্য অসম্পূর্ণ")) else catIds[c["id"]] = c["kind"]
        fun unique(name: String, k: String) { val ids = rows(k).map { it["id"] }; if (ids.toSet().size != ids.size) fail(tr("{0}-এ ডুপ্লিকেট id আছে", name)) }
        unique(tr("ওয়ালেট"), "wallets"); unique(tr("ক্যাটাগরি"), "categories"); unique(tr("লেনদেন"), "transactions")

        val txIds = HashSet<Any?>()
        for (t in rows("transactions")) {
            val title = t["title"]
            val amount = t["amount"]
            val due = t["dueDate"]
            when {
                !isStr(t["id"]) || title !is String -> fail(tr("লেনদেনের শিরোনাম নেই"))
                !isInt(amount) || (amount as Long) <= 0 -> fail(tr("লেনদেন \"{0}\": পরিমাণ সঠিক নয়", title))
                !Dates.isValid(t["date"] as? String) -> fail(tr("লেনদেন \"{0}\": তারিখ সঠিক নয়", title))
                !catIds.containsKey(t["categoryId"]) -> fail(tr("লেনদেন \"{0}\": ক্যাটাগরি পাওয়া যায়নি", title))
                t["kind"] != catIds[t["categoryId"]] -> fail(tr("লেনদেন \"{0}\": ক্যাটাগরির ধরন মেলেনি", title))
                due != null && due != "" && !Dates.isValid(due as? String) -> fail(tr("লেনদেন \"{0}\": শেষ তারিখ সঠিক নয়", title))
                else -> txIds.add(t["id"])
            }
        }
        for (p in rows("payments")) {
            val a = p["amount"]
            when {
                !isStr(p["id"]) || !isInt(a) || (a as Long) <= 0 -> fail(tr("পরিশোধের পরিমাণ সঠিক নয়"))
                !Dates.isValid(p["date"] as? String) -> fail(tr("পরিশোধের তারিখ সঠিক নয়"))
                p["txId"] !in txIds -> fail(tr("পরিশোধ এমন লেনদেনের সাথে যুক্ত যা নেই"))
                p["walletId"] !in walletIds -> fail(tr("পরিশোধ এমন ওয়ালেটের সাথে যুক্ত যা নেই"))
            }
        }
        for (t in rows("transfers")) {
            val a = t["amount"]
            if (!isStr(t["id"]) || !isInt(a) || (a as Long) <= 0 || !Dates.isValid(t["date"] as? String)) fail(tr("স্থানান্তরের তথ্য সঠিক নয়"))
            else if (t["fromWalletId"] !in walletIds || t["toWalletId"] !in walletIds || t["fromWalletId"] == t["toWalletId"]) fail(tr("স্থানান্তরের ওয়ালেট সঠিক নয়"))
        }
        for (t in rows("todos")) if (!isStr(t["id"]) || t["title"] !is String || !catIds.containsKey(t["categoryId"])) fail(tr("কেনার তালিকার তথ্য সঠিক নয়"))
        fun budgetOk(b: Map<*, *>): Boolean { val n = b["limit"]; return MONTH.matches(b["monthKey"] as? String ?: "") && isInt(n) && (n as Long) >= 0 }
        for (b in rows("budgets")) if (!budgetOk(b)) fail(tr("বাজেটের তথ্য সঠিক নয়"))
        for (b in rows("categoryBudgets")) if (!budgetOk(b) || !catIds.containsKey(b["categoryId"])) fail(tr("ক্যাটাগরি বাজেটের তথ্য সঠিক নয়"))
        return errors
    }

    fun validate(l: Ledger) = validate(l.json() as Any)

    @Suppress("UNCHECKED_CAST")
    fun parse(text: String): ParsedBackup {
        fun bad(m: String) = ParsedBackup(null, listOf(m))
        if (text.length > 20_000_000) return bad(tr("ফাইল অতিরিক্ত বড়"))
        val json = try { Json.parse(text.removePrefix("\uFEFF")) } catch (_: Exception) { return bad(tr("এটি বৈধ JSON ফাইল নয়")) }
        val b = json as? Map<*, *>
        if (b == null || b["app"] != "hishab") return bad(tr("এটি হিসাব অ্যাপের ব্যাকআপ ফাইল নয়"))
        if (b["schema"] != 1L) return bad(tr("ব্যাকআপের সংস্করণ সমর্থিত নয়"))
        val errors = validate(b["ledger"])
        if (errors.isNotEmpty()) return ParsedBackup(null, errors)
        return ParsedBackup(Ledger.from(b["ledger"] as Obj), emptyList())
    }

    fun overpaid(l: Ledger): List<Overpaid> {
        val paid = l.payments.filter { !it.deleted }.groupBy { it.txId }.mapValues { e -> e.value.sumOf { it.amount } }
        return l.transactions.mapNotNull { t -> val sum = paid[t.id] ?: 0; if (!t.deleted && sum > t.amount) Overpaid(t.id, t.title, sum - t.amount) else null }
    }

    /** Last writer wins; on an exact tie a tombstone wins so a cancellation is never silently undone. */
    private fun <T> mergeById(a: List<T>, b: List<T>, id: (T) -> String, time: (T) -> Long, dead: (T) -> Boolean): List<T> {
        val m = LinkedHashMap<String, T>()
        a.forEach { m[id(it)] = it }
        for (x in b) {
            val cur = m[id(x)]
            if (cur == null || time(x) > time(cur) || (time(x) == time(cur) && dead(x) && !dead(cur))) m[id(x)] = x
        }
        return m.values.toList()
    }

    fun merge(base: Ledger, inc: Ledger, now: Long = System.currentTimeMillis()): Ledger {
        val bud = LinkedHashMap<String, Budget>()
        base.budgets.forEach { bud[it.monthKey] = it }
        for (x in inc.budgets) { val c = bud[x.monthKey]; if (c == null || x.updatedAt > c.updatedAt) bud[x.monthKey] = x }
        val cb = LinkedHashMap<String, CategoryBudget>()
        base.categoryBudgets.forEach { cb[it.monthKey + "|" + it.categoryId] = it }
        for (x in inc.categoryBudgets) { val k = x.monthKey + "|" + x.categoryId; val c = cb[k]; if (c == null || x.updatedAt > c.updatedAt) cb[k] = x }
        return Ledger(
            mergeById(base.wallets, inc.wallets, { it.id }, { it.updatedAt }, { false }),
            mergeById(base.categories, inc.categories, { it.id }, { it.updatedAt }, { false }),
            mergeById(base.transactions, inc.transactions, { it.id }, { it.updatedAt }, { it.deleted }),
            mergeById(base.payments, inc.payments, { it.id }, { it.updatedAt ?: it.createdAt }, { it.deleted }),
            mergeById(base.transfers, inc.transfers, { it.id }, { it.updatedAt ?: it.createdAt }, { it.deleted }),
            mergeById(base.todos, inc.todos, { it.id }, { it.updatedAt }, { it.deleted }),
            bud.values.toList(), cb.values.toList(), maxOf(base.updatedAt, inc.updatedAt, now), base.extra,
        )
    }

    fun ageDays(last: Long, now: Long = System.currentTimeMillis()): Long? = if (last > 0) maxOf(0, Math.floorDiv(now - last, 86_400_000L)) else null

    fun due(l: Ledger, last: Long, now: Long = System.currentTimeMillis()): Boolean {
        val records = l.transactions.size + l.transfers.size + l.todos.size
        if (records == 0) return false
        val age = ageDays(last, now) ?: return records >= 5
        return age >= 14 && l.updatedAt > last
    }
}

/* ---------------- CSV and calendar ---------------- */

data class CsvRow(val date: String, val kind: String, val title: String, val category: String, val amount: Long, val paid: Long,
                  val wallet: String, val party: String, val note: String)
data class CsvParsed(val rows: List<CsvRow>, val errors: List<String>)
data class CsvMerge(val ledger: Ledger, val added: Int, val skipped: Int, val newCategories: Int, val newWallets: Int)

object Csv {
    private val FORMULA = Regex("^[=+\\-@\\t\\r]")
    private val NEEDS_QUOTE = Regex("[\",\\n\\r]")
    private fun cell(v: String): String {
        var s = v
        if (FORMULA.containsMatchIn(s)) s = "'$s"
        return if (NEEDS_QUOTE.containsMatchIn(s)) "\"${s.replace("\"", "\"\"")}\"" else s
    }

    fun export(l: Ledger, d: Derived, monthKey: String? = null): String {
        val cats = l.categories.associate { it.id to it.name }
        val wallets = l.wallets.associate { it.id to it.name }
        val header = listOf("তারিখ", "ধরন", "শিরোনাম", "ক্যাটাগরি", "মোট (৳)", "পরিশোধিত (৳)", "বাকি (৳)", "ওয়ালেট", "দোকান/ব্যক্তি", "নোট").map { cell(tr(it)) }
        val rows = d.active.filter { monthKey == null || it.date.startsWith(monthKey) }
            .sortedWith(compareBy<Tx> { it.date }.thenBy { it.createdAt })
            .map { t ->
                val wid = t.walletId ?: d.paymentsByTx[t.id]?.lastOrNull()?.walletId
                listOf(t.date, tr(if (t.kind == "expense") "খরচ" else "আয়"), t.title, cats[t.categoryId] ?: "",
                    Money.poishaToDecimal(t.amount), Money.poishaToDecimal(d.paidOf(t)), Money.poishaToDecimal(d.remainingOf(t)),
                    wid?.let { wallets[it] } ?: "", t.party ?: "", t.note ?: "").map(::cell)
            }
        return "\uFEFF" + (listOf(header) + rows).joinToString("\r\n") { it.joinToString(",") } + "\r\n"
    }

    /** RFC 4180: quoted fields, doubled quotes, CRLF/LF, BOM. */
    fun tokenize(text: String): List<List<String>> {
        val src = text.removePrefix("\uFEFF")
        val rows = ArrayList<List<String>>()
        var row = ArrayList<String>()
        val field = StringBuilder()
        var quoted = false
        fun endRow() { row.add(field.toString()); field.clear(); if (row.any { it.isNotBlank() }) rows.add(row); row = ArrayList() }
        var i = 0
        while (i < src.length) {
            val ch = src[i]
            if (quoted) {
                if (ch == '"') { if (i + 1 < src.length && src[i + 1] == '"') { field.append('"'); i++ } else quoted = false }
                else field.append(ch)
            } else if (ch == '"' && field.isEmpty()) quoted = true
            else if (ch == ',') { row.add(field.toString()); field.clear() }
            else if (ch == '\n' || ch == '\r') { if (ch == '\r' && i + 1 < src.length && src[i + 1] == '\n') i++; endRow() }
            else field.append(ch)
            i++
        }
        endRow()
        return rows
    }

    private val HEADS = listOf("^(তারিখ|date)$", "^(ধরন|type|kind)$", "^(শিরোনাম|title|বিবরণ|description)$", "^(ক্যাটাগরি|category|খাত)$",
        "^(মোট|total|amount|পরিমাণ)", "^(পরিশোধিত|paid)", "^(ওয়ালেট|wallet)$", "^(দোকান|party|ব্যক্তি)", "^(নোট|note)$").map { Regex(it, RegexOption.IGNORE_CASE) }

    fun parse(text: String): CsvParsed {
        fun bad(m: String) = CsvParsed(emptyList(), listOf(m))
        if (text.length > 20_000_000) return bad(tr("ফাইল অতিরিক্ত বড়"))
        val table = tokenize(text)
        if (table.size < 2) return bad(tr("ফাইলে কোনো লেনদেনের সারি নেই"))
        val head = table[0].map { it.trim() }
        val col = HEADS.map { re -> head.indexOfFirst { re.containsMatchIn(it) } }
        if (col[0] < 0 || col[1] < 0 || col[4] < 0) return bad(tr("এটি হিসাব অ্যাপের লেনদেন CSV নয় (তারিখ, ধরন ও মোট কলাম দরকার)"))
        val rows = ArrayList<CsvRow>()
        val errors = ArrayList<String>()
        table.drop(1).forEachIndexed { i, r ->
            fun get(k: Int): String {
                val s = if (col[k] >= 0) (r.getOrNull(col[k]) ?: "").trim() else ""
                return if (s.startsWith("'") && FORMULA.containsMatchIn(s.drop(1))) s.drop(1) else s
            }
            fun err(why: String) { if (errors.size < 8) errors.add(tr("সারি {0}: {1}", i + 2, why)) }
            val date = Money.normalizeDigits(get(0))
            val kind = when (get(1).lowercase()) { "খরচ", "expense", "ব্যয়" -> "expense"; "আয়", "income" -> "income"; else -> null }
            val amount = Money.parseTaka(get(4))
            val paidText = get(5)
            val paid = if (paidText.isNotEmpty()) Money.parseTaka(paidText) else amount
            when {
                !Dates.isValid(date) -> err(tr("তারিখ YYYY-MM-DD আকারে নেই"))
                kind == null -> err(tr("ধরন “খরচ” বা “আয়” হতে হবে"))
                amount == null || amount <= 0 -> err(tr("মোট পরিমাণ সঠিক নয়"))
                paid == null || paid < 0 || paid > amount -> err(tr("পরিশোধিত পরিমাণ সঠিক নয়"))
                else -> rows.add(CsvRow(date, kind, get(2).take(80), get(3).take(40), amount, paid, get(6).take(40), get(7).take(60), get(8).take(300)))
            }
        }
        return if (errors.isNotEmpty()) CsvParsed(emptyList(), errors) else CsvParsed(rows, emptyList())
    }

    /** Duplicate rows (same date, type, title, amount) are skipped, so importing a file twice never doubles the books. */
    fun merge(base: Ledger, rows: List<CsvRow>, now: Long = System.currentTimeMillis()): CsvMerge {
        val wallets = base.wallets.toMutableList()
        val categories = base.categories.toMutableList()
        val txs = base.transactions.toMutableList()
        val payments = base.payments.toMutableList()
        fun key(date: String, kind: String, title: String, amount: Long) = "$date|$kind|${title.trim()}|$amount"
        val seen = txs.filter { !it.deleted }.mapTo(HashSet()) { key(it.date, it.kind, it.title, it.amount) }
        var added = 0; var skipped = 0; var newC = 0; var newW = 0
        fun fallback() = wallets.find { !it.archived && it.type == "cash" } ?: wallets.find { !it.archived } ?: wallets.firstOrNull()
        rows.forEachIndexed { i, r ->
            val ts = now + i
            var cat = categories.find { it.kind == r.kind && it.name == r.category }
            if (cat == null && r.category.isEmpty()) cat = categories.find { it.kind == r.kind && !it.archived && "অন্যান্য" in it.name }
                ?: categories.find { it.kind == r.kind && !it.archived }
            val title = r.title.ifEmpty { cat?.name ?: r.category.ifEmpty { tr(if (r.kind == "expense") "খরচ" else "আয়") } }
            if (key(r.date, r.kind, title, r.amount) in seen) { skipped++; return@forEachIndexed }
            val c = cat ?: Category(uid(), r.category.ifEmpty { tr(if (r.kind == "expense") "অন্যান্য" else "অন্যান্য আয়") }, r.kind, "#5B6B3A",
                Icons.suggest(r.category) ?: "tag", categories.size.toLong(), false, ts, ts).also { categories.add(it); newC++ }
            var walletId: String? = null
            if (r.paid > 0) {
                val w = (if (r.wallet.isNotEmpty()) wallets.find { it.name == r.wallet } else fallback())
                    ?: Wallet(uid(), r.wallet, "custom", 0, "#37474F", false, ts, ts).also { wallets.add(it); newW++ }
                walletId = w.id
            }
            val remaining = r.amount - r.paid
            val tx = Tx(uid(), r.kind, title, r.amount, c.id, walletId, r.date,
                if (remaining > 0) (if (r.kind == "expense") "payable" else "receivable") else null,
                party = r.party.ifEmpty { null }, note = r.note.ifEmpty { null }, createdAt = ts, updatedAt = ts)
            txs.add(tx)
            if (r.paid > 0 && walletId != null) payments.add(Payment(uid(), tx.id, walletId, r.paid, r.date, null, ts, ts))
            seen.add(key(tx.date, tx.kind, tx.title, tx.amount))
            added++
        }
        return CsvMerge(base.copy(wallets = wallets, categories = categories, transactions = txs, payments = payments, updatedAt = now), added, skipped, newC, newW)
    }

    fun dueIcs(title: String, date: String, description: String, now: Instant = Instant.now()): String {
        val d = date.replace("-", "")
        val next = Dates.addDays(date, 1).replace("-", "")
        fun esc(s: String) = s.replace(Regex("[\\\\;,]")) { "\\" + it.value }.replace("\n", "\\n")
        val stamp = now.toString().replace(Regex("[-:]"), "").take(15)
        return listOf("BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hishab//BN", "BEGIN:VEVENT", "UID:$d-${uid().take(11)}@hishab",
            "DTSTAMP:${stamp}Z", "DTSTART;VALUE=DATE:$d", "DTEND;VALUE=DATE:$next", "SUMMARY:${esc(title)}", "DESCRIPTION:${esc(description)}",
            "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", "DESCRIPTION:${esc(title)}", "END:VALARM", "END:VEVENT", "END:VCALENDAR").joinToString("\r\n")
    }
}
