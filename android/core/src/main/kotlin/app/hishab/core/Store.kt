package app.hishab.core

import java.io.File
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/** Every change to the books: validate, then return a new ledger. Same rules and messages as the web store. */
sealed class Outcome {
    data class Ok(val ledger: Ledger, val id: String? = null) : Outcome()
    data class Fail(val error: String) : Outcome()
}

data class NewTx(val kind: String, val title: String, val amount: Long, val categoryId: String, val walletId: String? = null,
                 val date: String, val paidAmount: Long, val dueDate: String? = null, val party: String? = null,
                 val qtyMilli: Long? = null, val unit: String? = null, val unitPrice: Long? = null, val note: String? = null,
                 val sourceTodoId: String? = null)

object Ops {
    private fun fail(m: String) = Outcome.Fail(tr(m))
    private fun String?.orNull() = this?.trim()?.ifEmpty { null }
    private fun now() = System.currentTimeMillis()
    private fun <T> List<T>.patch(match: (T) -> Boolean, f: (T) -> T) = map { if (match(it)) f(it) else it }

    fun addTransaction(l: Ledger, i: NewTx, ts: Long = now()): Outcome {
        if (i.amount <= 0 || i.amount > MAX_SAFE_INTEGER) return fail("পরিমাণ শূন্যের বেশি হতে হবে")
        if (!Dates.isValid(i.date)) return fail("তারিখ সঠিক নয়")
        val cat = l.categories.find { it.id == i.categoryId }
        if (cat == null || cat.kind != i.kind) return fail("ক্যাটাগরি বেছে নিন")
        if (i.paidAmount < 0 || i.paidAmount > i.amount) return fail("পরিশোধ মোট পরিমাণের বেশি হতে পারে না")
        if (i.paidAmount > 0 && l.wallets.none { it.id == i.walletId && !it.archived }) return fail("ওয়ালেট বেছে নিন")
        if (!i.dueDate.isNullOrEmpty() && !Dates.isValid(i.dueDate)) return fail("শেষ তারিখ সঠিক নয়")
        if (i.sourceTodoId != null) {
            val todo = l.todos.find { it.id == i.sourceTodoId }
            if (todo == null || todo.convertedTxId != null) return fail("এই তালিকাভুক্ত আইটেম আগেই খরচে রূপান্তরিত হয়েছে")
        }
        val id = uid()
        val open = i.amount - i.paidAmount > 0
        val tx = Tx(id, i.kind, i.title.trim().ifEmpty { cat.name }, i.amount, i.categoryId, if (i.paidAmount > 0) i.walletId else null, i.date,
            if (open) (if (i.kind == "expense") "payable" else "receivable") else null, if (open) i.dueDate else null,
            i.party.orNull(), i.qtyMilli, i.unit.orNull(), i.unitPrice, i.note.orNull(), i.sourceTodoId, ts, ts)
        return Outcome.Ok(l.copy(
            transactions = l.transactions + tx,
            payments = if (i.paidAmount > 0) l.payments + Payment(uid(), id, i.walletId!!, i.paidAmount, i.date, null, ts) else l.payments,
            todos = if (i.sourceTodoId != null) l.todos.patch({ it.id == i.sourceTodoId }) { it.copy(done = true, convertedTxId = id, updatedAt = ts) } else l.todos,
            updatedAt = ts), id)
    }

