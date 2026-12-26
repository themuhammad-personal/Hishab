package app.hishab

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hishab.core.*
import java.util.concurrent.Executors

/** Loads the bundled ONNX model once, on a background thread. */
object Model {
    private val io = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private var model: BigModel? = null

    private fun load(app: android.content.Context) = model ?: BigModel(app.assets.open("model/model_int8.onnx").readBytes(),
        app.assets.open("model/vocab.json").bufferedReader().readText()).also { model = it }

    /**
     * Reads both models before the first sentence needs them. The small one is parsed on its own
     * thread: without this the first send parses it on the screen's thread and the panel freezes.
     */
    fun warm(context: Context) {
        warmSmall()
        val app = context.applicationContext
        io.execute { runCatching { load(app) } }
    }

    fun warmSmall() = kotlin.concurrent.thread { runCatching { SmallModel.classify("আজ বাজারে ৫০০ টাকা খরচ"); Dialogue.starters() } }

    fun guess(context: Context, text: String, done: (Pair<String, Double>?) -> Unit) {
        val app = context.applicationContext
        io.execute {
            val result = runCatching { load(app).guess(text) }.getOrNull()
            main.post { done(result) }
        }
    }

    /** Probability of every intent, in the order of the small model's labels. */
    fun probabilities(context: Context, text: String, done: (DoubleArray?) -> Unit) {
        val app = context.applicationContext
        io.execute {
            val result = runCatching {
                val x = load(app).logits(text)
                val max = x.max()
                val e = x.map { Math.exp((it - max).toDouble()) }
                val sum = e.sum()
                val by = BigModel.LABELS.indices.associate { BigModel.LABELS[it] to e[it] / sum }
                DoubleArray(SmallModel.labels.size) { by[SmallModel.labels[it]] ?: 0.0 }
            }.getOrNull()
            main.post { done(result) }
        }
    }
}

/** One voucher: "open" until the user stamps it ("done") or drops it ("cancelled"). */
class Voucher(val draft: Draft) {
    var state by mutableStateOf("open")
    var note by mutableStateOf<String?>(null)
}

class Msg(val mine: Boolean, val text: String, val vouchers: List<Voucher> = emptyList(), val suggest: List<String>? = null, val intent: String? = null, val said: String? = null)

/** The conversation outlives the sheet, so a closed panel loses nothing that was typed. */
class MunshiState {
    val log = mutableStateListOf<Msg>()
    var input by mutableStateOf("")
    var thinking by mutableStateOf(false)
    var dialogue = DialogueState()
    var lastTxId: String? = null
}

fun loadLearned(context: Context) {
    val saved = context.getSharedPreferences("hishab", Context.MODE_PRIVATE).getString("learned", null) ?: return
    runCatching {
        Learned.entries.clear()
        for (row in Json.parse(saved) as List<*>) { row as List<*>; Learned.entries.add(row[0] as String to row[1] as String) }
    }
}

private fun saveLearned(context: Context) {
    context.getSharedPreferences("hishab", Context.MODE_PRIVATE).edit()
        .putString("learned", Json.write(Learned.entries.map { listOf(it.first, it.second) }, 0)).apply()
}

private class Result(val error: String? = null, val note: String? = null, val later: (() -> Unit)? = null)

private fun route(path: String) = path.substringBefore('?').trim('/').ifEmpty { "home" }

private fun navigate(app: AppState, path: String) {
    val query = path.substringAfter('?', "").split('&').filter { '=' in it }
        .associate { it.substringBefore('=') to java.net.URLDecoder.decode(it.substringAfter('='), "UTF-8") }
    if (route(path) == "transactions") app.txQuery = query
    app.open(route(path))
}

