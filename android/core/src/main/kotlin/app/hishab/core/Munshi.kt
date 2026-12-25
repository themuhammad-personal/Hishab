package app.hishab.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import java.time.LocalDate
import java.time.YearMonth
import java.util.Locale

@Serializable data class Voucher(
    val type: String, val id: String = uid(), val summary: String = "খসড়া", val title: String = "",
    val kind: String = "expense", val amount: Long? = null, val categoryId: String? = null, val walletId: String? = null,
    val date: String? = null, val paidAmount: Long? = null, val party: String? = null, val dueDate: String? = null,
    val qtyMilli: Long? = null, val unit: String? = null, val note: String? = null, val txId: String? = null,
    val todoId: String? = null, val fromWalletId: String? = null, val toWalletId: String? = null,
    val monthKey: String? = null, val priority: String = "normal", val estimate: Long? = null,
    val patch: JsonObject = JsonObject(emptyMap()), val action: String? = null, val path: String? = null,
    val auto: Boolean = false, val archived: Boolean = false, val wallet: Wallet? = null, val category: Category? = null,
    val lines: List<Pair<String, String>> = emptyList(),
)
@Serializable data class Reply(val text: String, val draft: Voucher? = null, val drafts: List<Voucher> = emptyList(),
    val ask: String? = null, val answer: Boolean = false, val intent: String? = null, val confidence: Double? = null)
@Serializable data class DialogueState(val pendingText: String? = null, val need: String? = null,
    val lastQuery: String? = null, val lastEntry: String? = null, val lastTxId: String? = null)
data class Turn(val said: String, val reply: Reply, val state: DialogueState)
data class FoundAmount(val value: Long, val marked: Boolean, val start: Int, val end: Int, val raw: String)
data class AmountResult(val poisha: Long?, val multiple: Boolean = false)