    /** Full replacement of the editable fields; a changed wallet moves the existing payments too. */
    fun updateTransaction(l: Ledger, id: String, p: NewTx, ts: Long = now()): Outcome {
        val tx = l.transactions.find { it.id == id && !it.deleted } ?: return fail("লেনদেন পাওয়া যায়নি")
        val paid = Derived(l).paidByTx[id] ?: 0
        if (p.amount <= 0 || p.amount > MAX_SAFE_INTEGER) return fail("পরিমাণ শূন্যের বেশি হতে হবে")
        if (p.amount < paid) return fail("পরিমাণ ইতিমধ্যে পরিশোধিত টাকার কম হতে পারে না")
        if (!Dates.isValid(p.date)) return fail("তারিখ সঠিক নয়")
        if (!p.dueDate.isNullOrEmpty() && !Dates.isValid(p.dueDate)) return fail("শেষ তারিখ সঠিক নয়")
        val cat = l.categories.find { it.id == p.categoryId }
        if (cat == null || cat.kind != tx.kind) return fail("ক্যাটাগরি বেছে নিন")
        val changed = p.walletId != null && p.walletId != tx.walletId
        val move = if (changed) l.wallets.find { it.id == p.walletId && !it.archived } ?: return fail("ওয়ালেট বেছে নিন") else null
        val dir = if (p.amount - paid > 0) tx.dueDirection ?: (if (tx.kind == "expense") "payable" else "receivable") else tx.dueDirection
        return Outcome.Ok(l.copy(
            payments = if (move != null) l.payments.patch({ it.txId == id && !it.deleted }) { it.copy(walletId = move.id, updatedAt = ts) } else l.payments,
            transactions = l.transactions.patch({ it.id == id }) {
                it.copy(walletId = if (move != null && paid > 0) move.id else it.walletId, title = p.title.trim().ifEmpty { cat.name }, amount = p.amount,
                    categoryId = p.categoryId, date = p.date, dueDirection = dir, dueDate = p.dueDate, party = p.party.orNull(), qtyMilli = p.qtyMilli,
                    unit = p.unit.orNull(), unitPrice = p.unitPrice, note = p.note.orNull(), updatedAt = ts)
            }, updatedAt = ts), id)
    }

    fun setTransactionDeleted(l: Ledger, id: String, deleted: Boolean, ts: Long = now()) =
        l.copy(transactions = l.transactions.patch({ it.id == id }) { it.copy(deletedAt = if (deleted) ts else null, updatedAt = ts) }, updatedAt = ts)

    fun addPayment(l: Ledger, txId: String, walletId: String, amount: Long, date: String, note: String? = null, ts: Long = now()): Outcome {
        val tx = l.transactions.find { it.id == txId && !it.deleted } ?: return fail("লেনদেন পাওয়া যায়নি")
        if (l.wallets.none { it.id == walletId && !it.archived }) return fail("ওয়ালেট বেছে নিন")
        if (!Dates.isValid(date)) return fail("তারিখ সঠিক নয়")
        if (amount <= 0 || amount > MAX_SAFE_INTEGER) return fail("পরিমাণ শূন্যের বেশি হতে হবে")
        if (amount > Derived(l).remainingOf(tx)) return fail("পরিমাণ বাকির চেয়ে বেশি হতে পারে না")
        return Outcome.Ok(l.copy(payments = l.payments + Payment(uid(), txId, walletId, amount, date, note.orNull(), ts, ts),
            transactions = l.transactions.patch({ it.id == txId }) { it.copy(updatedAt = ts) }, updatedAt = ts))
    }

    fun setPaymentDeleted(l: Ledger, id: String, deleted: Boolean, ts: Long = now()): Ledger {
        val p = l.payments.find { it.id == id } ?: return l
        return l.copy(payments = l.payments.patch({ it.id == id }) { it.copy(deletedAt = if (deleted) ts else null, updatedAt = ts) },
            transactions = l.transactions.patch({ it.id == p.txId }) { it.copy(updatedAt = ts) }, updatedAt = ts)
    }

    fun saveWallet(l: Ledger, id: String?, name: String, type: String, opening: Long, color: String, ts: Long = now()): Outcome {
        val n = name.trim()
        if (n.isEmpty()) return fail("ওয়ালেটের নাম লিখুন")
        if (Math.abs(opening) > MAX_SAFE_INTEGER) return fail("প্রারম্ভিক ব্যালেন্স সঠিক নয়")
        if (l.wallets.any { it.id != id && !it.archived && it.name == n }) return fail("এই নামে আরেকটি ওয়ালেট আছে")
        val list = if (id != null) l.wallets.patch({ it.id == id }) { it.copy(name = n, type = type, openingPoisha = opening, color = color, updatedAt = ts) }
        else l.wallets + Wallet(uid(), n, type, opening, color, false, ts, ts)
        return Outcome.Ok(l.copy(wallets = list, updatedAt = ts))
    }

