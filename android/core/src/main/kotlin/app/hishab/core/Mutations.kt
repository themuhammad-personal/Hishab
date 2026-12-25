package app.hishab.core

import java.time.LocalDate

data class NewTx(val kind: String = "expense", val title: String, val amount: Long, val categoryId: String,
    val walletId: String? = null, val date: String = LocalDate.now().toString(), val paidAmount: Long = 0,
    val party: String? = null, val dueDate: String? = null, val note: String? = null, val qtyMilli: Long? = null,
    val unit: String? = null, val unitPrice: Long? = null, val sourceTodoId: String? = null)

object Mutations {
    fun add(l: Ledger, i: NewTx, ts: Long = now()): Ledger {
        require(i.amount in 1..Money.JS_MAX_SAFE) { "পরিমাণ শূন্যের বেশি হতে হবে" }
        require(validDate(i.date)) { "তারিখ সঠিক নয়" }
        val cat = l.categories.find { it.id == i.categoryId && it.kind == i.kind && !it.archived }
        require(cat != null) { "ক্যাটাগরি বেছে নিন" }
        require(i.paidAmount in 0..i.amount) { "পরিশোধের পরিমাণ সঠিক নয়" }
        if (i.paidAmount > 0) require(l.wallets.any { it.id == i.walletId && !it.archived }) { "ওয়ালেট বেছে নিন" }
        if (i.dueDate != null) require(validDate(i.dueDate) && i.dueDate >= i.date) { "শেষ তারিখ সঠিক নয়" }
        val todo = i.sourceTodoId?.let { id -> l.todos.find { it.id == id && it.deletedAt == null } }
        if (i.sourceTodoId != null) {
            require(todo != null) { "তালিকার আইটেমটি নেই" }
            require(todo.convertedTxId == null || l.transactions.none { it.id == todo.convertedTxId && it.deletedAt == null }) { "এই আইটেমটি আগেই খরচে তোলা হয়েছে" }
        }
        val tx = Tx(kind = i.kind, title = i.title.trim().ifBlank { cat!!.name }, amount = i.amount, categoryId = i.categoryId,
            walletId = if (i.paidAmount > 0) i.walletId else null, date = i.date,
            dueDirection = if (i.paidAmount < i.amount) { if (i.kind == "expense") "payable" else "receivable" } else null,
            dueDate = i.dueDate, party = i.party?.trim()?.ifBlank { null }, note = i.note?.trim()?.ifBlank { null },
            qtyMilli = i.qtyMilli, unit = i.unit, unitPrice = i.unitPrice, sourceTodoId = i.sourceTodoId, createdAt = ts)
        val pay = if (i.paidAmount > 0) listOf(Payment(txId = tx.id, walletId = i.walletId!!, amount = i.paidAmount, date = i.date, createdAt = ts, updatedAt = ts)) else emptyList()
        return l.copy(transactions = l.transactions + tx, payments = l.payments + pay,
            todos = l.todos.map { if (it.id == i.sourceTodoId) it.copy(done = true, convertedTxId = tx.id, updatedAt = ts) else it }, updatedAt = ts)
    }
    fun update(l: Ledger, tx: Tx, walletId: String? = tx.walletId): Ledger {
        val original = l.transactions.find { it.id == tx.id && it.deletedAt == null } ?: error("লেনদেন পাওয়া যায়নি")
        require(tx.kind == original.kind && tx.amount >= (derive(l).paidByTx[tx.id] ?: 0)) { "পরিমাণ পরিশোধিত অংশের কম হতে পারে না" }
        if (walletId != null) require(l.wallets.any { it.id == walletId }) { "ওয়ালেট নেই" }
        val next = tx.copy(walletId = walletId, dueDirection = if (tx.amount > (derive(l).paidByTx[tx.id] ?: 0)) original.dueDirection ?: if (tx.kind == "expense") "payable" else "receivable" else original.dueDirection, updatedAt = now())
        val result = l.copy(transactions = l.transactions.map { if (it.id == tx.id) next else it },
            payments = if (walletId != null) l.payments.map { if (it.txId == tx.id && it.deletedAt == null) it.copy(walletId = walletId, updatedAt = now()) else it } else l.payments, updatedAt = now())
        require(Backups.validate(result).isEmpty()) { "লেনদেনের তথ্য সঠিক নয়" }
        return result
    }
    fun pay(l: Ledger, p: Payment): Ledger {
        val t = l.transactions.find { it.id == p.txId && it.deletedAt == null } ?: error("লেনদেন নেই")
        require(p.amount in 1..remainingOf(derive(l), t)) { "পরিশোধের পরিমাণ বাকির মধ্যে হতে হবে" }
        require(l.wallets.any { it.id == p.walletId && !it.archived } && validDate(p.date)) { "ওয়ালেট বা তারিখ সঠিক নয়" }
        return l.copy(payments = l.payments + p, updatedAt = now())
    }
    fun transfer(l: Ledger, t: Transfer): Ledger {
        require(t.amount in 1..Money.JS_MAX_SAFE && validDate(t.date)) { "পরিমাণ বা তারিখ সঠিক নয়" }
        require(t.fromWalletId != t.toWalletId && listOf(t.fromWalletId, t.toWalletId).all { id -> l.wallets.any { it.id == id && !it.archived } }) { "দুটি আলাদা ওয়ালেট বেছে নিন" }
        return l.copy(transfers = l.transfers + t, updatedAt = now())
    }
    fun archiveWallet(l: Ledger, id: String, archived: Boolean): Ledger {
        require(l.wallets.any { it.id == id }) { "ওয়ালেট পাওয়া যায়নি" }
        require(!archived || l.wallets.count { !it.archived && it.id != id } > 0) { "অন্তত একটি সক্রিয় ওয়ালেট রাখতে হবে" }
        return l.copy(wallets = l.wallets.map { if (it.id == id) it.copy(archived = archived, updatedAt = now()) else it }, updatedAt = now())
    }
    fun archiveCategory(l: Ledger, id: String, archived: Boolean): Ledger {
        val c = l.categories.find { it.id == id } ?: error("ক্যাটাগরি নেই")
        require(!archived || l.categories.any { it.kind == c.kind && !it.archived && it.id != id }) { "এই ধরনের অন্তত একটি সক্রিয় ক্যাটাগরি রাখতে হবে" }
        return l.copy(categories = l.categories.map { if (it.id == id) it.copy(archived = archived, updatedAt = now()) else it }, updatedAt = now())
    }
    fun budget(l: Ledger, month: String, categoryId: String?, amount: Long): Ledger {
        require(month.matches(Regex("\\d{4}-\\d{2}")) && amount in 0..Money.JS_MAX_SAFE) { "বাজেট সঠিক নয়" }
        return if (categoryId == null) l.copy(budgets = l.budgets.filterNot { it.monthKey == month } + Budget(month, amount), updatedAt = now())
        else l.copy(categoryBudgets = l.categoryBudgets.filterNot { it.monthKey == month && it.categoryId == categoryId } + CategoryBudget(month, categoryId, amount), updatedAt = now())
    }
    fun copyBudget(l: Ledger, from: String, to: String): Ledger {
        var next = l
        l.budgets.find { it.monthKey == from }?.let { next = budget(next, to, null, it.limit) }
        l.categoryBudgets.filter { it.monthKey == from }.forEach { next = budget(next, to, it.categoryId, it.limit) }
        return next
    }
}

/** Publish state only after the durable write succeeds. Failed drafts remain owned by the UI. */
class LedgerSession(initial: Ledger, private val write: (Ledger) -> Unit) {
    var ledger: Ledger = initial; private set
    @Synchronized fun commit(transform: (Ledger) -> Ledger): Result<Ledger> = runCatching {
        val next = transform(ledger).copy(updatedAt = now())
        require(Backups.validate(next).isEmpty()) { Backups.validate(next).joinToString("\n") }
        derive(next)
        write(next)
        ledger = next
        next
    }
}