package app.hishab

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hishab.core.*

private fun money(v: Long) = Money.format(v)

@Composable
fun ColumnScope.SheetBody(app: AppState, sheet: Sheet, share: (String, String, String) -> Unit) {
    when (sheet) {
        is Sheet.Entry -> EntrySheet(app, sheet)
        is Sheet.Pay -> PaySheet(app, sheet.txId)
        is Sheet.History -> HistorySheet(app, sheet.txId, share)
        is Sheet.Transfer -> TransferSheet(app, sheet.from)
        is Sheet.WalletForm -> WalletSheet(app, sheet.id)
        is Sheet.CategoryForm -> CategorySheet(app, sheet)
        is Sheet.TodoForm -> TodoSheet(app, sheet.id)
        is Sheet.BudgetForm -> BudgetSheet(app, sheet)
        is Sheet.Insight -> InsightSheet(app, sheet.categoryId)
        is Sheet.Munshi -> MunshiSheet(app, share)
    }
}

@Composable
fun SheetTitle(app: AppState, title: String, subtitle: String? = null) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) { T(title, 24.sp, font = displayFont); if (subtitle != null) T(subtitle, 13.sp, pal.muted) }
        IconBtn("close", tb("বন্ধ করুন", "Close")) { app.sheet = null }
    }
}

@Composable
private fun WalletPicker(app: AppState, label: String, value: String, onChange: (String) -> Unit) {
    T(label, 13.sp, pal.muted, true)
    Flow { app.ledger.wallets.filter { !it.archived }.forEach { w -> Chip(I18n.tn(w.name), value == w.id, hex(w.color), walletIcon(w.type)) { onChange(w.id) } } }
}

private fun AppState.defaultWallet(): String {
    val active = ledger.wallets.filter { !it.archived }
    return (active.find { it.id == lastWallet } ?: active.firstOrNull())?.id ?: ""
}