    fun setWalletArchived(l: Ledger, id: String, archived: Boolean, ts: Long = now()): Outcome {
        if (archived && l.wallets.count { !it.archived } <= 1) return fail("অন্তত একটি সক্রিয় ওয়ালেট থাকতে হবে")
        return Outcome.Ok(l.copy(wallets = l.wallets.patch({ it.id == id }) { it.copy(archived = archived, updatedAt = ts) }, updatedAt = ts))
    }

    fun addTransfer(l: Ledger, from: String, to: String, amount: Long, date: String, note: String? = null, ts: Long = now()): Outcome {
        if (from == to) return fail("একই ওয়ালেটে স্থানান্তর করা যায় না")
        if (l.wallets.none { it.id == from } || l.wallets.none { it.id == to }) return fail("ওয়ালেট বেছে নিন")
        if (amount <= 0 || amount > MAX_SAFE_INTEGER) return fail("পরিমাণ শূন্যের বেশি হতে হবে")
        if (!Dates.isValid(date)) return fail("তারিখ সঠিক নয়")
        return Outcome.Ok(l.copy(transfers = l.transfers + Transfer(uid(), from, to, amount, date, note.orNull(), ts, ts), updatedAt = ts))
    }

    fun setTransferDeleted(l: Ledger, id: String, deleted: Boolean, ts: Long = now()) =
        l.copy(transfers = l.transfers.patch({ it.id == id }) { it.copy(deletedAt = if (deleted) ts else null, updatedAt = ts) }, updatedAt = ts)

    fun saveCategory(l: Ledger, id: String?, name: String, kind: String, color: String, icon: String, ts: Long = now()): Outcome {
        val n = name.trim()
        if (n.isEmpty()) return fail("ক্যাটাগরির নাম লিখুন")
        if (l.categories.any { it.id != id && !it.archived && it.kind == kind && it.name == n }) return fail("এই নামে ক্যাটাগরি আগেই আছে")
        val list = if (id != null) l.categories.patch({ it.id == id }) { it.copy(name = n, color = color, icon = icon, updatedAt = ts) }
        else l.categories + Category(uid(), n, kind, color, icon, l.categories.size.toLong(), false, ts, ts)
        return Outcome.Ok(l.copy(categories = list, updatedAt = ts))
    }

    fun setCategoryArchived(l: Ledger, id: String, archived: Boolean, ts: Long = now()): Outcome {
        val c = l.categories.find { it.id == id } ?: return fail("ক্যাটাগরি পাওয়া যায়নি")
        if (archived && l.categories.count { !it.archived && it.kind == c.kind } <= 1) return fail("এই ধরনের অন্তত একটি ক্যাটাগরি সক্রিয় থাকতে হবে")
        return Outcome.Ok(l.copy(categories = l.categories.patch({ it.id == id }) { it.copy(archived = archived, updatedAt = ts) }, updatedAt = ts))
    }

    fun saveTodo(l: Ledger, id: String?, title: String, qtyMilli: Long?, unit: String?, estimate: Long?, categoryId: String,
                 priority: String, dueDate: String?, ts: Long = now()): Outcome {
        val t = title.trim()
        if (t.isEmpty()) return fail("কী কিনতে হবে লিখুন")
        if (!dueDate.isNullOrEmpty() && !Dates.isValid(dueDate)) return fail("তারিখ সঠিক নয়")
        val list = if (id != null) l.todos.patch({ it.id == id }) { it.copy(title = t, qtyMilli = qtyMilli, unit = unit.orNull(), estimate = estimate, categoryId = categoryId, priority = priority, dueDate = dueDate, updatedAt = ts) }
        else l.todos + Todo(uid(), t, qtyMilli, unit.orNull(), estimate, categoryId, priority, dueDate, false, null, ts, ts)
        return Outcome.Ok(l.copy(todos = list, updatedAt = ts))
    }

    fun toggleTodo(l: Ledger, id: String, ts: Long = now()) = l.copy(todos = l.todos.patch({ it.id == id }) { it.copy(done = !it.done, updatedAt = ts) }, updatedAt = ts)
    fun setTodoDeleted(l: Ledger, id: String, deleted: Boolean, ts: Long = now()) =
        l.copy(todos = l.todos.patch({ it.id == id }) { it.copy(deletedAt = if (deleted) ts else null, updatedAt = ts) }, updatedAt = ts)

