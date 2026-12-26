package app.hishab

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hishab.core.*

private fun money(v: Long) = Money.format(v)
private fun num(v: Int) = Money.formatNumber(v.toLong())

@Composable
fun MonthSwitcher(app: AppState) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
        IconBtn("chevron-left", tb("আগের মাস", "Previous month")) { app.month = Dates.shiftMonth(app.month, -1) }
        T(Dates.monthLabel(app.month), 16.sp, bold = true, modifier = Modifier.clickable { app.month = Dates.currentMonthKey() })
        IconBtn("chevron-right", tb("পরের মাস", "Next month")) { app.month = Dates.shiftMonth(app.month, 1) }
    }
}

@Composable
private fun PageHeader(scene: String, title: String, subtitle: String, action: (@Composable () -> Unit)? = null) {
    val tint = when (scene) {
        "dues" -> pal.rose; "wallets" -> pal.wash[2]; "shopping" -> pal.leaf; "budget" -> pal.gold; "reports" -> pal.blue
        else -> pal.primary
    }
    Box(Modifier.fillMaxWidth().height(160.dp)) {
        Art("$scene-" + if (pal.dark) "dark" else "light", Modifier.fillMaxSize(), androidx.compose.ui.layout.ContentScale.Crop)
        Row(Modifier.align(Alignment.BottomStart).fillMaxWidth(0.68f).padding(bottom = 10.dp), verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f, false)) { T(title, 34.sp, tint, font = displayFont); T(subtitle, 13.5.sp) }
            action?.invoke()
        }
    }
}

