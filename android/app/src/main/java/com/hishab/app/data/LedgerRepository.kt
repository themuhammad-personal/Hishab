package com.hishab.app.data

import kotlin.math.max

/**
 * Pure Kotlin ledger mutation engine (`src/lib/store.tsx`) with atomic persistence guarantees.
 *
 * CRITICAL FIX over Web bug (W-7):
 * Every mutation persists to `LedgerPersistence` BEFORE updating in-memory state.
 * If disk write fails, state is rolled back / untouched and `OpResult.Fail(error, isStorageError = true)`
 * is returned so UI forms NEVER close or clear user input!
 */
class LedgerRepository(private val storage: LedgerPersistence) {
    var ledger: Ledger
        private set

    var derived: Derived
        private set

    var settings: Settings
        private set

    var lastBackupAt: Long
        private set

    var bootNotice: Pair<String, Boolean>? = null // message to isSuccess
        private set

    init {
        settings = storage.loadSettings()
        Money.setDigitMode(settings.digits)
        I18n.setLang(settings.lang)
        lastBackupAt = storage.loadLastBackupAt()

        val rawPrimary = storage.loadPrimaryRaw()
        val parsedPrimary = rawPrimary?.let { Backup.parseRawLedger(it) }
        if (parsedPrimary != null) {
            ledger = parsedPrimary
            if (storage.loadMirrorRaw() == null) {
                storage.savePrimaryAndMirror(rawPrimary, Dates.todayISO())
            }
        } else {
            val unreadable = rawPrimary != null && storage.pushSafetySnapshot(I18n.tr("অপঠনযোগ্য ডেটা (স্বয়ংক্রিয়)"), rawPrimary)
            val parsedMirror = storage.loadMirrorRaw()?.let { Backup.parseRawLedger(it) }
            if (parsedMirror != null) {
                ledger = parsedMirror
                storage.savePrimaryAndMirror(HishabJson.strict.encodeToString(Ledger.serializer(), ledger), Dates.todayISO())
                bootNotice = I18n.tr("খাতাটি এই ডিভাইসের দ্বিতীয় কপি থেকে ফিরিয়ে আনা হয়েছে") to true
            } else {
                ledger = Defaults.emptyLedger()
                storage.savePrimaryAndMirror(HishabJson.strict.encodeToString(Ledger.serializer(), ledger), Dates.todayISO())
                if (unreadable) {
                    bootNotice = I18n.tr("সংরক্ষিত ডেটা পড়া যায়নি। কপিটি সেটিংসের “নিরাপত্তা কপি”-তে রাখা আছে।") to false
                }
            }
        }
        derived = Accounting.derive(ledger)
    }

    private fun stamp(): Long = System.currentTimeMillis()
    private fun clean(s: String?): String = (s ?: "").trim()
    private fun orNull(s: String?): String? = clean(s).ifEmpty { null }

    /** Atomically persists `next`; only commits in-memory state if persistence succeeds! */
    private fun commit(transform: (Ledger) -> Ledger): OpResult {
        val next = transform(ledger).copy(schema = 1, updatedAt = stamp())
        val raw = HishabJson.strict.encodeToString(Ledger.serializer(), next)
        return when (val saved = storage.savePrimaryAndMirror(raw, Dates.todayISO())) {
            is SaveResult.Success -> {
                ledger = next
                derived = Accounting.derive(next)
                OpResult.Ok()
            }
            is SaveResult.Failure -> OpResult.Fail(saved.error, isStorageError = true)
        }
    }

    fun updateSettings(patch: (Settings) -> Settings): OpResult {
        val next = patch(settings)
        return when (val saved = storage.saveSettings(next)) {
            is SaveResult.Success -> {
                settings = next
                Money.setDigitMode(next.digits)
                I18n.setLang(next.lang)
                OpResult.Ok()
            }
            is SaveResult.Failure -> OpResult.Fail(saved.error, isStorageError = true)
        }
    }

    fun markBackupExported(now: Long = stamp()) {
        lastBackupAt = now
        storage.saveLastBackupAt(now)
    }

    fun getLastWalletId(): String? = storage.loadLastWalletId()
    fun setLastWalletId(id: String) = storage.saveLastWalletId(id)