/** How much → what for → which head → when → paid or owed. */
@Composable
private fun EntrySheet(app: AppState, s: Sheet.Entry) {
    val l = app.ledger
    val editing = remember(s) { s.txId?.let { id -> l.transactions.find { it.id == id } } }
    val todo = remember(s) { s.todoId?.let { id -> l.todos.find { it.id == id } } }
    var kind by rememberSaveable { mutableStateOf(editing?.kind ?: s.kind ?: if (s.direction == "receivable") "income" else "expense") }
    var title by rememberSaveable { mutableStateOf(editing?.title ?: todo?.title ?: s.title ?: "") }
    var amountText by rememberSaveable { mutableStateOf(Money.poishaToInput(editing?.amount ?: todo?.estimate ?: s.amount)) }
    var useCalc by rememberSaveable { mutableStateOf((editing?.qtyMilli != null && editing.unitPrice != null) || todo?.qtyMilli != null) }
    var qty by rememberSaveable { mutableStateOf(Money.milliToInput(editing?.qtyMilli ?: todo?.qtyMilli)) }
    var unit by rememberSaveable { mutableStateOf(editing?.unit ?: todo?.unit ?: "") }
    var unitPrice by rememberSaveable { mutableStateOf(Money.poishaToInput(editing?.unitPrice)) }
    var categoryId by rememberSaveable { mutableStateOf(editing?.categoryId ?: todo?.categoryId ?: s.categoryId ?: "") }
    var date by rememberSaveable { mutableStateOf(editing?.date ?: Dates.today()) }
    var mode by rememberSaveable { mutableStateOf(if (s.direction != null) "none" else "full") }
    var paidText by rememberSaveable { mutableStateOf("") }
    // when editing, start from the wallet the money really used, so saving never moves payments by accident
    val usedWallet = remember(s) { editing?.let { e -> e.walletId ?: app.derived.paymentsByTx[e.id]?.lastOrNull()?.walletId } ?: "" }
    var walletId by rememberSaveable { mutableStateOf(if (editing != null) usedWallet else app.defaultWallet()) }
    var party by rememberSaveable { mutableStateOf(editing?.party ?: "") }
    var dueDate by rememberSaveable { mutableStateOf(editing?.dueDate ?: "") }
    var note by rememberSaveable { mutableStateOf(editing?.note ?: "") }
    var more by rememberSaveable { mutableStateOf(editing?.note != null) }
    var errors by remember { mutableStateOf(mapOf<String, String>()) }
    var added by rememberSaveable { mutableIntStateOf(0) }

    val cats = l.categories.filter { it.kind == kind && (!it.archived || it.id == editing?.categoryId) }
    val cat = cats.find { it.id == categoryId }
    val calcQ = Money.parseQuantity(qty)
    val calcP = Money.parseTaka(unitPrice)
    val calcTotal = if (useCalc && calcQ != null && calcP != null && calcP > 0) Money.lineTotal(calcQ, calcP) else null
    val amount = calcTotal ?: Money.parseTaka(amountText)
    val paid = if (editing != null) 0L else when (mode) { "full" -> amount ?: 0; "partial" -> Money.parseTaka(paidText) ?: 0; else -> 0 }
    val income = kind == "income"
    val showDue = if (editing != null) editing.dueDirection != null else amount != null && amount - paid > 0

    fun submit(again: Boolean) {
        val e = mutableMapOf<String, String>()
        if (amount == null || amount <= 0) e["amount"] = tb("পরিমাণ লিখুন", "Enter the amount")
        if (cat == null) e["category"] = tb("ক্যাটাগরি বেছে নিন", "Choose a category")
        if (editing == null) {
            if (mode == "partial") {
                val p = Money.parseTaka(paidText)
                if (p == null || p == 0L) e["paid"] = tb("কত পরিশোধ হয়েছে লিখুন", "Enter how much was paid")
                else if (amount != null && p >= amount) e["paid"] = tb("আংশিক পরিশোধ মোট পরিমাণের কম হতে হবে", "A part-payment must be less than the total")
            }
            if (paid > 0 && walletId.isEmpty()) e["wallet"] = tb("ওয়ালেট বেছে নিন", "Choose a wallet")
        }
        if (showDue && dueDate.isNotEmpty() && dueDate < date) e["due"] = tb("শেষ তারিখ লেনদেনের আগে হতে পারে না", "The due date cannot be before the entry date")
        errors = e
        if (e.isNotEmpty()) return
        val common = NewTx(kind, title, amount!!, cat!!.id, if (editing != null) walletId.ifEmpty { null } else if (paid > 0) walletId else null, date, paid,
            if (showDue) dueDate.ifEmpty { null } else null, party, if (calcTotal != null) calcQ else null, if (useCalc) unit else null,
            if (calcTotal != null) calcP else null, note, todo?.id)
        if (editing != null) {
            // only move payments when the user actually picked another wallet
            val err = app.apply(Ops.updateTransaction(app.ledger, editing.id, common.copy(walletId = if (walletId != usedWallet) walletId else null)))
            if (err != null) errors = mapOf("form" to err) else { app.show(tb("পরিবর্তন সংরক্ষিত হয়েছে", "Changes saved")); app.sheet = null }
            return
        }
        val month = Dates.monthKeyOf(date)
        val limit = app.ledger.budgets.find { it.monthKey == month }?.limit ?: 0
        val before = Accounting.budgetState(limit, Accounting.monthSummary(app.derived, month).expenseTotal)
        val err = app.apply(Ops.addTransaction(app.ledger, common))
        if (err != null) { errors = mapOf("form" to err); return }
        if (paid > 0) app.lastWallet = walletId
        val after = Accounting.budgetState(limit, before.spent + amount)
        if (kind == "expense" && limit > 0 && after.warning == "full" && before.warning != "full")
            app.show(tb("সংরক্ষিত — মাসের বাজেট ছাড়িয়ে গেছে (${money(-after.remaining)} বেশি)", "Saved — the month's budget is exceeded (by ${money(-after.remaining)})"), true)
        else if (kind == "expense" && limit > 0 && after.warning == "eighty" && before.warning == "none")
            app.show(tb("সংরক্ষিত — বাজেটের ৮০% খরচ হয়ে গেছে, আর ${money(after.remaining)} বাকি", "Saved — 80% of the budget is spent, ${money(after.remaining)} left"))
        else app.show(if (kind == "expense") tb("খরচ যোগ হয়েছে", "Expense added") else tb("আয় যোগ হয়েছে", "Income added"))
        if (!again) { app.sheet = null; return }
        added++
        title = ""; amountText = ""; qty = ""; unitPrice = ""; categoryId = ""; paidText = ""; party = ""; dueDate = ""; note = ""
    }

    SheetTitle(app, if (editing != null) tb("লেনদেন সম্পাদনা", "Edit entry") else if (s.direction != null) tb("নতুন বাকি", "New due") else if (todo != null) tb("খরচে লিখুন", "Write as expense") else tb("নতুন হিসাব", "New entry"),
        if (todo != null) tb("“${todo.title}” কেনা হয়ে গেলে খরচ হিসেবে লিখে রাখুন", "Once “${todo.title}” is bought, write it down as an expense")
        else if (added > 0) tb("এই দফায় ${Money.formatNumber(added.toLong())}টি লেখা হয়েছে", "${Money.formatNumber(added.toLong())} written this round") else null)
    errors["form"]?.let { T(it, 14.sp, pal.rose) }
    if (editing == null && todo == null) Segmented(listOf("expense" to tb("খরচ", "Expense"), "income" to tb("আয়", "Income")), kind) { kind = it; categoryId = "" }
    Field(if (useCalc) tb("মোট (মাপ × একক দাম)", "Total (quantity × unit price)") else if (income) tb("কত টাকা এলো", "How much came in") else tb("কত টাকা গেল", "How much went out"),
        if (calcTotal != null) Money.poishaToInput(calcTotal) else amountText, { amountText = it; useCalc = false }, "0", number = true, big = true, error = errors["amount"])
    Chip(tb("মাপ × দাম", "Quantity × price"), useCalc, icon = "calculator") { useCalc = !useCalc }
    if (useCalc) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.weight(1f)) { Field(tb("মাপ", "Quantity"), qty, { qty = it }, number = true) }
        Box(Modifier.weight(1f)) { Field(tb("একক", "Unit"), unit, { unit = it }) }
        Box(Modifier.weight(1f)) { Field(tb("একক দাম", "Unit price"), unitPrice, { unitPrice = it }, number = true) }
    }
    Field(tb("কিসের জন্য", "What for"), title, { title = it })
    T(tb("ক্যাটাগরি", "Category"), 13.sp, pal.muted, true)
    Flow { cats.forEach { c -> Chip(I18n.tn(c.name), c.id == categoryId, hex(c.color), c.icon) { categoryId = c.id } } }
    errors["category"]?.let { T(it, 13.sp, pal.rose) }
    DateField(tb("তারিখ", "Date"), date) { date = it }
    if (editing == null) {
        Segmented(listOf("full" to if (income) tb("পুরো পেয়েছি", "Received") else tb("পুরো দিয়েছি", "Paid"), "partial" to tb("আংশিক", "Partly"), "none" to tb("বাকি", "Due")), mode) { mode = it }
        if (mode == "partial") Field(tb("কত পরিশোধ হলো", "Amount paid"), paidText, { paidText = it }, number = true, error = errors["paid"])
    }
    if ((editing == null && mode != "none") || (editing != null && (app.derived.paidByTx[editing.id] ?: 0) > 0)) WalletPicker(app, if (income) tb("কোন ওয়ালেটে", "Into which wallet") else tb("কোন ওয়ালেট থেকে", "From which wallet"), walletId) { walletId = it }
    errors["wallet"]?.let { T(it, 13.sp, pal.rose) }
    if (showDue) {
        Field(tb("দোকান / ব্যক্তি", "Shop / person"), party, { party = it })
        DateField(tb("শেষ তারিখ", "Due date"), dueDate) { dueDate = it }
        errors["due"]?.let { T(it, 13.sp, pal.rose) }
    }
    Chip(tb("আরও তথ্য", "More details"), more, icon = "chevron-down") { more = !more }
    if (more) {
        if (!showDue) Field(tb("দোকান / ব্যক্তি", "Shop / person"), party, { party = it })
        Field(tb("নোট", "Note"), note, { note = it })
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (editing == null && todo == null) Btn(tb("আরেকটি", "Another"), icon = "plus", style = "outline") { submit(true) }
        Btn(if (editing != null) tb("পরিবর্তন রাখুন", "Save changes") else tb("সংরক্ষণ করুন", "Save"), Modifier.weight(1f), "check") { submit(false) }
    }
}

