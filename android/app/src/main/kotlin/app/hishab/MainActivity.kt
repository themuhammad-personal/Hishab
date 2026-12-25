package app.hishab

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import app.hishab.core.*

/** Everything that touches a file: the system picker and share sheet replace the browser's downloads. */
class Files(val saveBackup: () -> Unit, val shareBackup: () -> Unit, val openBackup: () -> Unit, val exportCsv: (String?) -> Unit, val openCsv: () -> Unit)

class Holder(application: android.app.Application) : androidx.lifecycle.AndroidViewModel(application) {
    val state by lazy { AppState(application) }
}

class MainActivity : ComponentActivity() {
    lateinit var state: AppState
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        IconPaths.load(this)
        state = androidx.lifecycle.ViewModelProvider(this)[Holder::class.java].state
        setContent { HishabApp(state) }
    }
    override fun onStop() {
        super.onStop()
        state.persist() // also retries a save that failed earlier
    }
}

@Composable
fun HishabApp(app: AppState) {
    val activity = LocalContext.current as ComponentActivity
    val systemDark = isSystemInDarkTheme()
    val hour = java.time.LocalTime.now().hour
    val dark = when (app.theme) { "dark" -> true; "light" -> false; "system" -> systemDark; else -> hour >= 19 || hour < 5 }
    val palette = if (dark) Dark else Light
    LaunchedEffect(dark) {
        val bar = if (dark) SystemBarStyle.dark(palette.paper.toArgb()) else SystemBarStyle.light(palette.paper.toArgb(), palette.paper.toArgb())
        activity.enableEdgeToEdge(bar, bar)
    }
    CompositionLocalProvider(LocalPalette provides palette) {
        MaterialTheme(if (dark) darkColorScheme() else lightColorScheme()) {
            // language and digits are read by plain functions, so a change rebuilds the whole tree
            key(app.lang, app.digits) { Shell(app) }
        }
    }
}

@Composable
private fun rememberFiles(app: AppState): Files {
    val context = LocalContext.current
    var pending by remember { mutableStateOf<Pair<String, Boolean>?>(null) }

    fun write(uri: Uri?) {
        val (text, isBackup) = pending ?: return
        if (uri == null) return
        val ok = runCatching { context.contentResolver.openOutputStream(uri, "wt")!!.use { it.write(text.toByteArray()) } }.isSuccess
        if (ok && isBackup) app.markBackedUp()
        app.show(if (ok) tb("ফাইল সংরক্ষিত হয়েছে", "File saved") else tb("ফাইল সংরক্ষণ করা যায়নি", "The file could not be saved"), !ok)
    }
    fun read(uri: Uri): String? = runCatching {
        context.contentResolver.openInputStream(uri)!!.use { input ->
            val bytes = input.readNBytesCompat(20_000_001)
            String(bytes, Charsets.UTF_8)
        }
    }.getOrNull()

    val json = rememberLauncherForActivityResult(CreateDocument("application/json"), ::write)
    val csv = rememberLauncherForActivityResult(CreateDocument("text/csv"), ::write)
    val openJson = rememberLauncherForActivityResult(OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        val parsed = Backup.parse(read(uri) ?: "")
        val l = parsed.ledger
        if (l == null) app.show(parsed.errors.first(), true)
        else app.confirm = Confirm(tb("ব্যাকআপ ফেরাবেন?", "Restore this backup?"),
            tb("ফাইলে ${Money.formatNumber(l.transactions.count { !it.deleted }.toLong())}টি লেনদেন আছে। বর্তমান খাতার সাথে একত্র করা হবে।", "The file has ${Money.formatNumber(l.transactions.count { !it.deleted }.toLong())} entries. It will be merged with the current books."),
            tb("একত্র করুন", "Merge")) {
            val merged = Backup.merge(app.ledger, l)
            val errors = Backup.validate(merged)
            if (errors.isNotEmpty()) app.show(tr("একত্র করা যায়নি: ") + errors[0], true)
            else { app.snapshot(); app.commit(merged); app.show(tb("ব্যাকআপ ফেরানো হয়েছে", "Backup restored")) }
        }
    }
    val openCsv = rememberLauncherForActivityResult(OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        val parsed = Csv.parse(read(uri) ?: "")
        if (parsed.errors.isNotEmpty()) { app.show(parsed.errors.first(), true); return@rememberLauncherForActivityResult }
        val merged = Csv.merge(app.ledger, parsed.rows)
        val errors = Backup.validate(merged.ledger)
        if (errors.isNotEmpty()) app.show(tr("CSV যোগ করা যায়নি: ") + errors[0], true)
        else {
            if (merged.added > 0) { app.snapshot(); app.commit(merged.ledger) }
            app.show(tb("${Money.formatNumber(merged.added.toLong())}টি যোগ হলো, ${Money.formatNumber(merged.skipped.toLong())}টি আগে থেকেই ছিল", "${merged.added} added, ${merged.skipped} already there"))
        }
    }
    fun backupName() = "hishab-backup-${Dates.today()}.json"
    return remember(app) {
        Files(
            saveBackup = { pending = Backup.make(app.ledger) to true; json.launch(backupName()) },
            shareBackup = { share(context, app, backupName(), "application/json", Backup.make(app.ledger)) },
            openBackup = { openJson.launch(arrayOf("application/json", "text/*", "application/octet-stream")) },
            exportCsv = { month -> pending = Csv.export(app.ledger, app.derived, month) to false; csv.launch(if (month != null) "hishab-$month.csv" else "hishab-all.csv") },
            openCsv = { openCsv.launch(arrayOf("text/*", "application/octet-stream", "application/vnd.ms-excel")) },
        )
    }
}