@Composable
private fun TxRow(app: AppState, t: Tx, showDate: Boolean = true) {
    var open by rememberSaveable(t.id) { mutableStateOf(false) }
    val d = app.derived
    val cat = d.catById[t.categoryId]
    val income = t.kind == "income"
    val status = d.statusOf(t)
    val remaining = d.remainingOf(t)
    val pays = d.paymentsByTx[t.id].orEmpty()
    val walletName = I18n.tn(app.ledger.wallets.find { it.id == (t.walletId ?: pays.lastOrNull()?.walletId) }?.name)
    val sub = listOfNotNull(if (showDate) Dates.relative(t.date) else null, t.party?.takeIf { it != t.title },
        when (status) { "partial" -> tr("আংশিক"); "unpaid" -> tr("বাকি"); else -> walletName.ifEmpty { null } }).joinToString(" · ")
    Row(Modifier.fillMaxWidth().clickable { open = !open }.padding(vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
        Dab(cat?.icon ?: "tag", hex(cat?.color ?: "#5B6B3A"), 42.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) { T(t.title, 15.sp, bold = true, lines = 1); T(sub, 12.5.sp, pal.muted, lines = 1) }
        Column(horizontalAlignment = Alignment.End) {
            Num((if (income) "+" else "") + money(t.amount), 16.sp, if (income) pal.leaf else pal.ink)
            T(if (status == "paid") (if (income) tr("প্রাপ্ত") else tr("পরিশোধিত")) else tr("বাকি {0}", money(remaining)), 12.sp, if (status == "paid") pal.muted else pal.rose)
        }
    }
    if (!open) return
    val due = t.dueDate?.takeIf { remaining > 0 }?.let { Dates.dueLabel(it) }
    Column(Modifier.fillMaxWidth().padding(bottom = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        T(listOfNotNull(I18n.tn(cat?.name).ifEmpty { tr("ক্যাটাগরি নেই") },
            if (status == "partial") tr("আংশিক পরিশোধ") else if (status == "unpaid") tr("এখনো দেওয়া হয়নি") else null, due?.text,
            if (t.qtyMilli != null && t.unitPrice != null) "${Money.formatQuantity(t.qtyMilli!!)} ${t.unit ?: ""} × ${money(t.unitPrice!!)}" else null).joinToString(" · "), 13.sp, pal.muted)
        t.note?.let { T(it, 13.5.sp) }
        Flow {
            Btn(tr("সম্পাদনা"), icon = "edit", style = "soft") { app.sheet = Sheet.Entry(txId = t.id) }
            if (remaining > 0) Btn(if (income) tr("টাকা পেলাম") else tr("পরিশোধ করুন"), icon = "check") { app.sheet = Sheet.Pay(t.id) }
            if (pays.isNotEmpty()) Btn(tr("ইতিহাস"), icon = "list", style = "outline") { app.sheet = Sheet.History(t.id) }
            IconBtn("trash", tr("মুছুন"), pal.rose) {
                app.confirm = Confirm(tr("লেনদেনটি মুছবেন?"), if (pays.isNotEmpty()) tr("এর পরিশোধগুলোও ওয়ালেট ব্যালেন্স থেকে বাদ যাবে। চাইলে পরে ফিরিয়ে আনা যাবে।") else "", tr("মুছুন")) { app.deleteTransaction(t.id) }
            }
        }
    }
}

/* ---------------- home ---------------- */

@Composable
fun HomePage(app: AppState) {
    val d = app.derived
    val l = app.ledger
    val wallets = l.wallets.filter { !it.archived }
    val balance = Accounting.totalBalance(l, d)
    val s = Accounting.monthSummary(d, app.month)
    val today = Dates.today()

    // 1. the live sky over the water, painted for this hour and weather; greeting in light ink by night
    val moment = rememberMoment()
    val nightInk = moment.light.night + moment.light.dusk * 0.72 > 0.5
    val skyInk = if (nightInk) Color(0xFFF6F2E9) else Color(0xFF1B2A33)
    Box(Modifier.fillMaxWidth().height(272.dp)) {
        LiveSky(moment, Modifier.fillMaxSize(), app.reduceMotion)
        Column(Modifier.align(Alignment.TopStart).padding(top = 24.dp, start = 16.dp)) {
            T(Dates.greeting(java.time.LocalTime.now().hour), 34.sp, skyInk, font = displayFont)
            T(Dates.formatLong(today), 14.sp, skyInk.copy(alpha = 0.86f))
            T(Dates.banglaDate(today), 12.5.sp, skyInk.copy(alpha = 0.78f))
        }
    }
    // 2. the money in hand lives in a stitched leather wallet with notes peeking from its mouth
    Box(Modifier.fillMaxWidth().padding(top = 4.dp)) {
        LeatherWallet(Modifier.fillMaxWidth().height(224.dp), Color(0xFF5A3720))
        Column(Modifier.fillMaxWidth().padding(top = 78.dp, start = 20.dp, end = 20.dp, bottom = 16.dp)) {
        Row(Modifier.fillMaxWidth()) {
            T(tb("হাতে আছে", "In hand"), 13.5.sp, Color(0xFFF6E7CF), true, Modifier.weight(1f))
            T(tb("${num(wallets.size)}টি ওয়ালেট · বাকি ধরা নেই", "${num(wallets.size)} wallets · dues not counted"), 11.5.sp, Color(0xCCF6E7CF))
        }
        Num(money(balance), 44.sp, if (balance < 0) Color(0xFFFFC2B5) else Color(0xFFFFF4DE))
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            wallets.forEach { w ->
                Column(Modifier.clip(RoundedCornerShape(14.dp)).background(Color(0x33000000)).clickable { app.open("wallets") }.padding(horizontal = 14.dp, vertical = 8.dp)) {
                    T(I18n.tn(w.name), 12.sp, Color(0xD9F6E7CF), lines = 1)
                    Num(money(d.balances[w.id] ?: 0), 15.sp, Color(0xFFFFF4DE))
                }
            }
        }
        }
    }
    }

    Row(Modifier.fillMaxWidth().padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        @Composable
        fun quick(icon: String, label: String, color: Color, run: () -> Unit) =
            Column(Modifier.weight(1f).clip(RoundedCornerShape(20.dp)).background(pal.solid).border(1.dp, pal.line, RoundedCornerShape(20.dp))
                .clickable(onClick = run).padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Dab(icon, color, 40.dp); T(label, 12.5.sp, bold = true)
            }
        quick("arrow-down-left", tb("আয়", "Income"), pal.leaf) { app.sheet = Sheet.Entry(kind = "income") }
        quick("dues", tb("বাকি", "Due"), pal.rose) { app.sheet = Sheet.Entry(direction = "payable") }
        quick("swap", tb("স্থানান্তর", "Transfer"), pal.blue) { app.sheet = Sheet.Transfer() }
        quick("basket", tb("ফর্দে যোগ", "To list"), pal.gold) { app.sheet = Sheet.TodoForm() }
    }

    if (wallets.all { it.openingPoisha == 0L } && d.active.isNotEmpty()) Card(Modifier.padding(top = 16.dp), { app.open("wallets") }, pal.goldSoft) {
        T(tb("ওয়ালেটে এখন কত টাকা আছে?", "How much is in your wallets now?"), 15.5.sp, pal.goldInk, true)
        T(tb("শুরুর ব্যালেন্সটা লিখে দিলে “হাতে আছে” ঠিক দেখাবে।", "Enter the opening balances so “In hand” shows the true amount."), 14.sp, pal.goldInk)
    }
    if (Backup.due(l, app.lastBackupAt)) {
        val age = Backup.ageDays(app.lastBackupAt)
        Card(Modifier.padding(top = 12.dp)) {
            T(tb("হিসাবের একটা কপি তুলে রাখুন", "Put a copy of your books away"), 15.5.sp, bold = true)
            T((if (age == null) tb("সব হিসাব শুধু এই ডিভাইসে আছে, এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি।", "Everything is only on this device, and no backup file has been taken yet.")
            else tb("সব হিসাব শুধু এই ডিভাইসে আছে — শেষ ব্যাকআপ ${Money.formatNumber(age)} দিন আগে।", "Everything is only on this device — the last backup was ${Money.formatNumber(age)} days ago.")), 13.5.sp, pal.muted)
            Spacer(Modifier.height(8.dp))
            Btn(tb("ব্যাকআপ ফাইল নিন", "Save a backup file"), icon = "download", style = "soft") { app.open("settings") }
        }
    }

    SectionTitle(tb("মাসের আয়-ব্যয়", "Month"), "coins")
    MonthSwitcher(app)
    Card {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(Modifier.weight(1f)) {
                T(tb("আয়", "Income"), 13.sp, pal.muted, true)
                Num(money(s.incomeTotal), 24.sp, pal.leaf)
                T(if (s.incomeTotal == 0L) tb("এখনো লেখা হয়নি", "Nothing yet") else if (s.incomeUnreceived > 0) tb("পাওয়া বাকি ${money(s.incomeUnreceived)}", "${money(s.incomeUnreceived)} still to come") else tb("পুরোটাই হাতে এসেছে", "All received"), 12.5.sp, pal.muted)
            }
            Column(Modifier.weight(1f)) {
                T(tb("খরচ", "Spent") + " " + tb("(বাকিসহ)", "(incl. dues)"), 13.sp, pal.muted, true)
                Num(money(s.expenseTotal), 24.sp, pal.rose)
                T(if (s.expenseTotal == 0L) tb("এখনো লেখা হয়নি", "Nothing yet") else if (s.expenseUnpaid > 0) tb("দেওয়া বাকি ${money(s.expenseUnpaid)}", "${money(s.expenseUnpaid)} unpaid") else tb("পুরোটাই পরিশোধিত", "All paid"), 12.5.sp, pal.muted)
            }
        }
        if (s.incomeTotal + s.expenseTotal > 0) {
            val net = s.incomeTotal - s.expenseTotal
            Row(Modifier.fillMaxWidth().padding(top = 10.dp)) {
                T(tb("${num(s.count)}টি লেনদেন", "${num(s.count)} entries"), 13.sp, pal.muted, modifier = Modifier.weight(1f))
                T((if (net >= 0) tb("উদ্বৃত্ত", "Surplus") else tb("ঘাটতি", "Shortfall")) + " " + money(Math.abs(net)), 13.sp, bold = true)
            }
        }
    }
    val week = Accounting.dailyExpenses(d, today, 7)
    Card(Modifier.padding(top = 12.dp)) {
        T(tb("গত ৭ দিনের খরচ", "Spending, last 7 days"), 13.sp, pal.muted, true)
        Num(money(week.sumOf { it.second }), 20.sp)
        WeekBars(week, today)
    }

    val items = Accounting.dueItems(d)
    val open = Accounting.openDueTotals(items)
    val limit = l.budgets.find { it.monthKey == app.month }?.limit ?: 0
    if (open.payable + open.receivable > 0 || limit > 0 || d.active.isNotEmpty()) {
        SectionTitle(tb("দেনা-পাওনা ও বাজেট", "Dues & budget"), "dues")
        if (open.payable + open.receivable > 0) Card(onClick = { app.open("dues") }) {
            Row {
                Column(Modifier.weight(1f)) { T(tb("আমি দেব", "I owe"), 13.sp, pal.muted); Num(money(open.payable), 20.sp, pal.rose) }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) { T(tb("আমি পাব", "I'm owed"), 13.sp, pal.muted); Num(money(open.receivable), 20.sp, pal.leaf) }
            }
            val overdue = items.count { i -> i.remaining > 0 && i.tx.dueDate?.let { it < today } == true }
            T(if (overdue > 0) tb("${num(overdue)}টির তারিখ পেরিয়ে গেছে", "${num(overdue)} past their date") else tb("${num(open.payableCount + open.receivableCount)}টি খোলা বাকি", "${num(open.payableCount + open.receivableCount)} open"), 13.sp, if (overdue > 0) pal.rose else pal.muted)
        }
        val b = Accounting.budgetState(limit, s.expenseTotal)
        Card(Modifier.padding(top = 10.dp), { app.open("budget") }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (limit > 0) Ring(b.percent, toneColor(b.warning), 58.dp) else Dab("target", pal.gold)
                Spacer(Modifier.width(12.dp))
                Column {
                    if (limit > 0) {
                        T(tb("মাসের বাজেট", "Monthly budget") + " " + money(limit), 15.sp, bold = true)
                        T(when (b.warning) {
                            "full" -> tb("সীমা ছাড়িয়েছে ${money(-b.remaining)}", "Over by ${money(-b.remaining)}")
                            "eighty" -> tb("সাবধান — আর ${money(b.remaining)} বাকি", "Careful — ${money(b.remaining)} left")
                            else -> tb("আরও ${money(b.remaining)} খরচ করা যাবে", "${money(b.remaining)} left to spend")
                        }, 13.sp, pal.muted)
                    } else {
                        T(tb("এ মাসের বাজেট ঠিক করুন", "Set a budget for this month"), 15.sp, bold = true)
                        T(tb("৮০% ছুঁলে আগেই জানিয়ে দেব", "You'll be told when 80% is gone"), 13.sp, pal.muted)
                    }
                }
            }
        }
    }

    val frequent = d.active.filter { it.kind == "expense" }.groupBy { it.title }.values.filter { it.size >= 2 }
        .sortedByDescending { it.size }.take(4).map { g -> g.maxBy { it.createdAt } }
    if (frequent.isNotEmpty()) {
        SectionTitle(tb("আবার লিখুন", "Write again"), "refresh")
        Flow {
            frequent.forEach { t ->
                Chip("${t.title} · " + tb("গতবার ${money(t.amount)}", "Last ${money(t.amount)}"), false, icon = d.catById[t.categoryId]?.icon ?: "tag") {
                    app.sheet = Sheet.Entry(kind = "expense", title = t.title, amount = t.amount, categoryId = t.categoryId)
                }
            }
        }
    }

    SectionTitle(tb("সাম্প্রতিক লেনদেন", "Recent entries"), "clock")
    val recent = d.active.filter { Dates.monthKeyOf(it.date) == app.month }.sortedWith(compareByDescending<Tx> { it.date }.thenByDescending { it.createdAt }).take(6)
    if (d.active.isEmpty()) {
        Empty("wallet", tb("প্রথম হিসাবটা লিখে ফেলুন", "Write your first entry"), tb("নিচের ＋ চেপে প্রথম খরচ বা আয় লিখুন, অথবা মুনশিকে বলুন — “আজ বাজারে ৫০০ টাকা খরচ”। কোনো নমুনা ডেটা নেই; হিসাব পুরোপুরি আপনার।", "Tap ＋ below to write your first expense or income, or tell Munshi. There is no sample data; the books are entirely yours."))
        listOf("device" to tb("সব হিসাব শুধু এই ডিভাইসে থাকে — কোনো অ্যাকাউন্ট, সার্ভার বা ইন্টারনেট লাগে না।", "Everything stays only on this device — no account, no server, no internet needed."),
            "dues" to tb("বাকিতে কেনা বা ধার দেওয়া লিখলে কার কত বাকি, কবে শেষ দিন — অ্যাপই মনে রাখবে।", "Write what you buy on credit or lend, and the app remembers who owes what, and by when."),
            "download" to tb("মাঝেমধ্যে সেটিংস থেকে ব্যাকআপ ফাইল নামিয়ে রাখুন; ফোন বদলালে ওটাই সব ফিরিয়ে আনে।", "Now and then save a backup file from Settings; it is what brings everything back on a new phone.")).forEach { (i, text) ->
            Row(Modifier.padding(vertical = 5.dp)) { Icon(i, 18.dp, pal.primary); Spacer(Modifier.width(10.dp)); T(text, 13.5.sp, pal.muted) }
        }
    } else if (recent.isEmpty()) Empty("wallet", tb("এ মাসে এখনো কিছু লেখা হয়নি", "Nothing written this month yet"), tb("উপরের তীর দিয়ে অন্য মাসে যান, অথবা ＋ চেপে এ মাসের প্রথম হিসাবটা লিখুন।", "Use the arrows above to see another month, or tap ＋ to write this month's first entry."))
    else Card { recent.forEach { TxRow(app, it) } }
}