object Munshi {
    val labels = listOf("add_due", "add_expense", "add_income", "add_shopping", "app_chat", "category_manage", "chat_bye", "chat_complaint", "chat_datetime", "chat_factoid", "chat_greet", "chat_joke", "chat_maths", "chat_mood", "chat_oos", "chat_praise", "chat_smalltalk", "chat_thanks", "delete_tx", "edit_tx", "finance_advice", "finance_query", "help_other", "pay_due", "query_balance", "query_due", "query_expense", "set_budget", "settings_nav", "shopping_done", "transfer", "wallet_manage")
    val months = listOf("জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর")
    private val monthWords = (months + listOf("জানুয়ারী", "ফেব্রুয়ারী", "আগষ্ট")).joinToString("|")
    private val numberWords = mapOf("এক" to 100L, "দুই" to 200L, "তিন" to 300L, "চার" to 400L, "পাঁচ" to 500L, "ছয়" to 600L, "সাত" to 700L, "আট" to 800L, "নয়" to 900L, "দশ" to 1000L,
        "এগারো" to 1100L, "বারো" to 1200L, "তেরো" to 1300L, "চৌদ্দ" to 1400L, "পনেরো" to 1500L, "ষোলো" to 1600L, "সতেরো" to 1700L, "আঠারো" to 1800L, "উনিশ" to 1900L, "বিশ" to 2000L,
        "ত্রিশ" to 3000L, "চল্লিশ" to 4000L, "পঞ্চাশ" to 5000L, "ষাট" to 6000L, "সত্তর" to 7000L, "আশি" to 8000L, "নব্বই" to 9000L,
        "একশো" to 10000L, "একশ" to 10000L, "দুইশো" to 20000L, "দুইশ" to 20000L, "দুশ" to 20000L, "দুশো" to 20000L, "তিনশো" to 30000L, "তিনশ" to 30000L,
        "চারশো" to 40000L, "পাঁচশো" to 50000L, "পাঁচশ" to 50000L, "ছয়শো" to 60000L, "সাতশো" to 70000L, "আটশো" to 80000L, "নয়শো" to 90000L,
        "দেড়" to 150L, "আড়াই" to 250L, "আড়াইশ" to 25000L, "আড়াইশো" to 25000L, "দেড়শ" to 15000L, "দেড়শো" to 15000L,
        "ek" to 100L, "dui" to 200L, "tin" to 300L, "char" to 400L, "pach" to 500L, "panch" to 500L, "choy" to 600L, "sat" to 700L, "aat" to 800L, "noy" to 900L, "dosh" to 1000L,
        "bish" to 2000L, "trish" to 3000L, "challish" to 4000L, "panchash" to 5000L, "eksho" to 10000L, "duisho" to 20000L, "pachsho" to 50000L, "araisho" to 25000L, "arai sho" to 25000L)
    private val aliases = mapOf(
        "বাজার" to listOf("সবজি", "চাল", "ডাল", "তেল", "মুদি", "আলু", "পেঁয়াজ", "বাদাম", "চিনি", "লবণ", "আটা", "bazar", "bajar", "sobji", "shobji", "chal", "caal", "dal", "tel", "badam", "grocer"),
        "মাছ" to listOf("মাংস", "মুরগি", "গরু", "ইলিশ", "ডিম", "mach", "mangsho", "dim", "fish", "meat", "egg"),
        "যাতায়াত" to listOf("রিকশা", "রিক্সা", "রিশকা", "বাস", "সিএনজি", "উবার", "ভাড়া", "ট্রেন", "পেট্রোল", "riksha", "rickshaw", "ricksha", "riksa", "riksaw", "bus", "vara", "bhara", "jatayat"),
        "বিল" to listOf("বিদ্যুৎ", "বিদ্দুত", "গ্যাস", "পানি", "ওয়াসা", "bill", "biddut", "bidyut", "gas"),
        "মোবাইল" to listOf("রিচার্জ", "ইন্টারনেট", "ডাটা", "ব্রডব্যান্ড", "recharge", "internet", "mobile", "data"),
        "স্বাস্থ্য" to listOf("ওষুধ", "ঔষধ", "ওসুধ", "অষুধ", "ডাক্তার", "হাসপাতাল", "osud", "oshud", "oushodh", "doctor", "medicine"),
        "শিক্ষা" to listOf("স্কুল", "টিউশন", "কলেজ", "বই", "ফি", "school", "tuition", "boi", "shikkha"),
        "পোশাক" to listOf("জামা", "শার্ট", "প্যান্ট", "শাড়ি", "জুতা", "jama", "shirt", "poshak"),
        "বিনোদন" to listOf("সিনেমা", "ঘোরাঘুরি", "নাটক", "cinema", "binodon"), "বেতন" to listOf("স্যালারি", "মাইনে", "salary", "beton", "betan", "maine"),
        "খাবার" to listOf("নাস্তা", "চা", "ভাত", "রেস্টুরেন্ট", "khabar", "nasta", "cha", "tea", "food"))
    private val walletAliases = mapOf("cash" to listOf("নগদ টাকা", "ক্যাশ", "cash", "পকেট"), "bkash" to listOf("বিকাশ", "bkash", "bikash"), "nagad" to listOf("নগদ", "nagad", "nogod"), "rocket" to listOf("রকেট", "rocket"), "bank" to listOf("ব্যাংক", "bank"))
    private val units = mapOf("কেজি" to "কেজি", "কিলো" to "কেজি", "kg" to "কেজি", "kilo" to "কেজি", "গ্রাম" to "গ্রাম", "gm" to "গ্রাম", "gram" to "গ্রাম", "লিটার" to "লিটার", "litre" to "লিটার", "liter" to "লিটার", "পিস" to "পিস", "pc" to "পিস", "pcs" to "পিস", "হালি" to "হালি", "ডজন" to "ডজন", "dozen" to "ডজন", "প্যাকেট" to "প্যাকেট", "packet" to "প্যাকেট", "বোতল" to "বোতল")
    private val amountRx = Regex("(৳\\s*)?(\\d[\\d,]*(?:\\.\\d+)?)\\s*(হাজার|লাখ|লক্ষ|hajar|hazar|k\\b)?\\s*(টাকা|tk\\b|taka\\b|৳|/-)?", RegexOption.IGNORE_CASE)
    private val quantityRx = Regex("(\\d+(?:\\.\\d{1,3})?)\\s*(${units.keys.joinToString("|")})(?![a-z])", RegexOption.IGNORE_CASE)
    private val foreign = Regex("(?i)(?:\\b(?:usd|eur|gbp|inr|aed|sar|dollar|euro|rupee|riyal|dirham)\\b|ডলার|ইউরো|রুপি|রিয়াল|দিরহাম|[$€£₹])")
    private val negation = Regex("(?:করিনি|করিনি|করিনাই|দিইনি|দেইনি|দেইনাই|দিয়েছি\\s*না|দিলাম\\s*না|পাইনি|পেলাম\\s*না|পাই\\s*নাই|কিনিনি|লিখো\\s*না|লিখবেন\\s*না|করো\\s*না|লিখবে\\s*না|কোরো\\s*না|\\b(?:korini|deini|dilam na|paini|kinini|don't|didn't|do not|not paid|not received)\\b)", RegexOption.IGNORE_CASE)
    fun tokens(text: String): List<String> = Regex("[\\p{L}\\p{M}\\p{N}]+").findAll(text.lowercase(Locale.ROOT)).map { it.value }.toList()
    private fun has(text: String, pattern: String): Boolean = Regex(pattern, RegexOption.IGNORE_CASE).containsMatchIn(text)
    fun normalizeBanglish(s: String): String {
        var t = Money.normalize(s).trim().lowercase(Locale.ROOT)
        val replacements = listOf("\\bgoto mashe?\\b" to "গত মাসে", "\\bei mashe?\\b" to "এই মাসে", "\\be mashe\\b" to "এই মাসে", "\\bajke\\b|\\baj\\b" to "আজ", "\\bgotokal\\b|\\bgotokl\\b" to "গতকাল", "\\bbaki khata\\b" to "বাকির খাতা", "\\bdekhao\\b|\\bdekhao\\b|\\bdekhaw\\b" to "দেখাও", "\\bkholo\\b|\\bkhulo\\b" to "খোলো", "\\bkoto\\b" to "কত", "\\bkhoroch\\b|\\bkhoroc\\b|\\bkhoros\\b|\\bkhorch\\b" to "খরচ", "\\bbachlo\\b" to "বাঁচল", "\\bshodh\\b" to "শোধ", "\\btomar shima ki\\b" to "তোমার সীমাবদ্ধতা কী")
        replacements.forEach { (a, b) -> t = t.replace(Regex(a), b) }
        return t
    }
    fun scanAmounts(text: String): List<FoundAmount> {
        val s = Money.normalize(text)
        val after = Regex("^(?:(?:ই|শে|রা|ঠা|লা)?\\s*(?:তারিখ|(?:$monthWords)(?:ের|ে|র|তে)?(?![\\p{L}\\p{M}]))|(?:${units.keys.joinToString("|")})(?![a-z])|(?:টি|টা|খানা)(?![\\p{L}\\p{M}])|দিন(?![\\p{L}\\p{M}]))", RegexOption.IGNORE_CASE)
        return amountRx.findAll(s).mapNotNull { m ->
            val parts = m.groupValues[2].replace(",", "").split('.', limit = 2)
            val mult = if (m.groupValues[3].isEmpty()) 1L else if (has(m.groupValues[3], "হাজার|hajar|hazar|k")) 1000L else 100000L
            val value = Money.scaleToPoisha(parts[0], parts.getOrElse(1) { "" }, mult) ?: return@mapNotNull null
            val marked = m.groupValues[1].isNotEmpty() || m.groupValues[4].isNotEmpty()
            if (value <= 0 || (!marked && mult == 1L && (after.containsMatchIn(s.substring(m.range.last + 1)) || Regex("(?:$monthWords)(?:ের|র)?\\s*$").containsMatchIn(s.substring(0, m.range.first))))) null
            else FoundAmount(value, marked, m.range.first, m.range.last + 1, m.value)
        }.toList()
    }
    fun extractAmount(text: String): AmountResult {
        val found = scanAmounts(text); val marked = found.filter { it.marked }
        if (marked.size == 1) return AmountResult(marked[0].value)
        if (found.size == 1) return AmountResult(found[0].value)
        if (found.size > 1) return AmountResult(null, true)
        val t = tokens(text)
        for (i in t.indices) {
            var v = numberWords[t[i]] ?: if (t[i] in listOf("হাজার", "hajar", "hazar")) 100000L else continue
            var j = i + 1
            if (i > 0 && t[i - 1] == "সাড়ে") v += 50
            if (t.getOrNull(j) in listOf("হাজার", "hajar", "hazar")) { v *= 1000; j++ }
            else if (t.getOrNull(j) in listOf("লাখ", "লক্ষ", "lakh")) { v *= 100000; j++ }
            else if (v >= 10000 && (numberWords[t.getOrNull(j)] ?: Long.MAX_VALUE) < 10000) { v += numberWords.getValue(t[j]); j++ }
            if (t.getOrNull(j) in listOf("টাকা", "taka", "tk") || j > i + 1 || v >= 10000) return AmountResult(v)
        }
        return AmountResult(null)
    }
    fun quantity(text: String): Pair<Long, String>? {
        val m = quantityRx.find(Money.normalize(text)) ?: return null
        return Money.parseQuantity(m.groupValues[1])?.let { it to units.getValue(m.groupValues[2].lowercase()) }
    }
    fun extractDate(text: String, today: String): String {
        val t = normalizeBanglish(text); val day = LocalDate.parse(today)
        if (has(t, "গতকাল|yesterday")) return day.minusDays(1).toString()
        if (has(t, "আগামীকাল|tomorrow|agamikal")) return day.plusDays(1).toString()
        if (has(t, "পরশু|porshu")) return day.minusDays(2).toString()
        Regex("(\\d+)\\s*(?:দিন আগে|din age)").find(t)?.let { return day.minusDays(it.groupValues[1].toLong()).toString() }
        if (has(t, "গত সপ্তাহ|goto soptah")) return day.minusDays(7).toString()
        val named = Regex("(?:^|[^\\d.,])(\\d{1,2})\\s*(?:ই|শে|রা|ঠা|লা)?\\s*($monthWords)(?:ের|ে|র|তে)?(?![\\p{L}\\p{M}])").find(t)
        val reversed = Regex("($monthWords)(?:ের|র)?\\s*(\\d{1,2})\\s*তারিখ").find(t)
        if (named != null || reversed != null) {
            val monthName = (named?.groupValues?.get(2) ?: reversed!!.groupValues[1]).replace("য়ারী", "য়ারি").replace("আগষ্ট", "আগস্ট")
            val month = months.indexOf(monthName) + 1; val date = named?.groupValues?.get(1) ?: reversed!!.groupValues[2]
            var candidate = "%04d-%02d-%02d".format(Locale.ROOT, day.year, month, date.toInt())
            if (validDate(candidate) && candidate > day.plusDays(1).toString()) candidate = "%04d-%02d-%02d".format(Locale.ROOT, day.year - 1, month, date.toInt())
            if (validDate(candidate)) return candidate
        }
        Regex("(?:^|[^\\d.,])(\\d{1,2})\\s*(?:ই|শে|রা|ঠা|লা)?\\s*তারিখ").find(t)?.let { m ->
            val n = m.groupValues[1].toInt(); var month = YearMonth.from(day)
            var candidate = runCatching { month.atDay(n) }.getOrNull()
            if (candidate == null || candidate > day) { month = month.minusMonths(1); candidate = runCatching { month.atDay(n) }.getOrNull() }
            if (candidate != null) return candidate.toString()
        }
        return today
    }
    fun monthFromText(text: String, today: String): String? {
        val t = normalizeBanglish(text); val cur = YearMonth.parse(today.take(7))
        if (has(t, "গত\\s*মাস|আগের\\s*মাস|last month|previous month")) return cur.minusMonths(1).toString()
        if (has(t, "আগামী\\s*মাস|পরের\\s*মাস|next month")) return cur.plusMonths(1).toString()
        if (has(t, "এই\\s*মাস|চলতি\\s*মাস|this month")) return cur.toString()
        months.forEachIndexed { i, name -> if (tokens(t).any { it == name || it == name + "ের" } && (i != 4 || t.contains("মে মাস"))) return YearMonth.of(cur.year - if (i + 1 > cur.monthValue) 1 else 0, i + 1).toString() }
        return null
    }
    fun dueDate(text: String, today: String): String? {
        val t = Money.normalize(text); val day = LocalDate.parse(today)
        Regex("(\\d{1,3})\\s*দিন\\s*(?:পরে|পর|মধ্যে|ভেতরে)").find(t)?.let { return day.plusDays(it.groupValues[1].toLong()).toString() }
        if (has(t, "আগামী\\s*সপ্তাহ|এক\\s*সপ্তাহ")) return day.plusDays(7).toString()
        if (has(t, "আগামী\\s*মাস")) return day.plusDays(30).toString()
        if (has(t, "আগামীকাল|tomorrow")) return day.plusDays(1).toString()
        Regex("(\\d{1,2})\\s*তারিখ").find(t)?.let { m ->
            val n = m.groupValues[1].toInt(); var ym = YearMonth.from(day)
            var date = runCatching { ym.atDay(n) }.getOrNull()
            if (date == null || date < day) { ym = ym.plusMonths(1); date = runCatching { ym.atDay(n) }.getOrNull() }
            return date?.toString()
        }
        return null
    }
    fun wallets(text: String, pool: List<Wallet>): List<Wallet> {
        val lower = text.lowercase(Locale.ROOT)
        val explicit = pool.mapNotNull { w -> (listOf(w.name.lowercase()) + (walletAliases[w.type] ?: emptyList())).map { lower.indexOf(it) }.filter { it >= 0 }.minOrNull()?.let { w to it } }
        if (explicit.isEmpty() && has(lower, "নগদ") && pool.none { it.type == "nagad" }) return pool.filter { it.type == "cash" }
        return explicit.sortedBy { it.second }.map { it.first }
    }
    fun score(text: String, name: String): Int {
        val toks = tokens(text)
        return tokens(name).filter { it.length >= 2 && it !in listOf("ও", "টাকা", "খাত") }.count { n -> toks.any { t -> (listOf(n) + (aliases[n] ?: emptyList())).any { key -> t == key || (key.length >= 3 && t.startsWith(key)) } } }
    }
    fun category(text: String, pool: List<Category>): Category? {
        pool.find { text.contains("(${it.name})") }?.let { return it }
        val ranked = pool.map { it to score(text, it.name) }.filter { it.second > 0 }.sortedByDescending { it.second }
        return if (ranked.isNotEmpty() && (ranked.size == 1 || ranked[0].second > ranked[1].second)) ranked[0].first else pool.singleOrNull()
    }
    fun yesNo(text: String): String? {
        val t = text.trim().trimEnd('।', '.', '!', ' ')
        return when {
            t.matches(Regex("হ্যাঁ|হা|হ্যা|জি|জী|ঠিক\\s*আছে|ঠিক|আচ্ছা|ওকে|হুম|করো|করে\\s*দাও|করুন|নিশ্চিত|নিশ্চিত\\s*করো|দাও|ok|okay|yes|ha|ji|thik\\s*ache|koro|confirm", RegexOption.IGNORE_CASE)) -> "yes"
            t.matches(Regex("না|নাহ|থাক|বাতিল|বাতিল\\s*করো|বাদ\\s*দাও|দরকার\\s*নেই|লাগবে\\s*না|no|na|cancel|thak|batil", RegexOption.IGNORE_CASE)) -> "no"
            else -> null
        }
    }
    fun reviseWaitingDraft(input: String, base: String, l: Ledger): String? {
        val t = normalizeBanglish(input)
        if (has(t, "^(না[, ]|na[, ]|পরিমাণ|amount)|হবে|hobe")) {
            val amount = extractAmount(t).poisha ?: return null
            val found = scanAmounts(base).firstOrNull() ?: return null
            return base.replaceRange(found.start, found.end, Money.input(amount) + " টাকা ")
        }
        val ws = wallets(t, l.wallets)
        if (ws.size == 1 && tokens(t).size <= 4) {
            var next = base
            l.wallets.forEach { w -> (listOf(w.name) + (walletAliases[w.type] ?: emptyList())).forEach { next = next.replace(it, "") } }
            return "$next ${ws[0].name} থেকে".replace(Regex("\\s+"), " ").trim()
        }
        if (tokens(t).size <= 4 && has(t, "গতকাল|আজ|yesterday|today")) return base.replace(Regex("আজ|গতকাল|today|yesterday"), " ") + if (t.contains("গতকাল") || t.contains("yesterday")) " গতকাল" else " আজ"
        return null
    }
    fun resolveTurn(input: String, state: DialogueState, l: Ledger): String {
        val t = normalizeBanglish(input)
        if (state.lastEntry != null && has(t, "^(আবার|আরেকবার|same|abar)(?:\\s*(করো|দাও|লেখো|again))?[।.! ]*$")) return state.lastEntry
        if (state.pendingText != null && tokens(t).size <= 5) {
            if (state.need == "amount" && extractAmount(t).poisha != null) return "${state.pendingText} $t টাকা"
            if (state.need == "wallet" && wallets(t, l.wallets).size == 1) return "${state.pendingText} $t"
            if (state.need == "category" && category(t, l.categories) != null) return "${state.pendingText} (${category(t, l.categories)!!.name})"
        }
        if (state.lastQuery != null && tokens(t).size <= 5) {
            val scope = Regex("(?:গত|এই|আগের|আগামী)\\s*(?:মাস|সপ্তাহ)(?:ে|ের)?|আজ|গতকাল")
            if (scope.containsMatchIn(t)) return scope.replace(state.lastQuery, " ").let { "${t.replace(Regex("^(আর|ar|and)\\s+"), "").trimEnd('?')} $it" }.replace(Regex("\\s+"), " ").trim()
            val w = wallets(t, l.wallets).singleOrNull()
            if (w != null && has(t, "^(আর|ar|and)|[?]$")) {
                var last = state.lastQuery; l.wallets.forEach { wallet -> (listOf(wallet.name) + (walletAliases[wallet.type] ?: emptyList())).forEach { last = last!!.replace(it, " ") } }
                return "${w.name} $last"
            }
        }
        return t
    }
    fun converse(input: String, l: Ledger, state: DialogueState, today: String = LocalDate.now().toString(), classifier: Classifier? = null, guess: IntentGuess? = null): Turn {
        val said = resolveTurn(input, state, l); val reply = parse(said, l, today, classifier, guess, state.lastTxId)
        return Turn(said, reply, state.copy(pendingText = if (reply.ask != null) said else null, need = reply.ask, lastQuery = if (reply.answer) said else if (reply.draft != null) null else state.lastQuery))
    }
    private fun draft(v: Voucher): Reply = Reply("খসড়া করে দিয়েছি, মিলিয়ে নিয়ে নিশ্চিত করুন।", v)
    private fun action(k: String, summary: String, id: String? = null, path: String? = null, month: String? = null, auto: Boolean = false): Reply = draft(Voucher("action", summary = summary, action = k, txId = id, path = path, monthKey = month, auto = auto, lines = listOf("কাজ" to summary)))