    fun listSafetySnapshots(): List<SafetySnapshot> = storage.listSafetySnapshots()
    fun removeSafetySnapshot(at: Long) = storage.removeSafetySnapshot(at)
    fun listDailyCopies(): List<DailyVaultCopy> = storage.listDailyCopies()

    fun addTransaction(i: NewTxInput): OpResult {
        val l = ledger
        val title = clean(i.title)
        if (i.amount <= 0L || i.amount > Money.MAX_POISHA) return OpResult.Fail(I18n.tr("পরিমাণ শূন্যের বেশি হতে হবে"))
        if (!Dates.isValidDate(i.date)) return OpResult.Fail(I18n.tr("তারিখ সঠিক নয়"))
        val cat = l.categories.firstOrNull { it.id == i.categoryId }
        if (cat == null || cat.kind != i.kind) return OpResult.Fail(I18n.tr("ক্যাটাগরি বেছে নিন"))
        if (i.paidAmount < 0L || i.paidAmount > i.amount) return OpResult.Fail(I18n.tr("পরিশোধ মোট পরিমাণের বেশি হতে পারে না"))
        if (i.paidAmount > 0L && l.wallets.none { it.id == i.walletId && !it.archived }) {
            return OpResult.Fail(I18n.tr("ওয়ালেট বেছে নিন"))
        }
        if (i.dueDate != null && !Dates.isValidDate(i.dueDate)) return OpResult.Fail(I18n.tr("শেষ তারিখ সঠিক নয়"))
        if (i.sourceTodoId != null) {
            val todo = l.todos.firstOrNull { it.id == i.sourceTodoId }
            if (todo == null || todo.convertedTxId != null) {
                return OpResult.Fail(I18n.tr("এই তালিকাভুক্ত আইটেম আগেই খরচে রূপান্তরিত হয়েছে"))
            }
        }
        val id = Defaults.uid()
        val ts = stamp()
        val remaining = i.amount - i.paidAmount
        val dir = if (remaining > 0L) i.dueDirection ?: (if (i.kind == "expense") "payable" else "receivable") else null
        val tx = Tx(
            id = id,
            kind = i.kind,
            title = title.ifEmpty { cat.name },
            amount = i.amount,
            categoryId = i.categoryId,
            walletId = if (i.paidAmount > 0L) i.walletId else null,
            date = i.date,
            dueDirection = dir,
            dueDate = if (remaining > 0L) i.dueDate else null,
            party = orNull(i.party),
            qtyMilli = i.qtyMilli,
            unit = orNull(i.unit),
            unitPrice = i.unitPrice,
            note = orNull(i.note),
            sourceTodoId = i.sourceTodoId,
            createdAt = ts,
            updatedAt = ts,
            deletedAt = null,
        )
        val res = commit { cur ->
            cur.copy(
                transactions = cur.transactions + tx,
                payments = if (i.paidAmount > 0L && i.walletId != null) {
                    cur.payments + Payment(
                        id = Defaults.uid(),
                        txId = id,
                        walletId = i.walletId,
                        amount = i.paidAmount,
                        date = i.date,
                        note = null,
                        createdAt = ts,
                        updatedAt = ts,
                        deletedAt = null,
                    )
                } else cur.payments,
                todos = if (i.sourceTodoId != null) {
                    cur.todos.map { t ->
                        if (t.id == i.sourceTodoId) t.copy(done = true, convertedTxId = id, updatedAt = ts) else t
                    }
                } else cur.todos,
            )
        }
        return if (res is OpResult.Ok) OpResult.Ok(id = id) else res
    }

