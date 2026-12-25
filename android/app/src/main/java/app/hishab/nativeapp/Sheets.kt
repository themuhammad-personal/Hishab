package app.hishab.nativeapp

import android.app.DatePickerDialog
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hishab.core.*
import java.time.LocalDate

@Composable fun ChoiceField(label: String, value: String, options: List<Pair<String, String>>, onChange: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(vertical = 7.dp)) {
        if (label.isNotBlank()) HText(label, Modifier.padding(bottom = 5.dp), 13, MaterialTheme.colorScheme.onSurfaceVariant, FontWeight.SemiBold)
        Box {
            OutlinedButton({ expanded = true }, Modifier.fillMaxWidth().heightIn(min = 48.dp), shape = RoundedCornerShape(13.dp)) { HText(options.find { it.first == value }?.second ?: "বেছে নিন", Modifier.weight(1f), 15, lines = 2); HIcon("chevron-down", 18) }
            DropdownMenu(expanded, { expanded = false }, Modifier.heightIn(max = 330.dp).fillMaxWidth(.83f)) { options.forEach { (id, text) -> DropdownMenuItem(text = { HText(text, size = 15) }, onClick = { onChange(id); expanded = false }) } }
        }
    }
}

@Composable fun InputField(label: String, value: String, onChange: (String) -> Unit, numeric: Boolean = false, max: Int = 300, singleLine: Boolean = true) {
    OutlinedTextField(value, { onChange(it.take(max)) }, Modifier.fillMaxWidth().padding(vertical = 5.dp), label = { HText(label, size = 13) },
        keyboardOptions = KeyboardOptions(keyboardType = if (numeric) KeyboardType.Decimal else KeyboardType.Text), singleLine = singleLine, maxLines = if (singleLine) 1 else 4, shape = RoundedCornerShape(14.dp), textStyle = TextStyle(fontFamily = Hind, fontSize = 16.sp))
}
@Composable fun AmountEntry(label: String, value: String, change: (String) -> Unit, steps: List<Long> = listOf(50, 100, 500, 1000)) {
    val store = LocalStore.current
    Column(Modifier.fillMaxWidth()) {
        HText(label, Modifier.padding(bottom = 5.dp), 13, MaterialTheme.colorScheme.onSurfaceVariant, FontWeight.SemiBold)
        OutlinedTextField(value, { change(it.take(30)) }, Modifier.fillMaxWidth(), prefix = { Text("৳", fontFamily = Figures, fontSize = 28.sp, color = MaterialTheme.colorScheme.primary) }, placeholder = { Text(Money.localize("0", store.settings.digits), fontFamily = Figures, fontSize = 38.sp) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), textStyle = TextStyle(fontFamily = Figures, fontSize = 37.sp, color = MaterialTheme.colorScheme.onSurface), shape = RoundedCornerShape(17.dp))
        if (steps.isNotEmpty()) Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(7.dp)) { steps.forEach { amount -> OutlinedButton({ runCatching { Math.addExact(Money.parseTaka(value) ?: 0, amount * 100) }.getOrNull()?.takeIf { it <= Money.MAX_INPUT }?.let { change(Money.input(it)) } }, Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 4.dp), shape = CircleShape) { HText("+${Money.localize(amount.toString(), store.settings.digits)}", size = 12) } } }
    }
}
@Composable fun DateEntry(label: String, value: String, change: (String) -> Unit, quick: Boolean = false) {
    val context = LocalContext.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) { InputField(label, value, { change(Money.normalize(it)) }, max = 10) }
        IButton("calendar", "তারিখ দিন") { val day = runCatching { LocalDate.parse(value) }.getOrDefault(LocalDate.now()); DatePickerDialog(context, { _, y, m, d -> change(LocalDate.of(y, m + 1, d).toString()) }, day.year, day.monthValue - 1, day.dayOfMonth).show() }
    }
    if (quick) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { TextButton({ change(LocalDate.now().toString()) }) { HText("আজ") }; TextButton({ change(LocalDate.now().minusDays(1).toString()) }) { HText("গতকাল") } }
}
@OptIn(ExperimentalLayoutApi::class)
@Composable fun CategoryGrid(kind: String, value: String, change: (String) -> Unit) {
    val cats = LocalStore.current.ledger.categories.filter { it.kind == kind && (!it.archived || it.id == value) }
    HText("ক্যাটাগরি", Modifier.padding(top = 8.dp, bottom = 7.dp), 13, MaterialTheme.colorScheme.onSurfaceVariant, FontWeight.SemiBold)
    cats.chunked(4).forEach { row -> Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        row.forEach { c -> Column(Modifier.weight(1f).clip(RoundedCornerShape(13.dp)).background(if (value == c.id) MaterialTheme.colorScheme.primaryContainer.copy(alpha = .6f) else Color.Transparent).clickable { change(c.id) }.padding(vertical = 8.dp, horizontal = 1.dp), horizontalAlignment = Alignment.CenterHorizontally) { Token(c.icon, hex(c.color), 42); HText(c.name, Modifier.padding(top = 5.dp), 11, if (value == c.id) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant, if (value == c.id) FontWeight.SemiBold else FontWeight.Normal, lines = 2, style = LocalTextStyle.current.copy(textAlign = androidx.compose.ui.text.style.TextAlign.Center)) } }; repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
    } }
}

