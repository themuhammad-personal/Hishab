package app.hishab.nativeapp

import android.content.Intent
import android.os.Bundle
import android.provider.CalendarContract
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.compose.setContent
import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import app.hishab.core.*
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import java.io.ByteArrayOutputStream
import java.io.File
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneOffset

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState); enableEdgeToEdge()
        setContent { HishabApp() }
    }
}

data class SheetRequest(val type: String, val id: String? = null, val kind: String = "expense", val todoId: String? = null, val direction: String? = null)
data class ConfirmRequest(val title: String, val body: String = "", val typed: Boolean = false, val run: () -> Unit)
data class PendingExport(val text: String, val backup: Boolean)
data class NavItem(val route: String, val title: String, val icon: String)
val navItems = listOf(NavItem("home", "হোম", "home"), NavItem("transactions", "লেনদেন", "list"), NavItem("dues", "বাকির খাতা", "dues"), NavItem("wallets", "ওয়ালেট", "wallet"), NavItem("shopping", "কেনার তালিকা", "basket"), NavItem("budget", "বাজেট", "target"), NavItem("reports", "রিপোর্ট", "chart"), NavItem("categories", "ক্যাটাগরি", "tag"), NavItem("settings", "সেটিংস ও ব্যাকআপ", "settings"))

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun HishabApp() {
    val context = LocalContext.current; val store = remember { NativeStore(context.applicationContext) }
    val words = remember { ledgerJson.decodeFromString<Map<String, String>>(context.assets.open("art/i18n-en.json").bufferedReader().use { it.readText() }) }
    val systemDark = isSystemInDarkTheme(); val hour = java.time.LocalTime.now().hour
    val dark = when (store.settings.theme) { "dark" -> true; "light" -> false; "system" -> systemDark; else -> hour < 6 || hour >= 19 }
    val colors = if (dark) darkColorScheme(primary = Color(0xFF7CC5D2), onPrimary = Color(0xFF06232A), background = Color(0xFF0D151A), surface = Color(0xFF162128), surfaceVariant = Color(0xFF20303A), onSurface = Color(0xFFEBE6D9), onBackground = Color(0xFFEBE6D9), onSurfaceVariant = Color(0xFF9AA8AC), outlineVariant = Color(0xFF293A43))
        else lightColorScheme(primary = Teal, onPrimary = Color.White, background = Paper, surface = Color(0xFFFFFDF8), surfaceVariant = Color(0xFFEBE5D7), onSurface = Color(0xFF1B2A33), onBackground = Color(0xFF1B2A33), onSurfaceVariant = Color(0xFF58666C), outlineVariant = Color(0xFFDCD4C2))
    CompositionLocalProvider(LocalStore provides store, LocalWords provides words) {
        MaterialTheme(colorScheme = colors, typography = Typography(bodyLarge = androidx.compose.ui.text.TextStyle(fontFamily = Hind, fontSize = 16.sp), bodyMedium = androidx.compose.ui.text.TextStyle(fontFamily = Hind, fontSize = 14.sp), labelLarge = androidx.compose.ui.text.TextStyle(fontFamily = Hind, fontWeight = FontWeight.SemiBold, fontSize = 14.sp))) {
            var route by rememberSaveable { mutableStateOf("home") }; var month by rememberSaveable { mutableStateOf(YearMonth.now().toString()) }
            var sheet by remember { mutableStateOf<SheetRequest?>(null) }; var assistant by rememberSaveable { mutableStateOf(false) }
            var confirm by remember { mutableStateOf<ConfirmRequest?>(null) }; var typed by rememberSaveable { mutableStateOf("") }
            var pendingExport by remember { mutableStateOf<PendingExport?>(null) }; var importLedger by remember { mutableStateOf<Ledger?>(null) }; var importCsv by remember { mutableStateOf<CsvResult?>(null) }
            var searchSeed by rememberSaveable { mutableStateOf("") }
            val drawer = rememberDrawerState(DrawerValue.Closed); val scope = rememberCoroutineScope()
            val snackbar = remember { SnackbarHostState() }
            val exportJson = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
                val pending = pendingExport
                if (uri != null && pending != null) runCatching { context.contentResolver.openOutputStream(uri, "wt")!!.use { it.write(pending.text.toByteArray(Charsets.UTF_8)) } }.onSuccess { if (pending.backup) store.exportedSuccessfully(); store.message = "ব্যাকআপ ফাইল সংরক্ষিত হয়েছে" }.onFailure { store.error = "ফাইল লেখা যায়নি: ${it.message}" }
                pendingExport = null
            }
            val exportCsv = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
                val pending = pendingExport
                if (uri != null && pending != null) runCatching { context.contentResolver.openOutputStream(uri, "wt")!!.use { it.write(pending.text.toByteArray(Charsets.UTF_8)) } }.onSuccess { store.message = "CSV ফাইল সংরক্ষিত হয়েছে" }.onFailure { store.error = "ফাইল লেখা যায়নি: ${it.message}" }
                pendingExport = null
            }
            val importFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
                if (uri != null) runCatching {
                    val buffer = ByteArrayOutputStream()
                    context.contentResolver.openInputStream(uri)!!.use { input -> val chunk = ByteArray(8192); while (true) { val read = input.read(chunk); if (read < 0) break; require(buffer.size() + read <= 20_000_000) { "ফাইল অতিরিক্ত বড়" }; buffer.write(chunk, 0, read) } }
                    val text = buffer.toString("UTF-8").removePrefix("\uFEFF")
                    if (text.trimStart().startsWith("{")) {
                        val parsed = Backups.parse(text); require(parsed.ledger != null) { parsed.errors.joinToString("\n") }; importLedger = parsed.ledger
                    } else { val parsed = Csv.parse(text); require(parsed.errors.isEmpty()) { parsed.errors.joinToString("\n") }; importCsv = parsed }
                }.onFailure { store.error = it.message ?: "ফাইল পড়া যায়নি" }
            }
            fun export(what: String, selectedMonth: String? = null) {
                if (what == "backup") { pendingExport = PendingExport(makeBackup(store.ledger), true); exportJson.launch("hishab-backup-${LocalDate.now()}.json") }
                else { pendingExport = PendingExport(Csv.export(store.ledger, selectedMonth, store.settings.lang), false); exportCsv.launch("hishab-${selectedMonth ?: "all"}.csv") }
            }
            fun open(s: SheetRequest) { sheet = s }
            fun navigate(path: String) {
                val target = path.removePrefix("/").substringBefore('?').ifBlank { "home" }
                route = target
                val query = android.net.Uri.parse("https://local.invalid/$path"); searchSeed = query.getQueryParameter("q") ?: ""
                if (query.getQueryParameter("do") == "import") importFile.launch(arrayOf("application/json", "text/csv", "text/comma-separated-values", "application/octet-stream"))
            }
            fun addContext() { open(when (route) { "dues" -> SheetRequest("entry", direction = "payable"); "wallets" -> SheetRequest("wallet"); "shopping" -> SheetRequest("todo"); "categories" -> SheetRequest("category"); else -> SheetRequest("entry") }) }
            BackHandler(sheet == null && !assistant && !drawer.isOpen && route != "home") { route = "home" }
            LaunchedEffect(store.error) { store.error?.let { snackbar.showSnackbar(it, withDismissAction = true) } }
            LaunchedEffect(store.message) { store.message?.let { snackbar.showSnackbar(if (store.settings.lang == "en") words[it] ?: it else it); store.message = null } }
            ModalNavigationDrawer(drawerState = drawer, drawerContent = {
                ModalDrawerSheet(drawerContainerColor = colors.background, modifier = Modifier.width(306.dp)) {
                    Column(Modifier.fillMaxHeight().verticalScroll(rememberScrollState()).statusBarsPadding().padding(horizontal = 12.dp)) {
                        Row(Modifier.padding(horizontal = 10.dp, vertical = 20.dp), verticalAlignment = Alignment.CenterVertically) { Token("wallet", Teal, 44); Spacer(Modifier.width(12.dp)); Column { Brand(); HText(DateText.date(LocalDate.now().toString(), store.settings), size = 12); HText(DateText.bangla(LocalDate.now().toString(), store.settings), size = 12) } }
                        navItems.forEach { n -> NavigationDrawerItem(label = { HText(n.title, weight = if (route == n.route) FontWeight.SemiBold else FontWeight.Normal) }, selected = route == n.route, icon = { Token(n.icon, if (n.route == "dues") Rose else Teal, 34) }, onClick = { route = n.route; scope.launch { drawer.close() } }, modifier = Modifier.padding(vertical = 1.dp)) }
                        Spacer(Modifier.weight(1f)); Artwork("sidebar", Modifier.fillMaxWidth().height(140.dp), dark)
                        HorizontalDivider(); HText("সব হিসাব শুধু এই ডিভাইসে · নেট লাগে না", Modifier.padding(12.dp), 12, colors.onSurfaceVariant)
                    }
                }
            }) {
                Scaffold(containerColor = colors.background, topBar = {
                    Row(Modifier.fillMaxWidth().background(colors.background).statusBarsPadding().height(58.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        IButton("menu", "সাইডবার খুলুন") { scope.launch { drawer.open() } }
                        Row(Modifier.clickable { route = "home" }, verticalAlignment = Alignment.CenterVertically) { Token("wallet", Teal, 31); Spacer(Modifier.width(7.dp)); Brand() }
                        IButton("device", "ডেটা শুধু এই ডিভাইসে সংরক্ষিত") { store.message = if (store.lastBackupAt == 0L) "হিসাব শুধু এই ডিভাইসে আছে, এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি" else "শেষ ব্যাকআপ: ${backupAgeDays(store.lastBackupAt)} দিন আগে" }
                    }
                }, bottomBar = {
                    Row(Modifier.fillMaxWidth().background(colors.background.copy(alpha = .96f)).navigationBarsPadding().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(Modifier.weight(1f).height(62.dp).clip(CircleShape).background(Color(0xFF12343F)).padding(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            navItems.take(3).forEach { n ->
                                Row(Modifier.clip(CircleShape).clickable { route = n.route }.padding(horizontal = 11.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                                    HIcon(n.icon, tint = if (route == n.route) Color(0xFFE9C76F) else Color(0xFFC5D3D0))
                                    AnimatedVisibility(route == n.route) { HText(if (n.route == "dues") "বাকি" else n.title, Modifier.padding(start = 5.dp), 13, Color(0xFFE9C76F), FontWeight.SemiBold) }
                                }
                            }
                            Spacer(Modifier.weight(1f)); Coin { addContext() }
                        }
                        Coin("pen", 56) { assistant = true }
                    }
                }, snackbarHost = { SnackbarHost(snackbar) }) { padding ->
                    Box(Modifier.fillMaxSize().padding(padding)) {
                        Artwork("backdrop-$route", Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(250.dp), dark)
                        val scroll = rememberScrollState()
                        LaunchedEffect(route) { scroll.scrollTo(0) }
                        Column(Modifier.fillMaxSize().verticalScroll(scroll).padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
                            store.bootIssue?.let { HText(it, Modifier.padding(vertical = 12.dp), 14, Rose) }
                            when (route) {
                                "home" -> HomeScreen(month, { month = it }, { route = it }, ::open, ::export)
                                "transactions" -> TransactionsScreen(month, { month = it }, searchSeed, ::open, ::export)
                                "dues" -> DuesScreen(::open)
                                "wallets" -> WalletsScreen(::open) { confirm = it }
                                "shopping" -> ShoppingScreen(::open)
                                "budget" -> BudgetScreen(month, { month = it }, ::open)
                                "reports" -> ReportsScreen(month, { month = it }, ::open, ::export)
                                "categories" -> CategoriesScreen(month, { month = it }, ::open) { confirm = it }
                                "settings" -> SettingsScreen(::export, { importFile.launch(arrayOf("application/json", "text/csv", "application/octet-stream")) }, { confirm = it }, { text, name -> pendingExport = PendingExport(text, false); exportJson.launch(name) })
                                else -> HomeScreen(month, { month = it }, { route = it }, ::open, ::export)
                            }
                        }
                    }
                }
            }
            sheet?.let { s -> LedgerSheet(s, month, { sheet = null }, { confirm = it }, { title, date, description ->
                runCatching { val start = LocalDate.parse(date).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli(); context.startActivity(Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI).putExtra(CalendarContract.Events.TITLE, title).putExtra(CalendarContract.Events.DESCRIPTION, description).putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start).putExtra(CalendarContract.EXTRA_EVENT_END_TIME, start + 86_400_000).putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, true)) }.onFailure { store.error = "ক্যালেন্ডার অ্যাপ পাওয়া যায়নি" }
            }) }
            if (assistant) MunshiSheet(route, month, { assistant = false }) { v ->
                when {
                    v.type == "navigate" -> { assistant = false; navigate(v.path ?: "/"); true }
                    v.type == "settings" -> { val raw = ledgerJson.encodeToJsonElement(store.settings).jsonObject.toMutableMap(); raw.putAll(v.patch); store.updateSettings(ledgerJson.decodeFromJsonElement(JsonObject(raw))) }
                    v.action == "month" -> { month = v.monthKey ?: month; assistant = false; navigate(v.path ?: "/"); true }
                    v.action == "export-backup" -> { export("backup"); true }
                    v.action == "export-csv" -> { export("csv", v.monthKey); true }
                    v.action == "insight" -> { assistant = false; open(SheetRequest("insight", v.categoryId)); true }
                    v.action == "history" -> { assistant = false; open(SheetRequest("history", v.txId)); true }
                    v.action?.startsWith("sheet-") == true -> { assistant = false; open(SheetRequest(v.action!!.removePrefix("sheet-"), v.txId ?: v.walletId ?: v.categoryId ?: v.todoId, v.kind)); true }
                    v.action == "reminder" -> { assistant = false; open(SheetRequest("history", v.txId)); true }
                    v.action == "reset" -> { confirm = ConfirmRequest("সব ডেটা মুছবেন?", "একটি নিরাপত্তা কপি রাখা হবে।", true) { store.reset() }; true }
                    else -> store.save { Munshi.apply(it, v) }
                }
            }
            confirm?.let { c -> AlertDialog(onDismissRequest = { confirm = null; typed = "" }, title = { HText(c.title, size = 21, weight = FontWeight.SemiBold) }, text = { Column { HText(c.body); if (c.typed) OutlinedTextField(typed, { typed = it }, label = { HText("নিশ্চিত করতে রিসেট লিখুন") }, modifier = Modifier.padding(top = 15.dp)) } }, confirmButton = { TextButton(onClick = { val f = c.run; confirm = null; typed = ""; f() }, enabled = !c.typed || typed.trim() == if (store.settings.lang == "en") "RESET" else "রিসেট") { HText("নিশ্চিত করুন", color = Rose) } }, dismissButton = { TextButton({ confirm = null; typed = "" }) { HText("থাক") } }) }
            importLedger?.let { l -> AlertDialog(onDismissRequest = { importLedger = null }, title = { HText("ফাইলে যা আছে", size = 22) }, text = { HText("${l.transactions.count { it.deletedAt == null }}টি লেনদেন · ${l.wallets.size}টি ওয়ালেট · ${l.categories.size}টি ক্যাটাগরি। বর্তমান খাতার একটি নিরাপত্তা কপি রাখা হবে।") }, confirmButton = { TextButton({ if (store.replace(l, true)) importLedger = null }) { HText("মিলিয়ে নিন") } }, dismissButton = { Row { TextButton({ confirm = ConfirmRequest("পুরো খাতা বদলে দেবেন?", "বর্তমান সব হিসাব সরে গিয়ে ফাইলের খাতা বসবে।") { if (store.replace(l, false)) importLedger = null } }) { HText("বদলে দিন", color = Rose) }; TextButton({ importLedger = null }) { HText("থাক") } } }) }
            importCsv?.let { csv ->
                val preview = remember(csv, store.ledger) { Csv.merge(store.ledger, csv.rows) }
                AlertDialog(onDismissRequest = { importCsv = null }, title = { HText("CSV-তে যা আছে", size = 22) }, text = { HText("${preview.added}টি নতুন লেনদেন, ${preview.skipped}টি ডুপ্লিকেট বাদ, ${preview.newCategories}টি নতুন ক্যাটাগরি, ${preview.newWallets}টি নতুন ওয়ালেট। CSV-তে পরিশোধের আলাদা তারিখ বা বাকির শেষ তারিখ থাকে না।") }, confirmButton = { TextButton({ if (store.safety("csv") && store.save { Csv.merge(it, csv.rows).ledger }) importCsv = null }, enabled = preview.added > 0) { HText("খাতায় যোগ করুন") } }, dismissButton = { TextButton({ importCsv = null }) { HText("থাক") } })
            }
        }
    }
}