@Composable
private fun PaySheet(app: AppState, txId: String) {
    val tx = app.ledger.transactions.find { it.id == txId } ?: return
    val remaining = app.derived.remainingOf(tx)
    val income = tx.kind == "income"
    var amount by rememberSaveable { mutableStateOf(Money.poishaToInput(remaining)) }
    var wallet by rememberSaveable { mutableStateOf(app.defaultWallet()) }
    var date by rememberSaveable { mutableStateOf(Dates.today()) }
    var note by rememberSaveable { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    SheetTitle(app, if (income) tr("টাকা পেলাম") else tr("বাকি পরিশোধ"), tr("{0} · মূল {1}", tx.party ?: tx.title, money(tx.amount)))
    Field(if (income) tr("কত পেলেন") else tr("কত পরিশোধ করছেন"), amount, { amount = it }, number = true, big = true, error = error)
    T(tr("বাকি আছে মাত্র {0}", money(remaining)), 13.sp, pal.muted)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Chip(tr("পুরোটা"), false) { amount = Money.poishaToInput(remaining) }
        Chip(tr("অর্ধেক"), false) { amount = Money.poishaToInput(remaining / 2) }
    }
    WalletPicker(app, if (income) tr("কোন ওয়ালেটে জমা") else tr("কোন ওয়ালেট থেকে"), wallet) { wallet = it }
    DateField(tr("তারিখ"), date) { date = it }
    Field(tr("নোট (ঐচ্ছিক)"), note, { note = it })
    Btn(if (income) tr("প্রাপ্তি নিশ্চিত করুন") else tr("পরিশোধ নিশ্চিত করুন"), Modifier.fillMaxWidth(), "check") {
        val p = Money.parseTaka(amount)
        error = if (p == null) tr("পরিমাণ লিখুন") else app.apply(Ops.addPayment(app.ledger, txId, wallet, p, date, note))
        if (error == null) { app.show(if (income) tr("প্রাপ্তি যোগ হয়েছে") else tr("পরিশোধ যোগ হয়েছে")); app.sheet = null }
    }
}