@Composable
fun toneColor(warning: String) = if (warning == "full") pal.rose else if (warning == "eighty") pal.gold else pal.primary

@Composable
private fun WeekBars(week: List<Pair<String, Long>>, today: String) {
    val max = maxOf(week.maxOf { it.second }, 1)
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
        week.forEach { (date, amount) ->
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                T(if (amount > 0) Money.formatCompact(amount, true).replace("৳", "") else "", 10.sp, pal.muted, lines = 1)
                val h = if (amount > 0) maxOf(amount * 100 / max, 8) else 3
                Box(Modifier.fillMaxWidth().height((h * 0.7).toInt().dp).clip(RoundedCornerShape(6.dp)).background(if (date == today) pal.gold else pal.primary.copy(alpha = 0.55f)))
                T(if (date == today) tb("আজ", "Today") else Dates.weekday(Dates.parse(date)!!.dayOfWeek.value % 7), 11.sp, pal.muted, lines = 1)
            }
        }
    }
}

/* ---------------- transactions ---------------- */

@Composable
fun TransactionsPage(app: AppState, exportCsv: (String?) -> Unit) {
    var q by rememberSaveable { mutableStateOf("") }
    var filter by rememberSaveable { mutableStateOf("all") }
    var scope by rememberSaveable { mutableStateOf("month") }
    var cat by rememberSaveable { mutableStateOf("") }
    var wallet by rememberSaveable { mutableStateOf("") }
    var showFilters by rememberSaveable { mutableStateOf(false) }
    val d = app.derived
    val needle = q.trim().lowercase()
    val rows = d.active.filter { scope == "all" || Dates.monthKeyOf(it.date) == app.month }
        .filter { filter == "all" || (if (filter == "due") d.remainingOf(it) > 0 && it.dueDirection != null else it.kind == filter) }
        .filter { cat.isEmpty() || it.categoryId == cat }
        .filter { t -> wallet.isEmpty() || d.paymentsByTx[t.id].orEmpty().any { it.walletId == wallet } || t.walletId == wallet }
        .filter { t -> needle.isEmpty() || listOf(t.title, t.party, t.note, d.catById[t.categoryId]?.name).any { it?.lowercase()?.contains(needle) == true } }
        .sortedWith(compareByDescending<Tx> { it.date }.thenByDescending { it.createdAt })

    PageHeader("transactions", tr("লেনদেন"), tr("{0}টি এন্ট্রি", num(rows.size))) {
        IconBtn("download", if (scope == "month") tr("এ মাসের লেনদেন CSV ফাইলে নামান") else tr("সব লেনদেন CSV ফাইলে নামান")) { exportCsv(if (scope == "month") app.month else null) }
    }
    if (scope == "month") MonthSwitcher(app)
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) { Field("", q, { q = it }, tr("শিরোনাম, দোকান, নোট খুঁজুন")) }
        IconBtn("filter", tb("ছাঁকনি", "Filters")) { showFilters = !showFilters }
    }
    Spacer(Modifier.height(10.dp))
    Segmented(listOf("all" to tr("সব"), "expense" to tr("খরচ"), "income" to tr("আয়"), "due" to tr("বাকি")), filter) { filter = it }
    if (showFilters) {
        Spacer(Modifier.height(10.dp))
        Flow {
            Chip(tr("সব ক্যাটাগরি"), cat.isEmpty()) { cat = "" }
            app.ledger.categories.forEach { c -> Chip(I18n.tn(c.name), cat == c.id) { cat = c.id } }
        }
        Spacer(Modifier.height(8.dp))
        Flow {
            Chip(tr("সব ওয়ালেট"), wallet.isEmpty()) { wallet = "" }
            app.ledger.wallets.forEach { w -> Chip(I18n.tn(w.name), wallet == w.id) { wallet = w.id } }
        }
        Spacer(Modifier.height(8.dp))
        Btn(if (scope == "month") tr("সব মাসের লেনদেন দেখুন") else tr("শুধু নির্বাচিত মাস দেখুন"), style = "soft") { scope = if (scope == "month") "all" else "month" }
    }
    if (rows.isNotEmpty()) Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        T(tr("খরচ") + " " + money(rows.filter { it.kind == "expense" }.sumOf { it.amount }), 13.sp, pal.rose, true)
        T(tr("আয়") + " " + money(rows.filter { it.kind == "income" }.sumOf { it.amount }), 13.sp, pal.leaf, true)
    }
    val filtering = q.isNotEmpty() || cat.isNotEmpty() || wallet.isNotEmpty() || filter != "all"
    if (rows.isEmpty()) {
        Empty(if (filtering) "search" else "book",
            if (filtering) tr("কিছু পাওয়া যায়নি") else if (scope == "month") tr("এ মাসের পাতা সাদা") else tr("খাতায় এখনো কিছু লেখা নেই"),
            if (filtering) tr("অন্য শব্দে খুঁজুন, বা ছাঁকনিগুলো সরিয়ে দেখুন।") else tr("＋ চেপে নতুন হিসাব লিখুন, অথবা মুনশিকে বলুন।"))
        if (filtering) Btn(tr("ছাঁকনি সরান"), style = "soft") { q = ""; cat = ""; wallet = ""; filter = "all" }
    }
    // a phone ledger can grow large; show the newest 200 and say so
    rows.take(200).groupBy { it.date }.forEach { (date, list) ->
        val day = list.filter { it.kind == "expense" }.sumOf { it.amount }
        Row(Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 6.dp)) {
            T("${Dates.relative(date)} · ${Dates.formatLong(date).substringBefore(",")}", 13.5.sp, bold = true, modifier = Modifier.weight(1f))
            if (day > 0) T(tr("খরচ") + " " + money(day), 13.sp, pal.muted)
        }
        Card { list.forEach { TxRow(app, it, false) } }
    }
    if (rows.size > 200) T(tb("আরও ${num(rows.size - 200)}টি আছে — খুঁজে বা ছেঁকে দেখুন।", "${num(rows.size - 200)} more — search or filter to see them."), 13.sp, pal.muted)
}

