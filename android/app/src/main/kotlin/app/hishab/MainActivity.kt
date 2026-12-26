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
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.ui.input.pointer.pointerInput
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import app.hishab.core.*
import app.hishab.core.Environment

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
        loadLearned(this)
        Model.warmSmall()
        state = androidx.lifecycle.ViewModelProvider(this)[Holder::class.java].state
        if (savedInstanceState == null) openFrom(intent)
        setContent { HishabApp(state) }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openFrom(intent)
    }
    /** A tapped due reminder lands on the dues page. */
    private fun openFrom(intent: Intent?) {
        if (intent?.getStringExtra("route") == "dues") { state.sheet = null; state.open("dues") }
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
    var moment by remember { mutableStateOf(SkyClock.measure()) }
    LaunchedEffect(Unit) { while (true) { kotlinx.coroutines.delay(10_000); moment = SkyClock.measure() } }
    // every colour follows the same light as the painted sky (web environment.ts paletteFor)
    val colors = remember(moment, app.theme, systemDark) { Environment.paletteFor(moment.light, app.theme, systemDark) }
    val palette = paletteOf(colors)
    val dark = colors.dark
    LaunchedEffect(dark) {
        val bar = if (dark) SystemBarStyle.dark(palette.paper.toArgb()) else SystemBarStyle.light(palette.paper.toArgb(), palette.paper.toArgb())
        activity.enableEdgeToEdge(bar, bar)
    }
    CompositionLocalProvider(LocalPalette provides palette, LocalMoment provides moment) {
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
        else {
            fun n(v: Int) = Money.formatNumber(v.toLong())
            val c = l
            app.confirm = Confirm(tr("ফাইলে যা আছে — “") + uri.lastPathSegment.orEmpty().substringAfterLast('/') + "”",
                n(c.transactions.count { !it.deleted }) + tr("টি লেনদেন ·") + " " + n(c.wallets.size) + tr("টি ওয়ালেট ·") + " " + n(c.categories.size) + tr("টি ক্যাটাগরি ·") + " " +
                    n(c.payments.count { !it.deleted }) + tr("টি পরিশোধ। ফাইলটি পুরোপুরি যাচাই হয়েছে।") + "\n\n" + tr("মিলিয়ে নিন") + " " + tr("— এই খাতার সাথে যোগ হবে, কিছু হারাবে না।") + " " +
                    tr("বদলে দিন") + " " + tr("— এই খাতা সরে ফাইলের খাতা বসবে (আগেরটির নিরাপত্তা কপি থাকবে)।"),
                tr("মিলিয়ে নিন"), altLabel = tr("বদলে দিন"), alt = {
                    app.confirm = Confirm(tr("পুরো খাতা বদলে দেবেন?"), tr("এই ডিভাইসের বর্তমান সব হিসাব সরে গিয়ে ফাইলের খাতা বসবে। বর্তমানটির একটি নিরাপত্তা কপি রাখা হবে।"), tr("বদলে দিন")) {
                        app.snapshot(); app.commit(c); app.show(tr("খাতা ফাইল থেকে ফেরানো হয়েছে"))
                    }
                }) {
                val merged = Backup.merge(app.ledger, c)
                val errors = Backup.validate(merged)
                if (errors.isNotEmpty()) app.show(tr("একত্র করা যায়নি: ") + errors[0] + tr(". পূর্ণ ব্যাকআপ দিয়ে প্রতিস্থাপন করুন।"), true)
                else { app.snapshot(); app.commit(merged); app.show(tr("ব্যাকআপ খাতার সাথে মেলানো হয়েছে")) }
            }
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
            fun n(v: Int) = Money.formatNumber(v.toLong())
            var body = n(parsed.rows.size) + tr("টি সারি:") + " " + n(merged.added) + tr("টি নতুন লেনদেন যোগ হবে")
            if (merged.skipped > 0) body += ", " + n(merged.skipped) + tr("টি আগে থেকেই খাতায় আছে বলে বাদ যাবে")
            if (merged.newCategories > 0) body += ", " + n(merged.newCategories) + tr("টি নতুন ক্যাটাগরি তৈরি হবে")
            if (merged.newWallets > 0) body += ", " + n(merged.newWallets) + tr("টি নতুন ওয়ালেট তৈরি হবে")
            app.confirm = Confirm(tr("CSV-তে যা আছে — “") + uri.lastPathSegment.orEmpty().substringAfterLast('/') + "”",
                body + "।\n\n" + tr("CSV-তে পরিশোধের আলাদা তারিখ বা বাকির শেষ তারিখ থাকে না; পরিশোধিত অংশ লেনদেনের তারিখেই ধরা হবে।"), tr("খাতায় যোগ করুন")) {
                // merge again at confirm time, so nothing written meanwhile is lost
                val now = Csv.merge(app.ledger, parsed.rows)
                if (now.added > 0) { app.snapshot(); app.commit(now.ledger) }
                app.show(tr("{0}টি লেনদেন খাতায় উঠেছে", n(now.added)))
            }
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
    // Android 13+ asks before an app may notify: ask once, when there is first something to remind about.
    val asking = LocalContext.current
    val askNotify = rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.RequestPermission()) {}
    val hasReminder = remember(app.ledger) { Reminders.plan(app.ledger, System.currentTimeMillis()).isNotEmpty() }
    LaunchedEffect(hasReminder) {
        val prefs = asking.getSharedPreferences("hishab", 0)
        if (hasReminder && android.os.Build.VERSION.SDK_INT >= 33 && !DueReminders.allowed(asking) && !prefs.getBoolean("askedNotify", false)) {
            prefs.edit().putBoolean("askedNotify", true).apply()
            askNotify.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        }
    }
    LaunchedEffect(app.fileAction) {
        when (app.fileAction) {
            "backup" -> files.saveBackup()
            "csv-all" -> files.exportCsv(null)
            "csv-month" -> files.exportCsv(app.month)
            else -> return@LaunchedEffect
        }
        app.fileAction = null
    }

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
                Row(Modifier.weight(1f).clickable { app.route = "home" }, horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    Art("logo", Modifier.size(32.dp)); Spacer(Modifier.width(8.dp))
                    Wordmark(30.sp)
                }
                IconBtn("device", tr("ডেটা শুধু এই ডিভাইসে সংরক্ষিত")) { app.route = "settings" }
            }
            if (app.saveFailed) Row(Modifier.fillMaxWidth().background(pal.roseSoft).clickable { app.persist() }.padding(12.dp)) {
                T(tb("সংরক্ষণ করা যায়নি! লেখা এখনো আছে — জায়গা খালি করে এখানে চাপুন, বা ব্যাকআপ ফাইল নিন।", "Could not save! Your entries are still here — free some space and tap, or take a backup file."), 14.sp, pal.rose, true)
            }
            Box(Modifier.fillMaxWidth().weight(1f), Alignment.BottomCenter) {
            Backdrop(app.route)
            // the sky holds still while something covers it, leaving the frame time to the panel
            CompositionLocalProvider(LocalSkyPaused provides (app.sheet != null || app.menuOpen || app.confirm != null)) {
            holder.SaveableStateProvider(app.route) {
                Column(Modifier.fillMaxSize().enter(app.route, y = 10.dp, millis = 440).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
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
                    Spacer(Modifier.navigationBarsPadding().height(78.dp))
                }
            }
            }
            Box(Modifier.align(Alignment.BottomCenter)) { Dock(app) }
            }
        }

        app.sheet?.let { sheet ->
            Box(Modifier.fillMaxSize().background(Color(0x800C181E)).clickable { app.sheet = null })
            Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().statusBarsPadding().padding(top = 24.dp).enter(app.sheet != null, y = 40.dp)
                .clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)).background(pal.paper).clickable(enabled = false) {}
                .navigationBarsPadding().imePadding()) {
                // the grab handle: drag it down to close, as on the web
                var drag by remember(sheet) { mutableFloatStateOf(0f) }
                val close = with(androidx.compose.ui.platform.LocalDensity.current) { 90.dp.toPx() }
                Box(Modifier.fillMaxWidth().height(24.dp).pointerInput(sheet) {
                    detectVerticalDragGestures(onDragEnd = { if (drag > close) app.sheet = null; drag = 0f }, onDragCancel = { drag = 0f }) { _, dy -> drag += dy }
                }.semantics { contentDescription = tb("টেনে বন্ধ করুন", "Drag down to close") }, Alignment.Center) {
                    Box(Modifier.width(44.dp).height(5.dp).clip(CircleShape).background(pal.line))
                }
                key(sheet) {
                    // Munshi scrolls only the conversation, so it gets the whole height
                    if (sheet == Sheet.Munshi) Column(Modifier.weight(1f).padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        SheetBody(app, sheet) { name, mime, text -> share(context, app, name, mime, text) }
                    } else Column(Modifier.verticalScroll(rememberScrollState()).padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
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
                        if (c.altLabel != null) Btn(c.altLabel, Modifier.fillMaxWidth().padding(bottom = 8.dp), "refresh", "danger") { app.confirm = null; c.alt?.invoke() }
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
            Row(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(start = 16.dp, end = 16.dp, bottom = 96.dp).enter(t.message, y = 12.dp, millis = 240)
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
    Row(Modifier.fillMaxWidth().enter(Unit, y = 90.dp, millis = 500, delayMillis = 100, fade = false).navigationBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        // the lacquered tray with the three daily places and the add coin; Munshi's seal beside it
        val wide = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 350
        val (addLabel, sheet) = contextAdd(app)
        Row(Modifier.weight(1f).height(62.dp).shadow(12.dp, CircleShape).clip(CircleShape).background(Color(0xF2173640)).padding(6.dp), verticalAlignment = Alignment.CenterVertically) {
            listOf(NAV[0], NAV[1], NAV[2]).forEach { (route, name, icon) ->
                val on = app.route == route
                Row(Modifier.height(50.dp).widthIn(min = 46.dp).clip(CircleShape).background(if (on) Color(0xFFEBC56E) else Color.Transparent)
                    .clickable { app.route = route }.semantics { contentDescription = label(name) }.padding(horizontal = 12.dp),
                    horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    Icon(icon, 21.dp, if (on) Color(0xFF2A1C02) else Color(0xA8F0F6F4))
                    if (on && wide) { Spacer(Modifier.width(6.dp)); T(label(name), 13.5.sp, Color(0xFF2A1C02), true, lines = 1) }
                }
            }
            Spacer(Modifier.weight(1f))
            Box(Modifier.padding(end = 4.dp).size(44.dp).clip(CircleShape).clickable { app.sheet = sheet }
                .semantics { contentDescription = addLabel }, Alignment.Center) { Art("coin", Modifier.fillMaxSize()) }
        }
        Box(Modifier.padding(start = 8.dp).size(62.dp).clip(CircleShape).clickable { app.sheet = Sheet.Munshi }
            .semantics { contentDescription = tb("মুনশি", "Munshi") }, Alignment.Center) { Art("seal", Modifier.fillMaxSize()) }
    }
}

@Composable
private fun Sidebar(app: AppState) {
    val open = Accounting.openDueTotals(Accounting.dueItems(app.derived))
    val dues = open.payableCount + open.receivableCount
    Column(Modifier.width(300.dp).fillMaxHeight().enter(Unit, x = (-312).dp, millis = 320, fade = false).background(pal.solid).statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState()).padding(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                T(tb("হিসাব", "Hishab"), 34.sp, pal.primary, font = wordmarkFont)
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