    fun updateTransaction(id: String, p: TxPatch): OpResult {
        val l = ledger
        val tx = l.transactions.firstOrNull { it.id == id }
        if (tx == null || tx.deletedAt != null) return OpResult.Fail(I18n.tr("লেনদেন পাওয়া যায়নি"))
        val paid = derived.paidByTx[id] ?: 0L
        val amount = p.amount ?: tx.amount
        if (amount <= 0L || amount > Money.MAX_POISHA) return OpResult.Fail(I18n.tr("পরিমাণ শূন্যের বেশি হতে হবে"))
        if (amount < paid) return OpResult.Fail(I18n.tr("পরিমাণ ইতিমধ্যে পরিশোধিত টাকার কম হতে পারে না"))
        val date = p.date ?: tx.date
        if (!Dates.isValidDate(date)) return OpResult.Fail(I18n.tr("তারিখ সঠিক নয়"))
        if (p.hasDueDate && p.dueDate != null && !Dates.isValidDate(p.dueDate)) return OpResult.Fail(I18n.tr("শেষ তারিখ সঠিক নয়"))
        val categoryId = p.categoryId ?: tx.categoryId
        val cat = l.categories.firstOrNull { it.id == categoryId }
        if (cat == null || cat.kind != tx.kind) return OpResult.Fail(I18n.tr("ক্যাটাগরি বেছে নিন"))
        val moveTo = if (p.hasWalletId && p.walletId != null && p.walletId != tx.walletId) {
            l.wallets.firstOrNull { it.id == p.walletId && !it.archived }
                ?: return OpResult.Fail(I18n.tr("ওয়ালেট বেছে নিন"))
        } else null
        val remaining = amount - paid
        val dueDirection = if (remaining > 0L) tx.dueDirection ?: (if (tx.kind == "expense") "payable" else "receivable") else tx.dueDirection
        val ts = stamp()
        val res = commit { cur ->
            cur.copy(
                payments = if (moveTo != null) {
                    cur.payments.map { x -> if (x.txId == id && x.deletedAt == null) x.copy(walletId = moveTo.id, updatedAt = ts) else x }
                } else cur.payments,
                transactions = cur.transactions.map { t ->
                    if (t.id != id) t
                    else t.copy(
                        walletId = if (moveTo != null && paid > 0L) moveTo.id else t.walletId,
                        title = if (p.hasTitle) clean(p.title).ifEmpty { cat.name } else t.title,
                        amount = amount,
                        categoryId = categoryId,
                        date = date,
                        dueDirection = dueDirection,
                        dueDate = if (p.hasDueDate) p.dueDate else t.dueDate,
                        party = if (p.hasParty) orNull(p.party) else t.party,
                        qtyMilli = if (p.hasQtyMilli) p.qtyMilli else t.qtyMilli,
                        unit = if (p.hasUnit) orNull(p.unit) else t.unit,
                        unitPrice = if (p.hasUnitPrice) p.unitPrice else t.unitPrice,
                        note = if (p.hasNote) orNull(p.note) else t.note,
                        updatedAt = ts,
                    )
                },
            )
        }
        return if (res is OpResult.Ok) OpResult.Ok(id = id) else res
    }

    fun deleteTransaction(id: String): OpResult {
        val ts = stamp()
        return commit { cur ->
            cur.copy(transactions = cur.transactions.map { t -> if (t.id == id) t.copy(deletedAt = ts, updatedAt = ts) else t })
        }
    }

    fun restoreTransaction(id: String): OpResult {
        val ts = stamp()
        return commit { cur ->
            cur.copy(transactions = cur.transactions.map { t -> if (t.id == id) t.copy(deletedAt = null, updatedAt = ts) else t })
        }
    }

    fun addPayment(txId: String, walletId: String, amount: Long, date: String, note: String? = null): OpResult {
        val tx = ledger.transactions.firstOrNull { it.id == txId && it.deletedAt == null }
            ?: return OpResult.Fail(I18n.tr("লেনদেন পাওয়া যায়নি"))
        if (ledger.wallets.none { it.id == walletId && !it.archived }) return OpResult.Fail(I18n.tr("ওয়ালেট বেছে নিন"))
        if (!Dates.isValidDate(date)) return OpResult.Fail(I18n.tr("তারিখ সঠিক নয়"))
        val remaining = Accounting.remainingOf(derived, tx)
        if (amount <= 0L) return OpResult.Fail(I18n.tr("পরিমাণ শূন্যের বেশি হতে হবে"))
        if (amount > remaining) return OpResult.Fail(I18n.tr("পরিমাণ বাকির চেয়ে বেশি হতে পারে না"))
        val ts = stamp()
        val pid = Defaults.uid()
        val res = commit { cur ->
            cur.copy(
                payments = cur.payments + Payment(pid, txId, walletId, amount, date, orNull(note), ts, ts, null),
                transactions = cur.transactions.map { t -> if (t.id == txId) t.copy(updatedAt = ts) else t },
            )
        }
        return if (res is OpResult.Ok) OpResult.Ok(id = pid) else res
    }