/** Everything the UI can do by hand goes through the same operations here. */
private fun execute(app: AppState, d: Draft, share: (String, String, String) -> Unit): Result {
    val m = app.munshi
    fun outcome(o: Outcome, then: (String?) -> Unit = {}): Result = when (o) {
        is Outcome.Ok -> { app.commit(o.ledger); then(o.id); Result() }
        is Outcome.Fail -> Result(o.error)
    }
    fun done(l: Ledger): Result { app.commit(l); return Result() }
    val l = app.ledger
    return when (d.type) {
        "add" -> {
            val amount = d.long("amount")!!
            val qty = d.long("qtyMilli")
            val unitPrice = qty?.takeIf { it > 0 }?.let { Math.round(amount * 1000.0 / it) }
            val paid = d.long("paidAmount") ?: if (d.bool("paid")) amount else 0L
            val wallet = d.str("walletId") ?: if (paid > 0) l.wallets.firstOrNull { !it.archived }?.id else null
            outcome(Ops.addTransaction(l, NewTx(d.str("kind")!!, d.str("title")!!, amount, d.str("categoryId")!!, wallet, d.str("date")!!, paid,
                d.str("dueDate"), d.str("party"), qty, d.str("unit"),
                // keep "qty × unit price" only when it reproduces the amount exactly
                if (unitPrice != null && Money.lineTotal(qty, unitPrice) == amount) unitPrice else null, d.str("note")))) { m.lastTxId = it }
        }
        "pay" -> outcome(Ops.addPayment(l, d.str("txId")!!, d.str("walletId")!!, d.long("amount")!!, d.str("date")!!)) { m.lastTxId = d.str("txId") }
        "delete" -> { app.deleteTransaction(d.str("txId")!!); Result() }
        "edit" -> {
            val t = l.transactions.find { it.id == d.str("txId") && !it.deleted } ?: return Result(tr("লেনদেন পাওয়া যায়নি"))
            val patch = d.p["patch"] as Map<*, *>
            fun <T> pick(key: String, old: T): T = @Suppress("UNCHECKED_CAST") if (patch.containsKey(key)) patch[key] as T else old
            val amount = (patch["amount"] as Number?)?.toLong() ?: t.amount
            val qtyFits = t.qtyMilli != null && t.unitPrice != null && Money.lineTotal(t.qtyMilli!!, t.unitPrice!!) == amount
            outcome(Ops.updateTransaction(l, t.id, NewTx(t.kind, pick("title", t.title), amount, pick("categoryId", t.categoryId), patch["walletId"] as String?,
                pick("date", t.date), 0, pick("dueDate", t.dueDate), pick("party", t.party), t.qtyMilli, t.unit, if (qtyFits) t.unitPrice else null, pick("note", t.note)))) { m.lastTxId = t.id }
        }
        "transfer" -> outcome(Ops.addTransfer(l, d.str("fromWalletId")!!, d.str("toWalletId")!!, d.long("amount")!!, d.str("date")!!))
        "budget" -> done(d.str("categoryId")?.let { Ops.setCategoryBudget(l, d.str("monthKey")!!, it, d.long("limit")!!) } ?: Ops.setBudget(l, d.str("monthKey")!!, d.long("limit")!!))
        "todo-add" -> outcome(Ops.saveTodo(l, null, d.str("title")!!, d.long("qtyMilli"), d.str("unit"), d.long("estimate"), d.str("categoryId")!!, d.str("priority") ?: "normal", null))
        "todo-toggle" -> {
            val t = l.todos.find { it.id == d.str("todoId") } ?: return Result(tr("আইটেমটি পাওয়া যায়নি"))
            if (t.done != d.bool("done")) done(Ops.toggleTodo(l, t.id)) else Result()
        }
        "todo-delete" -> done(Ops.setTodoDeleted(l, d.str("todoId")!!, true))
        "wallet-save" -> outcome(Ops.saveWallet(l, d.str("walletId"), d.str("name")!!, d.str("walletType")!!, d.long("openingPoisha")!!, d.str("color")!!))
        "wallet-archive" -> outcome(Ops.setWalletArchived(l, d.str("walletId")!!, d.bool("archived")))
        "category-save" -> outcome(Ops.saveCategory(l, d.str("categoryId"), d.str("name")!!, d.str("kind")!!, d.str("color")!!, d.str("icon")!!))
        "category-archive" -> outcome(Ops.setCategoryArchived(l, d.str("categoryId")!!, d.bool("archived")))
        "settings" -> {
            val p = d.p["patch"] as Map<*, *>
            app.changeSettings(p["theme"] as String? ?: app.theme, p["digits"] as String? ?: app.digits, p["lang"] as String? ?: app.lang)
            Result()
        }
        "navigate" -> Result(later = { navigate(app, d.str("path")!!) })
        "action" -> {
            val a = d.p["action"] as Map<*, *>
            fun s(k: String) = a[k] as String?
            when (s("k")) {
                "month" -> Result(later = { app.month = s("monthKey")!!; navigate(app, s("path")!!) })
                "sheet" -> Result(later = {
                    val id = s("id")
                    app.sheet = when (s("sheet")) {
                        "entry" -> Sheet.Entry(txId = id, kind = s("kind"), direction = s("direction"))
                        "history" -> id?.let { Sheet.History(it) }
                        "pay" -> id?.let { Sheet.Pay(it) }
                        "insight" -> id?.let { Sheet.Insight(it) }
                        "budget" -> Sheet.BudgetForm(s("monthKey") ?: app.month, id)
                        "transfer" -> Sheet.Transfer()
                        "wallet" -> Sheet.WalletForm(id)
                        "category" -> Sheet.CategoryForm(id)
                        "todo" -> Sheet.TodoForm(id)
                        else -> null
                    }
                })
                "restore-tx" -> { m.lastTxId = s("txId"); done(Ops.setTransactionDeleted(l, s("txId")!!, false)) }
                "delete-payment" -> done(Ops.setPaymentDeleted(l, s("paymentId")!!, true))
                "delete-transfer" -> done(Ops.setTransferDeleted(l, s("transferId")!!, true))
                "todo-convert" -> {
                    val t = l.todos.find { it.id == s("todoId") } ?: return Result(tr("আইটেমটি পাওয়া যায়নি"))
                    val amount = (a["amount"] as Number).toLong()
                    outcome(Ops.addTransaction(l, NewTx("expense", t.title, amount, t.categoryId, s("walletId"), s("date")!!, if (a["paid"] == true) amount else 0,
                        qtyMilli = t.qtyMilli, unit = t.unit, sourceTodoId = t.id))) { m.lastTxId = it }
                }
                "copy-budget" -> {
                    val (next, n) = Ops.copyBudget(l, s("from")!!, s("to")!!)
                    if (n == 0) Result(tr("কপি করার মতো বাজেট পাওয়া যায়নি"))
                    else { app.commit(next); Result(note = tr("{0}টি সীমা কপি হয়েছে", Money.formatNumber(n.toLong()))) }
                }
                // Android: the system file picker asks where to save
                "export" -> Result(later = { app.fileAction = s("what") })
                "reminder" -> {
                    val t = app.derived.txById[s("txId")]
                    val due = t?.dueDate ?: return Result(tr("শেষ তারিখ পাওয়া যায়নি"))
                    val label = if (t.kind == "income") tr("পাওনা আদায়") else tr("বাকি পরিশোধ")
                    share("hishab-due-$due.ics", "text/calendar", Csv.dueIcs("$label: ${t.party?.ifEmpty { null } ?: t.title}", due,
                        tr("বাকি {0} · শেষ তারিখ {1}", Money.format(app.derived.remainingOf(t)), Dates.format(due))))
                    Result(note = tr("ক্যালেন্ডার ফাইল তৈরি হয়েছে"))
                }
                "install" -> Result(note = tb("অ্যাপটি এই ফোনে ইনস্টল করাই আছে।", "The app is already installed on this phone."))
                "clear-chat" -> Result(later = { m.log.clear(); m.dialogue = DialogueState() })
                "reset" -> Result(note = tr("শেষ ধাপটি আপনার হাতে"), later = {
                    app.confirm = Confirm(tr("সব ডেটা মুছে ফেলবেন?"), tr("খাতা সম্পূর্ণ খালি হবে। মোছার আগে একটি নিরাপত্তা কপি রাখা হবে (সেটিংস থেকে ফেরানো যায়)।"),
                        tr("সব মুছুন"), typeToConfirm = tr("মুছুন")) { app.snapshot(); app.commit(Defaults.emptyLedger()); app.show(tr("খাতা খালি করা হয়েছে")) }
                })
                else -> Result(tb("এই কাজটি করা যায়নি", "That could not be done"))
            }
        }
        else -> Result(tb("এই কাজটি করা যায়নি", "That could not be done"))
    }
}