    fun parse(input: String, l: Ledger, today: String = LocalDate.now().toString(), classifier: Classifier? = null, override: IntentGuess? = null, lastTxId: String? = null): Reply {
        val t = normalizeBanglish(input); val d = derive(l); val amounts = scanAmounts(t); val a = extractAmount(t)
        val activeWallets = l.wallets.filterNot { it.archived }; val activeCats = l.categories.filterNot { it.archived }
        val mentioned = wallets(t, activeWallets); val wallet = mentioned.singleOrNull() ?: if (mentioned.isEmpty()) activeWallets.find { it.type == "cash" } ?: activeWallets.firstOrNull() else null
        val month = monthFromText(t, today) ?: today.take(7); val date = extractDate(t, today)
        val listy = has(t, "তালিকা|লিস্ট|ফর্দ|\\blist\\b|শপিং|shopping")
        val query = has(t, "কত|কয়টি|কয়টা|কতগুলো|কেমন|how much|how many|ki ki|কী কী|কি কি")
        val view = has(t, "খোল|খুল|দেখাও|দেখান|দেখি|open|show|go to|যাও")
        val create = has(t, "নতুন|যোগ|বানা|তৈরি|\\badd\\b|create|লিখ")
        val remove = has(t, "মুছে|মুছুন|মুছো|মুছতে|delete|remove|বাদ|সরিয়ে|সরাও|muche|mucho")
        val matched = d.active.filter { score(t, it.title) > 0 || (it.party != null && score(t, it.party) > 0) }
        val target = if (has(t, "শেষ|\\blast\\b|shesh")) d.active.maxByOrNull { it.createdAt } else matched.singleOrNull() ?: if (has(t, "ওটা|ওইটা|আগেরটা|সেটা|ota|oita")) d.txById[lastTxId] else null
        val todoHits = l.todos.filter { it.deletedAt == null && score(t, it.title) > 0 }
        val cat = category(t, activeCats)
        if (t.isBlank()) return Reply("কী হিসাব করতে চান লিখুন। যেমন: আজ বাজারে ৫০০ টাকা খরচ।")
        if (foreign.containsMatchIn(t)) return Reply("বিদেশি মুদ্রা চিনেছি। এই খাতায় শুধু বাংলাদেশি টাকা রাখা হয়; অফলাইনে বিনিময় হার জানা নেই। টাকায় সঠিক মূল্য লিখুন। কোনো হিসাব বদলায়নি।", ask = "currency")
        if (negation.containsMatchIn(t) || has(t, "(?:করলাম|করেছি|পেলাম|দিলাম|খরচ|paid|received)\\s+না(?:[।.! ]|$)")) return Reply("এটি না-বাচক বাক্য। কোনো হিসাব লেখা হয়নি। বাকি হিসেবে লিখতে চাইলে স্পষ্ট করে বলুন।")
        if (has(t, "সীমাবদ্ধতা|তুমি কে|তুমি কি chatgpt|ইন্টারনেট|তথ্য নিরাপদ|সিঙ্ক|\\bsync\\b|ক্লাউড") && a.poisha == null && !has(t, "রিচার্জ|বিল")) return Reply("আমি মুনশি, ফোনের ভেতরেই চলা ছোট একটি অফলাইন হিসাব-মডেল। ইন্টারনেট, লাইভ দাম, সংবাদ বা সিঙ্ক করতে পারি না। সব তথ্য এই ডিভাইসে থাকে; অন্য ফোনে নিতে ব্যাকআপ ফাইল ব্যবহার করুন।")
        if (has(t, "কী কী.*পার|কি কি.*পার|what can you do|\\bhelp\\b")) return Reply("হিসাব লিখতে পারি: খরচ, আয়, বাকি, পরিশোধ, ওয়ালেট, বাজেট, তালিকা, রিপোর্ট ও ব্যাকআপ। পরিবর্তনের আগে খসড়া দেখাই।")
        if (has(t, "ভাষা|language") && has(t, "ইংরেজি|english|বাংলা|bangla")) {
            val en = has(t, "ইংরেজি|english"); return draft(Voucher("settings", auto = true, summary = "ভাষা", patch = buildJsonObject { put("lang", if (en) "en" else "bn"); put("digits", if (en) "en" else "bn") }))
        }
        if (has(t, "সংখ্যা|ডিজিট|digit|নম্বর")) return draft(Voucher("settings", auto = true, summary = "সংখ্যার ধরন", patch = buildJsonObject { put("digits", if (has(t, "ইংরেজি|english")) "en" else "bn") }))
        if (!query && has(t, "ডার্ক|\\bdark\\b|লাইট.*মোড|light.*mode|সময়.*থিম|time.*theme|অটো.*থিম|system.*theme")) {
            val theme = when { has(t, "লাইট|light|বন্ধ|off") -> "light"; has(t, "অটো|system") -> "system"; has(t, "সময়|time") -> "time"; else -> "dark" }
            return draft(Voucher("settings", auto = true, summary = "থিম", patch = buildJsonObject { put("theme", theme) }))
        }
        if (has(t, "চ্যাট|chat|আলাপ|কথোপকথন") && has(t, "মুছ|clear|পরিষ্কার|নতুন")) return action("clear-chat", "নতুন আলাপ", auto = true)
        if (has(t, "ব্যাকআপ|backup|\\bcsv\\b|ফাইল") && has(t, "রিস্টোর|restore|import|ইমপোর্ট|থেকে আন")) return draft(Voucher("navigate", path = "/settings?do=import", auto = true, summary = "ব্যাকআপ থেকে ফেরানো"))
        if (has(t, "ব্যাকআপ|backup") && has(t, "কবে|শেষ|কখন") && !has(t, "download|ডাউনলোড")) return Reply("শেষ সফল ব্যাকআপের তারিখ সেটিংসের ব্যাকআপ অংশে দেখুন।", answer = true)
        if (has(t, "csv|সিএসভি|excel|এক্সেল") && !listy) return action("export-csv", "লেনদেনের CSV", month = if (has(t, "সব|all")) null else month, auto = true)
        if (has(t, "ব্যাকআপ|backup") && has(t, "ডাউনলোড|download|নামাও|দাও|করো|koro|সেভ")) return action("export-backup", "পূর্ণ ব্যাকআপ", auto = true)
        if (has(t, "সব.*(?:ডেটা|ডাটা|হিসাব|খাতা).*মুছ|রিসেট|\\breset\\b")) return action("reset", "সব ডেটা মোছা")
        if (has(t, "রিমাইন্ডার|reminder|ক্যালেন্ডার|calendar")) {
            val open = dueItems(d).filter { it.remaining > 0 && it.tx.dueDate != null }
            val hit = open.filter { target?.id == it.tx.id }.singleOrNull() ?: open.singleOrNull()
            return hit?.let { action("reminder", "ক্যালেন্ডারে রিমাইন্ডার", it.tx.id, auto = true) } ?: Reply("শেষ তারিখসহ কোন বাকির রিমাইন্ডার চান?")
        }
        if (has(t, "undo|আনডু|মোছা.*ফিরিয়ে|মুছে.*ফিরিয়ে")) return l.transactions.filter { it.deletedAt != null }.maxByOrNull { it.deletedAt!! }?.let { action("restore-tx", "মোছা ফিরিয়ে আনা", it.id) } ?: Reply("ফিরিয়ে আনার মতো মোছা লেনদেন নেই।")
        if (has(t, "পরিশোধ|পেমেন্ট|শোধ") && has(t, "বাতিল|cancel|ভুল|মুছ")) {
            val p = l.payments.filter { it.deletedAt == null && (target == null || it.txId == target.id) && (a.poisha == null || it.amount == a.poisha) }.maxByOrNull { it.createdAt }
            return p?.let { action("delete-payment", "পরিশোধ বাতিল", it.id) } ?: Reply("পরিশোধটি পাওয়া যায়নি।")
        }
        if (has(t, "ট্রান্সফার|স্থানান্তর|transfer") && has(t, "বাতিল|cancel|মুছ|delete")) return l.transfers.filter { it.deletedAt == null && (mentioned.isEmpty() || mentioned.any { w -> w.id == it.fromWalletId || w.id == it.toWalletId }) }.maxByOrNull { it.createdAt }?.let { action("delete-transfer", "ট্রান্সফার বাতিল", it.id) } ?: Reply("মেলে এমন ট্রান্সফার নেই।")
        if (has(t, "ওয়ালেট|wallet|ক্যাটাগরি|category|খাত") && has(t, "আর্কাইভ|archive|ফিরিয়ে আন|unarchive|সক্রিয় কর")) {
            val restore = has(t, "ফিরিয়ে আন|unarchive|সক্রিয় কর")
            if (has(t, "ওয়ালেট|wallet")) {
                val w = wallets(t, l.wallets).singleOrNull() ?: return Reply("কোন ওয়ালেটটি?")
                return draft(Voucher("wallet-archive", walletId = w.id, archived = !restore, summary = if (restore) "ওয়ালেট ফিরিয়ে আনা" else "ওয়ালেট আর্কাইভ"))
            }
            val c = category(t, l.categories) ?: return Reply("কোন ক্যাটাগরিটি?")
            return draft(Voucher("category-archive", categoryId = c.id, archived = !restore, summary = "ক্যাটাগরি"))
        }
        val rename = Regex("^(.*?)\\s*(?:এর|ের|র)?\\s*(?:নাম|শিরোনাম)(?!ে)\\s*(?:টা\\s*)?(?:বদলে|বদলিয়ে|পাল্টে|পরিবর্তন\\s*করে)?\\s+(.+?)\\s*(?:করে\\s*দাও|করো|করুন|রাখো|দাও)[।.! ]*$").find(t)
        if (rename != null && has(t, "বদল|পাল্ট|rename") && !create) {
            val subject = rename.groupValues[1]; val name = rename.groupValues[2].trim().take(60)
            val w = wallets(subject, l.wallets).singleOrNull(); val c = category(subject, l.categories)
            if (w != null && has(subject, "ওয়ালেট|wallet")) return draft(Voucher("wallet-save", wallet = w.copy(name = name, updatedAt = now()), summary = "ওয়ালেটের নাম বদল"))
            if (c != null && has(subject, "ক্যাটাগরি|খাত|category")) return draft(Voucher("category-save", category = c.copy(name = name, updatedAt = now()), summary = "ক্যাটাগরির নাম বদল"))
            if (target != null) return draft(Voucher("edit", txId = target.id, patch = buildJsonObject { put("title", name) }, summary = "হিসাবের নাম বদল"))
        }
        if (target != null && has(t, "শেষ তারিখ|deadline|due date") && !query) return draft(Voucher("edit", txId = target.id, patch = buildJsonObject { put("dueDate", if (has(t, "তুলে|সরিয়ে|মুছ|বাদ")) JsonNull else dueDate(t, today)?.let(::JsonPrimitive) ?: return Reply("নতুন শেষ তারিখটা কবে?")) }, summary = "শেষ তারিখ"))
        val noteMatch = Regex("^(.*?)(?:নোট|note)\\s*(?:লেখো|লিখো|লিখুন|দাও|রাখো)?\\s*[:：-]?\\s*(.+)$").find(t)
        if (target != null && noteMatch != null && has(noteMatch.groupValues[1], "হিসাব|লেনদেন|ওটা|শেষ")) return draft(Voucher("edit", txId = target.id, patch = buildJsonObject { put("note", noteMatch.groupValues[2].take(300)) }, summary = "হিসাবে নোট"))
        if (target != null && has(t, "ইতিহাস|history") && !create) return action("history", "পরিশোধের ইতিহাস", target.id, auto = true)
        if (listy && todoHits.size == 1 && has(t, "দাম.*করো|koro|বদল|জরুরি|পরিমাণ") && !has(t, "যোগ|add|বাদ")) {
            val q = quantity(t)
            return draft(Voucher("todo-edit", todoId = todoHits[0].id, summary = "আইটেম সম্পাদনা", patch = buildJsonObject {
                if (a.poisha != null) put("estimate", a.poisha)
                if (q != null) { put("qtyMilli", q.first); put("unit", q.second) }
                if (has(t, "জরুরি|urgent")) put("priority", "high")
                dueDate(t, today)?.let { put("dueDate", it) }
            }))
        }
        if (listy && remove) return todoHits.singleOrNull()?.let { draft(Voucher("todo-delete", todoId = it.id, title = it.title, summary = "তালিকা থেকে বাদ")) } ?: Reply("তালিকায় কোন জিনিসটি বাদ দেব?")
        if (has(t, "আবার কিনতে|কেনা হয়নি|টিক তুলে|uncheck")) return todoHits.singleOrNull()?.let { draft(Voucher("todo-toggle", todoId = it.id, summary = "আবার কিনতে হবে", patch = buildJsonObject { put("done", false) })) } ?: Reply("কোন জিনিসটি?")
        if (has(t, "খরচে|খাতায় তোল|হিসাবে তোল") && todoHits.size == 1) {
            val todo = todoHits[0]; val cost = a.poisha ?: todo.estimate ?: return Reply("${todo.title} কত টাকায় কিনলেন?", ask = "amount")
            return draft(Voucher("action", action = "todo-convert", todoId = todo.id, amount = cost, walletId = wallet?.id, paidAmount = if (has(t, "বাকি|ধার")) 0 else cost, date = date, summary = "খরচে লিখুন"))
        }
        if (has(t, "কেনা হয়ে|কেনা হয়েছে|kena hoye|bought|done") && todoHits.size == 1) return draft(Voucher("todo-toggle", todoId = todoHits[0].id, summary = "কেনা সম্পন্ন", patch = buildJsonObject { put("done", true) }))
        if (listy && query && !create) {
            val list = l.todos.filter { !it.done && it.deletedAt == null }
            return Reply(if (list.isEmpty()) "কেনার তালিকায় এখন বাকি কিছু নেই।" else "কেনার তালিকায় ${Money.localize(list.size.toString())}টি জিনিস বাকি:\n" + list.joinToString("\n") { "${it.title}: ${it.estimate?.let(Money::format) ?: ""}" }, answer = true)
        }
        if (has(t, "বাজেট|budget") && has(t, "কপি|copy")) {
            val prev = YearMonth.parse(month).minusMonths(1).toString()
            if (l.budgets.none { it.monthKey == prev } && l.categoryBudgets.none { it.monthKey == prev }) return Reply("গত মাসে কোনো বাজেট নেই।")
            return action("copy-budget", "গত মাসের বাজেট কপি", path = prev, month = month)
        }
        if (has(t, "বাজেট|budget") && (a.poisha != null || has(t, "তুলে|সরিয়ে|বাতিল"))) return draft(Voucher("budget", amount = if (has(t, "তুলে|সরিয়ে|বাতিল")) 0 else a.poisha, categoryId = cat?.id, monthKey = month, summary = "বাজেট", lines = listOf("সীমা" to Money.format(a.poisha ?: 0))))
        if (has(t, "ব্যালান্স|balance") && has(t, "ঠিক|মেলাও|করো|koro|adjust") && a.poisha != null && mentioned.size == 1) {
            val w = mentioned[0]; val opening = w.openingPoisha + a.poisha - (d.balances[w.id] ?: 0)
            return draft(Voucher("wallet-save", wallet = w.copy(openingPoisha = opening, updatedAt = now()), summary = "ব্যালান্স ঠিক করা", lines = listOf("আগে" to Money.format(d.balances[w.id] ?: 0), "পরে" to Money.format(a.poisha))))
        }
        if (a.poisha == null && has(t, "বাঁচ|বাচ|উদ্বৃত্ত|ঘাটতি|সঞ্চয়")) {
            val m = monthSummary(d, month); val net = m.incomeTotal - m.expenseTotal
            return Reply("$month: আয় ${Money.format(m.incomeTotal)}, খরচ ${Money.format(m.expenseTotal)}, ${if (net >= 0) "উদ্বৃত্ত" else "ঘাটতি"} ${Money.format(kotlin.math.abs(net))} (বাকিসহ হিসাব)।", answer = true)
        }
        if (a.poisha == null && has(t, "দেরি|পেরিয়ে|overdue") && has(t, "বাকি|দেনা|পাওনা|তারিখ")) {
            val late = dueItems(d).filter { it.remaining > 0 && it.tx.dueDate != null && it.tx.dueDate < today }
            return Reply(if (late.isEmpty()) "কোনো বাকির তারিখ পেরোয়নি।" else late.joinToString("\n") { "${it.tx.party ?: it.tx.title}: ${Money.format(it.remaining)} - ${Money.localize(java.time.temporal.ChronoUnit.DAYS.between(LocalDate.parse(it.tx.dueDate), LocalDate.parse(today)).toString())} দিন দেরি" }, answer = true)
        }
        if (a.poisha == null && has(t, "সবচেয়ে.*বেশি|কোন খাতে|খরচের ভাগ")) return Reply(categorySpend(d, month).take(6).joinToString("\n").ifBlank { "এই মাসে এখনো কোনো খরচ নেই।" }.let { if (categorySpend(d, month).isEmpty()) it else categorySpend(d, month).take(6).joinToString("\n") { r -> "${d.catById[r.categoryId]?.name}: ${Money.format(r.amount)}" } }, answer = true)
        if (cat != null && a.poisha == null && has(t, "বিস্তারিত|insight|আইটেম|item") && view) return draft(Voucher("action", action = "insight", categoryId = cat.id, auto = true, summary = "আইটেম অনুযায়ী"))
        if (cat != null && a.poisha == null && has(t, "কী কী কিনেছি|কি কি কিনেছি|কোন জিনিস")) return Reply(itemInsights(d, cat.id, month).joinToString("\n") { "${it.title}: ${Money.format(it.amount)}" }.ifBlank { "এই খাতে কোনো লেনদেন নেই।" }, answer = true)
        if (has(t, "বাজেট|budget") && a.poisha == null && query) {
            val limit = l.budgets.find { it.monthKey == month }?.limit ?: 0; val b = budgetState(limit, monthSummary(d, month).expenseTotal)
            return Reply(if (limit == 0L) "এই মাসের কোনো বাজেট ঠিক করা নেই।" else "বাজেট ${Money.format(limit)}, খরচ ${Money.format(b.spent)} (${Money.localize(b.percent.toString())}%)। আর ${Money.format(b.remaining)} বাকি।", answer = true)
        }
        if (a.poisha == null && has(t, "ব্যালান্স|balance|হাতে.*কত|মোট.*টাকা|কত.*আছে") && !has(t, "বাকি|খরচ|budget|বাজেট")) {
            return Reply(if (mentioned.size == 1) "${mentioned[0].name}-এ আছে ${Money.format(d.balances[mentioned[0].id] ?: 0)}।" else "মোট ব্যালান্স ${Money.format(totalBalance(l, d))}। " + activeWallets.joinToString(" · ") { "${it.name}: ${Money.format(d.balances[it.id] ?: 0)}" }, answer = true)
        }
        if (a.poisha == null && has(t, "বাকি|দেনা|পাওনা") && query) {
            val dues = dueItems(d).filter { it.remaining > 0 }; val totals = openDueTotals(dues)
            return Reply("পাবেন ${Money.format(totals.receivable)}, দিতে হবে ${Money.format(totals.payable)}।\n" + dues.joinToString("\n") { "${it.tx.party ?: it.tx.title}: ${Money.format(it.remaining)}" }, answer = true)
        }
        if (a.poisha == null && query && has(t, "খরচ|আয়|income|expense")) {
            var list = d.active.filter { it.date.startsWith(month) }; var label = month
            if (has(t, "আজ|গতকাল|today|yesterday") && !has(t, "মাস")) { list = d.active.filter { it.date == date }; label = if (date == today) "আজ" else "গতকাল" }
            if (has(t, "সপ্তাহ|সাত দিন|7 দিন")) { val start = LocalDate.parse(today).minusDays(6).toString(); list = d.active.filter { it.date in start..today }; label = "গত ৭ দিনে" }
            if (cat != null) list = list.filter { it.categoryId == cat.id }
            return Reply("$label খরচ ${Money.format(exactSum(list.filter { it.kind == "expense" }.map { it.amount }))}, আয় ${Money.format(exactSum(list.filter { it.kind == "income" }.map { it.amount }))} (বাকিসহ)।", answer = true)
        }
        if (has(t, "সর্বশেষ|সাম্প্রতিক|latest|recent") && has(t, "লেনদেন|হিসাব|এন্ট্রি|transaction") && view) return Reply(d.active.sortedByDescending { it.createdAt }.take(10).joinToString("\n") { "${it.title}: ${Money.format(it.amount)}" }.ifBlank { "খাতায় এখনো কোনো লেনদেন নেই।" }, answer = true)
        if (has(t, "খুঁজ|খোঁজ|সার্চ|search|find")) {
            val stop = setOf("খুঁজে", "খুঁজো", "খুঁজুন", "দাও", "দিন", "সার্চ", "search", "find", "দেখাও", "লেনদেন", "হিসাব")
            return draft(Voucher("navigate", path = "/transactions?q=" + java.net.URLEncoder.encode(tokens(t).filterNot { it in stop }.joinToString(" "), "UTF-8") + "&scope=all", auto = true, summary = "খোঁজা"))
        }
        if (view && !query && a.poisha == null && !create) {
            if (has(t, "ফর্ম|form|ম্যানুয়াল|নিজে লিখ")) {
                val sheet = when { has(t, "স্থানান্তর|transfer") -> "transfer"; has(t, "ওয়ালেট|wallet") -> "wallet"; has(t, "ক্যাটাগরি|category") -> "category"; listy -> "todo"; else -> "entry" }
                return draft(Voucher("action", action = "sheet-$sheet", txId = target?.id, walletId = mentioned.singleOrNull()?.id, todoId = todoHits.singleOrNull()?.id, categoryId = cat?.id, auto = true, kind = if (has(t, "আয়|income|পাওনা")) "income" else "expense", summary = "ফর্ম খোলা"))
            }
            val page = listOf("রিপোর্ট|report|বিশ্লেষণ" to "/reports", "বাকির খাতা|বাকি|dues?" to "/dues", "ওয়ালেট|wallet" to "/wallets", "বাজেট|budget" to "/budget", "কেনার তালিকা|shopping|ফর্দ|কেনাকাটা" to "/shopping", "লেনদেন|transaction|হিসাবের তালিকা" to "/transactions", "ক্যাটাগরি|category" to "/categories", "সেটিংস|settings" to "/settings", "হোম|home|প্রথম পাতা" to "/").firstOrNull { has(t, it.first) }?.second
            if (page != null) return if (monthFromText(t, today) != null) action("month", "মাস বদল", path = page, month = month, auto = true) else draft(Voucher("navigate", path = page, auto = true, summary = "পেজে যাওয়া"))
        }
        if (remove && !listy) return target?.let { draft(Voucher("delete", txId = it.id, title = it.title, amount = it.amount, summary = "লেনদেন মুছে ফেলা", lines = listOf("শিরোনাম" to it.title, "পরিমাণ" to Money.format(it.amount)))) } ?: Reply("কোন লেনদেনটি মুছব? নাম ও পরিমাণ লিখুন।")
        if (target != null && has(t, "হিসাব|এডিট|edit|বদল|করো|koro") && (a.poisha != null || mentioned.size == 1 || date != today)) {
            val patch = buildJsonObject { a.poisha?.let { put("amount", it) }; if (mentioned.size == 1) put("walletId", mentioned[0].id); if (date != today) put("date", date); if (cat != null && cat.kind == target.kind) put("categoryId", cat.id) }
            return draft(Voucher("edit", txId = target.id, patch = patch, summary = "হিসাব এডিট", lines = listOf("হিসাব" to target.title, "পরিমাণ" to "${Money.format(target.amount)} → ${Money.format(a.poisha ?: target.amount)}")))
        }
        if (has(t, "পরিশোধ|শোধ|repay|porishodh") && !has(t, "শোধ.*(?:করতে|দিতে|হবে)|পরিশোধ.*(?:করতে|দিতে|হবে)")) {
            val open = d.active.filter { it.dueDirection != null && remainingOf(d, it) > 0 }
            val tx = target?.takeIf { it in open } ?: open.singleOrNull() ?: return Reply("কোন বাকি পরিশোধ করব? দোকান বা ব্যক্তির নাম লিখুন।")
            val amount = a.poisha ?: remainingOf(d, tx)
            if (amount !in 1..remainingOf(d, tx)) return Reply("পরিশোধের পরিমাণ বাকির মধ্যে হতে হবে।")
            if (wallet == null) return Reply("কোন ওয়ালেট থেকে পরিশোধ করব?", ask = "wallet")
            return draft(Voucher("pay", txId = tx.id, walletId = wallet.id, amount = amount, date = date, summary = "বাকি পরিশোধ", lines = listOf("পরিমাণ" to Money.format(amount), "ওয়ালেট" to wallet.name)))
        }
        if (mentioned.size >= 2 && has(t, "থেকে|theke|transfer|পাঠাও|pathao|সরাও")) {
            val amount = a.poisha ?: return Reply("পরিমাণটা কত?", ask = "amount")
            return draft(Voucher("transfer", amount = amount, fromWalletId = mentioned[0].id, toWalletId = mentioned[1].id, date = date, summary = "ওয়ালেট ট্রান্সফার", lines = listOf("থেকে" to mentioned[0].name, "যাবে" to mentioned[1].name, "পরিমাণ" to Money.format(amount))))
        }
        if (create && has(t, "ওয়ালেট|wallet")) {
            val type = Defaults.walletTypes.firstOrNull { kind -> (walletAliases[kind] ?: emptyList()).any { t.contains(it) } } ?: "custom"
            val name = t.replace(Regex("নতুন|ওয়ালেট|wallet|বানাও|খোলো|যোগ|নামে|notun|banao|koro"), " ").trim().ifBlank { "নতুন ওয়ালেট" }.take(40)
            return draft(Voucher("wallet-save", wallet = Wallet(name = name, type = type, openingPoisha = a.poisha ?: 0), summary = "নতুন ওয়ালেট"))
        }
        if (create && has(t, "ক্যাটাগরি|category")) {
            val name = t.replace(Regex("নতুন|ক্যাটাগরি|category|বানাও|খোলো|যোগ|নামে|notun|banao|koro"), " ").trim().ifBlank { "নতুন ক্যাটাগরি" }.take(40)
            return draft(Voucher("category-save", category = Category(name = name, kind = if (has(t, "আয়|income")) "income" else "expense", sortOrder = l.categories.size), summary = "নতুন ক্যাটাগরি"))
        }
        if (listy && (!view || a.poisha != null || create)) {
            val c = category(t, activeCats.filter { it.kind == "expense" }) ?: activeCats.first { it.kind == "expense" }; val q = quantity(t)
            return draft(Voucher("todo-add", title = cleanTitle(t, c.name), categoryId = c.id, estimate = a.poisha, qtyMilli = q?.first, unit = q?.second, priority = if (has(t, "জরুরি|urgent")) "high" else "normal", summary = "কেনার তালিকা", dueDate = dueDate(t, today)))
        }
        val guess = override ?: classifier?.classify(t)
        var intent = guess?.intent
        val isDue = has(t, "বাকি|বাকিতে|ধার|ধারে|baki|dhar|haolat|unpaid")
        val received = has(t, "পেলাম|পেয়েছি|পাইলাম|পাইছি|received|pelam|peyechi|বেতন|salary|beton|আয়|income")
        val gave = has(t, "দিলাম|দিয়েছি|দিছি|dilam|diyechi|paid|spent|কিনলাম|কিনেছি|খরচ")
        val lend = isDue && has(t, "দিলাম|দিয়েছি|দিছি|দেব|dilam|diyechi|dibo|lent|lend|পাব|পাওনা") && !has(t, "বাকি.*দেব|বাকিতে.*দেব|ধার.*নিলাম|ধার.*নিয়েছি")
        if (isDue) intent = "add_due" else if (received && !gave) intent = "add_income" else if (gave || category(t, activeCats.filter { it.kind == "expense" }) != null || has(t, "নাস্তা|চা|khabar|nasta|cha")) intent = "add_expense"
        if (intent in listOf("add_expense", "add_income", "add_due")) {
            val partial = if (amounts.size == 2 && amounts[1].value < amounts[0].value && has(t.substring(amounts[1].end), "^\\s*(?:টাকা\\s*)?(?:দিলাম|দিয়েছি|পেলাম|পেয়েছি|dilam|pelam)")) amounts[1].value else null
            val amount = a.poisha ?: (if (partial != null) amounts[0].value else null) ?: return Reply(if (a.multiple) "একাধিক সংখ্যা পেয়েছি; টাকার পরিমাণ স্পষ্ট করুন।" else "পরিমাণটা কত? শুধু সংখ্যাটা লিখলেই হবে, যেমন: ৫০০", ask = if (a.multiple) null else "amount", intent = intent, confidence = guess?.confidence)
            val kind = if (intent == "add_income" || lend) "income" else "expense"
            val pool = activeCats.filter { it.kind == kind }
            val picked = category(t, pool) ?: if (isDue) pool.find { if (kind == "income") it.name.contains("অন্যান্য") else it.name == "দোকান বাকি" } ?: pool.lastOrNull() else if (has(t, "নাস্তা|চা|khabar|nasta|cha")) pool.find { it.name == "অন্যান্য" } else null
            if (picked == null) return Reply("ক্যাটাগরি বুঝতে পারিনি। ক্যাটাগরির নাম লিখুন।", ask = "category", intent = intent, confidence = guess?.confidence)
            if (!isDue && wallet == null) return Reply("কোন ওয়ালেট ব্যবহার করব?", ask = "wallet")
            if (a.multiple && partial == null) return Reply("একাধিক সংখ্যা পেয়েছি; টাকার পরিমাণ স্পষ্ট করুন।")
            val total = if (partial != null) amounts[0].value else amount
            val paid = partial ?: if (isDue) 0 else total; val q = quantity(t)
            val title = cleanTitle(t, picked.name)
            val note = Regex("(?:নোট|note)\\s*[:：-]?\\s*(.+)$").find(t)?.groupValues?.get(1)?.take(300)
            val due = if (paid < total) dueDate(t, today) else null
            val v = Voucher("add", title = title, kind = kind, amount = total, categoryId = picked.id, walletId = if (paid > 0) wallet?.id else null,
                paidAmount = paid, date = date, party = if (isDue) title else null, dueDate = due, note = note, qtyMilli = q?.first, unit = q?.second,
                summary = if (isDue) "নতুন বাকি" else if (kind == "income") "নতুন আয়" else "নতুন খরচ",
                lines = listOf("ধরন" to if (paid < total) { if (kind == "income") "বাকি (পাবেন)" else "বাকি (দিতে হবে)" } else if (kind == "income") "আয়" else "খরচ", "শিরোনাম" to title, "পরিমাণ" to Money.format(total), "ক্যাটাগরি" to picked.name, "তারিখ" to date) +
                    if (paid < total) listOf("এখন পরিশোধ" to Money.format(paid), "বাকি থাকবে" to Money.format(total - paid)) else listOf("ওয়ালেট" to (wallet?.name ?: "")))
            return Reply("খসড়া করে দিয়েছি, মিলিয়ে নিয়ে নিশ্চিত করুন।", v, intent = intent, confidence = guess?.confidence)
        }
        if (has(t, "ধন্যবাদ|thanks|thank you")) return Reply("আপনাকেও ধন্যবাদ। আপনার হিসাব গুছিয়ে রাখুন।")
        if (has(t, "সালাম|হ্যালো|hello|hi|শুভ সকাল")) return Reply("আমি মুনশি, খাতার লেখক। কী হিসাব লিখবেন?")
        return Reply("কথাটা ঠিক ধরতে পারিনি। আমি ছোট একটা অফলাইন মডেল। খরচ, আয়, বাকি, বাজেট বা ওয়ালেটের কথা একটু স্পষ্ট করে লিখবেন?", intent = guess?.intent, confidence = guess?.confidence)
    }
    private fun cleanTitle(text: String, fallback: String): String {
        var t = text
        t = t.replace(Regex("(?:নোট|note)\\s*[:：-]?.*$"), " ")
        t = t.replace(Regex("\\d+\\s*তারিখ(?:ে)?[^,।]*$"), " ").replace(quantityRx, " ").replace(amountRx, " ")
        val stop = setOf("ও", "এবং", "আজ", "আজকে", "গতকাল", "আগামীকাল", "টাকা", "টাকার", "tk", "taka", "খরচ", "খরচের", "করলাম", "করেছি", "দিলাম", "দিয়েছি", "কিনলাম", "কিনেছি", "জন্য", "থেকে", "এ", "যোগ", "করুন", "লিখুন", "আয়", "বাকি", "বাকিতে", "ধার", "ধারে", "today", "yesterday", "paid", "income", "expense", "করো", "কর", "দাও", "দিন", "হলো", "হয়েছে", "আমার", "আমি", "একটা", "একটি", "করে", "korlam", "korechi", "dilam", "kinlam", "kinechi", "theke", "koro", "dao", "amar", "ami", "ekta", "তালিকা", "তালিকায়", "লিস্ট", "লিস্টে", "ফর্দ", "list", "কেনার", "কিনতে", "হবে", "লিখে", "রাখো", "shopping", "জরুরি", "urgent", "পেলাম", "পেয়েছি", "pelam", "peyechi", "দেব", "দিব", "পাব")
        val result = tokens(t).filterNot { it in stop || it in numberWords || it in months || it.matches(Regex("\\d+")) || it in walletAliases.values.flatten() }.joinToString(" ").trim()
        return result.ifBlank { fallback }.take(80)
    }