    fun deletePayment(id: String): OpResult {
        val p = ledger.payments.firstOrNull { it.id == id && it.deletedAt == null } ?: return OpResult.Ok()
        val ts = stamp()
        return commit { cur ->
            cur.copy(
                payments = cur.payments.map { x -> if (x.id == id) x.copy(deletedAt = ts, updatedAt = ts) else x },
                transactions = cur.transactions.map { t -> if (t.id == p.txId) t.copy(updatedAt = ts) else t },
            )
        }
    }

    fun restorePayment(id: String): OpResult {
        val p = ledger.payments.firstOrNull { it.id == id } ?: return OpResult.Ok()
        val ts = stamp()
        return commit { cur ->
            cur.copy(
                payments = cur.payments.map { x -> if (x.id == id) x.copy(deletedAt = null, updatedAt = ts) else x },
                transactions = cur.transactions.map { t -> if (t.id == p.txId) t.copy(updatedAt = ts) else t },
            )
        }
    }

    fun saveWallet(id: String? = null, name: String, type: String, openingPoisha: Long, color: String): OpResult {
        val cleanName = clean(name)
        if (cleanName.isEmpty()) return OpResult.Fail(I18n.tr("ওয়ালেটের নাম লিখুন"))
        if (ledger.wallets.any { it.id != id && !it.archived && it.name == cleanName }) {
            return OpResult.Fail(I18n.tr("এই নামে আরেকটি ওয়ালেট আছে"))
        }
        val ts = stamp()
        val wid = id ?: Defaults.uid()
        val res = commit { cur ->
            if (id != null) {
                cur.copy(wallets = cur.wallets.map { w ->
                    if (w.id == id) w.copy(name = cleanName, type = type, openingPoisha = openingPoisha, color = color, updatedAt = ts) else w
                })
            } else {
                cur.copy(wallets = cur.wallets + Wallet(wid, cleanName, type, openingPoisha, color, false, ts, ts))
            }
        }
        return if (res is OpResult.Ok) OpResult.Ok(id = wid) else res
    }

    fun setWalletArchived(id: String, archived: Boolean): OpResult {
        if (archived && ledger.wallets.count { !it.archived } <= 1) {
            return OpResult.Fail(I18n.tr("অন্তত একটি সক্রিয় ওয়ালেট থাকতে হবে"))
        }
        val ts = stamp()
        return commit { cur ->
            cur.copy(wallets = cur.wallets.map { w -> if (w.id == id) w.copy(archived = archived, updatedAt = ts) else w })
        }
    }

    fun addTransfer(fromWalletId: String, toWalletId: String, amount: Long, date: String, note: String? = null): OpResult {
        if (fromWalletId == toWalletId) return OpResult.Fail(I18n.tr("একই ওয়ালেটে স্থানান্তর করা যায় না"))
        if (ledger.wallets.none { it.id == fromWalletId } || ledger.wallets.none { it.id == toWalletId }) {
            return OpResult.Fail(I18n.tr("ওয়ালেট বেছে নিন"))
        }
        if (amount <= 0L) return OpResult.Fail(I18n.tr("পরিমাণ শূন্যের বেশি হতে হবে"))
        if (!Dates.isValidDate(date)) return OpResult.Fail(I18n.tr("তারিখ সঠিক নয়"))
        val ts = stamp()
        val tid = Defaults.uid()
        val res = commit { cur ->
            cur.copy(transfers = cur.transfers + Transfer(tid, fromWalletId, toWalletId, amount, date, orNull(note), ts, ts, null))
        }
        return if (res is OpResult.Ok) OpResult.Ok(id = tid) else res
    }

    fun deleteTransfer(id: String): OpResult {
        val ts = stamp()
        return commit { cur ->
            cur.copy(transfers = cur.transfers.map { t -> if (t.id == id) t.copy(deletedAt = ts, updatedAt = ts) else t })
        }
    }