private fun run(app: AppState, context: Context, msg: Msg, v: Voucher, share: (String, String, String) -> Unit) {
    if (v.state != "open") return
    val r = execute(app, v.draft, share)
    if (r.error != null) { v.note = r.error; app.show(r.error, true); return } // the voucher stays open: nothing typed is lost
    v.state = "done"
    v.note = r.note
    // confirmed = understood: remember the user's own phrasing
    if (msg.intent != null && msg.said != null && !v.draft.auto) { Learned.learn(msg.said, msg.intent); saveLearned(context) }
    if (v.draft.type == "add" && msg.said != null) app.munshi.dialogue = app.munshi.dialogue.copy(lastEntry = msg.said)
    val later = r.later ?: return
    val staysOpen = (v.draft.p["action"] as Map<*, *>?)?.get("k") == "clear-chat"
    if (!staysOpen) app.sheet = null
    later()
}

private fun send(app: AppState, context: Context, raw: String, share: (String, String, String) -> Unit) {
    val m = app.munshi
    val text = raw.trim()
    if (text.isEmpty() || m.thinking) return
    m.input = ""
    m.log.add(Msg(true, text))
    val last = m.log.lastOrNull { !it.mine }
    val open = last?.vouchers?.filter { it.state == "open" }.orEmpty()
    when (if (open.isEmpty()) null else Dialogue.yesNo(text)) {
        "yes" -> { open.forEach { run(app, context, last!!, it, share) }; return }
        "no" -> { open.forEach { it.state = "cancelled" }; m.log.add(Msg(false, tb("ঠিক আছে, বাতিল করলাম।", "All right, cancelled."))); return }
    }
    val ctx = app.hishabContext()
    fun finish(turn: Turn) {
        m.thinking = false
        m.dialogue = turn.state
        val r = turn.reply
        val msg = Msg(false, r.text, r.all.map { Voucher(it) }, r.suggest, r.intent, turn.said)
        m.log.add(msg)
        for (v in msg.vouchers) if (v.draft.auto) run(app, context, msg, v, share)
    }
    val first = Dialogue.converse(text, app.ledger, app.derived, m.dialogue, ctx = ctx)
    if (!Dialogue.needsSecondOpinion(first)) { finish(first); return }
    m.thinking = true
    Model.probabilities(context, first.said) { big ->
        if (big == null) finish(first)
        else finish(Dialogue.converse(text, app.ledger, app.derived, m.dialogue, ctx = ctx,
            override = SmallModel.ensemble(SmallModel.classify(first.said), big)))
    }
}