private class DraftValues(private val store: NativeStore, val prefix: String) {
    fun get(key: String, initial: String = ""): String = store.drafts[prefix + key] ?: initial
    fun set(key: String, value: String) = store.draft(prefix + key, value)
    fun clear() = store.clearDraft(prefix)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun LedgerSheet(request: SheetRequest, month: String, close: () -> Unit, ask: (ConfirmRequest) -> Unit, calendar: (String, String, String) -> Unit) {
    val store = LocalStore.current; var type by remember(request) { mutableStateOf(if (request.type == "repeat") "entry" else request.type) }
    val tx = store.ledger.transactions.find { it.id == request.id }; val repeat = request.type == "repeat"
    val title = when (type) { "entry" -> if (repeat) "আবার লিখুন" else if (tx != null) "লেনদেন সম্পাদনা" else if (request.direction != null) "নতুন বাকি" else if (request.todoId != null) "খরচে লিখুন" else "নতুন হিসাব"; "pay" -> if (tx?.kind == "income") "টাকা পেলাম" else "বাকি পরিশোধ"; "history" -> "পরিশোধের ইতিহাস"; "transfer" -> "ওয়ালেট স্থানান্তর"; "wallet" -> if (request.id == null) "নতুন ওয়ালেট" else "ওয়ালেট সম্পাদনা"; "category" -> if (request.id == null) "নতুন ক্যাটাগরি" else "ক্যাটাগরি সম্পাদনা"; "todo" -> if (request.id == null) "কেনার তালিকায় যোগ" else "আইটেম সম্পাদনা"; "budget" -> "মাসিক বাজেট"; "insight" -> store.ledger.categories.find { it.id == request.id }?.name ?: "ক্যাটাগরি"; else -> tx?.title ?: "লেনদেন" }
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = close, sheetState = state, containerColor = MaterialTheme.colorScheme.background, dragHandle = { BottomSheetDefaults.DragHandle() }) {
        Column(Modifier.fillMaxWidth().fillMaxHeight(.93f).imePadding().padding(horizontal = 20.dp)) {
            Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) { HText(title, Modifier.weight(1f), 23, MaterialTheme.colorScheme.primary, FontWeight.SemiBold); IButton("close", "বন্ধ", onClick = close) }
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(bottom = 26.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                store.error?.let { HText(it, Modifier.fillMaxWidth().background(Rose.copy(alpha = .1f), RoundedCornerShape(12.dp)).padding(12.dp), 14, Rose) }
                when (type) {
                    "entry" -> EntryForm(request, if (repeat) null else tx, if (repeat) tx else null, close)
                    "pay" -> if (tx != null) PayForm(tx, close)
                    "history" -> if (tx != null) HistoryContent(tx, ask, calendar)
                    "transfer" -> TransferForm(request.id, close)
                    "wallet" -> WalletForm(request.id, close)
                    "category" -> CategoryForm(request.id, request.kind, close)
                    "todo" -> TodoForm(request.id, close)
                    "budget" -> BudgetForm(month, request.id, close)
                    "insight" -> InsightContent(request.id ?: "", month)
                    "txactions" -> if (tx != null) {
                        MoneyText(tx.amount, 37, if (tx.kind == "income") Leaf else MaterialTheme.colorScheme.onSurface)
                        HText(DateText.date(tx.date, store.settings)); tx.note?.let { HText(it, size = 14) }
                        HButton("লেনদেন সম্পাদনা", "edit", Modifier.fillMaxWidth()) { type = "entry" }
                        HButton("পরিশোধের ইতিহাস", "clock", Modifier.fillMaxWidth(), secondary = true) { type = "history" }
                        if (remainingOf(store.derived, tx) > 0 && tx.dueDirection != null) HButton(if (tx.kind == "income") "টাকা পেলাম" else "পরিশোধ করুন", "check", Modifier.fillMaxWidth()) { type = "pay" }
                        HButton("লেনদেন মুছে ফেলা", "trash", Modifier.fillMaxWidth(), secondary = true) { ask(ConfirmRequest("লেনদেনটি মুছবেন?", "ওয়ালেট ও মাসের হিসাব থেকে এর প্রভাব সরে যাবে; ফেরানো যাবে।") { if (store.save { Munshi.apply(it, Voucher("delete", txId = tx.id)) }) close() }) }
                    }
                }
            }
        }
    }
}