/* ---------------- dues ---------------- */

@Composable
fun DuesPage(app: AppState) {
    var tab by rememberSaveable { mutableStateOf("payable") }
    var settled by rememberSaveable { mutableStateOf(false) }
    val items = Accounting.dueItems(app.derived)
    val totals = Accounting.openDueTotals(items)
    val list = items.filter { tab == "all" || it.direction == tab }.filter { if (settled) it.remaining == 0L else it.remaining > 0 }
        .sortedWith(if (settled) compareByDescending { it.tx.date } else compareBy<DueItem> { it.tx.dueDate ?: "9999-12-31" }.thenByDescending { it.tx.createdAt })

    PageHeader("dues", tr("বাকির খাতা"), tr("দেনা, পাওনা ও আংশিক পরিশোধ এক জায়গায়"))
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Card(Modifier.weight(1f)) { T(tr("আমি দেব"), 13.sp, pal.muted); Num(money(totals.payable), 22.sp, pal.rose); T(num(totals.payableCount) + tr("টি বাকি"), 12.sp, pal.muted) }
        Card(Modifier.weight(1f)) { T(tr("আমি পাব"), 13.sp, pal.muted); Num(money(totals.receivable), 22.sp, pal.leaf); T(num(totals.receivableCount) + tr("টি পাওনা"), 12.sp, pal.muted) }
    }
    Spacer(Modifier.height(12.dp))
    Segmented(listOf("payable" to "${tr("দেনা")} ${num(totals.payableCount)}", "receivable" to "${tr("পাওনা")} ${num(totals.receivableCount)}", "all" to tr("সব")), tab) { tab = it }
    if (list.isEmpty()) Empty(if (settled) "check" else "receipt",
        if (settled) tr("এখনো কোনো বাকি শোধ হয়নি") else when (tab) { "receivable" -> tr("কারো কাছে পাওনা নেই"); "payable" -> tr("কোনো দেনা নেই — দারুণ!"); else -> tr("কোনো খোলা বাকি নেই") },
        if (settled) null else tr("দোকানে বাকিতে কিনলে বা কাউকে ধার দিলে নতুন বাকি যোগ করুন।"))
    list.forEach { i ->
        val t = i.tx
        val cat = app.derived.catById[t.categoryId]
        val income = i.direction == "receivable"
        val pct = (i.paid * 100 + t.amount / 2) / t.amount
        Card(Modifier.padding(top = 10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Dab(cat?.icon ?: "receipt", hex(cat?.color ?: "#A83E3E"))
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    T(t.party ?: t.title, 16.sp, bold = true, lines = 1)
                    T((if (t.party != null) "${t.title} · " else "") + tr("মূল") + " " + money(t.amount) +
                        (if (i.paid > 0) " · ${if (income) tr("প্রাপ্ত") else tr("পরিশোধ")} ${money(i.paid)}" else ""), 12.5.sp, pal.muted)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Num(money(i.remaining), 18.sp, if (i.remaining == 0L) pal.leaf else pal.rose)
                    T(if (i.remaining == 0L) tr("শোধ হয়েছে") else if (income) tr("পাওনা আছে") else tr("বাকি আছে"), 12.sp, pal.muted)
                }
            }
            Spacer(Modifier.height(10.dp)); Bar(pct)
            val due = t.dueDate?.takeIf { i.remaining > 0 }?.let { Dates.dueLabel(it) }
            Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                T(if (pct == 0L) tr("এখনো শোধ হয়নি") else "${Money.formatNumber(pct)}% ${if (income) tr("পাওয়া গেছে") else tr("পরিশোধিত")}", 12.5.sp, pal.muted, modifier = Modifier.weight(1f))
                T(due?.text ?: Dates.format(t.date), 12.5.sp, if (due?.overdue == true) pal.rose else if (due?.soon == true) pal.gold else pal.muted)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Btn(if (i.paid > 0) tr("পরিশোধের ইতিহাস") else tr("ইতিহাস"), style = "outline") { app.sheet = Sheet.History(t.id) }
                Spacer(Modifier.weight(1f))
                IconBtn("edit", tb("সম্পাদনা", "Edit")) { app.sheet = Sheet.Entry(txId = t.id) }
                if (i.remaining > 0) Btn(if (income) tr("টাকা পেলাম") else tr("পরিশোধ করুন")) { app.sheet = Sheet.Pay(t.id) }
            }
        }
    }
    val settledCount = items.count { it.remaining == 0L }
    if (settledCount > 0) Btn(if (settled) tr("খোলা বাকিতে ফিরুন") else tr("শোধ হওয়া {0}টি দেখুন", num(settledCount)), Modifier.padding(top = 12.dp).fillMaxWidth(), if (settled) "chevron-left" else "check", "soft") { settled = !settled }
    Card(Modifier.padding(top = 16.dp)) {
        T(tr("তারিখ মনে রাখতে"), 14.sp, bold = true)
        T(tr("বাকির ইতিহাসে গিয়ে “ক্যালেন্ডারে রিমাইন্ডার যোগ করুন” চাপলে আপনার ফোনের ক্যালেন্ডারে এক দিন আগে থেকে জানানো হবে। শেষ তারিখ পেরোলে এখানে লাল চিহ্ন দেখাবে।"), 13.sp, pal.muted)
    }
}