private fun AppState.hishabContext() = app.hishab.core.Context(munshi.lastTxId, if (route == "home") "/" else "/$route", month, lastBackupAt)

private fun isDanger(d: Draft) = d.type == "delete" || d.type == "todo-delete" ||
    (d.p["action"] as Map<*, *>?)?.get("k") in setOf("reset", "delete-payment", "delete-transfer") ||
    (d.type == "wallet-archive" && d.bool("archived")) || (d.type == "category-archive" && d.bool("archived"))

private fun confirmLabel(d: Draft) = if (isDanger(d)) tr("হ্যাঁ, করুন")
else if (d.type == "add" || d.type == "pay" || d.type == "transfer" || (d.p["action"] as Map<*, *>?)?.get("k") == "todo-convert") tr("খাতায় তুলুন") else tr("নিশ্চিত করুন")

private fun draftIcon(d: Draft) = when (d.type) {
    "add" -> "pen"; "pay" -> "check"; "delete", "todo-delete" -> "trash"; "edit", "wallet-save", "category-save" -> "edit"; "transfer" -> "swap"
    "budget" -> "target"; "todo-add", "todo-toggle" -> "basket"; "wallet-archive", "category-archive" -> "shield"; "settings" -> "settings"
    "navigate" -> "arrow-up-right"
    else -> when ((d.p["action"] as Map<*, *>?)?.get("k")) {
        "restore-tx" -> "undo"; "export" -> "download"; "reset" -> "alert"; "reminder" -> "calendar"; "copy-budget" -> "copy"; "todo-convert" -> "basket"; else -> "arrow-up-right"
    }
}

