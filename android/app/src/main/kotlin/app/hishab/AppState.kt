package app.hishab

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.*
import app.hishab.core.*
import java.util.concurrent.Executors


sealed class Sheet {
    data class Entry(val txId: String? = null, val kind: String? = null, val todoId: String? = null, val title: String? = null,
                     val amount: Long? = null, val categoryId: String? = null, val direction: String? = null) : Sheet()
    data class Pay(val txId: String) : Sheet()
    data class History(val txId: String) : Sheet()
    data class Transfer(val from: String? = null) : Sheet()
    data class WalletForm(val id: String? = null) : Sheet()
    data class CategoryForm(val id: String? = null, val kind: String = "expense") : Sheet()
    data class TodoForm(val id: String? = null) : Sheet()
    data class BudgetForm(val month: String, val categoryId: String? = null) : Sheet()
    data class Insight(val categoryId: String) : Sheet()
    object Munshi : Sheet()
}

data class Confirm(val title: String, val body: String, val label: String, val typeToConfirm: String? = null,
                   val altLabel: String? = null, val alt: (() -> Unit)? = null, val run: () -> Unit)
data class Toast(val id: Long, val message: String, val error: Boolean = false, val actionLabel: String? = null, val action: (() -> Unit)? = null)

class AppState(context: Context) {
    private val app = context.applicationContext
    private val prefs = app.getSharedPreferences("hishab", Context.MODE_PRIVATE)
    private val file = LedgerFile(app.filesDir)
    private val io = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())

    var ledger by mutableStateOf(Defaults.emptyLedger()); private set
    var derived by mutableStateOf(Derived(ledger)); private set
    var saveFailed by mutableStateOf(false); private set
    var theme by mutableStateOf(prefs.getString("theme", "time")!!); private set
    var digits by mutableStateOf(prefs.getString("digits", "bn")!!); private set
    var lang by mutableStateOf(prefs.getString("lang", "bn")!!); private set
    var lastBackupAt by mutableLongStateOf(prefs.getLong("lastBackup", 0)); private set
    var lastWallet: String? get() = prefs.getString("lastWallet", null); set(v) { prefs.edit().putString("lastWallet", v).apply() }
    var route by mutableStateOf("home")
    var month by mutableStateOf(Dates.currentMonthKey())
    var sheet by mutableStateOf<Sheet?>(null)
    var confirm by mutableStateOf<Confirm?>(null)
    var toast by mutableStateOf<Toast?>(null)
    var menuOpen by mutableStateOf(false)
    val munshi = MunshiState()
    /** a search or filter Munshi asked the transactions page for */
    var txQuery by mutableStateOf<Map<String, String>?>(null)
    /** an export Munshi asked for; the screen opens the system file picker */
    var fileAction by mutableStateOf<String?>(null)

    init {
        I18n.lang = lang; Money.digits = digits
        val stored = file.load()
        if (stored != null) { put(stored); io.execute { runCatching { DueReminders.sync(app, stored) } } } else persist()
        if (app.filesDir.list().orEmpty().any { it.startsWith("ledger.unreadable") } && !prefs.getBoolean("toldUnreadable", false)) {
            prefs.edit().putBoolean("toldUnreadable", true).apply()
            show(tb("আগের খাতার ফাইল পড়া যায়নি; সেটি আলাদা করে রাখা আছে।", "The earlier ledger file could not be read; it has been kept aside."), true)
        }
    }

    private fun put(l: Ledger) { ledger = l; derived = Derived(l) }

    /** Every write goes through here: memory first, then an atomic save. A failed save keeps everything and says so. */
    fun commit(l: Ledger) { put(l); persist() }

    fun persist() {
        val snapshot = ledger
        io.execute {
            val ok = runCatching { file.save(snapshot) }.isSuccess
            if (ok) runCatching { DueReminders.sync(app, snapshot) }
            main.post { saveFailed = !ok }
        }
    }

    /** Applies a validated operation. Returns the error text, or null on success. */
    fun apply(o: Outcome): String? = when (o) {
        is Outcome.Ok -> { commit(o.ledger); null }
        is Outcome.Fail -> o.error
    }

    fun show(message: String, error: Boolean = false, actionLabel: String? = null, action: (() -> Unit)? = null) {
        val t = Toast(System.nanoTime(), message, error, actionLabel, action)
        toast = t
        main.postDelayed({ if (toast?.id == t.id) toast = null }, if (action != null) 7000L else 3800L)
    }

    fun changeSettings(theme: String = this.theme, digits: String = this.digits, lang: String = this.lang) {
        I18n.lang = lang; Money.digits = digits
        this.theme = theme; this.digits = digits; this.lang = lang
        prefs.edit().putString("theme", theme).putString("digits", digits).putString("lang", lang).apply()
    }

    fun markBackedUp() { lastBackupAt = System.currentTimeMillis(); prefs.edit().putLong("lastBackup", lastBackupAt).apply() }

    fun open(route: String) { this.route = route; menuOpen = false }

    fun deleteTransaction(id: String) {
        commit(Ops.setTransactionDeleted(ledger, id, true))
        show(tr("লেনদেন মুছে ফেলা হয়েছে"), actionLabel = tr("ফিরিয়ে আনুন")) { commit(Ops.setTransactionDeleted(ledger, id, false)) }
    }

    fun dailyCopies(): List<String> = file.days()
    fun restoreDay(day: String) {
        val l = file.readDay(day)
        if (l == null) show(tb("এই কপিটি পড়া যাচ্ছে না", "This copy cannot be read"), true)
        else { snapshot(); commit(l); show(tb("আগের কপি ফেরানো হয়েছে", "The earlier copy has been restored")) }
    }

    /** A copy of the books before anything that replaces them. */
    fun snapshot() {
        val text = Backup.make(ledger)
        io.execute { runCatching { app.filesDir.resolve("before-change.json").writeText(text) } }
    }
}