/* ---------------- wallets ---------------- */

@Composable
fun WalletsPage(app: AppState) {
    var showArchived by rememberSaveable { mutableStateOf(false) }
    val l = app.ledger
    PageHeader("wallets", tr("ওয়ালেট"), tr("যেখানে আপনার টাকা আছে"))
    val active = l.wallets.filter { !it.archived }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(26.dp)).background(Color(0xFF12483F)).padding(20.dp)) {
        T(tr("হাতে আছে · সব ওয়ালেট মিলিয়ে"), 13.5.sp, Color(0xFFE5F2EC), true)
        val total = Accounting.totalBalance(l, app.derived)
        Num(money(total), 40.sp, if (total < 0) Color(0xFFFFC2B5) else Color(0xFFFFF4DE))
        T(tr("শুধু প্রকৃত পরিশোধ ও স্থানান্তরে বদলায় — বাকি এতে ধরা হয় না।"), 12.5.sp, Color(0xCCE5F2EC))
        if (active.size >= 2) Row(Modifier.padding(top = 10.dp).clip(RoundedCornerShape(50)).background(Color(0x40000000)).clickable { app.sheet = Sheet.Transfer() }.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon("swap", 18.dp, Color(0xFFFFF4DE)); Spacer(Modifier.width(8.dp)); T(tr("টাকা স্থানান্তর"), 14.sp, Color(0xFFFFF4DE), true)
        }
    }
    val kinds = mapOf("cash" to "নগদ টাকা", "bkash" to "বিকাশ", "nagad" to "নগদ (Nagad)", "rocket" to "রকেট", "bank" to "ব্যাংক হিসাব", "custom" to "অন্যান্য")
    active.forEach { w ->
        Card(Modifier.padding(top = 10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Dab(walletIcon(w.type), hex(w.color)); Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    T(I18n.tn(w.name), 16.sp, bold = true, lines = 1)
                    T("${I18n.tn(kinds[w.type])} ${tr("· শুরুতে")} ${money(w.openingPoisha)}", 12.sp, pal.muted, lines = 1)
                }
                val b = app.derived.balances[w.id] ?: 0
                Num(money(b), 17.sp, if (b < 0) pal.rose else pal.ink)
                IconBtn("swap", tr("{0} থেকে স্থানান্তর", w.name)) { app.sheet = Sheet.Transfer(w.id) }
                IconBtn("edit", tr("{0} সম্পাদনা", w.name)) { app.sheet = Sheet.WalletForm(w.id) }
            }
        }
    }
    val name = { id: String -> l.wallets.find { it.id == id }?.name?.let { I18n.tn(it) } ?: "—" }
    val transfers = l.transfers.filter { !it.deleted }.sortedWith(compareByDescending<Transfer> { it.date }.thenByDescending { it.createdAt }).take(12)
    SectionTitle(tr("সাম্প্রতিক স্থানান্তর"), "swap")
    if (transfers.isEmpty()) Empty("swap", tr("এখনো কোনো স্থানান্তর নেই"), tr("বিকাশ থেকে ক্যাশ আউট বা ব্যাংকে জমা — এক ওয়ালেট থেকে আরেকটায় টাকা সরালে এখানে লেখা থাকবে।"))
    else {
        Card {
            transfers.forEach { t ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { T("${name(t.fromWalletId)} → ${name(t.toWalletId)}", 14.sp, bold = true); T(Dates.format(t.date), 12.sp, pal.muted) }
                    Num(money(t.amount))
                    IconBtn("trash", tr("মুছুন"), pal.muted) {
                        app.commit(Ops.setTransferDeleted(app.ledger, t.id, true))
                        app.show(tr("স্থানান্তর বাতিল হয়েছে"), actionLabel = tr("ফিরিয়ে আনুন")) { app.commit(Ops.setTransferDeleted(app.ledger, t.id, false)) }
                    }
                }
            }
        }
    }
    val archived = l.wallets.filter { it.archived }
    if (archived.isNotEmpty()) {
        Btn(tr("আর্কাইভ করা (") + num(archived.size) + ")", Modifier.padding(top = 12.dp), style = "outline") { showArchived = !showArchived }
        if (showArchived) archived.forEach { w ->
            Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                T(I18n.tn(w.name), modifier = Modifier.weight(1f))
                Btn(tb("ফিরিয়ে আনুন", "Restore"), style = "soft") { app.apply(Ops.setWalletArchived(app.ledger, w.id, false))?.let { app.show(it, true) } }
            }
        }
    }
}

fun walletIcon(type: String) = when (type) { "cash" -> "banknote"; "bank" -> "bank"; "custom" -> "wallet"; else -> "phone" }

/* ---------------- shopping ---------------- */