    fun restoreTransfer(id: String): OpResult {
        val ts = stamp()
        return commit { cur ->
            cur.copy(transfers = cur.transfers.map { t -> if (t.id == id) t.copy(deletedAt = null, updatedAt = ts) else t })
        }
    }

    fun saveCategory(id: String? = null, name: String, kind: String, color: String, icon: String): OpResult {
        val cleanName = clean(name)
        if (cleanName.isEmpty()) return OpResult.Fail(I18n.tr("ক্যাটাগরির নাম লিখুন"))
        if (ledger.categories.any { it.id != id && !it.archived && it.kind == kind && it.name == cleanName }) {
            return OpResult.Fail(I18n.tr("এই নামে ক্যাটাগরি আগেই আছে"))
        }
        val ts = stamp()
        val cid = id ?: Defaults.uid()
        val res = commit { cur ->
            if (id != null) {
                cur.copy(categories = cur.categories.map { c ->
                    if (c.id == id) c.copy(name = cleanName, color = color, icon = icon, updatedAt = ts) else c
                })
            } else {
                cur.copy(categories = cur.categories + Category(cid, cleanName, kind, color, icon, cur.categories.size, false, ts, ts))
            }
        }
        return if (res is OpResult.Ok) OpResult.Ok(id = cid) else res
    }

    fun setCategoryArchived(id: String, archived: Boolean): OpResult {
        val cat = ledger.categories.firstOrNull { it.id == id } ?: return OpResult.Fail(I18n.tr("ক্যাটাগরি পাওয়া যায়নি"))
        if (archived && ledger.categories.count { it.kind == cat.kind && !it.archived } <= 1) {
            return OpResult.Fail(I18n.tr("এই ধরনের অন্তত একটি ক্যাটাগরি সক্রিয় থাকতে হবে"))
        }
        val ts = stamp()
        return commit { cur ->
            cur.copy(categories = cur.categories.map { c -> if (c.id == id) c.copy(archived = archived, updatedAt = ts) else c })
        }
    }

    fun saveTodo(
        id: String? = null,
        title: String,
        qtyMilli: Long? = null,
        unit: String? = null,
        estimate: Long? = null,
        categoryId: String,
        priority: String = "normal",
        dueDate: String? = null,
    ): OpResult {
        val cleanTitle = clean(title)
        if (cleanTitle.isEmpty()) return OpResult.Fail(I18n.tr("কী কিনতে হবে লিখুন"))
        if (dueDate != null && !Dates.isValidDate(dueDate)) return OpResult.Fail(I18n.tr("তারিখ সঠিক নয়"))
        val ts = stamp()
        val tid = id ?: Defaults.uid()
        val res = commit { cur ->
            if (id != null) {
                cur.copy(todos = cur.todos.map { t ->
                    if (t.id == id) t.copy(
                        title = cleanTitle, qtyMilli = qtyMilli, unit = orNull(unit),
                        estimate = estimate, categoryId = categoryId, priority = priority,
                        dueDate = dueDate, updatedAt = ts,
                    ) else t
                })
            } else {
                cur.copy(
                    todos = cur.todos + Todo(
                        id = tid, title = cleanTitle, qtyMilli = qtyMilli, unit = orNull(unit),
                        estimate = estimate, categoryId = categoryId, priority = priority,
                        dueDate = dueDate, done = false, convertedTxId = null,
                        createdAt = ts, updatedAt = ts, deletedAt = null,
                    ),
                )
            }
        }
        return if (res is OpResult.Ok) OpResult.Ok(id = tid) else res
    }

    fun toggleTodo(id: String): OpResult {
        val ts = stamp()
        return commit { cur ->
            cur.copy(todos = cur.todos.map { t -> if (t.id == id) t.copy(done = !t.done, updatedAt = ts) else t })
        }
    }

    fun deleteTodo(id: String): OpResult {
        val ts = stamp()
        return commit { cur ->
            cur.copy(todos = cur.todos.map { t -> if (t.id == id) t.copy(deletedAt = ts, updatedAt = ts) else t })
        }
    }