@Composable fun Brand() {
    val en = LocalStore.current.settings.lang == "en"
    Text(if (en) "Hishab" else "হিসাব", fontFamily = if (en) EnglishDisplay else BrandFont, color = MaterialTheme.colorScheme.primary, fontSize = 34.sp)
}

@Composable fun MonthControl(month: String, change: (String) -> Unit) {
    val store = LocalStore.current
    Row(Modifier.fillMaxWidth().padding(vertical = 10.dp).border(1.dp, MaterialTheme.colorScheme.outlineVariant, CircleShape), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
        IButton("chevron-left", "আগের মাস") { change(YearMonth.parse(month).minusMonths(1).toString()) }
        HText(DateText.month(month, store.settings), Modifier.clickable { change(YearMonth.now().toString()) }.padding(10.dp), 17, weight = FontWeight.SemiBold)
        IButton("chevron-right", "পরের মাস") { change(YearMonth.parse(month).plusMonths(1).toString()) }
    }
}

@Composable fun HomeScreen(month: String, change: (String) -> Unit, navigate: (String) -> Unit, open: (SheetRequest) -> Unit, export: (String, String?) -> Unit) {
    val store = LocalStore.current; val l = store.ledger; val d = store.derived; val summary = monthSummary(d, month)
    SkyScene()
    LeatherBalance(totalBalance(l, d), onWallet = { navigate("wallets") })
    Row(Modifier.fillMaxWidth().padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(Triple("arrow-down-left", "আয়", SheetRequest("entry", kind = "income")), Triple("dues", "বাকি", SheetRequest("entry", direction = "payable")), Triple("swap", "স্থানান্তর", SheetRequest("transfer")), Triple("basket", "ফর্দে যোগ", SheetRequest("todo"))).forEach { (icon, title, s) ->
            Column(Modifier.weight(1f).clip(RoundedCornerShape(18.dp)).background(MaterialTheme.colorScheme.surface).border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(18.dp)).clickable { open(s) }.padding(vertical = 13.dp), horizontalAlignment = Alignment.CenterHorizontally) { Token(icon, if (icon == "dues") Rose else Teal, 34); HText(title, Modifier.padding(top = 5.dp), 12, weight = FontWeight.SemiBold) }
        }
    }
    if (l.wallets.all { it.openingPoisha == 0L } && (d.active.isEmpty() || totalBalance(l, d) < 0)) {
        SurfaceBlock(Modifier.padding(top = 16.dp).clickable { navigate("wallets") }, color = Color(0xFFF5E5BD).copy(alpha = .55f)) { HText("ওয়ালেটে এখন কত টাকা আছে?", size = 17, weight = FontWeight.SemiBold); HText("শুরুর ব্যালেন্সটা লিখে দিলে হাতে আছে ঠিক দেখাবে।", size = 13) }
    }
    if (backupDue(l, store.lastBackupAt)) SurfaceBlock(Modifier.padding(top = 12.dp)) { HText("হিসাবের একটা কপি তুলে রাখুন", weight = FontWeight.SemiBold); HText("সব হিসাব শুধু এই ডিভাইসে আছে। ফোনের বাইরেও একটি কপি রাখুন।", size = 13); HButton("ব্যাকআপ ফাইল নিন", "download", secondary = true) { export("backup", null) } }
    Section("মাসের আয়-ব্যয়"); MonthControl(month, change)
    MonthTotals(summary)
    SurfaceBlock(Modifier.padding(top = 12.dp)) { Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { HText("গত ৭ দিনের খরচ", size = 13, weight = FontWeight.SemiBold); MoneyText(dailyExpenses(d, LocalDate.now().toString(), 7).sumOf { it.second }, 18) }; WeekChart(dailyExpenses(d, LocalDate.now().toString(), 7)) }
    val due = openDueTotals(dueItems(d))
    if (due.payable + due.receivable > 0) { Section("দেনা-পাওনা ও বাজেট"); SurfaceBlock(Modifier.clickable { navigate("dues") }) { Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { Column { HText("আমি দেব", size = 13); MoneyText(due.payable, 23, Rose) }; Column { HText("আমি পাব", size = 13); MoneyText(due.receivable, 23, Leaf) } } } }
    val budget = l.budgets.find { it.monthKey == month }?.limit ?: 0
    SurfaceBlock(Modifier.padding(top = 12.dp).clickable { navigate("budget") }) { HText(if (budget == 0L) "এ মাসের বাজেট ঠিক করুন" else "মাসের বাজেট", weight = FontWeight.SemiBold); if (budget > 0) { MoneyText(budget); Progress(budgetState(budget, summary.expenseTotal).percent); HText("আর ${Money.format(budget - summary.expenseTotal, store.settings.digits)} বাকি", size = 13) } else HText("৮০% ছুঁলে আগেই জানিয়ে দেব", size = 13) }
    val frequent = d.active.filter { it.kind == "expense" && it.dueDirection == null && it.date >= LocalDate.now().minusDays(60).toString() }.groupBy { it.title }.values.filter { it.size >= 2 }.sortedByDescending { it.size }.take(6)
    if (frequent.isNotEmpty()) { Section("আবার লিখুন"); frequent.forEach { list -> val tx = list.maxBy { it.createdAt }; TransactionLine(tx) { open(SheetRequest("repeat", tx.id)) } } }
    Section("সাম্প্রতিক লেনদেন")
    val recent = d.active.filter { it.date.startsWith(month) }.sortedWith(compareByDescending<Tx> { it.date }.thenByDescending { it.createdAt }).take(6)
    if (d.active.isEmpty()) Empty("প্রথম হিসাবটা লিখে ফেলুন", "নিচের + চেপে প্রথম খরচ বা আয় লিখুন, অথবা মুনশিকে বলুন: আজ বাজারে ৫০০ টাকা খরচ। কোনো নমুনা ডেটা নেই; হিসাব পুরোপুরি আপনার।")
    else if (recent.isEmpty()) Empty("এ মাসে এখনো কিছু লেখা হয়নি")
    else recent.forEach { tx -> TransactionLine(tx) { open(SheetRequest("txactions", tx.id)) } }
}