private fun java.io.InputStream.readNBytesCompat(limit: Int): ByteArray {
    val out = java.io.ByteArrayOutputStream()
    val buf = ByteArray(8192)
    while (out.size() < limit) { val n = read(buf); if (n < 0) break; out.write(buf, 0, n) }
    return out.toByteArray()
}

private fun share(context: android.content.Context, app: AppState, name: String, mime: String, text: String) {
    runCatching {
        val dir = context.cacheDir.resolve("share").apply { mkdirs() }
        val f = dir.resolve(name).apply { writeText(text) }
        val uri = FileProvider.getUriForFile(context, context.packageName + ".files", f)
        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null))
    }.onFailure { app.show(tb("শেয়ার করা যায়নি", "Could not share"), true) }
}

private val NAV = listOf(
    Triple("home", "হোম|Home", "home"), Triple("transactions", "লেনদেন|Transactions", "list"), Triple("dues", "বাকির খাতা|Dues", "dues"),
    Triple("wallets", "ওয়ালেট|Wallets", "wallet"), Triple("shopping", "কেনার তালিকা|Shopping list", "basket"), Triple("budget", "বাজেট|Budget", "target"),
    Triple("reports", "রিপোর্ট|Reports", "chart"), Triple("categories", "ক্যাটাগরি|Categories", "tag"), Triple("settings", "সেটিংস ও ব্যাকআপ|Settings & backup", "settings"),
)
private fun label(s: String) = tb(s.substringBefore('|'), s.substringAfter('|'))

private fun contextAdd(app: AppState): Pair<String, Sheet> = when (app.route) {
    "dues" -> tb("নতুন বাকি", "New due") to Sheet.Entry(direction = "payable")
    "wallets" -> tb("নতুন ওয়ালেট", "New wallet") to Sheet.WalletForm()
    "shopping" -> tb("নতুন আইটেম", "New item") to Sheet.TodoForm()
    "categories" -> tb("নতুন খাত", "New category") to Sheet.CategoryForm()
    else -> tb("নতুন হিসাব", "New entry") to Sheet.Entry()
}

@Composable
private fun Shell(app: AppState) {
    val context = LocalContext.current
    val files = rememberFiles(app)
    val holder = rememberSaveableStateHolder()

    // back closes the top-most layer, then returns home, then leaves the app
    BackHandler(app.confirm != null || app.sheet != null || app.menuOpen || app.route != "home") {
        when {
            app.confirm != null -> app.confirm = null
            app.sheet != null -> app.sheet = null
            app.menuOpen -> app.menuOpen = false
            else -> app.route = "home"
        }
    }

    Box(Modifier.fillMaxSize().background(pal.paper)) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            // masthead
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconBtn("menu", tb("প্রধান মেনু", "Main menu")) { app.menuOpen = true }
                T(tb("হিসাব", "Hishab"), 30.sp, pal.primary, font = displayFont, modifier = Modifier.weight(1f).padding(start = 6.dp).clickable { app.route = "home" })
                IconBtn("settings", tb("সেটিংস ও ব্যাকআপ", "Settings & backup")) { app.route = "settings" }
            }
            if (app.saveFailed) Row(Modifier.fillMaxWidth().background(pal.roseSoft).clickable { app.persist() }.padding(12.dp)) {
                T(tb("সংরক্ষণ করা যায়নি! লেখা এখনো আছে — জায়গা খালি করে এখানে চাপুন, বা ব্যাকআপ ফাইল নিন।", "Could not save! Your entries are still here — free some space and tap, or take a backup file."), 14.sp, pal.rose, true)
            }
            Box(Modifier.fillMaxWidth().weight(1f), Alignment.BottomCenter) {
            Backdrop(app.route)
            holder.SaveableStateProvider(app.route) {
                Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
                    when (app.route) {
                        "transactions" -> TransactionsPage(app, files.exportCsv)
                        "dues" -> DuesPage(app)
                        "wallets" -> WalletsPage(app)
                        "shopping" -> ShoppingPage(app)
                        "budget" -> BudgetPage(app)
                        "reports" -> ReportsPage(app, files.exportCsv)
                        "categories" -> CategoriesPage(app)
                        "settings" -> SettingsPage(app, files)
                        else -> HomePage(app)
                    }
                    Spacer(Modifier.height(32.dp))
                }
            }
            }
            Dock(app)
        }

        app.sheet?.let { sheet ->
            Box(Modifier.fillMaxSize().background(Color(0x800C181E)).clickable { app.sheet = null })
            Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().statusBarsPadding().padding(top = 24.dp)
                .clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)).background(pal.paper).clickable(enabled = false) {}
                .navigationBarsPadding().imePadding()) {
                key(sheet) {
                    Column(Modifier.verticalScroll(rememberScrollState()).padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        SheetBody(app, sheet) { name, mime, text -> share(context, app, name, mime, text) }
                    }
                }
            }
        }

        if (app.menuOpen) {
            Box(Modifier.fillMaxSize().background(Color(0x800C181E)).clickable { app.menuOpen = false })
            Sidebar(app)
        }

        app.confirm?.let { c ->
            var typed by remember(c) { mutableStateOf("") }
            Box(Modifier.fillMaxSize().background(Color(0x990C181E)).clickable { app.confirm = null }.imePadding(), Alignment.Center) {
                Box(Modifier.padding(24.dp).clickable(enabled = false) {}) {
                    Card {
                        T(c.title, 19.sp, bold = true)
                        T(c.body, 14.sp, pal.muted)
                        if (c.typeToConfirm != null) Field("", typed, { typed = it }, c.typeToConfirm)
                        Spacer(Modifier.height(14.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Btn(tb("থাক", "Cancel"), Modifier.weight(1f), style = "outline") { app.confirm = null }
                            Btn(c.label, Modifier.weight(1f)) {
                                if (c.typeToConfirm == null || typed.trim() == c.typeToConfirm) { app.confirm = null; c.run() }
                            }
                        }
                    }
                }
            }
        }

        app.toast?.let { t ->
            Row(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(start = 16.dp, end = 16.dp, bottom = 96.dp)
                .fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(if (t.error) pal.rose else Color(0xFF1B2A33)).padding(14.dp),
                verticalAlignment = Alignment.CenterVertically) {
                T(t.message, 14.sp, Color.White, modifier = Modifier.weight(1f))
                if (t.actionLabel != null) T(t.actionLabel, 14.sp, Color(0xFFF7DD98), true, Modifier.clickable { app.toast = null; t.action?.invoke() }.padding(8.dp))
            }
        }
    }
}