@Composable private fun EntryForm(request: SheetRequest, editing: Tx?, repeated: Tx?, close: () -> Unit) {
    val store = LocalStore.current; val l = store.ledger; val todo = l.todos.find { it.id == request.todoId }
    val values = remember(request) { DraftValues(store, "entry:${request.id ?: request.todoId ?: "new"}:") }
    val initialKind = editing?.kind ?: repeated?.kind ?: if (request.direction == "receivable") "income" else request.kind
    val kind = values.get("kind", initialKind); val income = kind == "income"
    val title = values.get("title", editing?.title ?: repeated?.title ?: todo?.title ?: "")
    val amount = values.get("amount", Money.input(editing?.amount ?: repeated?.amount ?: todo?.estimate))
    val category = values.get("category", editing?.categoryId ?: repeated?.categoryId ?: todo?.categoryId ?: "")
    val date = values.get("date", editing?.date ?: LocalDate.now().toString())
    val wallet = values.get("wallet", editing?.walletId ?: l.wallets.find { !it.archived }?.id ?: "")
    val mode = values.get("mode", if (request.direction != null) "none" else "full")
    val paid = values.get("paid"); val party = values.get("party", editing?.party ?: ""); val dueDate = values.get("due", editing?.dueDate ?: ""); val note = values.get("note", editing?.note ?: "")
    val calc = values.get("calc", if (editing?.unitPrice != null) "yes" else "no") == "yes"
    val qty = values.get("qty", Money.milliInput(editing?.qtyMilli ?: todo?.qtyMilli)); val unit = values.get("unit", editing?.unit ?: todo?.unit ?: "কেজি"); val unitPrice = values.get("unitPrice", Money.input(editing?.unitPrice))
    val q = Money.parseQuantity(qty); val p = Money.parseTaka(unitPrice); val total = if (calc && q != null && p != null) Money.lineTotal(q, p) else if (calc) null else Money.parseTaka(amount)
    val paidAmount = if (editing != null) 0L else if (mode == "full") total ?: 0 else if (mode == "partial") Money.parseTaka(paid) ?: -1 else 0L
    val due = if (editing != null) editing.dueDirection != null else total != null && paidAmount < total
    fun submit(again: Boolean) {
        val result = runCatching {
            require(total != null && total > 0) { "পরিমাণ লিখুন" }; require(category.isNotBlank()) { "ক্যাটাগরি বেছে নিন" }
            if (calc) require(q != null && p != null) { "মাপ ও একক দাম সঠিক নয়" }
            if (editing == null && mode == "partial") require(paidAmount > 0 && paidAmount < total) { "আংশিক পরিশোধ মোট পরিমাণের কম হতে হবে" }
            val before = monthSummary(store.derived, date.take(7)).expenseTotal
            val ok = if (editing != null) store.save { Mutations.update(it, editing.copy(title = title.trim().ifBlank { l.categories.find { c -> c.id == category }?.name ?: "" }, amount = total, categoryId = category, date = date, party = party.ifBlank { null }, dueDate = dueDate.ifBlank { null }, note = note.ifBlank { null }, qtyMilli = if (calc) q else null, unit = if (calc) unit else null, unitPrice = if (calc) p else null)) }
            else store.save { Mutations.add(it, NewTx(kind, title, total, category, if (paidAmount > 0) wallet else null, date, paidAmount, party.ifBlank { null }, if (due) dueDate.ifBlank { null } else null, note.ifBlank { null }, if (calc) q else null, if (calc) unit else null, if (calc) p else null, todo?.id)) }
            if (ok) {
                values.clear()
                val limit = l.budgets.find { it.monthKey == date.take(7) }?.limit ?: 0
                if (kind == "expense" && limit > 0 && budgetState(limit, before).warning != budgetState(limit, before + total).warning) store.message = if (before + total >= limit) "সংরক্ষিত হয়েছে, মাসের বাজেট ছাড়িয়ে গেছে" else "সংরক্ষিত হয়েছে, বাজেটের ৮০% খরচ হয়ে গেছে"
                if (again) { values.set("kind", kind); values.set("date", date); values.set("wallet", wallet) } else close()
            }
        }
        result.exceptionOrNull()?.let { store.error = it.message ?: "সংরক্ষণ হয়নি" }
    }
    if (editing == null && todo == null) Segments(kind, listOf("expense" to "খরচ", "income" to "আয়")) { values.set("kind", it); values.set("category", "") }
    AmountEntry(if (income) "কত টাকা এলো" else "কত টাকা গেল", amount, { values.set("amount", it) })
    TextButton({ values.set("calc", if (calc) "no" else "yes") }) { HText(if (calc) "সরাসরি পরিমাণ লিখব" else "মাপ × একক দাম দিয়ে হিসাব করব", size = 13) }
    if (calc) { InputField("মাপ", qty, { values.set("qty", it) }, numeric = true); ChoiceField("একক", unit, Defaults.units.map { it to it }) { values.set("unit", it) }; InputField("একক দাম", unitPrice, { values.set("unitPrice", it) }, numeric = true); MoneyText(total ?: 0, 27) }
    InputField("কী বাবদ", title, { values.set("title", it) }, max = 80)
    if (editing == null) {
        val suggestions = store.derived.active.filter { it.kind == kind && (title.isBlank() || it.title.contains(title, ignoreCase = true)) }.groupBy { it.title }.values.sortedByDescending { it.size }.take(4)
        if (suggestions.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) { suggestions.forEach { list -> val tx = list.maxBy { it.createdAt }; OutlinedButton({ values.set("title", tx.title); values.set("category", tx.categoryId); if (amount.isBlank()) values.set("amount", Money.input(tx.amount)) }, contentPadding = PaddingValues(horizontal = 10.dp)) { HText(tx.title, size = 12) } } }
    }
    CategoryGrid(kind, category) { values.set("category", it) }
    DateEntry("তারিখ", date, { values.set("date", it) }, editing == null)
    if (editing == null) {
        HText(if (income) "টাকা কি পেয়েছেন?" else "টাকা কি দিয়েছেন?", size = 14, weight = FontWeight.SemiBold)
        Segments(mode, listOf("full" to if (income) "পুরো পেয়েছি" else "পুরো দিয়েছি", "partial" to "আংশিক", "none" to "বাকি")) { values.set("mode", it) }
        if (mode == "partial") InputField(if (income) "এখন কত পেয়েছেন" else "এখন কত দিয়েছেন", paid, { values.set("paid", it) }, numeric = true)
        if (mode != "none") ChoiceField(if (income) "কোন ওয়ালেটে জমা" else "কোন ওয়ালেট থেকে", wallet, l.wallets.filterNot { it.archived }.map { it.id to "${it.name} · ${Money.format(store.derived.balances[it.id] ?: 0, store.settings.digits)}" }) { values.set("wallet", it) }
        if (total != null && total > 0) HText(if (due) "বাকি থাকবে ${Money.format((total - paidAmount).coerceAtLeast(0), store.settings.digits)}। মাসে পুরোটা ধরা হবে, ওয়ালেট বদলাবে শুধু প্রকৃত পরিশোধে।" else "ওয়ালেট ${if (income) "বাড়বে" else "কমবে"} ${Money.format(total, store.settings.digits)}।", size = 13, color = MaterialTheme.colorScheme.onSurfaceVariant)
    } else HText("পরিশোধ হয়েছে ${Money.format(store.derived.paidByTx[editing.id] ?: 0, store.settings.digits)}। পরিশোধ বদলাতে বাকির ইতিহাস ব্যবহার করুন।", size = 13)
    InputField(if (due) if (income) "কার কাছে পাবেন" else "কোন দোকান / কাকে দেবেন" else "দোকান / ব্যক্তি (ঐচ্ছিক)", party, { values.set("party", it) }, max = 60)
    if (due) DateEntry(if (income) "কবে পাওয়ার কথা" else "কবে পরিশোধ করবেন", dueDate, { values.set("due", it) })
    InputField("নোট (ঐচ্ছিক)", note, { values.set("note", it) }, singleLine = false)
    Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) { if (editing == null && todo == null) HButton("আরেকটি", "plus", secondary = true) { submit(true) }; HButton(if (editing != null) "পরিবর্তন রাখুন" else "সংরক্ষণ করুন", "check", Modifier.weight(1f)) { submit(false) } }
}