@Composable fun MonthTotals(s: MonthSummary) {
    SurfaceBlock {
        Row(Modifier.fillMaxWidth()) { Column(Modifier.weight(1f)) { HText("আয়", size = 13); MoneyText(s.incomeTotal, 25, Leaf); HText(if (s.incomeUnreceived > 0) "পাওয়া বাকি ${Money.format(s.incomeUnreceived, LocalStore.current.settings.digits)}" else if (s.incomeTotal == 0L) "এখনো লেখা হয়নি" else "পুরোটাই হাতে এসেছে", size = 12) }; Column(Modifier.weight(1f)) { HText("খরচ (বাকিসহ)", size = 13); MoneyText(s.expenseTotal, 25); HText(if (s.expenseUnpaid > 0) "দেওয়া বাকি ${Money.format(s.expenseUnpaid, LocalStore.current.settings.digits)}" else if (s.expenseTotal == 0L) "এখনো লেখা হয়নি" else "পুরোটাই পরিশোধিত", size = 12) } }
        if (s.count > 0) { HorizontalDivider(); Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { HText("${Money.localize(s.count.toString(), LocalStore.current.settings.digits)}টি লেনদেন", size = 12); HText(if (s.incomeTotal >= s.expenseTotal) "উদ্বৃত্ত" else "ঘাটতি", size = 12); MoneyText(kotlin.math.abs(s.incomeTotal - s.expenseTotal), 16) } }
    }
}