@Composable
private fun HistorySheet(app: AppState, txId: String, share: (String, String, String) -> Unit) {
    val tx = app.ledger.transactions.find { it.id == txId } ?: return
    val payments = app.derived.paymentsByTx[txId].orEmpty()
    val remaining = app.derived.remainingOf(tx)
    SheetTitle(app, tr("পরিশোধের ইতিহাস"), "${tx.party ?: tx.title} · ${tr("মূল")} ${money(tx.amount)} · ${tr("বাকি")} ${money(remaining)}")
    if (payments.isEmpty()) T(tr("এখনো কোনো পরিশোধ হয়নি।"), color = pal.muted)
    payments.forEach { p ->
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Num(money(p.amount), 17.sp)
                T(listOfNotNull(Dates.format(p.date), app.ledger.wallets.find { it.id == p.walletId }?.name?.let { I18n.tn(it) }, p.note).joinToString(" · "), 12.sp, pal.muted)
            }
            IconBtn("close", tr("এই পরিশোধ বাতিল"), pal.rose) {
                app.commit(Ops.setPaymentDeleted(app.ledger, p.id, true))
                app.show(tr("পরিশোধ বাতিল করা হয়েছে"), actionLabel = tr("ফিরিয়ে আনুন")) { app.commit(Ops.setPaymentDeleted(app.ledger, p.id, false)) }
            }
        }
    }
    val due = tx.dueDate
    if (due != null && remaining > 0) Btn(tr("ক্যালেন্ডারে রিমাইন্ডার যোগ করুন"), Modifier.fillMaxWidth(), "calendar", "soft") {
        val label = if (tx.dueDirection == "receivable") tr("পাওনা আদায়") else tr("বাকি পরিশোধ")
        share("hishab-due-$due.ics", "text/calendar", Csv.dueIcs("$label: ${tx.party ?: tx.title}", due, tr("বাকি {0} — হিসাব অ্যাপ", money(remaining))))
    }
}