private val SKILLS = listOf(
    Triple("হিসাব লেখা|Writing entries", "pen", listOf("রিকশা ভাড়া ৬০ টাকা", "১০০০ টাকার বাজার, ৬০০ দিলাম", "২ কেজি চাল ১৬০ টাকা")),
    Triple("বাকি ও শোধ|Dues & payments", "receipt", listOf("মুদি দোকানে ৮০০ টাকা বাকি ১৫ তারিখে দেব", "রহিম স্টোরে ৫০০ টাকা শোধ করলাম", "কোন বাকির তারিখ পেরিয়ে গেছে")),
    Triple("ঠিক করা ও ফেরানো|Fixing & undoing", "edit", listOf("বাজারের হিসাবটা ৫৫০ টাকা করো", "শেষ হিসাবটা মুছে দাও", "মোছা হিসাবটা ফিরিয়ে আনো")),
    Triple("ওয়ালেট, বাজেট, তালিকা|Wallets, budget, list", "wallet", listOf("ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও", "এই মাসের বাজেট ৩০০০০ টাকা", "কেনার তালিকায় ডিম যোগ করো")),
    Triple("জানা ও দেখা|Asking & viewing", "search", listOf("কোন খাতে সবচেয়ে বেশি খরচ", "গত মাসের রিপোর্ট দেখাও", "চাল খুঁজে দাও")),
    Triple("খাতার যত্ন|Looking after the books", "shield", listOf("ব্যাকআপ ডাউনলোড করো", "শেষ ব্যাকআপ কবে নিয়েছি", "তোমার সীমাবদ্ধতা কী")),
)

@Composable
private fun Chip(text: String, onClick: () -> Unit) =
    T(text, 13.sp, pal.primary, true, Modifier.clip(RoundedCornerShape(14.dp)).background(pal.primary.copy(alpha = 0.12f)).clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 8.dp))

@Composable
private fun VoucherCard(v: Voucher, onConfirm: () -> Unit) {
    val d = v.draft
    val danger = isDanger(d)
    Card {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(draftIcon(d), 16.dp, if (danger) pal.rose else pal.primary)
            Spacer(Modifier.width(8.dp))
            T(d.summary, 15.sp, if (danger) pal.rose else pal.ink, true, Modifier.weight(1f))
            T(when {
                v.state == "open" -> tr("খসড়া")
                v.state == "cancelled" -> tr("বাতিল")
                d.auto -> tr("হয়ে গেছে")
                d.type == "add" || d.type == "pay" || d.type == "transfer" -> tr("খাতায় উঠল")
                else -> tr("সম্পন্ন")
            }, 12.sp, if (v.state == "done") pal.primary else pal.muted, true)
        }
        d.lines.forEach { (k, value) ->
            Row(Modifier.fillMaxWidth().padding(top = 4.dp)) {
                T(k, 13.sp, pal.muted, modifier = Modifier.weight(0.4f))
                T(I18n.tn(value), 14.sp, bold = true, modifier = Modifier.weight(0.6f))
            }
        }
        v.note?.let { T(it, 13.sp, if (v.state == "done") pal.primary else pal.rose, true) }
        if (v.state == "open") {
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Btn(tr("থাক"), Modifier.weight(1f), style = "outline") { v.state = "cancelled" }
                Btn(confirmLabel(d), Modifier.weight(1f), "check", if (danger) "danger" else "primary", onConfirm)
            }
        }
    }
}

/**
 * The panel: header, the conversation (only the rows on screen are built, and it follows the newest
 * turn), and the suggestions and writing box pinned at the bottom.
 */