@Composable fun TransactionLine(tx: Tx, onClick: () -> Unit) {
    val store = LocalStore.current; val cat = store.ledger.categories.find { it.id == tx.categoryId }; val remaining = remainingOf(store.derived, tx)
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Token(cat?.icon ?: "tag", hex(cat?.color ?: "#145443"), 43)
        Column(Modifier.weight(1f)) { HText(tx.title, size = 16, weight = FontWeight.SemiBold, lines = 1); HText("${cat?.name ?: ""} · ${DateText.date(tx.date, store.settings, false)}", size = 12, color = MaterialTheme.colorScheme.onSurfaceVariant); if (remaining > 0 && tx.dueDirection != null) HText("বাকি ${Money.format(remaining, store.settings.digits)}", size = 11, color = Rose) }
        MoneyText(tx.amount, 18, if (tx.kind == "income") Leaf else MaterialTheme.colorScheme.onSurface)
        HIcon("chevron-right", 16, MaterialTheme.colorScheme.onSurfaceVariant)
    }
    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .6f))
}

@Composable fun TransactionsScreen(month: String, change: (String) -> Unit, seed: String, open: (SheetRequest) -> Unit, export: (String, String?) -> Unit) {
    val store = LocalStore.current; val d = store.derived; var q by rememberSaveable(seed) { mutableStateOf(seed) }; var filter by rememberSaveable { mutableStateOf("all") }; var all by rememberSaveable { mutableStateOf(false) }; var filters by rememberSaveable { mutableStateOf(false) }; var cat by rememberSaveable { mutableStateOf("") }; var wallet by rememberSaveable { mutableStateOf("") }
    val rows = d.active.filter { (all || it.date.startsWith(month)) && (filter == "all" || if (filter == "due") it.dueDirection != null && remainingOf(d, it) > 0 else it.kind == filter) && (cat.isBlank() || cat == it.categoryId) && (wallet.isBlank() || wallet == it.walletId || d.paymentsByTx[it.id]?.any { p -> p.walletId == wallet } == true) && (q.isBlank() || listOf(it.title, it.party, it.note, d.catById[it.categoryId]?.name).any { s -> s?.contains(q, ignoreCase = true) == true }) }.sortedWith(compareByDescending<Tx> { it.date }.thenByDescending { it.createdAt })
    PageHeading("transactions", "লেনদেন", "${Money.localize(rows.size.toString(), store.settings.digits)}টি এন্ট্রি")
    if (!all) MonthControl(month, change)
    Row(verticalAlignment = Alignment.CenterVertically) { OutlinedTextField(q, { q = it }, Modifier.weight(1f), placeholder = { HText("শিরোনাম, দোকান, নোট খুঁজুন", size = 13) }, leadingIcon = { HIcon("search", 19) }, singleLine = true, shape = RoundedCornerShape(15.dp)); IButton("filter", "ক্যাটাগরি ও ওয়ালেট দিয়ে ছাঁকুন") { filters = !filters }; IButton("download", "CSV নামান") { export("csv", if (all) null else month) } }
    Spacer(Modifier.height(12.dp)); Segments(filter, listOf("all" to "সব", "expense" to "খরচ", "income" to "আয়", "due" to "বাকি")) { filter = it }
    if (filters) { ChoiceField("ক্যাটাগরি", cat, listOf("" to "সব ক্যাটাগরি") + store.ledger.categories.map { it.id to it.name }) { cat = it }; ChoiceField("ওয়ালেট", wallet, listOf("" to "সব ওয়ালেট") + store.ledger.wallets.map { it.id to it.name }) { wallet = it }; HButton(if (all) "শুধু নির্বাচিত মাস দেখুন" else "সব মাসের লেনদেন দেখুন", secondary = true, modifier = Modifier.fillMaxWidth()) { all = !all } }
    if (rows.isEmpty()) { Empty(if (q.isBlank()) "এ মাসের পাতা সাদা" else "কিছু পাওয়া যায়নি", "+ চেপে নতুন হিসাব লিখুন, অথবা মুনশিকে বলুন।"); if (q.isNotBlank() || cat.isNotBlank() || wallet.isNotBlank() || filter != "all") HButton("ছাঁকনি সরান", secondary = true) { q = ""; cat = ""; wallet = ""; filter = "all" } }
    rows.groupBy { it.date }.forEach { (date, list) -> Section(DateText.date(date, store.settings)); list.forEach { TransactionLine(it) { open(SheetRequest("txactions", it.id)) } } }
}

