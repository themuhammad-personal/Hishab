package app.hishab.core

data class CsvRow(val date: String, val kind: String, val title: String, val category: String, val amount: Long,
    val paid: Long, val wallet: String, val party: String, val note: String)
data class CsvResult(val rows: List<CsvRow> = emptyList(), val errors: List<String> = emptyList())
data class CsvMerge(val ledger: Ledger, val added: Int, val skipped: Int, val newCategories: Int, val newWallets: Int)

object Csv {
    private fun cell(input: String): String {
        val guarded = if (input.firstOrNull() in listOf('=', '+', '-', '@', '\t', '\r')) "'$input" else input
        return if (guarded.any { it in ",\n\r\"" }) "\"${guarded.replace("\"", "\"\"")}\"" else guarded
    }
    fun export(l: Ledger, month: String? = null, lang: String = "bn"): String {
        val d = derive(l)
        val header = if (lang == "en") listOf("Date", "Type", "Title", "Category", "Total (৳)", "Paid (৳)", "Remaining (৳)", "Wallet", "Shop/Person", "Note")
            else listOf("তারিখ", "ধরন", "শিরোনাম", "ক্যাটাগরি", "মোট (৳)", "পরিশোধিত (৳)", "বাকি (৳)", "ওয়ালেট", "দোকান/ব্যক্তি", "নোট")
        val rows = d.active.filter { month == null || it.date.startsWith(month) }.sortedWith(compareBy<Tx> { it.date }.thenBy { it.createdAt }).map { t ->
            val wallet = t.walletId ?: d.paymentsByTx[t.id]?.lastOrNull()?.walletId
            listOf(t.date, if (lang == "en") t.kind.replaceFirstChar { it.uppercase() } else if (t.kind == "expense") "খরচ" else "আয়", t.title,
                d.catById[t.categoryId]?.name ?: "", Money.decimal(t.amount), Money.decimal(paidOf(d, t)), Money.decimal(remainingOf(d, t)),
                l.wallets.find { it.id == wallet }?.name ?: "", t.party ?: "", t.note ?: "")
        }
        return "\uFEFF" + (listOf(header) + rows).joinToString("\r\n") { it.joinToString(",", transform = ::cell) } + "\r\n"
    }
    fun tokenize(text: String): List<List<String>> {
        val src = text.removePrefix("\uFEFF"); val rows = mutableListOf<List<String>>(); var row = mutableListOf<String>()
        val field = StringBuilder(); var quoted = false; var i = 0
        while (i < src.length) {
            val ch = src[i]
            if (quoted) {
                if (ch == '"') { if (src.getOrNull(i + 1) == '"') { field.append('"'); i++ } else quoted = false } else field.append(ch)
            } else when {
                ch == '"' && field.isEmpty() -> quoted = true
                ch == ',' -> { row += field.toString(); field.clear() }
                ch == '\r' || ch == '\n' -> {
                    if (ch == '\r' && src.getOrNull(i + 1) == '\n') i++
                    row += field.toString(); field.clear(); if (row.any { it.isNotBlank() }) rows += row; row = mutableListOf()
                }
                else -> field.append(ch)
            }
            i++
        }
        require(!quoted) { "CSV-তে উদ্ধৃতি শেষ হয়নি" }
        row += field.toString(); if (row.any { it.isNotBlank() }) rows += row
        return rows
    }
    fun parse(text: String): CsvResult {
        if (text.length > 20_000_000) return CsvResult(errors = listOf("ফাইল অতিরিক্ত বড়"))
        val table = try { tokenize(text) } catch (e: Exception) { return CsvResult(errors = listOf(e.message ?: "CSV সঠিক নয়")) }
        if (table.size < 2) return CsvResult(errors = listOf("ফাইলে কোনো লেনদেনের সারি নেই"))
        val patterns = listOf("^(তারিখ|date)$", "^(ধরন|type|kind)$", "^(শিরোনাম|title|বিবরণ|description)$", "^(ক্যাটাগরি|category|খাত)$", "^(মোট|total|amount|পরিমাণ)", "^(পরিশোধিত|paid)", "^(ওয়ালেট|wallet)$", "^(দোকান|party|ব্যক্তি|shop)", "^(নোট|note)$")
        val cols = patterns.map { p -> table[0].indexOfFirst { Regex(p, RegexOption.IGNORE_CASE).containsMatchIn(it.trim()) } }
        if (listOf(0, 1, 4).any { cols[it] < 0 }) return CsvResult(errors = listOf("এটি হিসাব অ্যাপের লেনদেন CSV নয় (তারিখ, ধরন ও মোট কলাম দরকার)"))
        val rows = mutableListOf<CsvRow>(); val errors = mutableListOf<String>()
        for ((i, row) in table.drop(1).withIndex()) {
            fun get(col: Int): String {
                val v = row.getOrNull(cols[col])?.trim() ?: ""
                return if (v.startsWith("'") && v.getOrNull(1) in listOf('=', '+', '-', '@', '\t', '\r')) v.drop(1) else v
            }
            val date = Money.normalize(get(0)); val kind = when (get(1).lowercase()) { "খরচ", "expense", "ব্যয়" -> "expense"; "আয়", "income" -> "income"; else -> null }
            val amount = Money.parseTaka(get(4)); val paid = if (get(5).isBlank()) amount else Money.parseTaka(get(5))
            val error = when { !validDate(date) -> "তারিখ YYYY-MM-DD আকারে নেই"; kind == null -> "ধরন খরচ বা আয় হতে হবে"; amount == null || amount <= 0 -> "মোট পরিমাণ সঠিক নয়"; paid == null || paid < 0 || paid > amount -> "পরিশোধিত পরিমাণ সঠিক নয়"; else -> null }
            if (error != null) { if (errors.size < 8) errors += "সারি ${i + 2}: $error"; continue }
            rows += CsvRow(date, kind!!, get(2).take(80), get(3).take(40), amount!!, paid!!, get(6).take(40), get(7).take(60), get(8).take(300))
        }
        return if (errors.isEmpty()) CsvResult(rows) else CsvResult(errors = errors)
    }
    fun merge(base: Ledger, rows: List<CsvRow>, time: Long = now()): CsvMerge {
        val cats = base.categories.toMutableList(); val wallets = base.wallets.toMutableList(); val txs = base.transactions.toMutableList(); val pays = base.payments.toMutableList()
        fun key(date: String, kind: String, title: String, amount: Long) = "$date|$kind|${title.trim()}|$amount"
        val seen = txs.filter { it.deletedAt == null }.map { key(it.date, it.kind, it.title, it.amount) }.toMutableSet()
        var added = 0; var skipped = 0; var newCats = 0; var newWallets = 0
        for ((i, r) in rows.withIndex()) {
            val ts = time + i
            var c = cats.find { it.kind == r.kind && it.name == r.category }
            if (c == null && r.category.isBlank()) c = cats.find { !it.archived && it.kind == r.kind && it.name.contains("অন্যান্য") } ?: cats.find { !it.archived && it.kind == r.kind }
            val title = r.title.ifBlank { c?.name ?: r.category.ifBlank { if (r.kind == "expense") "খরচ" else "আয়" } }
            if (key(r.date, r.kind, title, r.amount) in seen) { skipped++; continue }
            if (c == null) { c = Category(name = r.category.ifBlank { if (r.kind == "expense") "অন্যান্য" else "অন্যান্য আয়" }, kind = r.kind, sortOrder = cats.size, createdAt = ts); cats += c; newCats++ }
            var w: Wallet? = null
            if (r.paid > 0) {
                w = if (r.wallet.isNotBlank()) wallets.find { it.name == r.wallet } else wallets.find { !it.archived && it.type == "cash" } ?: wallets.find { !it.archived } ?: wallets.firstOrNull()
                if (w == null) { w = Wallet(name = r.wallet.ifBlank { "নগদ টাকা" }, type = "custom", color = "#37474F", createdAt = ts); wallets += w; newWallets++ }
            }
            val tx = Tx(kind = r.kind, title = title, amount = r.amount, categoryId = c.id, walletId = w?.id, date = r.date,
                dueDirection = if (r.paid < r.amount) { if (r.kind == "expense") "payable" else "receivable" } else null,
                party = r.party.ifBlank { null }, note = r.note.ifBlank { null }, createdAt = ts)
            txs += tx
            if (w != null && r.paid > 0) pays += Payment(txId = tx.id, walletId = w.id, amount = r.paid, date = r.date, createdAt = ts, updatedAt = ts)
            seen += key(tx.date, tx.kind, tx.title, tx.amount); added++
        }
        return CsvMerge(base.copy(wallets = wallets, categories = cats, transactions = txs, payments = pays, updatedAt = time), added, skipped, newCats, newWallets)
    }
}