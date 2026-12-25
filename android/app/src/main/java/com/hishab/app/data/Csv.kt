package com.hishab.app.data

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Exact RFC 4180 CSV export/import (UTF-8 BOM, formula-injection guard, deduplication)
 * and RFC 5545 `.ics` calendar reminder generator (`src/lib/csv.ts`).
 */
data class CsvRow(
    val date: String,
    val kind: String, // "income" | "expense"
    val title: String,
    val category: String,
    val amount: Long,
    val paid: Long,
    val wallet: String,
    val party: String,
    val note: String,
)

data class CsvParseResult(val rows: List<CsvRow>, val errors: List<String>)

data class CsvMergeResult(
    val ledger: Ledger,
    val added: Int,
    val skipped: Int,
    val newCategories: Int,
    val newWallets: Int,
)

object Csv {
    private val FORMULA_START = Regex("""^[=+\-@\t\r]""")
    private val QUOTE_NEEDED = Regex("""[",\n\r]""")
    private val UNGUARD_RX = Regex("""^'[=+\-@\t\r]""")

    private fun cell(v: String?, isString: Boolean = true): String {
        var s = v ?: ""
        if (isString && FORMULA_START.containsMatchIn(s)) s = "'$s"
        if (QUOTE_NEEDED.containsMatchIn(s)) s = "\"${s.replace("\"", "\"\"")}\""
        return s
    }

    fun transactionsCsv(l: Ledger, d: Derived, monthKey: String? = null): String {
        val cats = l.categories.associate { it.id to it.name }
        val wallets = l.wallets.associate { it.id to it.name }
        val header = listOf(
            I18n.tr("তারিখ"), I18n.tr("ধরন"), I18n.tr("শিরোনাম"), I18n.tr("ক্যাটাগরি"),
            I18n.tr("মোট (৳)"), I18n.tr("পরিশোধিত (৳)"), I18n.tr("বাকি (৳)"),
            I18n.tr("ওয়ালেট"), I18n.tr("দোকান/ব্যক্তি"), I18n.tr("নোট"),
        )
        val rows = d.active
            .filter { monthKey == null || it.date.startsWith(monthKey) }
            .sortedWith(compareBy<Tx> { it.date }.thenBy { it.createdAt })
            .map { t ->
                val lastPay = d.paymentsByTx[t.id]?.lastOrNull()
                val walletId = t.walletId ?: lastPay?.walletId
                listOf(
                    cell(t.date),
                    cell(if (t.kind == "expense") I18n.tr("খরচ") else I18n.tr("আয়")),
                    cell(t.title),
                    cell(cats[t.categoryId] ?: ""),
                    cell(Money.poishaToDecimal(t.amount), isString = false),
                    cell(Money.poishaToDecimal(Accounting.paidOf(d, t)), isString = false),
                    cell(Money.poishaToDecimal(Accounting.remainingOf(d, t)), isString = false),
                    cell(walletId?.let { wallets[it] } ?: ""),
                    cell(t.party ?: ""),
                    cell(t.note ?: ""),
                )
            }
        val lines = listOf(header.map { cell(it) }) + rows
        return "\uFEFF" + lines.joinToString("\r\n") { it.joinToString(",") } + "\r\n"
    }

    fun parseCsv(text: String): List<List<String>> {
        val src = text.removePrefix("\uFEFF")
        val rows = mutableListOf<List<String>>()
        var row = mutableListOf<String>()
        val field = StringBuilder()
        var quoted = false
        var i = 0
        while (i < src.length) {
            val ch = src[i]
            if (quoted) {
                if (ch == '"') {
                    if (i + 1 < src.length && src[i + 1] == '"') {
                        field.append('"')
                        i++
                    } else {
                        quoted = false
                    }
                } else {
                    field.append(ch)
                }
            } else when {
                ch == '"' && field.isEmpty() -> quoted = true
                ch == ',' -> {
                    row.add(field.toString())
                    field.clear()
                }
                ch == '\n' || ch == '\r' -> {
                    if (ch == '\r' && i + 1 < src.length && src[i + 1] == '\n') i++
                    row.add(field.toString())
                    field.clear()
                    if (row.any { it.trim().isNotEmpty() }) rows.add(row)
                    row = mutableListOf()
                }
                else -> field.append(ch)
            }
            i++
        }
        row.add(field.toString())
        if (row.any { it.trim().isNotEmpty() }) rows.add(row)
        return rows
    }

    private val HEAD_DATE = Regex("""^(তারিখ|date)$""", RegexOption.IGNORE_CASE)
    private val HEAD_KIND = Regex("""^(ধরন|type|kind)$""", RegexOption.IGNORE_CASE)
    private val HEAD_TITLE = Regex("""^(শিরোনাম|title|বিবরণ|description)$""", RegexOption.IGNORE_CASE)
    private val HEAD_CAT = Regex("""^(ক্যাটাগরি|category|খাত)$""", RegexOption.IGNORE_CASE)
    private val HEAD_AMT = Regex("""^(মোট|total|amount|পরিমাণ)""", RegexOption.IGNORE_CASE)
    private val HEAD_PAID = Regex("""^(পরিশোধিত|paid)""", RegexOption.IGNORE_CASE)
    private val HEAD_WALLET = Regex("""^(ওয়ালেট|wallet)$""", RegexOption.IGNORE_CASE)
    private val HEAD_PARTY = Regex("""^(দোকান|party|ব্যক্তি)""", RegexOption.IGNORE_CASE)
    private val HEAD_NOTE = Regex("""^(নোট|note)$""", RegexOption.IGNORE_CASE)
    private val EXPENSE_RX = Regex("""^(খরচ|expense|ব্যয়)$""")
    private val INCOME_RX = Regex("""^(আয়|income)$""")

    private fun unguard(s: String): String = if (UNGUARD_RX.containsMatchIn(s)) s.substring(1) else s

    fun parseTransactionsCsv(text: String): CsvParseResult {
        if (text.length > 20_000_000) return CsvParseResult(emptyList(), listOf(I18n.tr("ফাইল অতিরিক্ত বড়")))
        val table = parseCsv(text)
        if (table.size < 2) return CsvParseResult(emptyList(), listOf(I18n.tr("ফাইলে কোনো লেনদেনের সারি নেই")))
        val head = table[0].map { it.trim() }
        val cDate = head.indexOfFirst { HEAD_DATE.matches(it) }
        val cKind = head.indexOfFirst { HEAD_KIND.matches(it) }
        val cTitle = head.indexOfFirst { HEAD_TITLE.matches(it) }
        val cCat = head.indexOfFirst { HEAD_CAT.matches(it) }
        val cAmt = head.indexOfFirst { HEAD_AMT.containsMatchIn(it) }
        val cPaid = head.indexOfFirst { HEAD_PAID.containsMatchIn(it) }
        val cWallet = head.indexOfFirst { HEAD_WALLET.matches(it) }
        val cParty = head.indexOfFirst { HEAD_PARTY.containsMatchIn(it) }
        val cNote = head.indexOfFirst { HEAD_NOTE.matches(it) }

        if (cDate < 0 || cKind < 0 || cAmt < 0) {
            return CsvParseResult(
                emptyList(),
                listOf(I18n.tr("এটি হিসাব অ্যাপের লেনদেন CSV নয় (তারিখ, ধরন ও মোট কলাম দরকার)")),
            )
        }

        val rows = mutableListOf<CsvRow>()
        val errors = mutableListOf<String>()
        fun bad(line: Int, why: String) {
            if (errors.size < 8) errors.add(I18n.tr("সারি {0}: {1}", line, why))
        }

        table.drop(1).forEachIndexed { idx, r ->
            val line = idx + 2
            fun get(col: Int): String = if (col >= 0 && col < r.size) unguard(r[col].trim()) else ""
            val date = Money.normalizeDigits(get(cDate))
            val kindText = get(cKind).lowercase()
            val kind = when {
                EXPENSE_RX.matches(kindText) -> "expense"
                INCOME_RX.matches(kindText) -> "income"
                else -> null
            }
            val amount = Money.parseTaka(get(cAmt))
            val paidText = get(cPaid)
            val paid = if (paidText.isNotEmpty()) Money.parseTaka(paidText) else amount
            when {
                !Dates.isValidDate(date) -> bad(line, I18n.tr("তারিখ YYYY-MM-DD আকারে নেই"))
                kind == null -> bad(line, I18n.tr("ধরন “খরচ” বা “আয়” হতে হবে"))
                amount == null || amount <= 0L -> bad(line, I18n.tr("মোট পরিমাণ সঠিক নয়"))
                paid == null || paid < 0L || paid > amount -> bad(line, I18n.tr("পরিশোধিত পরিমাণ সঠিক নয়"))
                else -> rows.add(
                    CsvRow(
                        date = date,
                        kind = kind,
                        title = get(cTitle).take(80),
                        category = get(cCat).take(40),
                        amount = amount,
                        paid = paid,
                        wallet = get(cWallet).take(40),
                        party = get(cParty).take(60),
                        note = get(cNote).take(300),
                    ),
                )
            }
        }
        return if (errors.isNotEmpty()) CsvParseResult(emptyList(), errors) else CsvParseResult(rows, emptyList())
    }

    fun mergeCsvRows(base: Ledger, rows: List<CsvRow>, now: Long = System.currentTimeMillis()): CsvMergeResult {
        val wallets = base.wallets.toMutableList()
        val categories = base.categories.toMutableList()
        val transactions = base.transactions.toMutableList()
        val payments = base.payments.toMutableList()

        fun key(date: String, kind: String, title: String, amount: Long) = "$date|$kind|${title.trim()}|$amount"
        val seen = transactions.filter { it.deletedAt == null }.map { key(it.date, it.kind, it.title, it.amount) }.toHashSet()
        var added = 0
        var skipped = 0
        var newCategories = 0
        var newWallets = 0

        fun fallbackWallet(): Wallet? =
            wallets.firstOrNull { !it.archived && it.type == "cash" }
                ?: wallets.firstOrNull { !it.archived }
                ?: wallets.firstOrNull()

        rows.forEachIndexed { i, r ->
            val ts = now + i
            var cat = categories.firstOrNull { it.kind == r.kind && it.name == r.category }
            if (cat == null && r.category.isEmpty()) {
                cat = categories.firstOrNull { it.kind == r.kind && !it.archived && it.name.contains("অন্যান্য") }
                    ?: categories.firstOrNull { it.kind == r.kind && !it.archived }
            }
            val title = r.title.ifEmpty {
                cat?.name ?: r.category.ifEmpty { if (r.kind == "expense") I18n.tr("খরচ") else I18n.tr("আয়") }
            }
            val k = key(r.date, r.kind, title, r.amount)
            if (seen.contains(k)) {
                skipped++
                return@forEachIndexed
            }
            if (cat == null) {
                cat = Category(
                    id = Defaults.uid(),
                    name = r.category.ifEmpty { if (r.kind == "expense") I18n.tr("অন্যান্য") else I18n.tr("অন্যান্য আয়") },
                    kind = r.kind,
                    color = "#5B6B3A",
                    icon = IconCatalog.suggestIcon(r.category) ?: "tag",
                    sortOrder = categories.size,
                    archived = false,
                    createdAt = ts,
                    updatedAt = ts,
                )
                categories.add(cat)
                newCategories++
            }
            var walletId: String? = null
            if (r.paid > 0L) {
                var w = if (r.wallet.isNotEmpty()) wallets.firstOrNull { it.name == r.wallet } else fallbackWallet()
                if (w == null) {
                    w = Wallet(Defaults.uid(), r.wallet, "custom", 0L, "#37474F", false, ts, ts)
                    wallets.add(w)
                    newWallets++
                }
                walletId = w.id
            }
            val remaining = r.amount - r.paid
            val tx = Tx(
                id = Defaults.uid(),
                kind = r.kind,
                title = title,
                amount = r.amount,
                categoryId = cat.id,
                walletId = walletId,
                date = r.date,
                dueDirection = if (remaining > 0L) (if (r.kind == "expense") "payable" else "receivable") else null,
                dueDate = null,
                party = r.party.ifEmpty { null },
                note = r.note.ifEmpty { null },
                createdAt = ts,
                updatedAt = ts,
                deletedAt = null,
            )
            transactions.add(tx)
            if (r.paid > 0L && walletId != null) {
                payments.add(
                    Payment(
                        id = Defaults.uid(),
                        txId = tx.id,
                        walletId = walletId,
                        amount = r.paid,
                        date = r.date,
                        note = null,
                        createdAt = ts,
                        updatedAt = ts,
                        deletedAt = null,
                    ),
                )
            }
            seen.add(k)
            added++
        }
        return CsvMergeResult(
            ledger = base.copy(
                wallets = wallets,
                categories = categories,
                transactions = transactions,
                payments = payments,
                updatedAt = now,
            ),
            added = added,
            skipped = skipped,
            newCategories = newCategories,
            newWallets = newWallets,
        )
    }

    /** RFC 5545 all-day calendar reminder `.ics` for a due date. */
    fun dueIcs(title: String, date: String, description: String): String {
        val d = date.replace("-", "")
        val next = Dates.addDays(date, 1).replace("-", "")
        fun esc(s: String) = s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")
        val stamp = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC).format(Instant.now())
        return listOf(
            "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hishab//BN", "BEGIN:VEVENT",
            "UID:$d-${Defaults.uid().take(8)}@hishab",
            "DTSTAMP:$stamp",
            "DTSTART;VALUE=DATE:$d", "DTEND;VALUE=DATE:$next",
            "SUMMARY:${esc(title)}", "DESCRIPTION:${esc(description)}",
            "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", "DESCRIPTION:${esc(title)}", "END:VALARM",
            "END:VEVENT", "END:VCALENDAR",
        ).joinToString("\r\n")
    }
}