@Composable private fun PayForm(tx: Tx, close: () -> Unit) {
    val store = LocalStore.current; val remaining = remainingOf(store.derived, tx); val values = remember(tx.id) { DraftValues(store, "pay:${tx.id}:") }
    val amount = values.get("amount", Money.input(remaining)); val wallet = values.get("wallet", store.ledger.wallets.firstOrNull { !it.archived }?.id ?: ""); val date = values.get("date", LocalDate.now().toString()); val note = values.get("note")
    HText("${tx.party ?: tx.title} · মূল ${Money.format(tx.amount, store.settings.digits)}", size = 14)
    AmountEntry(if (tx.kind == "income") "কত পেলেন" else "কত পরিশোধ করছেন", amount, { values.set("amount", it) }, emptyList())
    Row { TextButton({ values.set("amount", Money.input(remaining)) }) { HText("পুরোটা") }; if (remaining >= 200) TextButton({ values.set("amount", Money.input(remaining / 2)) }) { HText("অর্ধেক") } }
    ChoiceField("ওয়ালেট", wallet, store.ledger.wallets.filterNot { it.archived }.map { it.id to "${it.name}: ${Money.format(store.derived.balances[it.id] ?: 0, store.settings.digits)}" }) { values.set("wallet", it) }
    DateEntry("তারিখ", date, { values.set("date", it) }); InputField("নোট (ঐচ্ছিক)", note, { values.set("note", it) }, max = 120)
    val parsed = Money.parseTaka(amount) ?: 0; val balance = store.derived.balances[wallet] ?: 0
    SurfaceBlock { HText("আগে → পরে", weight = FontWeight.SemiBold); HText("বাকি: ${Money.format(remaining, store.settings.digits)} → ${Money.format(maxOf(remaining - parsed, 0), store.settings.digits)}", size = 14); HText("ওয়ালেট: ${Money.format(balance, store.settings.digits)} → ${Money.format(balance + if (tx.kind == "income") parsed else -parsed, store.settings.digits)}", size = 14); HText("মাসের আয়-খরচ অপরিবর্তিত থাকবে।", size = 12) }
    HButton(if (tx.kind == "income") "প্রাপ্তি নিশ্চিত করুন" else "পরিশোধ নিশ্চিত করুন", "check", Modifier.fillMaxWidth().padding(top = 12.dp), enabled = parsed > 0 && parsed <= remaining) { if (store.save { Mutations.pay(it, Payment(txId = tx.id, walletId = wallet, amount = parsed, date = date, note = note.ifBlank { null }, updatedAt = now())) }) { values.clear(); close() } }
}

