package app.hishab.core

import java.util.UUID

/** All money values are integer poisha. Dates are strict ISO `YYYY-MM-DD`. `extra` keeps keys this version does not know. */
typealias Obj = Map<String, Any?>

private fun Obj.s(k: String) = this[k] as? String
private fun Obj.str(k: String) = this[k] as? String ?: ""
private fun Obj.l(k: String) = (this[k] as? Number)?.toLong()
private fun Obj.num(k: String) = l(k) ?: 0L
private fun Obj.b(k: String) = this[k] == true
private fun Obj.rest(vararg known: String): Obj = filterKeys { it !in known }
private fun obj(extra: Obj, vararg pairs: Pair<String, Any?>): LinkedHashMap<String, Any?> =
    LinkedHashMap<String, Any?>().apply { putAll(pairs); putAll(extra) }
/** Optional keys that old ledgers do not have are omitted rather than written as null. */
private fun LinkedHashMap<String, Any?>.opt(k: String, v: Any?) = apply { if (v != null) put(k, v) }

data class Wallet(val id: String, val name: String, val type: String, val openingPoisha: Long, val color: String,
                  val archived: Boolean, val createdAt: Long, val updatedAt: Long, val extra: Obj = emptyMap()) {
    fun json() = obj(extra, "id" to id, "name" to name, "type" to type, "openingPoisha" to openingPoisha, "color" to color,
        "archived" to archived, "createdAt" to createdAt, "updatedAt" to updatedAt)
    companion object { fun from(o: Obj) = Wallet(o.str("id"), o.str("name"), o.s("type") ?: "custom", o.num("openingPoisha"), o.str("color"),
        o.b("archived"), o.num("createdAt"), o.num("updatedAt"),
        o.rest("id", "name", "type", "openingPoisha", "color", "archived", "createdAt", "updatedAt")) }
}

data class Category(val id: String, val name: String, val kind: String, val color: String, val icon: String, val sortOrder: Long,
                    val archived: Boolean, val createdAt: Long, val updatedAt: Long, val extra: Obj = emptyMap()) {
    fun json() = obj(extra, "id" to id, "name" to name, "kind" to kind, "color" to color, "icon" to icon, "sortOrder" to sortOrder,
        "archived" to archived, "createdAt" to createdAt, "updatedAt" to updatedAt)
    companion object { fun from(o: Obj) = Category(o.str("id"), o.str("name"), o.str("kind"), o.str("color"), o.s("icon") ?: "tag", o.num("sortOrder"),
        o.b("archived"), o.num("createdAt"), o.num("updatedAt"),
        o.rest("id", "name", "kind", "color", "icon", "sortOrder", "archived", "createdAt", "updatedAt")) }
}

data class Tx(val id: String, val kind: String, val title: String, val amount: Long, val categoryId: String, val walletId: String? = null,
              val date: String, val dueDirection: String? = null, val dueDate: String? = null, val party: String? = null,
              val qtyMilli: Long? = null, val unit: String? = null, val unitPrice: Long? = null, val note: String? = null,
              val sourceTodoId: String? = null, val createdAt: Long, val updatedAt: Long, val deletedAt: Long? = null, val extra: Obj = emptyMap()) {
    val deleted get() = deletedAt != null && deletedAt != 0L
    fun json() = obj(extra, "id" to id, "kind" to kind, "title" to title, "amount" to amount, "categoryId" to categoryId,
        "walletId" to walletId, "date" to date, "dueDirection" to dueDirection, "dueDate" to dueDate, "party" to party,
        "qtyMilli" to qtyMilli, "unit" to unit, "unitPrice" to unitPrice, "note" to note, "sourceTodoId" to sourceTodoId,
        "createdAt" to createdAt, "updatedAt" to updatedAt, "deletedAt" to deletedAt)
    companion object { fun from(o: Obj) = Tx(o.str("id"), o.str("kind"), o.str("title"), o.num("amount"), o.str("categoryId"), o.s("walletId"),
        o.str("date"), o.s("dueDirection"), o.s("dueDate"), o.s("party"), o.l("qtyMilli"), o.s("unit"), o.l("unitPrice"), o.s("note"),
        o.s("sourceTodoId"), o.num("createdAt"), o.num("updatedAt"), o.l("deletedAt"),
        o.rest("id", "kind", "title", "amount", "categoryId", "walletId", "date", "dueDirection", "dueDate", "party", "qtyMilli", "unit",
            "unitPrice", "note", "sourceTodoId", "createdAt", "updatedAt", "deletedAt")) }
}