    fun restoreTodo(id: String): OpResult {
        val ts = stamp()
        return commit { cur ->
            cur.copy(todos = cur.todos.map { t -> if (t.id == id) t.copy(deletedAt = null, updatedAt = ts) else t })
        }
    }

    fun setBudget(monthKey: String, limit: Long): OpResult {
        val ts = stamp()
        return commit { cur ->
            val kept = cur.budgets.filter { it.monthKey != monthKey }
            val add = if (limit > 0L || cur.budgets.any { it.monthKey == monthKey }) {
                listOf(Budget(monthKey, max(0L, limit), ts))
            } else emptyList()
            cur.copy(budgets = kept + add)
        }
    }

    fun setCategoryBudget(monthKey: String, categoryId: String, limit: Long): OpResult {
        val ts = stamp()
        return commit { cur ->
            val kept = cur.categoryBudgets.filter { !(it.monthKey == monthKey && it.categoryId == categoryId) }
            val add = if (limit > 0L || cur.categoryBudgets.any { it.monthKey == monthKey && it.categoryId == categoryId }) {
                listOf(CategoryBudget(monthKey, categoryId, max(0L, limit), ts))
            } else emptyList()
            cur.copy(categoryBudgets = kept + add)
        }
    }

    fun copyBudget(fromMonth: String, toMonth: String): Pair<OpResult, Int> {
        val total = ledger.budgets.firstOrNull { it.monthKey == fromMonth }?.limit ?: 0L
        val perCat = ledger.categoryBudgets.filter { it.monthKey == fromMonth && it.limit > 0L }
        if (total == 0L && perCat.isEmpty()) return OpResult.Ok() to 0
        val ts = stamp()
        val res = commit { cur ->
            cur.copy(
                budgets = if (total > 0L) cur.budgets.filter { it.monthKey != toMonth } + Budget(toMonth, total, ts) else cur.budgets,
                categoryBudgets = cur.categoryBudgets.filter { b ->
                    !(b.monthKey == toMonth && perCat.any { it.categoryId == b.categoryId })
                } + perCat.map { CategoryBudget(toMonth, it.categoryId, it.limit, ts) },
            )
        }
        val copied = (if (total > 0L) 1 else 0) + perCat.size
        return res to if (res.isOk) copied else 0
    }

    fun replaceLedger(incoming: Ledger): OpResult {
        val errs = Backup.validateLedger(incoming)
        if (errs.isNotEmpty()) return OpResult.Fail(errs[0])
        storage.pushSafetySnapshot(I18n.tr("প্রতিস্থাপনের আগে"), HishabJson.strict.encodeToString(Ledger.serializer(), ledger))
        return commit { incoming.copy(schema = 1) }
    }

    fun mergeLedger(incoming: Ledger): OpResult {
        val merged = Backup.mergeLedgers(ledger, incoming)
        val errs = Backup.validateLedger(merged)
        if (errs.isNotEmpty()) {
            return OpResult.Fail(I18n.tr("একত্র করা যায়নি: ") + errs[0] + I18n.tr(". পূর্ণ ব্যাকআপ দিয়ে প্রতিস্থাপন করুন।"))
        }
        return commit { merged }
    }

    fun importCsv(rows: List<CsvRow>): Pair<OpResult, CsvMergeResult?> {
        val out = Csv.mergeCsvRows(ledger, rows)
        val errs = Backup.validateLedger(out.ledger)
        if (errs.isNotEmpty()) return OpResult.Fail(I18n.tr("CSV যোগ করা যায়নি: ") + errs[0]) to null
        if (out.added == 0) return OpResult.Ok() to out
        storage.pushSafetySnapshot(I18n.tr("CSV যোগ করার আগে"), HishabJson.strict.encodeToString(Ledger.serializer(), ledger))
        val res = commit { out.ledger }
        return res to if (res.isOk) out else null
    }

    fun resetAll(): OpResult {
        storage.pushSafetySnapshot(I18n.tr("সব মুছে ফেলার আগে"), HishabJson.strict.encodeToString(Ledger.serializer(), ledger))
        return commit { Defaults.emptyLedger() }
    }
}