@Composable private fun HistoryContent(tx: Tx, ask: (ConfirmRequest) -> Unit, calendar: (String, String, String) -> Unit) {
    val store = LocalStore.current; val d = store.derived; val remaining = remainingOf(d, tx); val pays = d.paymentsByTx[tx.id].orEmpty().sortedWith(compareBy<Payment> { it.date }.thenBy { it.createdAt })
    SurfaceBlock { HText(tx.party ?: tx.title, size = 19, weight = FontWeight.SemiBold); HText("মূল ${Money.format(tx.amount, store.settings.digits)} · পরিশোধ ${Money.format(paidOf(d, tx), store.settings.digits)}", size = 13); HText("বাকি", size = 13); MoneyText(remaining, 30) }
    if (pays.isEmpty()) Empty("এখনো কোনো পরিশোধ হয়নি।", art = "clock")
    pays.forEach { p -> Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) { Column(Modifier.weight(1f)) { MoneyText(p.amount, 20); HText("${DateText.date(p.date, store.settings)} · ${store.ledger.wallets.find { it.id == p.walletId }?.name ?: ""}", size = 12); p.note?.let { HText(it, size = 12) } }; IButton("undo", "এই পরিশোধ বাতিল", Rose) { ask(ConfirmRequest("পরিশোধটি বাতিল করবেন?", "পরিমাণ আবার বাকিতে ফিরে যাবে এবং ওয়ালেটের ব্যালেন্স আগের অবস্থায় আসবে।") { store.save { l -> l.copy(payments = l.payments.map { if (it.id == p.id) it.copy(deletedAt = now(), updatedAt = now()) else it }) } }) } }; HorizontalDivider() }
    if (tx.dueDate != null && remaining > 0) HButton("ক্যালেন্ডারে রিমাইন্ডার যোগ করুন", "calendar", Modifier.fillMaxWidth(), secondary = true) { calendar("${if (tx.kind == "income") "পাওনা আদায়" else "বাকি পরিশোধ"}: ${tx.party ?: tx.title}", tx.dueDate!!, "বাকি ${Money.format(remaining, store.settings.digits)} - হিসাব") }
}