@Composable
fun ShoppingPage(app: AppState) {
    val todos = app.ledger.todos.filter { !it.deleted }
    val pending = todos.filter { !it.done }.sortedWith(compareBy<Todo> { listOf("high", "normal", "low").indexOf(it.priority) }.thenBy { it.createdAt })
    PageHeader("shopping", tb("কেনার তালিকা", "Shopping list"), tb("${num(pending.size)}টি বাকি আছে", "${num(pending.size)} to buy"))
    val estimate = pending.sumOf { it.estimate ?: 0 }
    if (estimate > 0) Card { T(tb("আনুমানিক খরচ", "Estimated cost"), 13.sp, pal.muted); Num(money(estimate), 26.sp) }
    if (todos.isEmpty()) Empty("basket", tb("ফর্দ ফাঁকা", "The list is empty"), tb("＋ চেপে কী কিনতে হবে লিখুন।", "Tap ＋ to write what you need to buy."))
    (pending + todos.filter { it.done }).forEach { t ->
        Card(Modifier.padding(top = 8.dp), { app.sheet = Sheet.TodoForm(t.id) }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(32.dp).clip(RoundedCornerShape(10.dp)).background(if (t.done) pal.primary else Color.Transparent)
                    .border(1.5.dp, pal.primary, RoundedCornerShape(10.dp)).clickable(onClickLabel = tb("কেনা হয়েছে", "Bought")) { app.commit(Ops.toggleTodo(app.ledger, t.id)) }, Alignment.Center) {
                    if (t.done) Icon("check", 18.dp, pal.onPrimary, 2.6f)
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    androidx.compose.material3.Text(t.title, color = if (t.done) pal.muted else pal.ink, fontFamily = Hind, fontSize = 16.sp, textDecoration = if (t.done) TextDecoration.LineThrough else null)
                    T(listOfNotNull(t.qtyMilli?.let { Money.formatQuantity(it) + " " + (t.unit ?: "") }, t.estimate?.let { money(it) },
                        t.dueDate?.let { Dates.format(it) }, if (t.priority == "high") tb("জরুরি", "Urgent") else null).joinToString(" · "), 12.5.sp, pal.muted)
                }
                if (t.convertedTxId == null) IconBtn("receipt", tb("খরচে লিখুন", "Write as expense"), pal.primary) { app.sheet = Sheet.Entry(todoId = t.id) }
                IconBtn("trash", tr("মুছুন"), pal.muted) {
                    app.commit(Ops.setTodoDeleted(app.ledger, t.id, true))
                    app.show(tr("তালিকা থেকে সরানো হয়েছে"), actionLabel = tr("ফিরিয়ে আনুন")) { app.commit(Ops.setTodoDeleted(app.ledger, t.id, false)) }
                }
            }
        }
    }
}

/* ---------------- budget ---------------- */

@Composable
fun BudgetPage(app: AppState) {
    val l = app.ledger
    val month = app.month
    val s = Accounting.monthSummary(app.derived, month)
    val spend = Accounting.categorySpend(app.derived, month).associate { it.categoryId to it.amount }
    val limit = l.budgets.find { it.monthKey == month }?.limit ?: 0
    val prev = l.budgets.find { it.monthKey == Dates.shiftMonth(month, -1) }?.limit ?: 0
    val st = Accounting.budgetState(limit, s.expenseTotal)
    fun catLimit(id: String) = l.categoryBudgets.find { it.monthKey == month && it.categoryId == id }?.limit ?: 0
    val cats = l.categories.filter { it.kind == "expense" && (!it.archived || it.id in spend) }

    PageHeader("budget", tr("বাজেট"), tr("সীমা ছুঁলে জানাবে, আটকাবে না"))
    MonthSwitcher(app)
    Card {
        if (limit > 0) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Ring(st.percent, toneColor(st.warning), 92.dp); Spacer(Modifier.width(16.dp))
                Column { T(tr("মাসের সীমা"), 13.sp, pal.muted); Num(money(limit), 28.sp); T(tr("খরচ হয়েছে") + " " + money(st.spent) + " " + tr("(বাকিসহ)"), 13.sp, pal.muted) }
            }
            Spacer(Modifier.height(10.dp)); Bar(st.percent, toneColor(st.warning), 12.dp)
            T(when (st.warning) { "full" -> tr("সীমা ছাড়িয়ে গেছে {0}", money(-st.remaining)); "eighty" -> tr("৮০% পেরিয়েছে — আর {0} বাকি", money(st.remaining)); else -> tr("এখনো {0} খরচ করা যাবে", money(st.remaining)) }, 14.sp, toneColor(st.warning), true)
            Spacer(Modifier.height(8.dp))
            Btn(tr("সীমা বদলান"), icon = "edit", style = "soft") { app.sheet = Sheet.BudgetForm(month) }
        } else {
            Dab("target", pal.gold, 60.dp)
            T(tr("এ মাসের বাজেট নেই"), 17.sp, bold = true)
            T(tr("মাসে মোট কত খরচ করতে চান ঠিক করুন; ক্যাটাগরি ধরেও সীমা দিতে পারবেন।"), 13.5.sp, pal.muted)
            Spacer(Modifier.height(10.dp))
            Btn(tr("বাজেট ঠিক করুন"), icon = "plus") { app.sheet = Sheet.BudgetForm(month) }
            if (prev > 0) Btn(tr("গত মাসের মতো"), Modifier.padding(top = 8.dp), "copy", "outline") {
                app.commit(Ops.copyBudget(app.ledger, Dates.shiftMonth(month, -1), month).first)
                app.show(tr("গত মাসের বাজেট কপি হয়েছে"))
            }
        }
    }
    if (st.warning != "none") Card(Modifier.padding(top = 10.dp), color = pal.roseSoft) {
        T(if (st.warning == "full") tr("এ মাসের বাজেট শেষ। তবু নতুন খরচ লিখতে বাধা নেই — হিসাব ঠিকই থাকবে।") else tr("বাজেটের ৮০% খরচ হয়ে গেছে। বাকি দিনগুলো একটু হিসাব করে চলুন।"), 13.5.sp)
    }
    SectionTitle(tr("ক্যাটাগরি ধরে সীমা"))
    cats.filter { catLimit(it.id) > 0 }.forEach { c ->
        val b = Accounting.budgetState(catLimit(c.id), spend[c.id] ?: 0)
        Card(Modifier.padding(bottom = 8.dp), { app.sheet = Sheet.BudgetForm(month, c.id) }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Dab(c.icon, hex(c.color), 42.dp); Spacer(Modifier.width(10.dp))
                T(I18n.tn(c.name), bold = true, modifier = Modifier.weight(1f))
                Num("${money(b.spent)} / ${money(b.limit)}", 14.sp)
            }
            Spacer(Modifier.height(8.dp)); Bar(b.percent, toneColor(b.warning))
            if (b.warning != "none") T(if (b.warning == "full") tr("সীমা ছাড়িয়েছে") else tr("৮০% পেরিয়েছে"), 12.sp, toneColor(b.warning))
        }
    }
    val without = cats.filter { catLimit(it.id) == 0L }
    if (without.isNotEmpty()) {
        T(tr("সীমা দিন"), 13.sp, pal.muted, modifier = Modifier.padding(vertical = 6.dp))
        Flow { without.forEach { c -> Chip(I18n.tn(c.name) + (spend[c.id]?.let { " (${money(it)})" } ?: ""), false, icon = "plus") { app.sheet = Sheet.BudgetForm(month, c.id) } } }
    }
}

/* ---------------- reports ---------------- */