data class Payment(val id: String, val txId: String, val walletId: String, val amount: Long, val date: String, val note: String? = null,
                   val createdAt: Long, val updatedAt: Long? = null, val deletedAt: Long? = null, val extra: Obj = emptyMap()) {
    val deleted get() = deletedAt != null && deletedAt != 0L
    fun json() = obj(extra, "id" to id, "txId" to txId, "walletId" to walletId, "amount" to amount, "date" to date, "note" to note,
        "createdAt" to createdAt).opt("updatedAt", updatedAt).opt("deletedAt", deletedAt)
    companion object { fun from(o: Obj) = Payment(o.str("id"), o.str("txId"), o.str("walletId"), o.num("amount"), o.str("date"), o.s("note"),
        o.num("createdAt"), o.l("updatedAt"), o.l("deletedAt"),
        o.rest("id", "txId", "walletId", "amount", "date", "note", "createdAt", "updatedAt", "deletedAt")) }
}

data class Transfer(val id: String, val fromWalletId: String, val toWalletId: String, val amount: Long, val date: String, val note: String? = null,
                    val createdAt: Long, val updatedAt: Long? = null, val deletedAt: Long? = null, val extra: Obj = emptyMap()) {
    val deleted get() = deletedAt != null && deletedAt != 0L
    fun json() = obj(extra, "id" to id, "fromWalletId" to fromWalletId, "toWalletId" to toWalletId, "amount" to amount, "date" to date,
        "note" to note, "createdAt" to createdAt).opt("updatedAt", updatedAt).opt("deletedAt", deletedAt)
    companion object { fun from(o: Obj) = Transfer(o.str("id"), o.str("fromWalletId"), o.str("toWalletId"), o.num("amount"), o.str("date"), o.s("note"),
        o.num("createdAt"), o.l("updatedAt"), o.l("deletedAt"),
        o.rest("id", "fromWalletId", "toWalletId", "amount", "date", "note", "createdAt", "updatedAt", "deletedAt")) }
}

data class Todo(val id: String, val title: String, val qtyMilli: Long? = null, val unit: String? = null, val estimate: Long? = null,
                val categoryId: String, val priority: String = "normal", val dueDate: String? = null, val done: Boolean = false,
                val convertedTxId: String? = null, val createdAt: Long, val updatedAt: Long, val deletedAt: Long? = null, val extra: Obj = emptyMap()) {
    val deleted get() = deletedAt != null && deletedAt != 0L
    fun json() = obj(extra, "id" to id, "title" to title, "qtyMilli" to qtyMilli, "unit" to unit, "estimate" to estimate,
        "categoryId" to categoryId, "priority" to priority, "dueDate" to dueDate, "done" to done, "convertedTxId" to convertedTxId,
        "createdAt" to createdAt, "updatedAt" to updatedAt, "deletedAt" to deletedAt)
    companion object { fun from(o: Obj) = Todo(o.str("id"), o.str("title"), o.l("qtyMilli"), o.s("unit"), o.l("estimate"), o.str("categoryId"),
        o.s("priority") ?: "normal", o.s("dueDate"), o.b("done"), o.s("convertedTxId"), o.num("createdAt"), o.num("updatedAt"), o.l("deletedAt"),
        o.rest("id", "title", "qtyMilli", "unit", "estimate", "categoryId", "priority", "dueDate", "done", "convertedTxId", "createdAt", "updatedAt", "deletedAt")) }
}

data class Budget(val monthKey: String, val limit: Long, val updatedAt: Long, val extra: Obj = emptyMap()) {
    fun json() = obj(extra, "monthKey" to monthKey, "limit" to limit, "updatedAt" to updatedAt)
    companion object { fun from(o: Obj) = Budget(o.str("monthKey"), o.num("limit"), o.num("updatedAt"), o.rest("monthKey", "limit", "updatedAt")) }
}