    /** Limit 0 is kept as a tombstone so that removal wins over a stale copy when a backup is merged. */
    fun setBudget(l: Ledger, month: String, limit: Long, ts: Long = now()): Ledger {
        val keep = limit > 0 || l.budgets.any { it.monthKey == month }
        return l.copy(budgets = l.budgets.filter { it.monthKey != month } + if (keep) listOf(Budget(month, maxOf(0, limit), ts)) else emptyList(), updatedAt = ts)
    }

    fun setCategoryBudget(l: Ledger, month: String, cat: String, limit: Long, ts: Long = now()): Ledger {
        fun same(b: CategoryBudget) = b.monthKey == month && b.categoryId == cat
        val keep = limit > 0 || l.categoryBudgets.any(::same)
        return l.copy(categoryBudgets = l.categoryBudgets.filterNot(::same) + if (keep) listOf(CategoryBudget(month, cat, maxOf(0, limit), ts)) else emptyList(), updatedAt = ts)
    }

    fun copyBudget(l: Ledger, from: String, to: String, ts: Long = now()): Pair<Ledger, Int> {
        val total = l.budgets.find { it.monthKey == from }?.limit ?: 0
        val per = l.categoryBudgets.filter { it.monthKey == from && it.limit > 0 }
        if (total == 0L && per.isEmpty()) return l to 0
        return l.copy(
            budgets = if (total != 0L) l.budgets.filter { it.monthKey != to } + Budget(to, total, ts) else l.budgets,
            categoryBudgets = l.categoryBudgets.filterNot { b -> b.monthKey == to && per.any { it.categoryId == b.categoryId } } + per.map { CategoryBudget(to, it.categoryId, it.limit, ts) },
            updatedAt = ts) to ((if (total != 0L) 1 else 0) + per.size)
    }
}

/**
 * The ledger on disk. A save is atomic (temp file, fsync, rename) and the previous good copy is kept,
 * so a failed or interrupted save never loses what was already written. An unreadable file is set
 * aside, never overwritten.
 */
class LedgerFile(private val dir: File) {
    private val main = File(dir, "ledger.json")
    private val previous = File(dir, "ledger.prev.json")

    private val daily = File(dir, "daily")
    /** Dates that have a copy, newest first. */
    fun days(): List<String> = daily.list().orEmpty().filter { it.endsWith(".json") }.map { it.removeSuffix(".json") }.sortedDescending()
    fun readDay(day: String): Ledger? = read(File(daily, "$day.json"))

    private fun read(f: File): Ledger? = try {
        if (!f.isFile) null else {
            val j = Json.parse(f.readText())
            @Suppress("UNCHECKED_CAST")
            if (Backup.validate(j).isEmpty()) Ledger.from(j as Obj) else null
        }
    } catch (_: Exception) { null }

    fun load(): Ledger? {
        read(main)?.let { return it }
        if (main.isFile) main.copyTo(File(dir, "ledger.unreadable.${System.currentTimeMillis()}.json"), overwrite = true)
        return read(previous) ?: days().firstNotNullOfOrNull { readDay(it) }
    }

    /** Throws on failure; the caller keeps the ledger in memory and retries. */
    fun save(l: Ledger, today: String = Dates.today()) {
        dir.mkdirs()
        val tmp = File(dir, "ledger.tmp")
        FileOutputStream(tmp).use { it.write(Json.write(l.json()).toByteArray()); it.fd.sync() }
        if (main.isFile && read(main) != null) Files.copy(main.toPath(), previous.toPath(), StandardCopyOption.REPLACE_EXISTING)
        Files.move(tmp.toPath(), main.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        // one copy per day, the last seven days (the web keeps the same in IndexedDB); best effort
        runCatching {
            daily.mkdirs()
            main.copyTo(File(daily, "$today.json"), overwrite = true)
            days().drop(7).forEach { File(daily, "$it.json").delete() }
        }
    }
}