@Composable fun DuesScreen(open: (SheetRequest) -> Unit) {
    val store = LocalStore.current; val items = dueItems(store.derived); val totals = openDueTotals(items); var tab by rememberSaveable { mutableStateOf("payable") }; var settled by rememberSaveable { mutableStateOf(false) }
    PageHeading("dues", "বাকির খাতা", "দেনা, পাওনা ও আংশিক পরিশোধ এক জায়গায়")
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { Column(Modifier.weight(1f).background(Rose.copy(alpha = .08f), RoundedCornerShape(15.dp)).padding(16.dp)) { HText("আমি দেব", size = 14); MoneyText(totals.payable, 27, Rose) }; Column(Modifier.weight(1f).background(Leaf.copy(alpha = .08f), RoundedCornerShape(15.dp)).padding(16.dp)) { HText("আমি পাব", size = 14); MoneyText(totals.receivable, 27, Leaf) } }
    Spacer(Modifier.height(16.dp)); Segments(tab, listOf("payable" to "দেনা", "receivable" to "পাওনা", "all" to "সব")) { tab = it }
    val list = items.filter { (tab == "all" || it.direction == tab) && if (settled) it.remaining == 0L else it.remaining > 0 }.sortedBy { it.tx.dueDate ?: "9999-12-31" }
    if (list.isEmpty()) Empty(if (settled) "এখনো কোনো বাকি শোধ হয়নি" else if (tab == "receivable") "কারো কাছে পাওনা নেই" else "কোনো খোলা বাকি নেই", "দোকানে বাকিতে কিনলে বা কাউকে ধার দিলে নতুন বাকি যোগ করুন।", "dues")
    list.forEach { item -> val tx = item.tx
        SurfaceBlock(Modifier.padding(top = 12.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) { Column(Modifier.weight(1f)) { HText(tx.party ?: tx.title, size = 18, weight = FontWeight.SemiBold); HText("মূল ${Money.format(tx.amount, store.settings.digits)}", size = 12) }; MoneyText(item.remaining, 23, if (item.direction == "receivable") Leaf else Rose) }
            Progress(if (tx.amount > 0) item.paid * 100 / tx.amount else 0)
            HText(tx.dueDate?.let { DateText.due(it, store.settings) } ?: DateText.date(tx.date, store.settings), size = 12, color = if (tx.dueDate != null && tx.dueDate!! < LocalDate.now().toString() && item.remaining > 0) Rose else MaterialTheme.colorScheme.onSurfaceVariant)
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) { TextButton({ open(SheetRequest("history", tx.id)) }) { HText("ইতিহাস", color = MaterialTheme.colorScheme.primary) }; IButton("edit", "সম্পাদনা") { open(SheetRequest("entry", tx.id)) }; if (item.remaining > 0) HButton(if (tx.kind == "income") "টাকা পেলাম" else "পরিশোধ করুন") { open(SheetRequest("pay", tx.id)) } }
        }
    }
    TextButton({ settled = !settled }, Modifier.alignCenterHorizontally()) { HText(if (settled) "খোলা বাকিতে ফিরুন" else "শোধ হওয়া বাকি দেখুন") }
}
private fun Modifier.alignCenterHorizontally(): Modifier = this.fillMaxWidth()