@Composable private fun TransferForm(from: String?, close: () -> Unit) {
    val store = LocalStore.current; val wallets = store.ledger.wallets.filterNot { it.archived }; val values = remember { DraftValues(store, "transfer:new:") }
    val fromId = values.get("from", from ?: wallets.firstOrNull()?.id ?: ""); val toId = values.get("to", wallets.firstOrNull { it.id != fromId }?.id ?: ""); val amount = values.get("amount"); val date = values.get("date", LocalDate.now().toString()); val note = values.get("note")
    HText("আয় বা খরচ নয়, মোট ব্যালেন্স অপরিবর্তিত থাকে", size = 14)
    AmountEntry("কত টাকা সরাবেন", amount, { values.set("amount", it) }, listOf(500, 1000, 5000))
    ChoiceField("কোথা থেকে", fromId, wallets.map { it.id to it.name }) { values.set("from", it); if (it == toId) values.set("to", "") }
    ChoiceField("কোথায়", toId, wallets.filter { it.id != fromId }.map { it.id to it.name }) { values.set("to", it) }
    DateEntry("তারিখ", date, { values.set("date", it) }); InputField("নোট (ঐচ্ছিক)", note, { values.set("note", it) }, max = 120)
    val parsed = Money.parseTaka(amount) ?: 0
    if (parsed > 0) SurfaceBlock { HText("আগে → পরে", weight = FontWeight.SemiBold); HText("${Money.format(store.derived.balances[fromId] ?: 0, store.settings.digits)} → ${Money.format((store.derived.balances[fromId] ?: 0) - parsed, store.settings.digits)}", size = 14); HText("${Money.format(store.derived.balances[toId] ?: 0, store.settings.digits)} → ${Money.format((store.derived.balances[toId] ?: 0) + parsed, store.settings.digits)}", size = 14) }
    HButton("স্থানান্তর করুন", "swap", Modifier.fillMaxWidth(), enabled = parsed > 0 && toId.isNotEmpty() && fromId != toId) { if (store.save { Mutations.transfer(it, Transfer(fromWalletId = fromId, toWalletId = toId, amount = parsed, date = date, note = note.ifBlank { null }, updatedAt = now())) }) { values.clear(); close() } }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable private fun Palette(value: String, change: (String) -> Unit) {
    HText("রং", size = 13, weight = FontWeight.SemiBold)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) { Defaults.palette.forEach { color -> Box(Modifier.size(42.dp).clip(CircleShape).background(hex(color)).border(if (color == value) 3.dp else 0.dp, MaterialTheme.colorScheme.onSurface, CircleShape).clickable { change(color) }, contentAlignment = Alignment.Center) { if (color == value) HIcon("check", 21, Color.White) } } }
}
@Composable private fun WalletForm(id: String?, close: () -> Unit) {
    val store = LocalStore.current; val w = store.ledger.wallets.find { it.id == id }; val values = remember(id) { DraftValues(store, "wallet:${id ?: "new"}:") }
    val name = values.get("name", w?.name ?: ""); val type = values.get("type", w?.type ?: "cash"); val opening = values.get("opening", Money.input(w?.openingPoisha)); val color = values.get("color", w?.color ?: Defaults.palette[0])
    SurfaceBlock(color = hex(color).copy(alpha = .14f)) { Token(if (type == "bank") "bank" else "wallet", hex(color)); HText(name.ifBlank { "নতুন ওয়ালেট" }, size = 19, weight = FontWeight.SemiBold); MoneyText(Money.parseTaka(opening) ?: 0, 28) }
    ChoiceField("ধরন", type, listOf("cash" to "নগদ টাকা", "bkash" to "বিকাশ", "nagad" to "নগদ (মোবাইল)", "rocket" to "রকেট", "bank" to "ব্যাংক", "custom" to "অন্য")) { values.set("type", it) }
    InputField("নাম", name, { values.set("name", it) }, max = 40); AmountEntry("প্রারম্ভিক ব্যালেন্স", opening, { values.set("opening", it) }, emptyList()); Palette(color) { values.set("color", it) }
    HButton("সংরক্ষণ করুন", "check", Modifier.fillMaxWidth().padding(top = 15.dp), enabled = name.isNotBlank()) {
        val amount = if (opening.isBlank()) 0L else Money.parseTaka(opening)
        if (amount == null) store.error = "প্রারম্ভিক ব্যালেন্স সঠিক নয়" else {
            val next = (w ?: Wallet(name = name)).copy(name = name.trim(), type = type, openingPoisha = amount, color = color, updatedAt = now())
            if (store.save { l -> l.copy(wallets = if (w == null) l.wallets + next else l.wallets.map { if (it.id == id) next else it }) }) { values.clear(); close() }
        }
    }
    if (w != null) HButton(if (w.archived) "ফিরিয়ে আনুন" else "আর্কাইভ", secondary = true, modifier = Modifier.fillMaxWidth()) { if (store.save { Mutations.archiveWallet(it, w.id, !w.archived) }) { values.clear(); close() } }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable private fun CategoryForm(id: String?, initialKind: String, close: () -> Unit) {
    val store = LocalStore.current; val context = LocalContext.current; val c = store.ledger.categories.find { it.id == id }; val values = remember(id) { DraftValues(store, "category:${id ?: "new"}:") }
    val kind = values.get("kind", c?.kind ?: initialKind); val name = values.get("name", c?.name ?: ""); val color = values.get("color", c?.color ?: Defaults.palette[0]); val icon = values.get("icon", c?.icon ?: "tag")
    val icons = remember { ledgerJson.decodeFromString<Map<String, String>>(context.assets.open("art/icons.json").bufferedReader().use { it.readText() }).keys.toList() }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(15.dp)) { Token(icon, hex(color), 54); HText(name.ifBlank { "ক্যাটাগরির নাম" }, size = 19, weight = FontWeight.SemiBold) }
    if (c == null) Segments(kind, listOf("expense" to "খরচ", "income" to "আয়")) { values.set("kind", it) }
    InputField("নাম", name, { values.set("name", it); if (values.get("picked") != "yes" && c == null) Munshi.category(it, Defaults.emptyLedger().categories)?.let { cat -> values.set("icon", cat.icon) } }, max = 40)
    HText("আইকন", size = 13, weight = FontWeight.SemiBold)
    FlowRow(Modifier.fillMaxWidth().heightIn(max = 260.dp).verticalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) { icons.forEach { candidate -> Box(Modifier.size(44.dp).clip(CircleShape).background(if (candidate == icon) MaterialTheme.colorScheme.primaryContainer else Color.Transparent).clickable { values.set("icon", candidate); values.set("picked", "yes") }, contentAlignment = Alignment.Center) { HIcon(candidate, 21) } } }
    Palette(color) { values.set("color", it) }
    HButton("সংরক্ষণ করুন", "check", Modifier.fillMaxWidth().padding(top = 15.dp), enabled = name.isNotBlank()) {
        val next = (c ?: Category(name = name, kind = kind, sortOrder = store.ledger.categories.size)).copy(name = name.trim(), color = color, icon = icon, updatedAt = now())
        if (store.save { l -> l.copy(categories = if (c == null) l.categories + next else l.categories.map { if (it.id == id) next else it }) }) { values.clear(); close() }
    }
}