@Composable
fun ReportsPage(app: AppState, exportCsv: (String?) -> Unit) {
    val d = app.derived
    val month = app.month
    val s = Accounting.monthSummary(d, month)
    val prev = Accounting.monthSummary(d, Dates.shiftMonth(month, -1))
    val spend = Accounting.categorySpend(d, month)
    PageHeader("reports", tr("রিপোর্ট"), tr("কোথায় কত গেল, এক নজরে")) { IconBtn("download", tr("এ মাসের CSV")) { exportCsv(month) } }
    MonthSwitcher(app)
    if (s.count == 0) { Empty("chart", tr("এ মাসে দেখানোর মতো কিছু নেই"), tr("লেনদেন যোগ করলে এখানে চার্ট ও তুলনা দেখা যাবে।")); return }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Card(Modifier.weight(1f)) {
            T(tr("খরচ (বাকিসহ)"), 13.sp, pal.muted); Num(money(s.expenseTotal), 22.sp, pal.rose)
            val diff = s.expenseTotal - prev.expenseTotal
            if (prev.expenseTotal > 0 && diff != 0L) {
                val pct = (Math.abs(diff) * 100 + prev.expenseTotal / 2) / prev.expenseTotal
                T(tr("গত মাসের চেয়ে") + " ${Money.formatNumber(pct)}% " + if (diff > 0) tb("বেশি", "higher") else tb("কম", "lower"), 12.sp, pal.muted)
            }
        }
        Card(Modifier.weight(1f)) {
            T(tr("আয়"), 13.sp, pal.muted); Num(money(s.incomeTotal), 22.sp, pal.leaf)
            val saved = s.incomeTotal - s.expenseTotal
            T((if (saved >= 0) tr("উদ্বৃত্ত") else tr("ঘাটতি")) + " " + money(Math.abs(saved)), 12.sp, pal.muted)
        }
    }
    SectionTitle(tr("ক্যাটাগরি অনুযায়ী খরচ"))
    if (spend.isEmpty()) T(tr("এ মাসে কোনো খরচ নেই।"), color = pal.muted) else {
        val top = spend.take(6)
        val rest = spend.drop(6)
        val values = top.map { it.amount } + if (rest.isNotEmpty()) listOf(rest.sumOf { it.amount }) else emptyList()
        val colors = top.map { hex(d.catById[it.categoryId]?.color ?: "#145443") } + if (rest.isNotEmpty()) listOf(hex("#8A948E")) else emptyList()
        val pct = Accounting.largestRemainder(values)
        Card {
            Box(Modifier.fillMaxWidth(), Alignment.Center) {
                Canvas(Modifier.size(180.dp)) {
                    val w = 30.dp.toPx()
                    var start = -90f
                    values.forEachIndexed { i, v ->
                        val sweep = 360f * v / s.expenseTotal
                        drawArc(colors[i], start, maxOf(sweep - 1.5f, 0.5f), false, androidx.compose.ui.geometry.Offset(w / 2, w / 2),
                            androidx.compose.ui.geometry.Size(size.width - w, size.height - w), style = androidx.compose.ui.graphics.drawscope.Stroke(w))
                        start += sweep
                    }
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) { T(tr("মোট খরচ"), 12.sp, pal.muted); Num(money(s.expenseTotal), 18.sp) }
            }
            values.indices.forEach { i ->
                val id = top.getOrNull(i)?.categoryId
                Row(Modifier.fillMaxWidth().clickable(enabled = id != null) { app.sheet = Sheet.Insight(id!!) }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(12.dp).clip(RoundedCornerShape(4.dp)).background(colors[i])); Spacer(Modifier.width(8.dp))
                    T(if (id != null) I18n.tn(d.catById[id]?.name ?: tr("অজানা")) else tr("অন্যান্য"), 14.sp, modifier = Modifier.weight(1f))
                    Num(money(values[i]), 14.sp); Spacer(Modifier.width(8.dp)); Num(Money.formatNumber(pct[i].toLong()) + "%", 13.sp, pal.muted)
                }
            }
            T(tr("ক্যাটাগরি ছুঁয়ে দেখুন কোন আইটেমে কত গেছে।"), 12.sp, pal.muted)
        }
    }
    SectionTitle(tr("শেষ ৭ দিনের খরচ"))
    val end = if (month == Dates.currentMonthKey()) Dates.today() else Dates.monthEnd(month)
    Card { WeekBars(Accounting.dailyExpenses(d, end, 7), Dates.today()) }
    SectionTitle(tr("বাকির অবস্থা"))
    Card {
        listOf(tr("পরিশোধিত খরচ") to s.expensePaid, tr("বাকি খরচ (এখনো দেওয়া হয়নি)") to s.expenseUnpaid,
            tr("প্রাপ্ত আয়") to s.incomeReceived, tr("আয়ের বাকি (এখনো পাওয়া যায়নি)") to s.incomeUnreceived).forEach { (label, v) ->
            Row(Modifier.padding(vertical = 5.dp)) { T(label, 14.sp, modifier = Modifier.weight(1f)); Num(money(v), 15.sp) }
        }
    }
    Btn(tr("এ মাসের CSV ডাউনলোড"), Modifier.padding(top = 12.dp).fillMaxWidth(), "download", "outline") { exportCsv(month) }
}

/* ---------------- categories ---------------- */

@Composable
fun CategoriesPage(app: AppState) {
    var kind by rememberSaveable { mutableStateOf("expense") }
    var showArchived by rememberSaveable { mutableStateOf(false) }
    val spend = Accounting.categorySpend(app.derived, app.month, kind).associateBy { it.categoryId }
    val list = app.ledger.categories.filter { it.kind == kind }.sortedWith(compareByDescending<Category> { spend[it.id]?.amount ?: 0L }.thenBy { it.sortOrder })
    PageHeader("categories", tb("ক্যাটাগরি", "Categories"), tr("আয়-খরচকে নিজের মতো সাজিয়ে নিন"))
    Segmented(listOf("expense" to tr("খরচ"), "income" to tr("আয়")), kind) { kind = it }
    MonthSwitcher(app)
    val active = list.filter { !it.archived }
    active.forEach { c ->
        val s = spend[c.id]
        Card(Modifier.padding(bottom = 8.dp), { if (s != null) app.sheet = Sheet.Insight(c.id) }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Dab(c.icon, hex(c.color)); Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    T(I18n.tn(c.name), bold = true, lines = 1)
                    T(if (s != null) tr("{0}টি লেনদেন", num(s.count)) else tr("এ মাসে কিছু নেই"), 12.sp, pal.muted)
                }
                if (s != null) Num(money(s.amount), 14.sp)
                IconBtn("edit", tr("{0} সম্পাদনা", c.name)) { app.sheet = Sheet.CategoryForm(c.id, c.kind) }
                IconBtn("close", tr("{0} আর্কাইভ", c.name), pal.muted) {
                    app.confirm = Confirm(tr("“{0}” আর্কাইভ করবেন?", c.name), tr("পুরোনো লেনদেন ও রিপোর্ট অক্ষত থাকবে। নতুন এন্ট্রিতে এটি আর দেখা যাবে না; চাইলে ফিরিয়ে আনা যায়।"), tr("আর্কাইভ")) {
                        app.apply(Ops.setCategoryArchived(app.ledger, c.id, true))?.let { app.show(it, true) }
                    }
                }
            }
        }
    }
    if (active.isEmpty()) Empty("tag", tr("কোনো ক্যাটাগরি নেই"))
    val archived = list.filter { it.archived }
    if (archived.isNotEmpty()) {
        Btn(tr("আর্কাইভ করা (") + num(archived.size) + ")", style = "outline") { showArchived = !showArchived }
        if (showArchived) archived.forEach { c ->
            Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Dab(c.icon, hex(c.color), 40.dp); Spacer(Modifier.width(10.dp)); T(I18n.tn(c.name), modifier = Modifier.weight(1f))
                Btn(tb("ফিরিয়ে আনুন", "Restore"), style = "soft") { app.apply(Ops.setCategoryArchived(app.ledger, c.id, false)) }
            }
        }
    }
}