@Composable fun WalletsScreen(open: (SheetRequest) -> Unit, ask: (ConfirmRequest) -> Unit) {
    val store = LocalStore.current; val l = store.ledger; val d = store.derived; var archived by rememberSaveable { mutableStateOf(false) }
    PageHeading("wallets", "ওয়ালেট", "যেখানে আপনার টাকা আছে"); LeatherBalance(totalBalance(l, d), false)
    HButton("টাকা স্থানান্তর", "swap", Modifier.fillMaxWidth().padding(top = 12.dp), secondary = true, enabled = l.wallets.count { !it.archived } > 1) { open(SheetRequest("transfer")) }
    l.wallets.filter { !it.archived || archived }.forEach { w ->
        SurfaceBlock(Modifier.padding(top = 12.dp)) { Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) { Token(if (w.type == "bank") "bank" else if (w.type in listOf("bkash", "nagad", "rocket")) "smartphone" else "wallet", hex(w.color)); Column(Modifier.weight(1f)) { HText(w.name, size = 17, weight = FontWeight.SemiBold); HText("শুরুতে ${Money.format(w.openingPoisha, store.settings.digits)}", size = 12) }; MoneyText(d.balances[w.id] ?: 0, 20); IButton("edit", "সম্পাদনা") { open(SheetRequest("wallet", w.id)) } }; if (w.archived) HButton("ফিরিয়ে আনুন", secondary = true) { store.save { Mutations.archiveWallet(it, w.id, false) } } }
    }
    if (l.wallets.any { it.archived }) TextButton({ archived = !archived }) { HText("আর্কাইভ করা") }
    Section("সাম্প্রতিক স্থানান্তর")
    val transfers = l.transfers.filter { it.deletedAt == null }.sortedByDescending { it.createdAt }.take(12)
    if (transfers.isEmpty()) Empty("এখনো কোনো স্থানান্তর নেই", "এক ওয়ালেট থেকে আরেকটায় টাকা সরালে এখানে লেখা থাকবে।", "swap")
    transfers.forEach { transfer -> Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) { Column(Modifier.weight(1f)) { HText("${l.wallets.find { it.id == transfer.fromWalletId }?.name} → ${l.wallets.find { it.id == transfer.toWalletId }?.name}", size = 14, weight = FontWeight.SemiBold); HText(DateText.date(transfer.date, store.settings), size = 12) }; MoneyText(transfer.amount, 17); IButton("trash", "স্থানান্তর বাতিল", Rose) { ask(ConfirmRequest("স্থানান্তরটি বাতিল করবেন?", "দুই ওয়ালেটের ব্যালেন্স আগের অবস্থায় ফিরবে।") { store.save { it.copy(transfers = it.transfers.map { t -> if (t.id == transfer.id) t.copy(deletedAt = now(), updatedAt = now()) else t }) } }) } }; HorizontalDivider() }
}

@Composable fun ShoppingScreen(open: (SheetRequest) -> Unit) {
    val store = LocalStore.current; val todos = store.ledger.todos.filter { it.deletedAt == null }; val weights = mapOf("high" to 0, "normal" to 1, "low" to 2)
    val list = todos.sortedWith(compareBy<Todo> { it.done }.thenBy { weights[it.priority] ?: 1 }.thenBy { it.createdAt })
    PageHeading("shopping", "কেনার তালিকা", if (todos.none { !it.done }) "বাজারে যাওয়ার আগে লিখে রাখুন" else "${Money.localize(todos.count { !it.done }.toString(), store.settings.digits)}টি বাকি · আনুমানিক ${Money.format(todos.filterNot { it.done }.sumOf { it.estimate ?: 0 }, store.settings.digits)}")
    if (list.isEmpty()) Empty("তালিকা ফাঁকা", "বাজারের ফর্দ এখানে লিখুন। কেনা হলে এক চাপে খরচের খাতায় তুলে ফেলা যাবে।", "basket")
    list.forEach { todo ->
        val converted = todo.convertedTxId != null && store.ledger.transactions.any { it.id == todo.convertedTxId && it.deletedAt == null }
        SurfaceBlock(Modifier.padding(top = 10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(todo.done, { store.save { Munshi.apply(it, Voucher("todo-toggle", todoId = todo.id, patch = buildJsonObject { put("done", !todo.done) })) } }, enabled = !converted); Column(Modifier.weight(1f)) { HText(todo.title, size = 18, weight = FontWeight.SemiBold); HText(listOfNotNull(todo.qtyMilli?.let { Money.localize(Money.milliInput(it), store.settings.digits) + " " + (todo.unit ?: "") }, todo.estimate?.let { "≈ " + Money.format(it, store.settings.digits) }, todo.dueDate?.let { DateText.due(it, store.settings) }).joinToString(" · "), size = 12) }; if (todo.priority == "high" && !todo.done) HText("জরুরি", size = 12, color = Rose) }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) { if (!converted) HButton("খরচে লিখুন", secondary = true) { open(SheetRequest("entry", todoId = todo.id)) } else HText("খরচে তোলা হয়েছে", size = 12, color = Leaf); IButton("edit", "সম্পাদনা") { open(SheetRequest("todo", todo.id)) }; IButton("trash", "সরান", Rose) { store.save { Munshi.apply(it, Voucher("todo-delete", todoId = todo.id)) } } }
        }
    }
}