@Composable
fun ColumnScope.MunshiSheet(app: AppState, share: (String, String, String) -> Unit) {
    val context = LocalContext.current
    val m = app.munshi
    LaunchedEffect(Unit) { Model.warm(context) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Art("seal", Modifier.size(48.dp))
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            T(tr("মুনশি"), 24.sp, font = displayFont)
            T(tr("আপনার হিসাবরক্ষক · এই ফোনেই থাকেন, নেট লাগে না"), 12.sp, pal.muted)
        }
        if (m.log.isNotEmpty()) IconBtn("refresh", tr("নতুন পাতায় আলাপ শুরু করুন")) { m.log.clear(); m.dialogue = DialogueState() }
        IconBtn("close", tr("মুনশির খাতা বন্ধ করুন")) { app.sheet = null }
    }
    val list = rememberLazyListState()
    // Show the newest question with its answer under it
    LaunchedEffect(m.log.size) {
        val asked = m.log.indexOfLast { it.mine }
        if (asked >= 0) list.animateScrollToItem(asked)
    }
    LazyColumn(Modifier.weight(1f).fillMaxWidth(), list, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (m.log.isEmpty()) item { Welcome(app, context, share) }
        items(m.log.size) { i -> Message(app, context, m.log[i], share) }
        if (m.thinking) item { T(tr("মুনশি লিখছেন"), 13.sp, pal.muted) }
    }
    Suggestions(app, context, share)
    Composer(app, context, share)
}

@Composable
private fun Welcome(app: AppState, context: Context, share: (String, String, String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        var skills by remember { mutableStateOf(false) }
        val hour = java.time.LocalTime.now().hour
        T(Dates.greeting(hour) + tr("! আমি মুনশি।"), 19.sp, font = displayFont)
        T(tr("আপনার টাকা-পয়সার হিসাব আমিই টুকে রাখি। যা করার, সহজ বাংলায় বলুন — খাতায় তোলার আগে খসড়াটা আপনাকে দেখিয়ে নেব।"), 14.sp)
        T(tr("আমি ছোট একটা অফলাইন মডেল: হিসাবের কথা ভালো বুঝি; খবর, বাজারদর বা সাধারণ জ্ঞান জানি না। মুখে বলতে চাইলে কিবোর্ডের মাইক ব্যবহার করুন।"), 13.sp, pal.muted)
        Chip((if (skills) "▾ " else "▸ ") + tr("কী কী বলা যায়")) { skills = !skills }
        if (skills) SKILLS.forEach { (title, icon, items) ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(icon, 14.dp, pal.muted); Spacer(Modifier.width(6.dp))
                T(tb(title.substringBefore('|'), title.substringAfter('|')), 13.sp, pal.muted, true)
            }
            items.forEach { e -> Chip("“$e”") { send(app, context, e, share) } }
        }
    }
}

@Composable
private fun Message(app: AppState, context: Context, msg: Msg, share: (String, String, String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = if (msg.mine) Arrangement.End else Arrangement.Start) {
            T(msg.text, 15.sp, modifier = Modifier.widthIn(max = 300.dp).clip(RoundedCornerShape(16.dp)).background(if (msg.mine) pal.primary.copy(alpha = 0.16f) else pal.solid).padding(horizontal = 14.dp, vertical = 8.dp))
        }
        msg.vouchers.forEach { v -> VoucherCard(v) { run(app, context, msg, v, share) } }
        val open = msg.vouchers.filter { it.state == "open" }
        if (open.size > 1) Btn(tr("সবগুলো খাতায় তুলুন (") + Money.formatNumber(open.size.toLong()) + ")", Modifier.fillMaxWidth(), "check") {
            open.forEach { run(app, context, msg, it, share) }
        }
    }
}

@Composable
private fun Suggestions(app: AppState, context: Context, share: (String, String, String) -> Unit) {
    val last = app.munshi.log.lastOrNull { !it.mine }
    val route = app.route
    val suggestions = remember(last, route) {
        (last?.suggest?.ifEmpty { null } ?: Dialogue.starters(if (route == "home") "/" else "/$route")).take(6)
    }
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        suggestions.forEach { s -> Chip(s) { send(app, context, s, share) } }
    }
}

/** The only part that reads the typed text, so a keystroke redraws nothing else. */
@Composable
private fun Composer(app: AppState, context: Context, share: (String, String, String) -> Unit) {
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    val m = app.munshi
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.weight(1f)) { Field("", m.input, { m.input = it }, tr("মুনশিকে বলুন — যেমন: বাজারে ৫০০ টাকা খরচ")) }
        Btn("", Modifier.semantics { contentDescription = tr("পাঠান") }, "send") { focus.clearFocus(); send(app, context, m.input, share) }
    }
}