@Composable private fun TodoForm(id: String?, close: () -> Unit) {
    val store = LocalStore.current; val todo = store.ledger.todos.find { it.id == id }; val values = remember(id) { DraftValues(store, "todo:${id ?: "new"}:") }
    val title = values.get("title", todo?.title ?: ""); val qty = values.get("qty", Money.milliInput(todo?.qtyMilli)); val unit = values.get("unit", todo?.unit ?: "কেজি"); val estimate = values.get("estimate", Money.input(todo?.estimate)); val priority = values.get("priority", todo?.priority ?: "normal"); val cat = values.get("category", todo?.categoryId ?: store.ledger.categories.first { it.kind == "expense" && !it.archived }.id); val date = values.get("due", todo?.dueDate ?: "")
    InputField("কী কিনতে হবে", title, { values.set("title", it) }, max = 80); InputField("পরিমাণ", qty, { values.set("qty", it) }, numeric = true); ChoiceField("একক", unit, Defaults.units.map { it to it }) { values.set("unit", it) }; InputField("আনুমানিক মোট দাম", estimate, { values.set("estimate", it) }, numeric = true)
    HText("অগ্রাধিকার", size = 13, weight = FontWeight.SemiBold); Segments(priority, listOf("low" to "কম", "normal" to "সাধারণ", "high" to "জরুরি")) { values.set("priority", it) }; CategoryGrid("expense", cat) { values.set("category", it) }; DateEntry("কবের মধ্যে (ঐচ্ছিক)", date, { values.set("due", it) })
    HButton("সংরক্ষণ করুন", "check", Modifier.fillMaxWidth(), enabled = title.isNotBlank()) {
        val q = if (qty.isBlank()) null else Money.parseQuantity(qty); val e = if (estimate.isBlank()) null else Money.parseTaka(estimate)
        if (qty.isNotBlank() && q == null) store.error = "পরিমাণ সঠিক নয়" else if (estimate.isNotBlank() && e == null) store.error = "আনুমানিক দাম সঠিক নয়" else if (date.isNotBlank() && !validDate(date)) store.error = "তারিখ সঠিক নয়" else {
            val next = (todo ?: Todo(title = title.trim(), categoryId = cat)).copy(title = title.trim(), categoryId = cat, qtyMilli = q, unit = unit, estimate = e, priority = priority, dueDate = date.ifBlank { null }, updatedAt = now())
            if (store.save { l -> l.copy(todos = if (todo == null) l.todos + next else l.todos.map { if (it.id == id) next else it }) }) { values.clear(); close() }
        }
    }
}