@Composable
private fun TransferSheet(app: AppState, initial: String?) {
    val wallets = app.ledger.wallets.filter { !it.archived }
    var from by rememberSaveable { mutableStateOf(initial ?: wallets.getOrNull(0)?.id ?: "") }
    var to by rememberSaveable { mutableStateOf(wallets.firstOrNull { it.id != from }?.id ?: "") }
    var amount by rememberSaveable { mutableStateOf("") }
    var date by rememberSaveable { mutableStateOf(Dates.today()) }
    var note by rememberSaveable { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    SheetTitle(app, tr("ওয়ালেট স্থানান্তর"), tr("আয় বা খরচ নয় — মোট ব্যালেন্স অপরিবর্তিত থাকে"))
    if (wallets.size < 2) { T(tr("স্থানান্তরের জন্য অন্তত দুটি ওয়ালেট লাগে")); return }
    Field(tr("কত টাকা সরাবেন"), amount, { amount = it }, "0", number = true, big = true, error = error)
    WalletPicker(app, tr("কোথা থেকে"), from) { from = it }
    WalletPicker(app, tr("কোথায়"), to) { to = it }
    DateField(tr("তারিখ"), date) { date = it }
    Field(tr("নোট (ঐচ্ছিক)"), note, { note = it })
    Btn(tr("স্থানান্তর করুন"), Modifier.fillMaxWidth(), "swap") {
        val p = Money.parseTaka(amount)
        error = if (p == null) tr("পরিমাণ লিখুন") else app.apply(Ops.addTransfer(app.ledger, from, to, p, date, note))
        if (error == null) { app.show(tr("স্থানান্তর সম্পন্ন")); app.sheet = null }
    }
}

@Composable
private fun ColorPicker(value: String, onChange: (String) -> Unit) = Flow {
    Defaults.PALETTE.forEach { c ->
        Box(Modifier.size(40.dp).background(hex(c), androidx.compose.foundation.shape.CircleShape).clickable { onChange(c) }, Alignment.Center) {
            if (c == value) Icon("check", 20.dp, androidx.compose.ui.graphics.Color.White, 2.6f)
        }
    }
}

@Composable
private fun WalletSheet(app: AppState, id: String?) {
    val w = app.ledger.wallets.find { it.id == id }
    var type by rememberSaveable { mutableStateOf(w?.type ?: "cash") }
    var name by rememberSaveable { mutableStateOf(w?.name ?: "") }
    var opening by rememberSaveable { mutableStateOf(Money.poishaToInput(w?.openingPoisha?.let { Math.abs(it) })) }
    var negative by rememberSaveable { mutableStateOf((w?.openingPoisha ?: 0) < 0) }
    var color by rememberSaveable { mutableStateOf(w?.color ?: "#145443") }
    var error by remember { mutableStateOf<String?>(null) }
    SheetTitle(app, if (w != null) tr("ওয়ালেট সম্পাদনা") else tr("নতুন ওয়ালেট"))
    T(tr("ধরন"), 13.sp, pal.muted, true)
    Flow {
        listOf("cash" to tb("নগদ", "Cash"), "bkash" to tb("বিকাশ", "bKash"), "nagad" to tb("নগদ (Nagad)", "Nagad"), "rocket" to tb("রকেট", "Rocket"), "bank" to tb("ব্যাংক", "Bank"), "custom" to tb("অন্যান্য", "Other"))
            .forEach { (v, label) -> Chip(label, type == v, icon = walletIcon(v)) { type = v } }
    }
    Field(tr("নাম"), name, { name = it }, tr("যেমন: বিকাশ (ব্যক্তিগত)"))
    Field(tr("প্রারম্ভিক ব্যালেন্স"), opening, { opening = it }, "0", number = true)
    Chip(tb("ঋণাত্মক", "Negative"), negative) { negative = !negative }
    ColorPicker(color) { color = it }
    error?.let { T(it, 14.sp, pal.rose) }
    Btn(tr("সংরক্ষণ করুন"), Modifier.fillMaxWidth(), "check") {
        val p = if (opening.isBlank()) 0L else Money.parseTaka(opening)
        error = if (p == null) tr("প্রারম্ভিক ব্যালেন্স সঠিক নয়") else app.apply(Ops.saveWallet(app.ledger, id, name, type, if (negative) -p else p, color))
        if (error == null) { app.show(if (w != null) tr("ওয়ালেট হালনাগাদ হয়েছে") else tr("ওয়ালেট যোগ হয়েছে")); app.sheet = null }
    }
    if (w != null) Btn(tr("আর্কাইভ"), Modifier.fillMaxWidth(), "close", "outline") {
        error = app.apply(Ops.setWalletArchived(app.ledger, w.id, true))
        if (error == null) { app.show(tr("ওয়ালেট আর্কাইভ হয়েছে")); app.sheet = null }
    }
}

@Composable
private fun CategorySheet(app: AppState, s: Sheet.CategoryForm) {
    val c = app.ledger.categories.find { it.id == s.id }
    var name by rememberSaveable { mutableStateOf(c?.name ?: "") }
    var icon by rememberSaveable { mutableStateOf(c?.icon ?: "") }
    var color by rememberSaveable { mutableStateOf(c?.color ?: Defaults.PALETTE[0]) }
    var allIcons by rememberSaveable { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val shown = icon.ifEmpty { Icons.suggest(name) ?: "tag" }
    SheetTitle(app, if (c != null) tb("ক্যাটাগরি সম্পাদনা", "Edit category") else tb("নতুন ক্যাটাগরি", "New category"))
    Field(tb("নাম", "Name"), name, { name = it }, error = error)
    Row(verticalAlignment = Alignment.CenterVertically) { Dab(shown, hex(color), 56.dp); Spacer(Modifier.width(12.dp)); Chip(tb("আইকন বাছুন", "Choose an icon"), allIcons) { allIcons = !allIcons } }
    if (allIcons) Flow { IconPaths.names.forEach { n -> Box(Modifier.clickable(onClickLabel = n) { icon = n }) { Dab(n, hex(if (n == shown) color else "#8A948E"), 46.dp) } } }
    ColorPicker(color) { color = it }
    Btn(tb("সংরক্ষণ করুন", "Save"), Modifier.fillMaxWidth(), "check") {
        error = app.apply(Ops.saveCategory(app.ledger, s.id, name, c?.kind ?: s.kind, color, shown))
        if (error == null) app.sheet = null
    }
}

@Composable
private fun TodoSheet(app: AppState, id: String?) {
    val t = app.ledger.todos.find { it.id == id }
    val cats = app.ledger.categories.filter { it.kind == "expense" && !it.archived }
    var title by rememberSaveable { mutableStateOf(t?.title ?: "") }
    var qty by rememberSaveable { mutableStateOf(Money.milliToInput(t?.qtyMilli)) }
    var unit by rememberSaveable { mutableStateOf(t?.unit ?: "") }
    var estimate by rememberSaveable { mutableStateOf(Money.poishaToInput(t?.estimate)) }
    var cat by rememberSaveable { mutableStateOf(t?.categoryId ?: cats.firstOrNull()?.id ?: "") }
    var priority by rememberSaveable { mutableStateOf(t?.priority ?: "normal") }
    var due by rememberSaveable { mutableStateOf(t?.dueDate ?: "") }
    var error by remember { mutableStateOf<String?>(null) }
    SheetTitle(app, if (t != null) tb("আইটেম সম্পাদনা", "Edit item") else tb("নতুন আইটেম", "New item"))
    Field(tb("কী কিনতে হবে", "What to buy"), title, { title = it }, error = error)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.weight(1f)) { Field(tb("মাপ", "Quantity"), qty, { qty = it }, number = true) }
        Box(Modifier.weight(1f)) { Field(tb("একক", "Unit"), unit, { unit = it }) }
    }
    Field(tb("আনুমানিক দাম", "Estimated price"), estimate, { estimate = it }, number = true)
    Flow { cats.forEach { c -> Chip(I18n.tn(c.name), c.id == cat, hex(c.color), c.icon) { cat = c.id } } }
    Segmented(listOf("low" to tb("পরে", "Later"), "normal" to tb("সাধারণ", "Normal"), "high" to tb("জরুরি", "Urgent")), priority) { priority = it }
    DateField(tb("কবে লাগবে (ঐচ্ছিক)", "Needed by (optional)"), due) { due = it }
    Btn(tb("সংরক্ষণ করুন", "Save"), Modifier.fillMaxWidth(), "check") {
        val q = if (qty.isBlank()) null else Money.parseQuantity(qty)
        val e = if (estimate.isBlank()) null else Money.parseTaka(estimate)
        error = if (qty.isNotBlank() && q == null) tb("মাপ সঠিক নয়", "The quantity is not valid")
        else if (estimate.isNotBlank() && e == null) tb("দাম সঠিক নয়", "The price is not valid")
        else app.apply(Ops.saveTodo(app.ledger, id, title, q, unit, e, cat, priority, due.ifEmpty { null }))
        if (error == null) app.sheet = null
    }
}