/* ---------------- settings ---------------- */

@Composable
fun SettingsPage(app: AppState, files: Files) {
    PageHeader("settings", tr("সেটিংস"), tr("খাতার যত্ন, কপি আর চেহারা"))
    Card {
        T("ভাষা · Language", 13.sp, pal.muted, true); Spacer(Modifier.height(6.dp))
        Segmented(listOf("bn" to "বাংলা", "en" to "English"), app.lang) { app.changeSettings(lang = it, digits = it); app.show(if (it == "en") "The app is now in English" else "অ্যাপ এখন বাংলায়") }
    }
    val age = Backup.ageDays(app.lastBackupAt)
    Card(Modifier.padding(top = 10.dp)) {
        T(tr("আপনার খাতা শুধু এই ডিভাইসে থাকে"), 16.sp, bold = true)
        T(tr("কোনো অ্যাকাউন্ট, সার্ভার বা সিঙ্ক নেই; একটি হিসাবও ইন্টারনেটে যায় না। তাই খাতার দায়িত্বও এই ডিভাইসের: ফোন হারালে, অ্যাপ বা ব্রাউজারের ডেটা মুছলে খাতা ফেরানোর একমাত্র পথ আপনার রাখা") + " " + tr("ব্যাকআপ ফাইল") + "।", 13.sp, pal.muted)
        T(tr("অ্যাপের সব ফাইল এই ডিভাইসে আছে — নেট ছাড়াই খুলবে"), 13.sp)
        T(if (age == null) tr("এই ডিভাইস থেকে এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি") else if (age == 0L) tr("শেষ ব্যাকআপ ফাইল: আজ") else tr("শেষ ব্যাকআপ ফাইল: {0} দিন আগে", Money.formatNumber(age)), 13.sp)
    }
    SectionTitle(tb("ব্যাকআপ ফাইল", "Backup file"), "download")
    Card {
        val l = app.ledger
        T(tr("খাতায় এখন") + " " + num(l.transactions.count { !it.deleted }) + tr("টি লেনদেন,") + " " + num(l.wallets.size) + tr("টি ওয়ালেট,") + " " + num(l.categories.size) +
            tr("টি ক্যাটাগরি। অন্য ফোনে নিতে বা নিরাপদে রাখতে ফাইল নামিয়ে ড্রাইভ, ইমেইল বা পেনড্রাইভে রেখে দিন।"), 13.5.sp, pal.muted)
        Spacer(Modifier.height(10.dp))
        Btn(tr("পূর্ণ ব্যাকআপ নামান"), Modifier.fillMaxWidth(), "download", onClick = files.saveBackup)
        Btn(tb("ব্যাকআপ শেয়ার করুন", "Share a backup"), Modifier.padding(top = 8.dp).fillMaxWidth(), "send", "soft", files.shareBackup)
        Btn(tr("লেনদেনের CSV নামান"), Modifier.padding(top = 8.dp).fillMaxWidth(), "download", "soft") { files.exportCsv(null) }
        Btn(tr("ফাইল থেকে খাতায় আনুন") + " (JSON)", Modifier.padding(top = 8.dp).fillMaxWidth(), "upload", "outline", files.openBackup)
        Btn(tr("ফাইল থেকে খাতায় আনুন") + " (CSV)", Modifier.padding(top = 8.dp).fillMaxWidth(), "upload", "outline", files.openCsv)
        T("JSON — " + tr("পুরো খাতা — ওয়ালেট, বাকি, পরিশোধ, বাজেট, তালিকা। ফেরালে সব হুবহু ফিরে আসে।"), 12.5.sp, pal.muted)
        T("CSV — " + tr("এক্সেলে খোলার মতো লেনদেনের তালিকা। আনলে শুধু নতুন লেনদেনগুলো যোগ হয়।"), 12.5.sp, pal.muted)
    }
    SectionTitle(tb("চেহারা", "Look"), "settings")
    Card {
        T(tb("সংখ্যা", "Digits"), 14.sp, bold = true); Spacer(Modifier.height(6.dp))
        Segmented(listOf("bn" to "১২৩", "en" to "123"), app.digits) { app.changeSettings(digits = it) }
        Spacer(Modifier.height(12.dp)); T(tb("থিম", "Theme"), 14.sp, bold = true); Spacer(Modifier.height(6.dp))
        Segmented(listOf("time" to tb("সময়", "Time"), "light" to tb("আলো", "Light"), "dark" to tb("অন্ধকার", "Dark"), "system" to tb("ফোনের", "System")), app.theme) { app.changeSettings(theme = it) }
        Spacer(Modifier.height(12.dp))
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(pal.surface2)
            .clickable { app.setReduceMotion(!app.reduceMotion) }.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically) {
            T(tb("অ্যানিমেশন কমান", "Reduce motion"), 14.sp, bold = true, modifier = Modifier.weight(1f))
            Chip(if (app.reduceMotion) tb("চালু", "On") else tb("বন্ধ", "Off"), app.reduceMotion) { app.setReduceMotion(!app.reduceMotion) }
        }
    }
    val copies = app.dailyCopies()
    if (copies.isNotEmpty()) {
        SectionTitle(tb("এই ফোনের দৈনিক কপি", "Daily copies on this phone"), "clock")
        Card {
            copies.forEach { day ->
                Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    T(Dates.format(day, true), modifier = Modifier.weight(1f))
                    Btn(tb("ফিরিয়ে আনুন", "Restore"), style = "soft") {
                        app.confirm = Confirm(tb("এই দিনের কপি ফেরাবেন?", "Restore this day's copy?"), tb("বর্তমান খাতার জায়গায় এই কপি বসবে।", "It replaces the current books."), tb("ফেরান", "Restore")) { app.restoreDay(day) }
                    }
                }
            }
        }
    }
    SectionTitle(tb("বিপদ এলাকা", "Danger zone"), "alert")
    Btn(tb("সব মুছে ফেলুন", "Erase everything"), Modifier.fillMaxWidth(), "trash", "danger") {
        app.confirm = Confirm(tb("সব হিসাব মুছে ফেলবেন?", "Erase all your books?"), tb("আগে ব্যাকআপ ফাইল নিয়ে রাখুন। নিশ্চিত করতে “মুছুন” লিখুন।", "Save a backup file first. Type “delete” to confirm."), tb("সব মুছুন", "Erase all"), tb("মুছুন", "delete")) {
            app.snapshot(); app.commit(Defaults.emptyLedger())
        }
    }
}