@Composable
private fun Dock(app: AppState) {
    Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        // the lacquered tray with the three daily places, then the add coin and Munshi's seal
        Row(Modifier.weight(1f).clip(RoundedCornerShape(26.dp)).background(Color(0xFF173640)).padding(5.dp)) {
            listOf(NAV[0], NAV[1], NAV[2]).forEach { (route, name, icon) ->
                val on = app.route == route
                Row(Modifier.weight(if (on) 1.6f else 1f).heightIn(min = 48.dp).clip(RoundedCornerShape(22.dp))
                    .background(if (on) Color(0xFFEBC56E) else Color.Transparent).clickable { app.route = route }.semantics { contentDescription = label(name) },
                    horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    Icon(icon, 21.dp, if (on) Color(0xFF2A1C02) else Color(0xA8F0F6F4))
                    if (on) { Spacer(Modifier.width(6.dp)); T(label(name), 13.sp, Color(0xFF2A1C02), true, lines = 1) }
                }
            }
        }
        val (addLabel, sheet) = contextAdd(app)
        Box(Modifier.padding(start = 8.dp).size(58.dp).clip(CircleShape).background(Color(0xFFDFAE48)).clickable { app.sheet = sheet }
            .semantics { contentDescription = addLabel }, Alignment.Center) { Icon("plus", 28.dp, Color(0xFF2A1C02), 2.4f) }
        Box(Modifier.padding(start = 8.dp).size(58.dp).clip(CircleShape).background(Color(0xFFA8301F)).clickable { app.sheet = Sheet.Munshi }
            .semantics { contentDescription = tb("মুনশি", "Munshi") }, Alignment.Center) { T("মু", 24.sp, Color(0xFFFFF4DE), font = Brush_) }
    }
}

@Composable
private fun Sidebar(app: AppState) {
    val open = Accounting.openDueTotals(Accounting.dueItems(app.derived))
    val dues = open.payableCount + open.receivableCount
    Column(Modifier.width(300.dp).fillMaxHeight().background(pal.solid).statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState()).padding(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                T(tb("হিসাব", "Hishab"), 34.sp, pal.primary, font = displayFont)
                T(Dates.formatLong(Dates.today()), 12.5.sp, pal.muted)
                T(Dates.banglaDate(Dates.today()), 12.5.sp, pal.muted)
            }
            IconBtn("close", tb("সাইডবার বন্ধ করুন", "Close sidebar")) { app.menuOpen = false }
        }
        Spacer(Modifier.height(12.dp))
        NAV.forEachIndexed { i, (route, name, icon) ->
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (app.route == route) pal.primary.copy(alpha = 0.14f) else Color.Transparent)
                .clickable { app.open(route) }.padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Dab(icon, pal.wash[i % pal.wash.size], 36.dp); Spacer(Modifier.width(12.dp))
                T(label(name), 15.sp, bold = true, modifier = Modifier.weight(1f))
                if (route == "dues" && dues > 0) Num(Money.formatNumber(dues.toLong()), 13.sp, pal.rose)
            }
        }
    }
}