@Composable fun BudgetScreen(month: String, change: (String) -> Unit, open: (SheetRequest) -> Unit) {
    val store = LocalStore.current; val l = store.ledger; val d = store.derived; val spent = monthSummary(d, month).expenseTotal; val limit = l.budgets.find { it.monthKey == month }?.limit ?: 0; val b = budgetState(limit, spent)
    PageHeading("budget", "বাজেট", "সীমা ছুঁলে জানাবে, আটকাবে না"); MonthControl(month, change)
    SurfaceBlock { HText(if (limit > 0) "মাসের সীমা" else "এ মাসের বাজেট নেই", size = 19, weight = FontWeight.SemiBold); if (limit > 0) { MoneyText(limit, 33); HText("খরচ হয়েছে ${Money.format(spent, store.settings.digits)} (বাকিসহ)", size = 14); Progress(b.percent, if (b.warning == "full") Rose else if (b.warning == "eighty") Gold else Teal); HText(if (b.remaining < 0) "সীমা ছাড়িয়েছে ${Money.format(-b.remaining, store.settings.digits)}" else "আরও ${Money.format(b.remaining, store.settings.digits)} খরচ করা যাবে", size = 14, color = if (b.warning == "full") Rose else MaterialTheme.colorScheme.primary) }; HButton(if (limit > 0) "সীমা বদলান" else "বাজেট ঠিক করুন", "target", secondary = limit > 0) { open(SheetRequest("budget")) }; if (l.budgets.any { it.monthKey == YearMonth.parse(month).minusMonths(1).toString() }) HButton("গত মাসের মতো", "copy", secondary = true) { store.save { Mutations.copyBudget(it, YearMonth.parse(month).minusMonths(1).toString(), month) } } }
    if (b.warning != "none") HText(if (b.warning == "full") "এ মাসের বাজেট শেষ। তবু নতুন খরচ লিখতে বাধা নেই; হিসাব ঠিকই থাকবে।" else "বাজেটের ৮০% খরচ হয়ে গেছে। বাকি দিনগুলো একটু হিসাব করে চলুন।", Modifier.padding(top = 12.dp), 14, if (b.warning == "full") Rose else Gold)
    Section("ক্যাটাগরি ধরে সীমা")
    val spend = categorySpend(d, month).associateBy { it.categoryId }
    l.categories.filter { it.kind == "expense" && (!it.archived || spend.containsKey(it.id)) }.forEach { c -> val max = l.categoryBudgets.find { it.monthKey == month && it.categoryId == c.id }?.limit ?: 0; val cost = spend[c.id]?.amount ?: 0
        Column(Modifier.fillMaxWidth().clickable { open(SheetRequest("budget", c.id)) }.padding(vertical = 13.dp)) { Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) { Token(c.icon, hex(c.color), 36); HText(c.name, Modifier.weight(1f), 15, weight = FontWeight.SemiBold); if (max > 0) HText("${Money.format(cost, store.settings.digits)} / ${Money.format(max, store.settings.digits)}", size = 12) else HIcon("plus", 17) }; if (max > 0) { Spacer(Modifier.height(9.dp)); Progress(budgetState(max, cost).percent) } }; HorizontalDivider()
    }
}

@Composable fun ReportsScreen(month: String, change: (String) -> Unit, open: (SheetRequest) -> Unit, export: (String, String?) -> Unit) {
    val store = LocalStore.current; val d = store.derived; val s = monthSummary(d, month); val spend = categorySpend(d, month); val shares = largestRemainder(spend.map { it.amount })
    PageHeading("reports", "রিপোর্ট", "কোথায় কত গেল, এক নজরে"); MonthControl(month, change)
    if (s.count == 0) Empty("এ মাসে দেখানোর মতো কিছু নেই", "লেনদেন যোগ করলে এখানে চার্ট ও তুলনা দেখা যাবে।", "chart")
    else {
        MonthTotals(s); Section("ক্যাটাগরি অনুযায়ী খরচ"); DonutChart(spend)
        spend.forEachIndexed { i, r -> val c = d.catById[r.categoryId]
            Row(Modifier.fillMaxWidth().clickable { open(SheetRequest("insight", r.categoryId)) }.padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) { Box(Modifier.size(12.dp).background(hex(c?.color ?: "#145443"), CircleShape)); HText(c?.name ?: "অজানা", Modifier.weight(1f).padding(start = 10.dp), 15); MoneyText(r.amount, 17); HText("${Money.localize(shares[i].toString(), store.settings.digits)}%", Modifier.width(44.dp).padding(start = 10.dp), 12) }
        }
        Section("শেষ ৭ দিনের খরচ"); WeekChart(dailyExpenses(d, if (month == YearMonth.now().toString()) LocalDate.now().toString() else YearMonth.parse(month).atEndOfMonth().toString(), 7))
        Section("বাকির অবস্থা"); SurfaceBlock { listOf("পরিশোধিত খরচ" to s.expensePaid, "বাকি খরচ (এখনো দেওয়া হয়নি)" to s.expenseUnpaid, "প্রাপ্ত আয়" to s.incomeReceived, "আয়ের বাকি (এখনো পাওয়া যায়নি)" to s.incomeUnreceived).forEach { (label, value) -> Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.SpaceBetween) { HText(label, size = 13); MoneyText(value, 16) } } }
    }
    HButton("এ মাসের CSV ডাউনলোড", "download", Modifier.fillMaxWidth().padding(top = 20.dp), secondary = true) { export("csv", month) }
}