data class CategoryBudget(val monthKey: String, val categoryId: String, val limit: Long, val updatedAt: Long, val extra: Obj = emptyMap()) {
    fun json() = obj(extra, "monthKey" to monthKey, "categoryId" to categoryId, "limit" to limit, "updatedAt" to updatedAt)
    companion object { fun from(o: Obj) = CategoryBudget(o.str("monthKey"), o.str("categoryId"), o.num("limit"), o.num("updatedAt"),
        o.rest("monthKey", "categoryId", "limit", "updatedAt")) }
}

data class Ledger(
    val wallets: List<Wallet> = emptyList(), val categories: List<Category> = emptyList(), val transactions: List<Tx> = emptyList(),
    val payments: List<Payment> = emptyList(), val transfers: List<Transfer> = emptyList(), val todos: List<Todo> = emptyList(),
    val budgets: List<Budget> = emptyList(), val categoryBudgets: List<CategoryBudget> = emptyList(), val updatedAt: Long = 0,
    val extra: Obj = emptyMap(),
) {
    fun json() = obj(extra, "schema" to 1L, "wallets" to wallets.map { it.json() }, "categories" to categories.map { it.json() },
        "transactions" to transactions.map { it.json() }, "payments" to payments.map { it.json() }, "transfers" to transfers.map { it.json() },
        "todos" to todos.map { it.json() }, "budgets" to budgets.map { it.json() }, "categoryBudgets" to categoryBudgets.map { it.json() },
        "updatedAt" to updatedAt)

    companion object {
        @Suppress("UNCHECKED_CAST")
        private fun <T> Obj.list(k: String, f: (Obj) -> T) = (this[k] as? List<*>).orEmpty().map { f(it as Obj) }
        /** Only call on input that passed [Backup.validate]. */
        fun from(o: Obj) = Ledger(o.list("wallets", Wallet::from), o.list("categories", Category::from), o.list("transactions", Tx::from),
            o.list("payments", Payment::from), o.list("transfers", Transfer::from), o.list("todos", Todo::from),
            o.list("budgets", Budget::from), o.list("categoryBudgets", CategoryBudget::from), o.num("updatedAt"),
            o.rest("schema", "wallets", "categories", "transactions", "payments", "transfers", "todos", "budgets", "categoryBudgets", "updatedAt"))
    }
}

fun uid(): String = UUID.randomUUID().toString()

object Defaults {
    val PALETTE = listOf("#145443", "#2F628A", "#C99B48", "#A83E3E", "#6B5B95", "#3D7A5F", "#B5651D", "#4A6FA5", "#8A4F7D", "#5B6B3A", "#C0584A", "#37474F")

    fun wallets(ts: Long = System.currentTimeMillis()) = listOf(
        Triple("নগদ টাকা", "cash", "#145443"), Triple("বিকাশ", "bkash", "#A83E3E"), Triple("ব্যাংক হিসাব", "bank", "#2F628A"),
    ).map { (n, t, c) -> Wallet(uid(), n, t, 0, c, false, ts, ts) }

    fun categories(ts: Long = System.currentTimeMillis()) = listOf(
        "বেতন|income|bank|#145443", "ব্যবসা ও ফ্রিল্যান্স|income|briefcase|#2F628A", "উপহার ও অন্যান্য আয়|income|gift|#C99B48",
        "বাজার সদাই|expense|basket|#B5651D", "মাছ ও মাংস|expense|utensils|#A83E3E", "যাতায়াত ও ভাড়া|expense|bus|#4A6FA5",
        "মাসিক বিল|expense|bolt|#C99B48", "মোবাইল ও ইন্টারনেট|expense|phone|#6B5B95", "স্বাস্থ্য|expense|heart|#C0584A",
        "শিক্ষা|expense|book|#3D7A5F", "পোশাক|expense|shirt|#8A4F7D", "বিনোদন|expense|tv|#37474F",
        "দোকান বাকি|expense|receipt|#A83E3E", "অন্যান্য|expense|tag|#5B6B3A",
    ).mapIndexed { i, r -> val (n, k, icon, color) = r.split("|"); Category(uid(), n, k, color, icon, i.toLong(), false, ts, ts) }

    fun emptyLedger(ts: Long = System.currentTimeMillis()) = Ledger(wallets(ts), categories(ts), updatedAt = ts)
}