@Composable
private fun BudgetSheet(app: AppState, s: Sheet.BudgetForm) {
    val cat = app.ledger.categories.find { it.id == s.categoryId }
    val current = if (cat == null) app.ledger.budgets.find { it.monthKey == s.month }?.limit
    else app.ledger.categoryBudgets.find { it.monthKey == s.month && it.categoryId == cat.id }?.limit
    var text by rememberSaveable { mutableStateOf(Money.poishaToInput(current?.takeIf { it > 0 })) }
    var error by remember { mutableStateOf<String?>(null) }
    fun set(v: Long) {
        app.commit(if (cat == null) Ops.setBudget(app.ledger, s.month, v) else Ops.setCategoryBudget(app.ledger, s.month, cat.id, v))
        app.sheet = null
    }
    SheetTitle(app, if (cat == null) tb("মাসের বাজেট", "Monthly budget") else I18n.tn(cat.name), Dates.monthLabel(s.month))
    Field(tb("সীমা", "Limit"), text, { text = it }, "0", number = true, big = true, error = error)
    Btn(tb("সংরক্ষণ করুন", "Save"), Modifier.fillMaxWidth(), "check") {
        val p = Money.parseTaka(text)
        if (p == null) error = tr("পরিমাণ লিখুন") else set(p)
    }
    if ((current ?: 0) > 0) Btn(tb("সীমা তুলে দিন", "Remove the limit"), Modifier.fillMaxWidth(), "trash", "outline") { set(0) }
}

@Composable
private fun InsightSheet(app: AppState, categoryId: String) {
    val c = app.derived.catById[categoryId]
    val items = Accounting.itemInsights(app.derived, categoryId, app.month)
    SheetTitle(app, I18n.tn(c?.name), Dates.monthLabel(app.month))
    items.forEach { i ->
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                T(i.title, bold = true)
                T(tb("${Money.formatNumber(i.count.toLong())} বার · গড় ${money(i.average)}", "${Money.formatNumber(i.count.toLong())} times · average ${money(i.average)}"), 12.sp, pal.muted)
            }
            Num(money(i.amount))
        }
    }
}