@Composable private fun BudgetForm(month: String, category: String?, close: () -> Unit) {
    val store = LocalStore.current; val existing = if (category == null) store.ledger.budgets.find { it.monthKey == month }?.limit else store.ledger.categoryBudgets.find { it.monthKey == month && it.categoryId == category }?.limit
    val values = remember(month, category) { DraftValues(store, "budget:$month:${category ?: "all"}:") }; val amount = values.get("amount", Money.input(existing))
    HText(DateText.month(month, store.settings), size = 17); if (category != null) HText(store.ledger.categories.find { it.id == category }?.name ?: "", size = 18, weight = FontWeight.SemiBold)
    AmountEntry("সীমা", amount, { values.set("amount", it) }, if (category == null) listOf(1000, 5000, 10000) else listOf(500, 1000, 5000))
    HText("৮০% ও ১০০%-এ সতর্ক করা হবে; খরচ আটকানো হবে না। বাকিসহ মোট খরচ ধরা হয়।", size = 14, color = MaterialTheme.colorScheme.onSurfaceVariant)
    HButton("সংরক্ষণ করুন", "check", Modifier.fillMaxWidth()) { val value = Money.parseTaka(amount); if (value == null || value <= 0) store.error = "সীমা শূন্যের বেশি হতে হবে" else if (store.save { Mutations.budget(it, month, category, value) }) { values.clear(); close() } }
    if (existing != null && existing > 0) HButton("সরান", "trash", Modifier.fillMaxWidth(), secondary = true) { if (store.save { Mutations.budget(it, month, category, 0) }) { values.clear(); close() } }
}
@Composable private fun InsightContent(category: String, month: String) {
    val store = LocalStore.current; val rows = itemInsights(store.derived, category, month)
    HText("${DateText.month(month, store.settings)} · আইটেম অনুযায়ী", size = 14)
    if (rows.isEmpty()) Empty("এই মাসে কোনো লেনদেন নেই।", art = "chart")
    rows.forEach { row -> Row(Modifier.fillMaxWidth().padding(vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) { Column(Modifier.weight(1f)) { HText(row.title, size = 18, weight = FontWeight.SemiBold); HText("${Money.localize(row.count.toString(), store.settings.digits)} বার · গড় ${Money.format(row.average, store.settings.digits)}", size = 13) }; MoneyText(row.amount, 21) }; HorizontalDivider() }
}