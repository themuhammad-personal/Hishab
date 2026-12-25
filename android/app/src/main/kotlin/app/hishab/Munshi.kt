package app.hishab

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hishab.core.*
import java.util.concurrent.Executors

/** Loads the bundled ONNX model once, on a background thread. */
object Model {
    private val io = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private var model: BigModel? = null

    fun guess(context: Context, text: String, done: (Pair<String, Double>?) -> Unit) {
        val app = context.applicationContext
        io.execute {
            val result = runCatching {
                val m = model ?: BigModel(app.assets.open("model/model_int8.onnx").readBytes(),
                    app.assets.open("model/vocab.json").bufferedReader().readText()).also { model = it }
                m.guess(text)
            }.getOrNull()
            main.post { done(result) }
        }
    }
}

/** The conversation outlives the sheet, so a closed panel loses nothing that was typed. */
class MunshiState {
    val log = mutableStateListOf<Pair<Boolean, String>>()
    var input by mutableStateOf("")
    var draft by mutableStateOf<Draft?>(null)
    var sentence = ""
    var question = ""
}

private fun say(bn: String, en: String) = if (I18n.isEn) en else bn
private val WRITES = setOf("expense", "income", "payable", "receivable", "todo", "todo-edit")
private val ROUTES = setOf("home", "transactions", "dues", "wallets", "shopping", "budget", "reports", "categories", "settings")

private fun wallet(app: AppState, d: Draft) = d.walletId
    ?: app.ledger.wallets.filter { !it.archived }.let { w -> (w.find { it.id == app.lastWallet } ?: w.firstOrNull())?.id }

private fun confirm(app: AppState) {
    val m = app.munshi
    val d = m.draft ?: return
    val error = when (d.type) {
        "todo" -> app.apply(Ops.saveTodo(app.ledger, null, d.title, d.qtyMilli, d.unit, d.amount, d.categoryId!!, d.priority ?: "normal", null))
        "todo-edit" -> {
            val t = app.ledger.todos.find { it.id == d.target }
            if (t == null) say("আইটেমটি আর নেই।", "That item is gone.")
            else app.apply(Ops.saveTodo(app.ledger, t.id, t.title, d.qtyMilli ?: t.qtyMilli, d.unit ?: t.unit, d.amount ?: t.estimate, t.categoryId, d.priority ?: t.priority, t.dueDate))
        }
        else -> {
            val due = d.type == "payable" || d.type == "receivable"
            val kind = if (d.type == "income" || d.type == "receivable") "income" else "expense"
            app.apply(Ops.addTransaction(app.ledger, NewTx(kind, d.title, d.amount!!, d.categoryId!!, if (due) null else wallet(app, d), d.date,
                if (due) 0 else d.amount!!, party = d.party)))
        }
    }
    if (error != null) m.log.add(false to error) // the voucher stays open: nothing typed is lost
    else { m.draft = null; m.log.add(false to say("খাতায় লিখে রাখলাম।", "Written in the books.")) }
}

private fun handle(app: AppState, d: Draft, sentence: String) {
    val m = app.munshi
    when (d.type) {
        in WRITES -> { m.draft = d; m.sentence = sentence; m.log.add(false to say("মিলিয়ে দেখে নিশ্চিত করুন।", "Check and confirm.")) }
        "navigate" -> if (d.target in ROUTES) { app.sheet = null; app.open(d.target!!) }
        "pay-due" -> { m.log.add(false to d.text); app.open("dues") }
        "insight" -> app.sheet = Sheet.Insight(d.target!!)
        "settings" -> {
            val (k, v) = d.target!!.split('=')
            when (k) { "theme" -> app.changeSettings(theme = v); "digits" -> app.changeSettings(digits = v); else -> app.changeSettings(lang = v) }
            m.log.add(false to say("বদলে দিলাম।", "Changed."))
        }
        "backup" -> { m.log.add(false to d.text); app.sheet = null; app.open("settings") }
        "answer" -> { m.question = sentence; m.log.add(false to d.text) }
        else -> m.log.add(false to d.text)
    }
}