    /** The same domain mutations serve manual forms and assistant vouchers. */
    fun apply(l: Ledger, v: Voucher): Ledger = when (v.type) {
        "add" -> if (l.transactions.any { it.id == v.id }) l else {
            val next = Mutations.add(l, NewTx(kind = v.kind, title = v.title, amount = v.amount!!, categoryId = v.categoryId!!, walletId = v.walletId, date = v.date!!, paidAmount = v.paidAmount ?: 0, party = v.party, dueDate = v.dueDate, qtyMilli = v.qtyMilli, unit = v.unit, note = v.note))
            val generated = next.transactions.last().id
            next.copy(transactions = next.transactions.map { if (it.id == generated) it.copy(id = v.id) else it }, payments = next.payments.map { if (it.txId == generated) it.copy(txId = v.id) else it })
        }
        "pay" -> if (l.payments.any { it.id == v.id }) l else Mutations.pay(l, Payment(id = v.id, txId = v.txId!!, walletId = v.walletId!!, amount = v.amount!!, date = v.date!!, updatedAt = now()))
        "transfer" -> if (l.transfers.any { it.id == v.id }) l else Mutations.transfer(l, Transfer(id = v.id, fromWalletId = v.fromWalletId!!, toWalletId = v.toWalletId!!, amount = v.amount!!, date = v.date!!, updatedAt = now()))
        "delete" -> l.copy(transactions = l.transactions.map { if (it.id == v.txId) it.copy(deletedAt = now(), updatedAt = now()) else it })
        "edit" -> {
            val tx = l.transactions.find { it.id == v.txId } ?: error("লেনদেন পাওয়া যায়নি")
            val raw = ledgerJson.encodeToJsonElement(tx).jsonObject.toMutableMap(); raw.putAll(v.patch)
            Mutations.update(l, ledgerJson.decodeFromJsonElement(JsonObject(raw)))
        }
        "budget" -> Mutations.budget(l, v.monthKey!!, v.categoryId, v.amount!!)
        "todo-add" -> if (l.todos.any { it.id == v.id }) l else l.copy(todos = l.todos + Todo(id = v.id, title = v.title, categoryId = v.categoryId!!, estimate = v.estimate, qtyMilli = v.qtyMilli, unit = v.unit, priority = v.priority, dueDate = v.dueDate))
        "todo-edit" -> l.copy(todos = l.todos.map { if (it.id != v.todoId) it else {
            val raw = ledgerJson.encodeToJsonElement(it).jsonObject.toMutableMap(); raw.putAll(v.patch); raw["updatedAt"] = JsonPrimitive(now()); ledgerJson.decodeFromJsonElement<Todo>(JsonObject(raw))
        } })
        "todo-toggle" -> l.copy(todos = l.todos.map { if (it.id != v.todoId) it else {
            require(it.convertedTxId == null || l.transactions.none { tx -> tx.id == it.convertedTxId && tx.deletedAt == null }) { "এই আইটেমটি আগেই খরচে তোলা হয়েছে" }
            it.copy(done = v.patch["done"]?.jsonPrimitive?.booleanOrNull ?: !it.done, updatedAt = now())
        } })
        "todo-delete" -> l.copy(todos = l.todos.map { if (it.id == v.todoId) it.copy(deletedAt = now(), updatedAt = now()) else it })
        "wallet-save" -> { val w = v.wallet!!; l.copy(wallets = if (l.wallets.any { it.id == w.id }) l.wallets.map { if (it.id == w.id) w else it } else l.wallets + w) }
        "category-save" -> { val c = v.category!!; l.copy(categories = if (l.categories.any { it.id == c.id }) l.categories.map { if (it.id == c.id) c else it } else l.categories + c) }
        "wallet-archive" -> Mutations.archiveWallet(l, v.walletId!!, v.archived)
        "category-archive" -> Mutations.archiveCategory(l, v.categoryId!!, v.archived)
        "action" -> when (v.action) {
            "restore-tx" -> l.copy(transactions = l.transactions.map { if (it.id == v.txId) it.copy(deletedAt = null, updatedAt = now()) else it })
            "delete-payment" -> l.copy(payments = l.payments.map { if (it.id == v.txId) it.copy(deletedAt = now(), updatedAt = now()) else it })
            "delete-transfer" -> l.copy(transfers = l.transfers.map { if (it.id == v.txId) it.copy(deletedAt = now(), updatedAt = now()) else it })
            "copy-budget" -> Mutations.copyBudget(l, v.path!!, v.monthKey!!)
            "todo-convert" -> { val todo = l.todos.find { it.id == v.todoId } ?: error("আইটেম নেই"); Mutations.add(l, NewTx(title = todo.title, amount = v.amount!!, categoryId = todo.categoryId, walletId = v.walletId, date = v.date!!, paidAmount = v.paidAmount ?: 0, sourceTodoId = todo.id, qtyMilli = todo.qtyMilli, unit = todo.unit)) }
            else -> error("এই কাজের জন্য নেটিভ ইন্টারফেস দরকার")
        }
        else -> error("এই কাজের জন্য নেটিভ ইন্টারফেস দরকার")
    }
}