@Composable fun CategoriesScreen(month: String, change: (String) -> Unit, open: (SheetRequest) -> Unit, ask: (ConfirmRequest) -> Unit) {
    val store = LocalStore.current; var kind by rememberSaveable { mutableStateOf("expense") }; var archived by rememberSaveable { mutableStateOf(false) }; val spend = categorySpend(store.derived, month, kind).associateBy { it.categoryId }
    PageHeading("categories", "ক্যাটাগরি", "আয়-খরচকে নিজের মতো সাজিয়ে নিন"); Segments(kind, listOf("expense" to "খরচ", "income" to "আয়")) { kind = it }; MonthControl(month, change)
    store.ledger.categories.filter { it.kind == kind && (!it.archived || archived) }.sortedByDescending { spend[it.id]?.amount ?: 0 }.forEach { c ->
        Row(Modifier.fillMaxWidth().padding(vertical = 13.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) { Box(Modifier.clickable { open(SheetRequest("insight", c.id)) }) { Token(c.icon, hex(c.color)) }; Column(Modifier.weight(1f).clickable { open(SheetRequest("insight", c.id)) }) { HText(c.name, size = 16, weight = FontWeight.SemiBold); HText(spend[c.id]?.let { "${Money.localize(it.count.toString(), store.settings.digits)}টি লেনদেন" } ?: "এ মাসে কিছু নেই", size = 12) }; if (spend[c.id] != null) MoneyText(spend.getValue(c.id).amount, 16); IButton("edit", "সম্পাদনা") { open(SheetRequest("category", c.id)) }; IButton(if (c.archived) "undo" else "close", if (c.archived) "ফিরিয়ে আনুন" else "আর্কাইভ") { ask(ConfirmRequest(if (c.archived) "ক্যাটাগরি ফিরিয়ে আনবেন?" else "ক্যাটাগরি আর্কাইভ করবেন?", "পুরোনো লেনদেন ও রিপোর্ট অক্ষত থাকবে।") { store.save { Mutations.archiveCategory(it, c.id, !c.archived) } }) } }; HorizontalDivider()
    }
    if (store.ledger.categories.any { it.kind == kind && it.archived }) TextButton({ archived = !archived }) { HText("আর্কাইভ করা") }
}

@Composable fun SettingsScreen(export: (String, String?) -> Unit, importFile: () -> Unit, ask: (ConfirmRequest) -> Unit, exportText: (String, String) -> Unit) {
    val store = LocalStore.current; val context = LocalContext.current
    PageHeading("settings", "সেটিংস", "খাতার যত্ন, কপি আর চেহারা")
    SurfaceBlock { HText("ভাষা · Language", weight = FontWeight.SemiBold); Segments(store.settings.lang, listOf("bn" to "বাংলা", "en" to "English")) { store.updateSettings(store.settings.copy(lang = it, digits = it)) } }
    Section("আপনার খাতা শুধু এই ডিভাইসে থাকে"); HText("কোনো অ্যাকাউন্ট, সার্ভার বা সিঙ্ক নেই; একটি হিসাবও ইন্টারনেটে যায় না। ফোন হারালে বা অ্যাপের ডেটা মুছলে খাতা ফেরানোর একমাত্র পথ আপনার রাখা ব্যাকআপ ফাইল।", size = 14, color = MaterialTheme.colorScheme.onSurfaceVariant)
    HText(if (store.lastBackupAt == 0L) "এই ডিভাইস থেকে এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি" else "শেষ ব্যাকআপ ফাইল: ${Money.localize((backupAgeDays(store.lastBackupAt) ?: 0).toString(), store.settings.digits)} দিন আগে", Modifier.padding(top = 12.dp), 13, Gold)
    Section("ব্যাকআপ ফাইল"); SurfaceBlock { HButton("পূর্ণ ব্যাকআপ নামান", "download", Modifier.fillMaxWidth()) { export("backup", null) }; HButton("লেনদেনের CSV নামান", "download", Modifier.fillMaxWidth(), secondary = true) { export("csv", null) }; HButton("ফাইল থেকে খাতায় আনুন", "upload", Modifier.fillMaxWidth(), secondary = true, onClick = importFile); HText("JSON: পুরো খাতা। CSV: শুধু লেনদেনের তালিকা; ডুপ্লিকেট বাদ যায়।", size = 12); HButton("ব্যাকআপ শেয়ার করুন", "file", Modifier.fillMaxWidth(), secondary = true) { runCatching { val dir = File(context.cacheDir, "exports").apply { mkdirs() }; val file = File(dir, "hishab-backup.json"); file.writeText(makeBackup(store.ledger)); val uri = FileProvider.getUriForFile(context, context.packageName + ".files", file); context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("application/json").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "হিসাব")) }.onFailure { store.error = "শেয়ার করা যায়নি: ${it.message}" } } }
    if (findOverpaid(store.ledger).isNotEmpty()) HText("কিছু লেনদেনে মূল পরিমাণের বেশি পরিশোধ লেখা আছে। বাকির ইতিহাসে বাড়তি পরিশোধ যাচাই করুন।", Modifier.padding(top = 12.dp), 14, Rose)
    Section("নিরাপত্তা কপি"); val copies = store.copies()
    HText("এগুলোও এই ডিভাইসেই থাকে, ব্যাকআপ ফাইলের বিকল্প নয়। শেষ ৭ দিনের ও সর্বশেষ ৩টি পরিবর্তনের কপি।", size = 13, color = MaterialTheme.colorScheme.onSurfaceVariant)
    if (copies.isEmpty()) HText("এখনো কোনো কপি জমেনি।", Modifier.padding(vertical = 15.dp), 14)
    copies.forEach { copy -> SurfaceBlock(Modifier.padding(top = 10.dp)) { HText(copy.reason, weight = FontWeight.SemiBold); HText(copy.date, size = 12); Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { HButton("নামান", "download", secondary = true) { exportText(copy.file.readText(), copy.file.name) }; HButton("ফিরিয়ে আনুন", secondary = true) { ask(ConfirmRequest("এই কপি ফিরিয়ে আনবেন?", "বর্তমান খাতারও একটি নিরাপত্তা কপি রাখা হবে।") { val result = Backups.parse(copy.file.readText()); if (result.ledger != null) store.replace(result.ledger!!, false) else store.error = result.errors.joinToString("\n") }) } } } }
    Section("চেহারা"); SurfaceBlock { HText("থিম", weight = FontWeight.SemiBold); Segments(store.settings.theme, listOf("time" to "সময়", "light" to "হালকা", "dark" to "গাঢ়", "system" to "অটো")) { store.updateSettings(store.settings.copy(theme = it)) }; HText("সংখ্যার ধরন", Modifier.padding(top = 8.dp), weight = FontWeight.SemiBold); Segments(store.settings.digits, listOf("bn" to "বাংলা ১২৩", "en" to "English 123")) { store.updateSettings(store.settings.copy(digits = it)) } }
    Section("খাতার নিয়ম"); HText("টাকা পয়সায় পূর্ণসংখ্যায় রাখা হয়। মাসের খরচে বাকি ধরা হয়; ওয়ালেট কমে শুধু প্রকৃত পরিশোধে। স্থানান্তর আয়-খরচ নয়। মুনশি খাতা বদলানোর আগে খসড়া দেখায়।", size = 14)
    Section("বিপজ্জনক এলাকা"); HButton("সব ডেটা মুছে নতুন করে শুরু", "trash", secondary = true) { ask(ConfirmRequest("সব ডেটা মুছবেন?", "আগে একটি ব্যাকআপ ফাইল নিন। একটি নিরাপত্তা কপি রাখা হবে।", true) { store.reset() }) }
    HText("হিসাব ৩.৩ · আপনার টাকা, আপনার হিসাব, আপনার যন্ত্রে", Modifier.fillMaxWidth().padding(top = 32.dp, bottom = 14.dp), 12, MaterialTheme.colorScheme.onSurfaceVariant)
}