private fun send(app: AppState, context: Context) {
    val m = app.munshi
    val text = m.input.trim()
    if (text.isEmpty()) return
    m.input = ""
    m.log.add(true to text)
    if (m.draft != null) {
        if (text.lowercase() in setOf("হ্যাঁ", "হ্যা", "হাঁ", "ঠিক আছে", "yes", "ha", "hae", "ok", "thik ache")) { confirm(app); return }
        if (text.lowercase() in setOf("না", "বাতিল", "থাক", "no", "na", "cancel")) { m.draft = null; m.log.add(false to say("বাতিল করলাম।", "Cancelled.")); return }
        val revised = Munshi.revise(text, m.sentence, app.ledger)
        if (revised != null) { handle(app, Munshi.parse(revised, app.ledger), revised); return }
    }
    // a bare number completes the sentence that was waiting for an amount
    val waiting = m.sentence.takeIf { m.draft == null && it.startsWith("?") }?.drop(1)
    val full = if (waiting != null && Munshi.amounts(Munshi.tokens(text)).isNotEmpty() || waiting != null && Money.parseTaka(text) != null) "$waiting $text টাকা"
    else if (m.question.isNotEmpty()) Munshi.followUp(text, m.question) else text
    m.sentence = ""
    val d = Munshi.parse(full, app.ledger)
    if (d.type == "ask-amount") m.sentence = "?$full"
    if (d.type != "unknown") { handle(app, d, full); return }
    // the rules do not know: ask the ONNX model what kind of sentence this is
    Model.guess(context, full) { g ->
        val reply = when {
            g == null || g.second < 0.5 -> d.text
            g.first == "chat_greet" -> say("নমস্কার! কী লিখতে হবে বলুন।", "Hello! Tell me what to write.")
            g.first == "chat_thanks" || g.first == "chat_praise" -> say("আপনাকেও ধন্যবাদ।", "Thank you too.")
            g.first == "chat_bye" -> say("আবার দেখা হবে।", "See you again.")
            g.first in setOf("add_expense", "add_income", "add_due", "add_shopping") -> say("টাকার অঙ্কসহ লিখুন, যেমন “চা ২০ টাকা”।", "Include the amount, for example “tea 20 taka”.")
            g.first == "query_balance" -> { app.munshi.question = full; say("হাতে আছে ", "In hand ") + Money.format(Accounting.totalBalance(app.ledger, app.derived)) }
            else -> d.text
        }
        app.munshi.log.add(false to reply)
    }
}

@Composable
fun MunshiSheet(app: AppState) {
    val context = LocalContext.current
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    val m = app.munshi
    SheetTitle(app, say("মুনশি", "Munshi"), say("ফোনেই চলে, ইন্টারনেট লাগে না", "Runs on the phone, no internet needed"))
    if (m.log.isEmpty()) T(say("যেমন বলুন: “আজ বাজারে ৫০০ টাকা খরচ”, “রহিমের কাছে ২০০ টাকা পাব”, “হাতে কত টাকা আছে?”", "For example: “spent 500 at the bazaar”, “Rahim owes me 200”, “balance koto?”"), 14.sp, pal.muted)
    m.log.takeLast(12).forEach { (mine, text) ->
        Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
            T(text, 15.sp, modifier = Modifier.widthIn(max = 280.dp).clip(RoundedCornerShape(16.dp)).background(if (mine) pal.primary.copy(alpha = 0.16f) else pal.solid).padding(horizontal = 14.dp, vertical = 8.dp))
        }
    }
    m.draft?.let { d ->
        Card {
            val title = when (d.type) {
                "expense" -> say("খরচ", "Expense"); "income" -> say("আয়", "Income"); "payable" -> say("আমি দেব (বাকি)", "I owe")
                "receivable" -> say("আমি পাব (বাকি)", "I am owed"); "todo" -> say("কেনার তালিকায় যোগ", "Add to the list"); else -> say("তালিকার আইটেম বদল", "Change the list item")
            }
            T(title, 13.sp, pal.muted, true)
            d.amount?.let { Num(Money.format(it), 30.sp) }
            T(d.title, 17.sp, bold = true)
            val cat = app.ledger.categories.find { it.id == d.categoryId }
            val w = if (d.type == "expense" || d.type == "income") app.ledger.wallets.find { it.id == wallet(app, d) } else null
            T(listOfNotNull(cat?.let { I18n.tn(it.name) }, w?.let { I18n.tn(it.name) }, d.party, d.date.ifEmpty { null }?.let { Dates.relative(it) },
                d.qtyMilli?.let { Money.formatQuantity(it) + " " + (d.unit ?: "") }, if (d.priority == "high") say("জরুরি", "Urgent") else null).joinToString(" · "), 13.sp, pal.muted)
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Btn(say("বাতিল", "Cancel"), Modifier.weight(1f), style = "outline") { m.draft = null }
                Btn(say("নিশ্চিত করুন", "Confirm"), Modifier.weight(1f), "check") { confirm(app) }
            }
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.weight(1f)) { Field("", m.input, { m.input = it }, say("মুনশিকে লিখুন…", "Write to Munshi…")) }
        Btn("", icon = "send") { focus.clearFocus(); send(app, context) }
    }
}
