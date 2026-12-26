package app.hishab.core

import app.hishab.core.I18n.tr

/**
 * Where the app deliberately differs from the web (the owner's list): "আড়াইশ" and other spoken
 * numbers, negated sentences, money received vs given, loans never asking for a category, and
 * foreign currency never being written as taka. The deciding rules live in [Munshi].
 */
internal object MunshiFix {
    private val ENTRY = setOf("expense", "income", "payable", "receivable")

    /** A sentence that must write nothing at all. */
    fun refuse(text: String, ledger: Ledger, today: String): Reply? {
        val d = Munshi.parse(text, ledger, today)
        return if (d.type == "negated" || d.type == "foreign") Reply(d.text, intent = d.type) else null
    }

    fun amount(text: String, web: List<Assistant.Found>): Assistant.Amount? {
        val all = Munshi.amounts(Munshi.tokens(text))
        val pick = all.lastOrNull { it.marked } ?: all.lastOrNull { !it.quantity } ?: return null
        // two plain figures with no hint which is money: leave the web's "which one?" question
        if (web.size > 1 && web.count { it.marked } != 1) return null
        if (web.count { it.marked } == 1) return null
        if (web.size == 1 && web[0].value == pick.poisha) return null
        val used = Munshi.tokens(text).subList(pick.start, pick.end).flatMap { Assistant.tokenize(it) }.toHashSet()
        web.forEach { used.addAll(Assistant.tokenize(it.raw)) }
        return Assistant.Amount(pick.poisha, false, used)
    }

    /** "ei mashe income koto" is a question, not an entry waiting for its amount. */
    fun question(lower: String, intent: String): String {
        if (intent !in setOf("add_expense", "add_income", "add_due") || !lower.has("(কত(?![\\p{L}\\p{M}])|\\bkoto\\b)")) return intent
        if (Assistant.extractAmount(lower, true).poisha != null) return intent
        return if (lower.has("বাকি|ধার|baki|dhar")) "query_due" else "query_expense"
    }

    /** Plain entries: who pays whom, and on which page a loan goes. */
    fun entry(text: String, s: Scope, reply: Reply): Reply {
        val r = Munshi.parse(text, s.ledger, s.today)
        if (r.type == "navigate" && reply.draft == null && !reply.answer) r.target?.let { page ->
            val path = if (page == "home") "/" else "/$page"
            return Reply(r.text, Draft("navigate", tr("পেজে যাওয়া"), mutableListOf(tr("পেজ") to page), linkedMapOf("path" to path, "auto" to true)), intent = reply.intent)
        }
        val poisha = r.amount ?: return reply
        if (r.type !in ENTRY) return reply
        // the small model sometimes reads a plain spend as a budget, a transfer or a question
        val lower = text.lowercase()
        val stray = (reply.draft?.type == "budget" && !lower.has("বাজেট|budget")) ||
            (reply.draft == null && (reply.intent in setOf("transfer", "pay_due", "set_budget") && Assistant.mentionedWallets(text, s.ledger.wallets).size < 2 ||
                reply.answer && !lower.has("কত|koto|\\?|দেখাও|dekhao")))
        val old = if (stray) null else reply.draft
        if (old != null && old.type != "add") return reply
        if ((reply.drafts?.size ?: 0) > 1) return reply
        val intent = reply.intent ?: return reply
        if (!stray && old == null && (reply.answer || intent !in setOf("add_expense", "add_income", "add_due") && !intent.startsWith("chat_") && intent != "help_other" && !intent.startsWith("finance"))) return reply
        val due = r.type == "payable" || r.type == "receivable"
        val kind = if (r.type == "income" || r.type == "receivable") "income" else "expense"
        if (old != null && old.str("kind") == kind && old.bool("paid") != due && old.long("amount") == poisha) return reply

        val cats = s.ledger.categories.filter { !it.archived && it.kind == kind }
        val category = cats.find { it.id == old?.str("categoryId") } ?: cats.find { it.id == r.categoryId }
            ?: cats.find { it.name.contains("অন্য") } ?: cats.lastOrNull() ?: return reply
        val wallets = s.ledger.wallets.filter { !it.archived }
        val wallet = if (due) null else wallets.find { it.id == old?.str("walletId") } ?: wallets.find { it.id == r.walletId }
            ?: Assistant.pickWallet(Assistant.tokenize(text), wallets).wallet ?: wallets.find { it.type == "cash" } ?: wallets.firstOrNull()
        if (!due && wallet == null) return reply
        val title = if (due) r.party?.ifEmpty { null } ?: old?.str("title") ?: r.title.ifEmpty { category.name } else old?.str("title") ?: r.title.ifEmpty { category.name }
        val date = old?.str("date") ?: r.date.ifEmpty { s.today }
        val lines = mutableListOf(
            tr("ধরন") to if (due) (if (kind == "expense") tr("বাকি (দিতে হবে)") else tr("বাকি (পাবেন)")) else if (kind == "expense") tr("খরচ") else tr("আয়"),
            tr("শিরোনাম") to title, tr("পরিমাণ") to Money.format(poisha), tr("ক্যাটাগরি") to category.name, tr("তারিখ") to Dates.format(date),
            if (due) tr("অবস্থা") to tr("বাকি (এখনো মেটেনি)") else tr("ওয়ালেট") to wallet!!.name,
        )
        val draft = Draft("add", if (due) tr("নতুন বাকি") else if (kind == "expense") tr("নতুন খরচ") else tr("নতুন আয়"), lines,
            linkedMapOf("kind" to kind, "title" to title, "amount" to poisha, "categoryId" to category.id, "walletId" to wallet?.id, "date" to date,
                "paid" to !due, "party" to if (due) r.party?.ifEmpty { null } ?: title else null, "qtyMilli" to (old?.p?.get("qtyMilli") ?: r.qtyMilli), "unit" to (old?.p?.get("unit") ?: r.unit)))
        return Reply(tr(Assistant.vary(text, Assistant.DRAFT_OK)), draft, intent = intent, confidence = reply.confidence)
    }
}
