package app.hishab.core

import java.text.Normalizer
import kotlin.math.ln
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.sqrt
import app.hishab.core.I18n.tr

/**
 * Line-by-line port of the web's assistant.ts, intent-model.ts, brain.ts and hybrid.ts.
 * With [Assistant.parse] `fix = false` it answers exactly as the web does (checked by
 * AssistantParityTest); `fix = true` adds the corrections listed in MunshiFix.
 */

/** A proposed change. Field names are the web's Draft fields; nothing applies until confirmed. */
class Draft(val type: String, var summary: String, val lines: MutableList<Pair<String, String>>, val p: MutableMap<String, Any?> = LinkedHashMap()) {
    val id = uid()
    val auto get() = p["auto"] == true
    fun str(k: String) = p[k] as String?
    fun long(k: String) = (p[k] as Number?)?.toLong()
    fun bool(k: String) = p[k] == true
}

class Reply(
    var text: String, var draft: Draft? = null, var drafts: List<Draft>? = null, var suggest: List<String>? = null,
    var intent: String? = null, var confidence: Double? = null, var ask: String? = null, var answer: Boolean = false,
) {
    val all: List<Draft> get() = drafts ?: listOfNotNull(draft)
}

class Context(val lastTxId: String? = null, val page: String? = null, val month: String? = null, val lastBackupAt: Long = 0)

class Guess(val intent: String, val confidence: Double, val second: String, val probs: DoubleArray? = null, val smallConfidence: Double? = null)

private const val ASCII = "[A-Za-z0-9_]"
/** JavaScript's `\b` only knows ASCII; Android's and Java's also count Bengali letters. */
private const val BOUNDARY = "(?:(?<=$ASCII)(?!$ASCII)|(?<!$ASCII)(?=$ASCII))"
internal fun nfc(s: String): String = Normalizer.normalize(s, Normalizer.Form.NFC)
private val cache = HashMap<String, Regex>()
internal fun rx(p: String, ignoreCase: Boolean = false): Regex = synchronized(cache) {
    cache.getOrPut("$ignoreCase$p") {
        val s = nfc(p).replace("\\b", BOUNDARY)
        if (ignoreCase) Regex(s, RegexOption.IGNORE_CASE) else Regex(s)
    }
}
internal fun String.has(p: String) = rx(p).containsMatchIn(this)
internal fun nset(s: String): Set<String> = nfc(s).split(' ').filter { it.isNotEmpty() }.toSet()

object AssistantData {
    @Suppress("UNCHECKED_CAST")
    internal val json: Map<String, Any?> by lazy {
        Json.parse(AssistantData::class.java.getResourceAsStream("/assistant-data.json")!!.readBytes().toString(Charsets.UTF_8)) as Map<String, Any?>
    }
}

/* ------------------------------------------------------------------ */
/* the small char n-gram intent classifier                             */
/* ------------------------------------------------------------------ */
object SmallModel {
    private val m by lazy {
        @Suppress("UNCHECKED_CAST")
        (Json.parse(SmallModel::class.java.getResourceAsStream("/intent-model.json")!!.readBytes().toString(Charsets.UTF_8)) as Map<String, Any?>)
    }
    val labels: List<String> by lazy { (m["labels"] as List<*>).map { it as String } }
    private val vocab by lazy { (m["vocab"] as List<*>).withIndex().associate { (i, v) -> (v as String) to i } }
    private fun doubles(k: String) = (m[k] as List<*>).map { (it as Number).toDouble() }.toDoubleArray()
    private val idf by lazy { doubles("idf") }
    private val scale by lazy { doubles("coefScale") }
    private val intercept by lazy { doubles("intercept") }
    private val coef: ByteArray by lazy { java.util.Base64.getDecoder().decode(m["coefQ"] as String) }

    fun charNgrams(text: String): List<String> {
        val grams = ArrayList<String>()
        for (word in text.lowercase().split(Regex("\\s+"))) {
            if (word.isEmpty()) continue
            val padded = " $word "
            for (n in 3..5) for (i in 0..padded.length - n) grams.add(padded.substring(i, i + n))
        }
        return grams
    }

    fun classify(text: String): Guess {
        val counts = LinkedHashMap<Int, Int>()
        for (g in charNgrams(text)) vocab[g]?.let { counts[it] = (counts[it] ?: 0) + 1 }
        var norm = 0.0
        val feats = counts.map { (idx, c) -> val v = (1 + ln(c.toDouble())) * idf[idx]; norm += v * v; idx to v }
        norm = sqrt(norm).let { if (it == 0.0) 1.0 else it }
        val n = vocab.size
        val scores = DoubleArray(labels.size) { ci ->
            var s = intercept[ci]
            val base = ci * n
            for ((idx, v) in feats) s += (v / norm) * coef[base + idx] * scale[ci]
            s
        }
        val max = scores.max()
        val exps = scores.map { exp(it - max) }
        val sum = exps.sum()
        val order = scores.indices.sortedByDescending { scores[it] }
        return Guess(labels[order[0]], exps[order[0]] / sum, labels[order[1]], DoubleArray(labels.size) { exps[it] / sum })
    }

    /** hybrid.ts: the big model as a second opinion, blended in log space. */
    fun ensemble(small: Guess, big: DoubleArray): Guess {
        val w = 0.8
        val logp = DoubleArray(labels.size) { w * ln((small.probs?.get(it) ?: 0.0) + 1e-12) + (1 - w) * ln(big[it] + 1e-12) }
        val max = logp.max()
        val exps = logp.map { exp(it - max) }
        val sum = exps.sum()
        val probs = DoubleArray(labels.size) { exps[it] / sum }
        val order = probs.indices.sortedByDescending { probs[it] }
        return Guess(labels[order[0]], probs[order[0]], labels[order[1]], probs, small.confidence)
    }
}

/** The user's own confirmed phrasings outrank both models. The app persists [entries]. */
object Learned {
    val entries = ArrayList<Pair<String, String>>()
    fun learn(text: String, intent: String) {
        val clean = text.trim().lowercase()
        if (clean.length < 3) return
        entries.removeAll { it.first == clean }
        entries.add(clean to intent)
        while (entries.size > 400) entries.removeAt(0)
    }
    fun intent(text: String): String? {
        val clean = text.trim().lowercase()
        val mine = SmallModel.charNgrams(clean).toSet()
        if (mine.isEmpty()) return null
        var best: String? = null
        var bestSim = 0.0
        for ((t, intent) in entries) {
            if (t == clean) return intent
            val theirs = SmallModel.charNgrams(t).toSet()
            val sim = mine.count { it in theirs } / sqrt(mine.size.toDouble() * theirs.size)
            if (sim > bestSim) { bestSim = sim; best = intent }
        }
        return if (bestSim >= 0.82) best else null
    }
}

object Brain {
    private class Entry(val keys: List<String>, val answer: String, val suggest: List<String>?)
    private val knowledge by lazy {
        (AssistantData.json["knowledge"] as List<*>).map { e ->
            e as Map<*, *>
            Entry((e["keys"] as List<*>).map { it as String }, e["answer"] as String, (e["suggest"] as List<*>?)?.map { it as String })
        }
    }

    fun knowledge(text: String): Pair<String, List<String>?>? {
        val lower = text.lowercase()
        val toks = Assistant.tokenize(text).toSet()
        var best: Entry? = null
        var bestScore = 0
        for (e in knowledge) {
            var score = 0
            for (k in e.keys) {
                val key = k.lowercase()
                if (lower.contains(key)) score += if (k.length > 3) 2 else 1
                else if (key in toks) score += 1
            }
            if (score > bestScore) { bestScore = score; best = e }
        }
        return if (bestScore >= 2) best!!.answer to best.suggest else null
    }

    fun chat(intent: String, text: String): String {
        val all = AssistantData.json["chat"] as Map<*, *>
        val list = (all[intent] as List<*>?)?.map { it as String }
        return tr(if (list != null) Assistant.vary(text, list) else (all["chat_smalltalk"] as List<*>)[0] as String)
    }
}

internal class Scope(val ledger: Ledger, val d: Derived, val today: String, val ctx: Context?, val fix: Boolean)

object Assistant {
    fun tokenize(s: String): List<String> = TOKEN.findAll(s.lowercase()).map { it.value }.toList()
    private val TOKEN = Regex("[\\p{L}\\p{M}\\p{N}]+")

    internal val PAY_WORDS = nset("পরিশোধ শোধ শোধে পেমেন্ট paid pay repay পরিশোধিত মিটিয়ে মেটালাম porishodh shodh")
    internal val DELETE_WORDS = nset("মুছে মুছুন মুছো মুছ মুছতে delete remove বাদ সরিয়ে সরাও ফেলে muche mucho bad")
    internal val INCOME_WORDS = nset("আয় আয়ের income বেতন salary মাইনে পেলাম পেয়েছি received পাইলাম pelam peyechi uparjon ঢুকেছে এসেছে")
    internal val DUE_WORDS = nset("বাকি বাকিতে due unpaid ধার ধারে হাওলাত baki dhar haolat")
    private val STOP = nset(
        "ও এবং আজ আজকে গতকাল আগামীকাল টাকা টাকার tk taka খরচ খরচের করলাম করেছি দিলাম দিয়েছি কিনলাম কিনেছি জন্য থেকে এ যোগ করুন লিখুন আয় আয়ের বাকি বাকিতে " +
            "yesterday today tomorrow paid pay delete remove income expense হাজার লাখ লক্ষ k করো কর দাও দিন হলো হয়েছে আমার আমি একটা একটি করে korlam korechi dilam kinlam kinechi khoroch aj ajke gotokal theke koro dao amar ami ekta",
    )
    private val ALIASES: Map<String, Set<String>> = listOf(
        "বাজার" to "সবজি চাল ডাল তেল বাজারে মুদি আলু পেঁয়াজ বাদাম চিনি লবণ আটা ময়দা bazar sobji chal dal tel badam",
        "মাছ" to "মাংস মুরগি গরু ইলিশ ডিম mach mangsho dim",
        "যাতায়াত" to "রিকশা বাস সিএনজি উবার ভাড়া পাঠাও ট্রেন পেট্রোল rickshaw bus vara jatayat",
        "বিল" to "বিদ্যুৎ গ্যাস পানি ওয়াসা bill biddut gas",
        "মোবাইল" to "রিচার্জ ইন্টারনেট ডাটা ব্রডব্যান্ড recharge internet mobile",
        "স্বাস্থ্য" to "ওষুধ ঔষধ ডাক্তার হাসপাতাল osud oshud doctor shastho",
        "শিক্ষা" to "স্কুল টিউশন কলেজ বই ফি school tuition boi shikkha",
        "পোশাক" to "জামা শার্ট প্যান্ট শাড়ি জুতা jama shirt poshak",
        "বিনোদন" to "সিনেমা ঘোরাঘুরি নাটক cinema binodon",
        "বেতন" to "স্যালারি মাইনে salary beton maine",
        "খাবার" to "নাস্তা চা ভাত রেস্টুরেন্ট khabar nasta cha",
    ).associate { nfc(it.first) to nset(it.second) }

    internal fun hit(tok: String, key: String) = tok == key || (key.length >= 3 && tok.startsWith(key))
    fun nameTokens(name: String) = tokenize(nfc(name)).filter { it.length >= 2 && it !in STOP }
    fun scoreName(textTokens: List<String>, name: String): Int = nameTokens(name).count { nt ->
        val keys = listOf(nt) + (ALIASES[nt] ?: emptySet())
        textTokens.any { t -> keys.any { hit(t, it) } }
    }

    /* ---------------- slots: amount, date, quantity, wallet, category ---------------- */

    private val BN_NUMBERS: Map<String, Double> = buildMap {
        ("এক:1 দুই:2 তিন:3 চার:4 পাঁচ:5 ছয়:6 সাত:7 আট:8 নয়:9 দশ:10 এগারো:11 বারো:12 তেরো:13 চৌদ্দ:14 পনেরো:15 ষোলো:16 সতেরো:17 আঠারো:18 উনিশ:19 বিশ:20 " +
            "ত্রিশ:30 চল্লিশ:40 পঞ্চাশ:50 ষাট:60 সত্তর:70 আশি:80 নব্বই:90 একশো:100 দুইশো:200 তিনশো:300 চারশো:400 পাঁচশো:500 ছয়শো:600 সাতশো:700 আটশো:800 নয়শো:900 " +
            "হাজার:1000 দেড়:1.5 আড়াই:2.5 সাড়ে:0 ek:1 dui:2 tin:3 char:4 pach:5 panch:5 choy:6 sat:7 aat:8 noy:9 dosh:10 bish:20 trish:30 challish:40 panchash:50 shat:60 shottor:70 ashi:80 nobboi:90 " +
            "eksho:100 duisho:200 pachsho:500 hajar:1000").split(' ').forEach { val (k, v) = it.split(':'); put(nfc(k), v.toDouble()) }
    }
    internal val MONTH_WORDS = nfc("জানুয়ারি|জানুয়ারী|ফেব্রুয়ারি|ফেব্রুয়ারী|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|আগষ্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর")
    private val MONTH_INDEX: Map<String, Int> = MONTH_WORDS.split('|').zip(listOf(1, 1, 2, 2, 3, 4, 5, 6, 7, 8, 8, 9, 10, 11, 12)).toMap()
    private val UNIT_WORDS: Map<String, String> = ("কেজি:কেজি কিলো:কেজি kg:কেজি kilo:কেজি গ্রাম:গ্রাম gm:গ্রাম gram:গ্রাম লিটার:লিটার litre:লিটার liter:লিটার পিস:পিস pcs:পিস pc:পিস হালি:হালি ডজন:ডজন dozen:ডজন প্যাকেট:প্যাকেট packet:প্যাকেট বোতল:বোতল")
        .split(' ').associate { nfc(it.substringBefore(':')) to nfc(it.substringAfter(':')) }
    private val UNIT_RX = UNIT_WORDS.keys.joinToString("|")
    private val NOT_MONEY_AFTER = "^(?:(?:ই|শে|রা|ঠা|লা)?\\s*(?:তারিখ|(?:$MONTH_WORDS)(?:ের|ে|র|তে)?(?![\\p{L}\\p{M}]))|(?:$UNIT_RX)(?![a-z])|(?:টি|টা|খানা)(?![\\p{L}\\p{M}])|দিন(?![\\p{L}\\p{M}]))"
    private val MONTH_BEFORE = "(?:^|[^\\p{L}\\p{M}])(?:$MONTH_WORDS)(?:ের|র)?\\s*$"
    private const val AMOUNT = "(৳\\s*)?(\\d[\\d,]*(?:\\.\\d+)?)\\s*(হাজার|লাখ|লক্ষ|hajar|k\\b)?\\s*(টাকা|tk\\b|taka\\b|৳|\\/-)?"

    class Found(val value: Long, val marked: Boolean, val raw: String, val start: Int, val end: Int)
    class Amount(val poisha: Long?, val multiple: Boolean, val used: Set<String>)

    fun scanAmounts(text: String): List<Found> {
        val norm = Money.normalizeDigits(text)
        val found = ArrayList<Found>()
        for (m in rx(AMOUNT, true).findAll(norm)) {
            val parts = m.groupValues[2].replace(",", "").split(".")
            val unit = m.groupValues[3].lowercase()
            val mult = if (unit.isEmpty()) 1L else if (unit == nfc("হাজার") || unit == "hajar" || unit == "k") 1000L else 100000L
            val poisha = Money.scaleToPoisha(parts[0], parts.getOrElse(1) { "" }, mult)
            if (poisha == null || poisha <= 0) continue
            val marked = m.groupValues[1].isNotEmpty() || m.groupValues[4].isNotEmpty()
            val end = m.range.last + 1
            if (!marked && unit.isEmpty() && (rx(NOT_MONEY_AFTER, true).containsMatchIn(norm.substring(end)) || rx(MONTH_BEFORE).containsMatchIn(norm.substring(0, m.range.first)))) continue
            found.add(Found(poisha, marked, m.value, m.range.first, end))
        }
        return found
    }

    fun extractAmount(text: String, fix: Boolean = false): Amount {
        val norm = Money.normalizeDigits(text)
        val found = scanAmounts(norm)
        val used = HashSet<String>()
        found.forEach { used.addAll(tokenize(it.raw)) }
        if (fix) MunshiFix.amount(text, found)?.let { return it }
        val marked = found.filter { it.marked }
        if (marked.size == 1) return Amount(marked[0].value, false, used)
        if (found.size == 1) return Amount(found[0].value, false, used)
        if (found.size > 1) return Amount(null, true, used)
        val tokens = tokenize(text)
        val thousand = setOf(nfc("হাজার"), "hajar")
        val lakh = setOf(nfc("লাখ"), nfc("লক্ষ"))
        val half = nfc("সাড়ে")
        for (i in tokens.indices) {
            val t = tokens[i]
            fun at(k: Int) = tokens.getOrNull(k)
            if (t == half && BN_NUMBERS[at(i + 1)] != null) {
                var v = BN_NUMBERS[at(i + 1)]!! + 0.5
                var j = i + 2
                if (at(j) in thousand) { v *= 1000; j++ } else if (at(j) == nfc("লাখ")) { v *= 100000; j++ }
                used.addAll(tokens.subList(i, j))
                return Amount(Math.round(v * 100), false, used)
            }
            if (BN_NUMBERS[t] != null && t != half) {
                var v = BN_NUMBERS[t]!!
                var j = i + 1
                if (at(j) in thousand && v != 1000.0) { v *= 1000; j++ }
                else if (at(j) in lakh) { v *= 100000; j++ }
                else if (BN_NUMBERS[at(j)] != null && v >= 100 && BN_NUMBERS[at(j)]!! < 100) { v += BN_NUMBERS[at(j)]!!; j++ }
                val money = at(j) == nfc("টাকা") || at(j) == "taka" || j > i + 1 || v >= 100
                if (money && v > 0) {
                    used.addAll(tokens.subList(i, j))
                    return Amount(Math.round(v * 100), false, used)
                }
            }
        }
        return Amount(null, false, used)
    }

    private fun ymd(y: Int, m: Int, d: Int) = "$y-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}"

    fun extractDate(text: String, today: String): String {
        val lower = Money.normalizeDigits(text).lowercase()
        if (lower.has("গতকাল|yesterday|gotokal")) return Dates.addDays(today, -1)
        if (lower.has("আগামীকাল|tomorrow|agamikal")) return Dates.addDays(today, 1)
        if (lower.has("পরশু|porshu")) return Dates.addDays(today, -2)
        rx("(\\d+)\\s*(দিন আগে|din age)").find(lower)?.let { m -> m.groupValues[1].toIntOrNull()?.let { if (it < 100000) return Dates.addDays(today, -it) } }
        if (lower.has("গত সপ্তাহ|goto soptah")) return Dates.addDays(today, -7)
        val year = today.substring(0, 4).toInt()
        val dm = rx("(?:^|[^\\d.,])(\\d{1,2})\\s*(?:ই|শে|রা|ঠা|লা)?\\s*($MONTH_WORDS)(?:ের|ে|র|তে)?(?![\\p{L}\\p{M}])").find(lower)
        val md = if (dm != null) null else rx("(?:^|[^\\p{L}\\p{M}])($MONTH_WORDS)(?:ের|র)?\\s*(\\d{1,2})\\s*(?:ই|শে|রা|ঠা|লা)?\\s*তারিখ").find(lower)
        val named = if (dm != null) dm.groupValues[1].toInt() to MONTH_INDEX[dm.groupValues[2]]!! else md?.let { it.groupValues[2].toInt() to MONTH_INDEX[it.groupValues[1]]!! }
        if (named != null) {
            var cand = ymd(year, named.second, named.first)
            if (Dates.isValid(cand) && cand > Dates.addDays(today, 1)) cand = ymd(year - 1, named.second, named.first)
            if (Dates.isValid(cand)) return cand
        }
        rx("(?:^|[^\\d.,])(\\d{1,2})\\s*(?:ই|শে|রা|ঠা|লা)?\\s*তারিখ").find(lower)?.let { m ->
            val day = m.groupValues[1].toInt()
            var cand = ymd(year, today.substring(5, 7).toInt(), day)
            if (!Dates.isValid(cand) || cand > today) {
                val prev = Dates.shiftMonth(today.substring(0, 7), -1)
                cand = ymd(prev.substring(0, 4).toInt(), prev.substring(5, 7).toInt(), day)
            }
            if (Dates.isValid(cand)) return cand
        }
        return today
    }

    class Qty(val milli: Long, val unit: String, val raw: String)
    fun extractQty(text: String): Qty? {
        val m = rx("(\\d+(?:\\.\\d{1,3})?)\\s*($UNIT_RX)(?![a-z])", true).find(Money.normalizeDigits(text)) ?: return null
        val milli = Money.parseQuantity(m.groupValues[1]) ?: return null
        if (milli == 0L) return null
        return Qty(milli, UNIT_WORDS[m.groupValues[2].lowercase()] ?: m.groupValues[2], m.value)
    }

    class Partial(val rest: String, val total: Long, val paid: Long)
    fun splitPartial(text: String): Partial? {
        val norm = Money.normalizeDigits(text)
        val list = scanAmounts(norm)
        if (list.size != 2) return null
        val (a, b) = list
        val after = norm.substring(b.end)
        val verb = rx("^\\s*(?:নগদ\\s*|এখন\\s*|আপাতত\\s*)?(দিয়ে\\s*দিলাম|দিয়ে\\s*দিয়েছি|দিলাম|দিয়েছি|দিছি|পেলাম|পেয়েছি|পাইছি|dilam|diyechi|pelam|peyechi)", true).find(after)
        if (verb == null || b.value >= a.value) return null
        val before = norm.substring(0, b.start).replace(rx("[\\s,;।]*(?:আর|এবং|তার\\s*মধ্যে|এর\\s*মধ্যে|যার\\s*মধ্যে)?\\s*$"), "")
        val rest = "$before ${after.substring(verb.value.length)}".replace(Regex("\\s{2,}"), " ").trim()
        return if (rest.isNotEmpty()) Partial(rest, a.value, b.value) else null
    }

    class WalletPick(val wallet: Wallet?, val ambiguous: List<Wallet>)
    fun pickWallet(tokens: List<String>, wallets: List<Wallet>): WalletPick {
        val alias = mapOf("bkash" to "বিকাশ bkash", "nagad" to "নগদ nagad nogod", "rocket" to "রকেট rocket", "bank" to "ব্যাংক bank", "cash" to "ক্যাশ cash নগদ nogod")
        val scored = wallets.map { w ->
            var s = scoreName(tokens, w.name)
            if (alias[w.type]?.let { a -> nset(a).any { it in tokens } } == true) s += 1
            w to s
        }.filter { it.second > 0 }
        if (scored.isEmpty()) return WalletPick(if (wallets.size == 1) wallets[0] else null, emptyList())
        val best = scored.maxOf { it.second }
        val top = scored.filter { it.second == best }.map { it.first }
        return if (top.size == 1) WalletPick(top[0], emptyList()) else WalletPick(null, top)
    }

    fun mentionedWallets(text: String, wallets: List<Wallet>): List<Wallet> {
        val lower = nfc(text.lowercase())
        val alias = mapOf("bkash" to listOf("বিকাশ", "bkash"), "nagad" to listOf("নগদ", "nagad", "nogod"), "rocket" to listOf("রকেট", "rocket"),
            "bank" to listOf("ব্যাংক", "bank"), "cash" to listOf("ক্যাশ", "cash", "নগদ টাকা", "নগদ", "পকেট", "nogod"))
        return wallets.mapNotNull { w ->
            var at = -1
            for (n in listOf(w.name.lowercase()) + (alias[w.type] ?: emptyList())) {
                val i = lower.indexOf(nfc(n))
                if (i >= 0 && (at < 0 || i < at)) at = i
            }
            if (at >= 0) w to at else null
        }.sortedBy { it.second }.map { it.first }
    }

    class CatPick(val category: Category?, val ambiguous: List<Category>)
    fun pickCategory(tokens: List<String>, cats: List<Category>, raw: String = ""): CatPick {
        cats.firstOrNull { raw.contains("(${it.name})") }?.let { return CatPick(it, emptyList()) }
        val scored = cats.map { it to scoreName(tokens, it.name) }.filter { it.second > 0 }
        if (scored.isEmpty()) return CatPick(if (cats.size == 1) cats[0] else null, emptyList())
        val best = scored.maxOf { it.second }
        val top = scored.filter { it.second == best }.map { it.first }
        return if (top.size == 1) CatPick(top[0], emptyList()) else CatPick(null, top)
    }

    fun matchTx(tokens: List<String>, tx: Tx): Boolean =
        (nameTokens(tx.title) + nameTokens(tx.party ?: "")).any { n -> tokens.any { hit(it, n) } }

    fun findTx(tokens: List<String>, d: Derived, amount: Long?, ctx: Context?): List<Tx> {
        var cands = d.active.filter { matchTx(tokens, it) && (amount == null || it.amount == amount) }
        if (cands.isEmpty() && ctx?.lastTxId != null) {
            val t = d.txById[ctx.lastTxId]
            if (t != null && !t.deleted && tokens.joinToString(" ").has("ওটা|ওইটা|আগেরটা|সেটা|ota|oita|ager")) cands = listOf(t)
        }
        if (cands.isEmpty() && tokens.joinToString(" ").has("শেষ|শেষের|last|shesh")) cands = d.active.sortedByDescending { it.createdAt }.take(1)
        return cands.sortedByDescending { it.createdAt }
    }

    private fun titleFrom(text: String, skip: Set<String>, own: List<String>): String =
        TOKEN.findAll(text).map { it.value }.filter { w ->
            val l = w.lowercase()
            l !in STOP && l !in skip && !l.matches(Regex("\\d+")) && l !in PAY_WORDS && l !in INCOME_WORDS && l !in DUE_WORDS && l !in DELETE_WORDS && own.none { hit(l, it) }
        }.joinToString(" ").trim()

    /** Varied phrasing, the same for the same sentence on web and here. */
    fun vary(text: String, options: List<String>): String {
        var h = 0L
        text.codePoints().forEach { h = (h * 31 + it) and 0xffffffffL }
        return options[(h % options.size).toInt()]
    }
    internal val DRAFT_OK = listOf(
        "খসড়া করে দিয়েছি — মিলিয়ে নিয়ে নিশ্চিত করুন।", "এই নিন খসড়া। ঠিক থাকলে নিশ্চিত করুন।",
        "বুঝেছি। খসড়াটা দেখে নিন, তারপর নিশ্চিত করুন।", "হয়ে গেছে প্রায় — খসড়া মিলিয়ে নিশ্চিত করুন।",
    )
    val INTENT_LABEL = ("add_expense=খরচ যোগ|add_income=আয় যোগ|add_due=বাকি যোগ|pay_due=বাকি পরিশোধ|edit_tx=হিসাব এডিট|delete_tx=হিসাব মোছা|transfer=ওয়ালেট ট্রান্সফার|set_budget=বাজেট|" +
        "query_balance=ব্যালান্স জানা|query_expense=খরচ জানা|query_due=বাকি জানা|add_shopping=কেনার তালিকা|shopping_done=কেনা সম্পন্ন|wallet_manage=ওয়ালেট|category_manage=ক্যাটাগরি|settings_nav=সেটিংস/পেজ|help_other=সাহায্য|" +
        "chat_greet=শুভেচ্ছা|chat_joke=রসিকতা|chat_smalltalk=কথাবার্তা|chat_factoid=তথ্য|chat_maths=গণিত|chat_datetime=সময়|chat_oos=অন্য বিষয়|chat_thanks=ধন্যবাদ|chat_bye=বিদায়|chat_mood=মন|chat_praise=প্রশংসা|chat_complaint=অভিযোগ|finance_query=বাজারের তথ্য|finance_advice=আর্থিক পরামর্শ|app_chat=অ্যাপ সম্পর্কে")
        .split('|').associate { it.substringBefore('=') to it.substringAfter('=') }

    /* ---------------- main entry ---------------- */

    fun parse(input: String, ledger: Ledger, d: Derived = Derived(ledger), today: String = Dates.today(), ctx: Context? = null, override: Guess? = null, fix: Boolean = true): Reply {
        // the same letter can be typed composed or decomposed (য়, ড়): the fixed build reads both alike
        val text = Money.normalizeDigits(if (fix) nfc(input) else input).trim()
        if (text.isEmpty()) return Reply(tr("কী হিসাব করতে চান লিখুন। যেমন: “আজ বাজারে ৫০০ টাকা খরচ”।"))
        val s = Scope(ledger, d, today, ctx, fix)
        if (fix) MunshiFix.refuse(text, ledger, today)?.let { return it }

        val partial = splitPartial(text)
        if (partial != null) {
            val r = parseSingle(partial.rest, s, override)
            val dr = r.draft
            if (dr?.type == "add" && dr.long("amount") == partial.total) {
                val wallets = ledger.wallets.filter { !it.archived }
                val picked = pickWallet(tokenize(text), wallets)
                val wallet = wallets.find { it.id == dr.str("walletId") } ?: picked.wallet ?: wallets.find { it.type == "cash" } ?: wallets.firstOrNull()
                if (wallet != null) {
                    val income = dr.str("kind") == "income"
                    val due = Agent.pullExtras("${partial.rest} বাকি", today).dueDate
                    dr.p["paid"] = false
                    dr.p["paidAmount"] = partial.paid
                    dr.p["walletId"] = wallet.id
                    dr.p["dueDate"] = dr.str("dueDate") ?: due
                    dr.summary = if (income) tb("নতুন আয় (আংশিক পাওয়া)", "New income (part received)") else tb("নতুন খরচ (আংশিক পরিশোধ)", "New expense (part paid)")
                    val drop = setOf(tr("ওয়ালেট"), tr("অবস্থা"), tr("শেষ তারিখ"))
                    dr.lines.removeAll { it.first in drop }
                    dr.lines.add((if (income) tr("এখন পেলাম") else tr("এখন দিলাম")) to "${Money.format(partial.paid)} · ${wallet.name}")
                    dr.lines.add(tr("বাকি থাকবে") to Money.format(partial.total - partial.paid))
                    dr.str("dueDate")?.let { dr.lines.add(tr("শেষ তারিখ") to Dates.format(it)) }
                    return r
                }
            }
        }

        // web bug: the comma inside "১,২৫০" split one amount into two commands
        val whole = if (fix) text.replace(Regex("(?<=\\d),(?=\\d)"), "") else text
        val parts = whole.split(rx("\\s+(?:আর|এবং|ar|ebong)\\s+|[,;]\\s*", true)).filter { it.trim().length > 2 }
        if (override == null && parts.size > 1 && parts.all { extractAmount(it, fix).poisha != null || SmallModel.classify(it).confidence > 0.45 }) {
            val drafts = parts.map { parseSingle(it, s, null) }.mapNotNull { it.draft }
            if (drafts.size > 1) return Reply(tr("{0}টি কাজের খসড়া করেছি। প্রতিটি মিলিয়ে নিশ্চিত করুন।", drafts.size), drafts[0], drafts)
        }
        return parseSingle(text, s, override)
    }

    private fun parseSingle(text: String, s: Scope, override: Guess?): Reply {
        Agent.parse(text, s)?.let { return it }
        val ex = Agent.pullExtras(text, s.today)
        var reply = parseCore(ex.text, s, override)
        if (s.fix) reply = MunshiFix.entry(ex.text, s, reply)
        return Agent.attachExtras(reply, ex)
    }

    private fun parseCore(text: String, s: Scope, override: Guess?): Reply {
        val ledger = s.ledger
        val d = s.d
        val today = s.today
        val tokens = tokenize(text)
        val lower = text.lowercase()
        fun has(set: Set<String>) = tokens.any { it in set }
        val guess = override ?: SmallModel.classify(text)
        var intent = guess.intent
        val learned = Learned.intent(text)
        if (learned != null) intent = learned

        if (has(DELETE_WORDS) && intent != "shopping_done" && intent != "wallet_manage" && intent != "category_manage") intent = "delete_tx"
        else if (has(PAY_WORDS) && (intent == "add_expense" || intent == "add_due" || intent == "query_due") &&
            !lower.has("(শোধ|পরিশোধ|ফেরত)\\s*(করতে|দিতে|দিব|দেবে|হবে|হইব|hobe|dite|dibo)") && !lower.has("(ferot|shodh)\\s*(dite|hobe|dibo)")) intent = "pay_due"

        if (s.fix) intent = MunshiFix.question(lower, intent)

        val wallets = ledger.wallets.filter { !it.archived }
        val cats = ledger.categories.filter { !it.archived }
        val amount = extractAmount(text, s.fix)
        val date = extractDate(text, today)
        val defaultWallet = wallets.find { it.type == "cash" } ?: wallets.firstOrNull()
        fun reply(t: String, draft: Draft? = null, suggest: List<String>? = null, ask: String? = null, answer: Boolean = false) =
            Reply(t, draft, suggest = suggest, intent = intent, confidence = guess.confidence, ask = ask, answer = answer)
        fun askAmount() = reply(
            if (amount.multiple) tr("একাধিক সংখ্যা পেয়েছি, কোনটি টাকার পরিমাণ বুঝতে পারিনি। টাকার পাশে “টাকা” বা “৳” লিখুন।") else tr("পরিমাণটা কত? শুধু সংখ্যাটা লিখলেই হবে, যেমন: ৫০০"),
            ask = if (amount.multiple) null else "amount",
        )

        val mutating = setOf("add_expense", "add_income", "add_due", "pay_due", "edit_tx", "delete_tx", "transfer", "set_budget", "wallet_manage", "category_manage")
        val amountIntents = setOf("add_expense", "add_income", "add_due")
        val asking = s.fix && lower.has("(কত(?![\\p{L}\\p{M}])|\\bkoto\\b)")
        if (amount.poisha == null && !amount.multiple && !asking && (intent in amountIntents || guess.second in amountIntents)) return askAmount().also { it.ask = "amount" }

        val sure = guess.smallConfidence ?: guess.confidence
        if (sure < 0.32 && rx("^(chat_|finance_|app_chat|help_other)").containsMatchIn(intent) && learned == null) {
            Brain.knowledge(text)?.let { return reply(tr(it.first), suggest = it.second) }
            return reply(tr("কথাটা ঠিক ধরতে পারিনি। আমি ছোট একটা অফলাইন মডেল — হিসাবের কথা (খরচ, আয়, বাকি, বাজেট, ওয়ালেট) সবচেয়ে ভালো বুঝি। একটু অন্যভাবে লিখবেন?"),
                suggest = listOf("আজ বাজারে ৫০০ টাকা খরচ", "এই মাসে কত খরচ হলো", "তুমি কী কী করতে পারো"))
        }
        if (sure < 0.3 && intent in mutating && !has(DELETE_WORDS) && !has(PAY_WORDS)) {
            return reply(tr("ঠিক বুঝতে পারিনি — আপনি কি “{0}” নাকি “{1}” করতে চাইছেন? আরেকটু স্পষ্ট করে লিখুন।", tr(INTENT_LABEL[intent] ?: intent), tr(INTENT_LABEL[guess.second] ?: guess.second)),
                suggest = listOf("আজ বাজারে ৫০০ টাকা খরচ", "বিকাশে কত টাকা আছে", "করিমের বাকি শোধ করলাম ২০০ টাকা"))
        }

        fun fmt(p: Long) = Money.format(p)
        fun taka(p: Long) = if (p % 100 == 0L) "${p / 100}" else "${p / 100.0}"
        when (intent) {
            "chat_greet", "chat_thanks", "chat_bye", "chat_joke", "chat_mood", "chat_praise", "chat_complaint", "chat_smalltalk", "chat_factoid", "chat_oos", "finance_query" ->
                return reply(Brain.chat(intent, text), suggest = listOf("আজ বাজারে ৫০০ টাকা খরচ", "মোট ব্যালান্স কত", "এই মাসে কত খরচ হলো"))
            "chat_datetime" -> {
                val now = java.time.LocalTime.now()
                val h = (now.hour % 12).let { if (it == 0) 12 else it }
                return reply(tr("আজ {0}, এখন সময় {1}।", Dates.format(Dates.today()), Money.localizeDigits("$h:${now.minute.toString().padStart(2, '0')}")))
            }
            "chat_maths" -> {
                val m = rx("([\\d.]+)\\s*(?:গুণ|\\*|x|×)\\s*([\\d.]+)").find(text) ?: rx("([\\d.]+)\\s*(?:যোগ|\\+)\\s*([\\d.]+)").find(text)
                    ?: rx("([\\d.]+)\\s*(?:বিয়োগ|-)\\s*([\\d.]+)").find(text) ?: rx("([\\d.]+)\\s*(?:ভাগ|\\/)\\s*([\\d.]+)").find(text)
                val a = m?.groupValues?.get(1)?.toBigDecimalOrNull()
                val b = m?.groupValues?.get(2)?.toBigDecimalOrNull()
                if (m != null && a != null && b != null) {
                    val r = when {
                        text.has("গুণ|\\*|x|×") -> a.multiply(b)
                        text.has("যোগ|\\+") -> a.add(b)
                        text.has("বিয়োগ|-") -> a.subtract(b)
                        b.signum() != 0 -> a.divide(b, 8, java.math.RoundingMode.HALF_UP)
                        else -> null
                    }
                    if (r != null) {
                        val shown = if (r.stripTrailingZeros().scale() <= 0) r.toBigInteger().toString() else r.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString()
                        return reply(tr("{0} আর {1}-এর হিসাব: {2}।", m.groupValues[1], m.groupValues[2], shown))
                    }
                }
                return reply(tr("গণিতটা আরেকটু স্পষ্ট করে লিখুন, যেমন: “সাত গুণ আট” বা “৫০০ + ৩০০”।"))
            }
            "finance_advice", "app_chat" -> {
                Brain.knowledge(text)?.let { return reply(tr(it.first), suggest = it.second) }
                return reply(Brain.chat("chat_smalltalk", text))
            }
            "help_other" -> {
                Brain.knowledge(text)?.let { return reply(tr(it.first), suggest = it.second) }
                return reply(tr("আমি খাতার সব কাজ লিখে করতে পারি: খরচ/আয় যোগ, বাকি ও পরিশোধ, এডিট, মোছা, ট্রান্সফার, বাজেট, কেনার তালিকা, ওয়ালেট/ক্যাটাগরি, আর হিসাব জানা। যেমন: “রিকশা ভাড়া ৮০ টাকা”, “ওই খরচটা ৬০০ করো”, “বিকাশে কত আছে”, “এই মাসে কত খরচ হলো”।"),
                    suggest = listOf("আজ বাজারে ৫০০ টাকা খরচ", "এই মাসে কত খরচ হলো", "কার কাছে কত বাকি আছে"))
            }
            "query_balance" -> {
                val m = mentionedWallets(text, wallets)
                if (m.size == 1) return reply(tr("{0}-এ আছে {1}।", m[0].name, fmt(d.balances[m[0].id] ?: 0)), answer = true)
                val lines = wallets.joinToString(" · ") { "${it.name}: ${fmt(d.balances[it.id] ?: 0)}" }
                return reply(tr("মোট ব্যালান্স {0}। {1}", fmt(Accounting.totalBalance(ledger, d)), lines), answer = true)
            }
            "query_expense" -> {
                val current = Dates.monthKeyOf(today)
                val month = Agent.monthFromText(lower, today) ?: if (lower.has("goto mash")) Dates.shiftMonth(current, -1) else current
                val sum = Accounting.monthSummary(d, month)
                val pick = pickCategory(tokens, cats.filter { it.kind == "expense" })
                val pc = pick.category
                if (pc != null && scoreName(tokens, pc.name) > 0) {
                    val spend = Accounting.categorySpend(d, month).find { it.categoryId == pc.id }
                    return reply(tr("{0}-এ {1}-এ খরচ হয়েছে {2}।", Dates.monthLabel(month), pc.name, fmt(spend?.amount ?: 0)), answer = true)
                }
                if (lower.has("বড়|boro|biggest")) {
                    val top = d.active.filter { it.kind == "expense" && Dates.monthKeyOf(it.date) == month }.sortedByDescending { it.amount }.firstOrNull()
                    return reply(if (top != null) tr("সবচেয়ে বড় খরচ: {0} — {1} ({2})।", top.title, fmt(top.amount), Dates.format(top.date)) else tr("এই মাসে এখনো কোনো খরচ নেই।"), answer = true)
                }
                val prev = Accounting.monthSummary(d, Dates.shiftMonth(month, -1))
                val top = Accounting.categorySpend(d, month).firstOrNull()
                val topName = top?.let { d.catById[it.categoryId]?.name }
                val diff = sum.expenseTotal - prev.expenseTotal
                val cmp = if (prev.expenseTotal <= 0) "" else {
                    val a = fmt(Math.abs(diff))
                    tb(" আগের মাসের তুলনায় $a ${if (diff > 0) "বেশি" else if (diff < 0) "কম" else "সমান"}।",
                        if (diff == 0L) " The same as the month before." else " $a ${if (diff > 0) "more" else "less"} than the month before.")
                }
                return reply(tr("{0}-এ মোট খরচ {1}, আয় {2}।{3}{4}", Dates.monthLabel(month), fmt(sum.expenseTotal), fmt(sum.incomeTotal), cmp,
                    if (topName != null) tr(" সবচেয়ে বেশি গেছে {0}-এ ({1})।", topName, fmt(top.amount)) else ""),
                    suggest = listOf("সবচেয়ে বড় খরচ কোনটা", "বিকাশে কত টাকা আছে", "কার কাছে কত বাকি আছে"), answer = true)
            }
            "query_due" -> {
                val items = Accounting.dueItems(d).filter { it.remaining > 0 }
                if (items.isEmpty()) return reply(tr("এখন কোনো বাকি খোলা নেই।"))
                val t = Accounting.openDueTotals(items)
                val top = items.take(5).joinToString(" · ") { "${it.tx.party?.ifEmpty { null } ?: it.tx.title}: ${fmt(it.remaining)}" }
                return reply(tr("মোট পাবেন {0}, দিতে হবে {1}। {2}", fmt(t.receivable), fmt(t.payable), top), answer = true)
            }
            "delete_tx" -> {
                if (!has(DELETE_WORDS) && guess.confidence < 0.5) return reply(tr("মুছতে চাইলে স্পষ্ট করে লিখুন, যেমন: “চাল ৫০০ টাকা বাদ দিন”।"))
                val cands = findTx(tokens, d, amount.poisha, s.ctx)
                if (cands.size != 1) return reply(
                    if (cands.isEmpty()) tr("কোন লেনদেন মুছব বুঝতে পারিনি। লেনদেনের নাম বা পরিমাণ লিখুন।")
                    else tr("{0}টি লেনদেন মিলেছে। পরিমাণসহ লিখুন, যেমন “{1} {2} টাকা মুছুন”।", cands.size, cands[0].title, taka(cands[0].amount)),
                    suggest = cands.take(4).map { "${it.title} ${taka(it.amount)} টাকা মুছুন" })
                val tx = cands[0]
                return reply(tr("মুছে ফেলার খসড়া করেছি। নিশ্চিত না করলে কিছুই মুছবে না।"), Draft("delete", tr("লেনদেন মুছে ফেলা"),
                    mutableListOf(tr("শিরোনাম") to tx.title, tr("পরিমাণ") to fmt(tx.amount), tr("তারিখ") to Dates.format(tx.date)), linkedMapOf("txId" to tx.id)))
            }
            "edit_tx" -> {
                val cands = findTx(tokens, d, null, s.ctx)
                if (cands.size != 1) return reply(
                    if (cands.isEmpty()) tr("কোন হিসাবটা এডিট করব বুঝতে পারিনি। নামসহ লিখুন, যেমন: “বাজারের হিসাবটা ৫৫০ টাকা করো”।")
                    else tr("{0}টি হিসাব মিলেছে — কোনটা এডিট করব? নাম বা পরিমাণসহ লিখুন।", cands.size),
                    suggest = cands.take(4).map { "${it.title} হিসাবটা এডিট করো" })
                val tx = cands[0]
                val patch = LinkedHashMap<String, Any?>()
                val lines = mutableListOf(tr("হিসাব") to tx.title)
                val a = amount.poisha
                if (a != null && a != tx.amount) {
                    patch["amount"] = a
                    lines.add(tr("পরিমাণ") to "${fmt(tx.amount)} → ${fmt(a)}")
                    val paid = d.paidByTx[tx.id] ?: 0L
                    if (a > paid && paid > 0) lines.add(tr("সতর্কতা") to tr("পরিশোধ হয়েছে {0} — বাকি {1} বাকি হিসেবে থাকবে", fmt(paid), fmt(a - paid)))
                }
                val cp = pickCategory(tokens, cats.filter { it.kind == tx.kind }).category
                if (cp != null && cp.id != tx.categoryId && scoreName(tokens, cp.name) > 0) {
                    patch["categoryId"] = cp.id
                    lines.add(tr("ক্যাটাগরি") to "${d.catById[tx.categoryId]?.name ?: "—"} → ${cp.name}")
                }
                val wp = pickWallet(tokens, wallets).wallet
                if (wp != null && wp.id != tx.walletId && mentionedWallets(text, wallets).isNotEmpty()) {
                    patch["walletId"] = wp.id
                    lines.add(tr("ওয়ালেট") to wp.name)
                }
                if (date != today && date != tx.date) {
                    patch["date"] = date
                    lines.add(tr("তারিখ") to "${Dates.format(tx.date)} → ${Dates.format(date)}")
                }
                if (patch.isEmpty()) return reply(tr("“{0}” হিসাবটা পেয়েছি। কী বদলাব — পরিমাণ, তারিখ, নাম, ক্যাটাগরি নাকি ওয়ালেট? যেমন: “{1} হিসাবটা ৫৫০ টাকা করো”। চাইলে পুরো ফর্মটাও খুলে দিতে পারি।", tx.title, tx.title),
                    suggest = listOf("${tx.title} হিসাবের ফর্ম খোলো"))
                return reply(tr(vary(text, DRAFT_OK)), Draft("edit", tr("হিসাব এডিট"), lines, linkedMapOf("txId" to tx.id, "patch" to patch)))
            }
            "pay_due" -> {
                val open = d.active.filter { it.dueDirection != null && d.remainingOf(it) > 0 }
                var cands = open.filter { matchTx(tokens, it) }
                if (cands.isEmpty() && open.size == 1) cands = open
                if (cands.size != 1) {
                    val names = open.map { it.party?.ifEmpty { null } ?: it.title }.distinct().take(5)
                    return reply(if (open.isEmpty()) tr("এখন কোনো বাকি খোলা নেই।") else tr("কোন বাকি পরিশোধ করব নিশ্চিত হতে পারিনি। দোকান বা ব্যক্তির নাম লিখুন।"),
                        suggest = names.map { "$it-কে পরিশোধ" })
                }
                if (amount.multiple) return askAmount()
                val tx = cands[0]
                val remaining = d.remainingOf(tx)
                val pay = amount.poisha ?: remaining
                if (pay <= 0 || pay > remaining) return reply(tr("পরিশোধের পরিমাণ বাকির মধ্যে হতে হবে। বাকি আছে {0}।", fmt(remaining)))
                val picked = pickWallet(tokens, wallets)
                val wallet = picked.wallet ?: if (picked.ambiguous.isNotEmpty()) null else defaultWallet
                if (wallet == null) return reply(
                    if (picked.ambiguous.isNotEmpty()) tr("একাধিক ওয়ালেট মিলেছে: {0}। একটি বেছে নিন।", picked.ambiguous.joinToString(", ") { it.name }) else tr("কোন ওয়ালেট থেকে পরিশোধ করব?"),
                    ask = "wallet", suggest = picked.ambiguous.ifEmpty { wallets }.map { "$text ${it.name} থেকে" })
                return reply(tr(vary(text, DRAFT_OK)), Draft("pay", tr("বাকি পরিশোধ"),
                    mutableListOf(tr("দোকান/ব্যক্তি") to (tx.party?.ifEmpty { null } ?: tx.title), tr("বাকি ছিল") to fmt(remaining), tr("এখন পরিশোধ") to fmt(pay), tr("ওয়ালেট") to wallet.name, tr("পরে বাকি থাকবে") to fmt(remaining - pay)),
                    linkedMapOf("txId" to tx.id, "walletId" to wallet.id, "amount" to pay, "date" to date)))
            }
            "transfer" -> {
                val a = amount.poisha ?: return askAmount()
                val m = mentionedWallets(text, wallets)
                if (m.size < 2) return reply(tr("কোন ওয়ালেট থেকে কোন ওয়ালেটে পাঠাবেন? যেমন: “ব্যাংক থেকে বিকাশে ৫০০০ টাকা”।"),
                    suggest = wallets.take(3).map { "${it.name} থেকে বিকাশে ${taka(a)} টাকা" })
                val (from, to) = m
                return reply(tr(vary(text, DRAFT_OK)), Draft("transfer", tr("ওয়ালেট ট্রান্সফার"),
                    mutableListOf(tr("থেকে") to from.name, tr("যাবে") to to.name, tr("পরিমাণ") to fmt(a), tr("তারিখ") to Dates.format(date)),
                    linkedMapOf("fromWalletId" to from.id, "toWalletId" to to.id, "amount" to a, "date" to date)))
            }
            "set_budget" -> {
                val a = amount.poisha ?: return askAmount()
                val current = Dates.monthKeyOf(today)
                val month = if (lower.has("গত মাস|goto mash")) Dates.shiftMonth(current, -1) else current
                val cp = pickCategory(tokens, cats.filter { it.kind == "expense" }).category
                val cat = if (cp != null && scoreName(tokens, cp.name) > 0) cp else null
                val lines = mutableListOf(tr("মাস") to Dates.monthLabel(month))
                if (cat != null) lines.add(tr("ক্যাটাগরি") to cat.name)
                lines.add(tr("সীমা") to fmt(a))
                return reply(tr("বাজেটের খসড়া করেছি। মিলিয়ে নিয়ে নিশ্চিত করুন।"), Draft("budget", if (cat != null) tr("{0} বাজেট", cat.name) else tr("মাসিক বাজেট"), lines,
                    linkedMapOf("monthKey" to month, "categoryId" to cat?.id, "limit" to a)))
            }
            "add_shopping" -> {
                val cat = pickCategory(tokens, cats.filter { it.kind == "expense" }).category ?: cats.firstOrNull { it.kind == "expense" }
                    ?: return reply(tr("ক্যাটাগরি বুঝতে পারিনি। ক্যাটাগরির নাম লিখুন।"))
                val qty = extractQty(text)
                val title = titleFrom(text, amount.used + (qty?.let { tokenize(it.raw) } ?: emptyList()),
                    nameTokens(cat.name) + nset("তালিকা তালিকায় লিস্ট লিস্টে ফর্দ list কেনার কিনতে হবে লিখে রাখো যোগ")).ifEmpty { cat.name }
                val lines = mutableListOf(tr("জিনিস") to title)
                if (qty != null) lines.add(tr("মাপ") to "${Money.formatQuantity(qty.milli)} ${qty.unit}")
                lines.add(tr("ক্যাটাগরি") to cat.name)
                amount.poisha?.takeIf { it != 0L }?.let { lines.add(tr("আনুমানিক দাম") to fmt(it)) }
                return reply(tr("কেনার তালিকায় যোগের খসড়া করেছি।"), Draft("todo-add", tr("কেনার তালিকা"), lines,
                    linkedMapOf("title" to title, "categoryId" to cat.id, "estimate" to amount.poisha, "qtyMilli" to qty?.milli, "unit" to qty?.unit)))
            }
            "shopping_done" -> {
                val open = ledger.todos.filter { !it.done && !it.deleted }
                val cands = open.filter { t -> nameTokens(t.title).any { n -> tokens.any { hit(it, n) } } }
                if (cands.size != 1) return reply(if (open.isEmpty()) tr("কেনার তালিকায় বাকি কিছু নেই।") else tr("কোন জিনিসটা কেনা হয়েছে বুঝতে পারিনি। নামসহ লিখুন।"),
                    suggest = open.take(4).map { "${it.title} কেনা হয়ে গেছে" })
                val todo = cands[0]
                return reply(tr("কেনা সম্পন্নের খসড়া করেছি।"), Draft("todo-toggle", tr("কেনা সম্পন্ন"),
                    mutableListOf(tr("জিনিস") to todo.title, tr("অবস্থা") to tr("বাকি → কেনা হয়েছে")), linkedMapOf("todoId" to todo.id, "done" to true)))
            }
            "wallet_manage" -> {
                val m = mentionedWallets(text, ledger.wallets)
                if (lower.has("আর্কাইভ|লুক|বন্ধ|archive|luk|bondho") && m.isNotEmpty()) {
                    val w = m[0]
                    return reply(tr("ওয়ালেট আর্কাইভের খসড়া করেছি।"), Draft("wallet-archive", if (w.archived) tr("ওয়ালেট ফিরিয়ে আনা") else tr("ওয়ালেট আর্কাইভ"),
                        mutableListOf(tr("ওয়ালেট") to w.name, tr("অবস্থা") to if (w.archived) tr("আর্কাইভ → সক্রিয়") else tr("সক্রিয় → আর্কাইভ")),
                        linkedMapOf("walletId" to w.id, "archived" to !w.archived)))
                }
                val types = listOf(Triple("বিকাশ|bkash", "bkash", "#A83E3E"), Triple("নগদ|nagad|nogod", "nagad", "#C99B48"), Triple("রকেট|rocket", "rocket", "#6B5B95"),
                    Triple("ব্যাংক|bank", "bank", "#2F628A"), Triple("ক্যাশ|cash|নগদ টাকা", "cash", "#145443"))
                val found = types.find { lower.has(it.first) }
                val name = titleFrom(text, amount.used, nset("ওয়ালেট wallet নতুন বানাও খুলো যোগ নামে notun banao khulo").toList()).ifEmpty {
                    mapOf("bkash" to "বিকাশ", "nagad" to "নগদ", "rocket" to "রকেট", "bank" to "ব্যাংক হিসাব", "cash" to "নগদ টাকা")[found?.second] ?: "নতুন ওয়ালেট"
                }
                val opening = amount.poisha ?: 0L
                return reply(tr("নতুন ওয়ালেটের খসড়া করেছি।"), Draft("wallet-save", tr("নতুন ওয়ালেট"), mutableListOf(tr("নাম") to name, tr("শুরুর ব্যালান্স") to fmt(opening)),
                    linkedMapOf("name" to name, "walletType" to (found?.second ?: "custom"), "openingPoisha" to opening, "color" to (found?.third ?: "#37474F"))))
            }
            "category_manage" -> {
                val pick = pickCategory(tokens, ledger.categories)
                val c = pick.category
                if (lower.has("আর্কাইভ|বন্ধ|লুক|archive|bondho") && c != null) {
                    return reply(tr("ক্যাটাগরি আর্কাইভের খসড়া করেছি।"), Draft("category-archive", if (c.archived) tr("ক্যাটাগরি ফিরিয়ে আনা") else tr("ক্যাটাগরি আর্কাইভ"),
                        mutableListOf(tr("ক্যাটাগরি") to c.name, tr("অবস্থা") to if (c.archived) tr("আর্কাইভ → সক্রিয়") else tr("সক্রিয় → আর্কাইভ")),
                        linkedMapOf("categoryId" to c.id, "archived" to !c.archived)))
                }
                val kind = if (has(INCOME_WORDS)) "income" else "expense"
                val name = titleFrom(text, amount.used, nset("ক্যাটাগরি category নতুন বানাও খুলো নামে ভাগ notun banao khulo").toList()).ifEmpty { "নতুন ক্যাটাগরি" }
                return reply(tr("নতুন ক্যাটাগরির খসড়া করেছি।"), Draft("category-save", tr("নতুন ক্যাটাগরি"),
                    mutableListOf(tr("নাম") to name, tr("ধরন") to if (kind == "income") tr("আয়") else tr("খরচ")),
                    linkedMapOf("name" to name, "kind" to kind, "color" to "#5B6B3A", "icon" to (suggestIcon(name) ?: "tag"))))
            }
            "settings_nav" -> {
                fun go(path: String, label: String, t: String, auto: Boolean, summary: String = tr("পেজে যাওয়া")) =
                    reply(t, Draft("navigate", summary, mutableListOf(tr("পেজ") to label), linkedMapOf<String, Any?>("path" to path).apply { if (auto) put("auto", true) }))
                if (lower.has("রিসেট|reset|সব মুছ|ডেটা মুছ")) return go("/settings", tr("সেটিংস"),
                    tr("সব ডেটা মোছার মতো বিপজ্জনক কাজ আমি সরাসরি করি না। সেটিংস পেজে গিয়ে সতর্কতা পড়ে নিজে নিশ্চিত করতে হবে।"), false, tr("সেটিংসে যাওয়া"))
                if (lower.has("ডার্ক|dark|রাতের মোড|অন্ধকার")) {
                    val off = lower.has("বন্ধ|off|লাইট|light")
                    return reply(tr("থিম বদলের খসড়া করেছি।"), Draft("settings", tr("থিম"), mutableListOf(tr("থিম") to if (off) tr("হালকা") else tr("গাঢ় (ডার্ক)")),
                        linkedMapOf("patch" to linkedMapOf("theme" to if (off) "light" else "dark"))))
                }
                if (lower.has("সংখ্যা|digit|ইংরেজি সংখ্যা|বাংলা সংখ্যা")) {
                    val en = lower.has("ইংরেজি|english|en")
                    return reply(tr("সংখ্যার ধরন বদলের খসড়া করেছি।"), Draft("settings", tr("সংখ্যার ধরন"), mutableListOf(tr("সংখ্যা") to if (en) "English (123)" else tr("বাংলা (১২৩)")),
                        linkedMapOf("patch" to linkedMapOf("digits" to if (en) "en" else "bn"))))
                }
                val pages = listOf(Triple("রিপোর্ট|report", "/reports", "রিপোর্ট"), Triple("বাকি|due", "/dues", "বাকির খাতা"), Triple("ওয়ালেট|wallet", "/wallets", "ওয়ালেট"),
                    Triple("বাজেট|budget", "/budget", "বাজেট"), Triple("কেনার|shopping|তালিকা", "/shopping", "কেনার তালিকা"), Triple("লেনদেন|transaction", "/transactions", "লেনদেন"),
                    Triple("ক্যাটাগরি|category", "/categories", "ক্যাটাগরি"), Triple("সেটিংস|settings|ব্যাকআপ|backup", "/settings", "সেটিংস"), Triple("হোম|home", "/", "হোম"))
                val page = pages.find { lower.has(it.first) }
                    ?: return reply(tr("কথাটা ঠিক ধরতে পারিনি। আমি ছোট একটা অফলাইন মডেল — হিসাবের কথা (খরচ, আয়, বাকি, বাজেট, ওয়ালেট) সবচেয়ে ভালো বুঝি। একটু অন্যভাবে লিখবেন?"),
                        suggest = listOf("আজ বাজারে ৫০০ টাকা খরচ", "এই মাসে কত খরচ হলো", "তুমি কী কী করতে পারো"))
                return go(page.second, tr(page.third), tr("{0} পেজে যাওয়ার খসড়া করেছি।", tr(page.third)), true)
            }
            "add_expense", "add_income", "add_due" -> {
                val a = amount.poisha ?: return askAmount()
                val kind = if (intent == "add_income") "income" else "expense"
                val isDue = intent == "add_due" || has(DUE_WORDS)
                val pool = cats.filter { it.kind == kind }
                val pick = pickCategory(tokens, pool, text)
                val category = pick.category ?: return reply(
                        if (pick.ambiguous.isNotEmpty()) tr("একাধিক ক্যাটাগরি মিলেছে: {0}।", pick.ambiguous.joinToString(", ") { it.name }) else tr("ক্যাটাগরি বুঝতে পারিনি। ক্যাটাগরির নাম লিখুন।"),
                        ask = "category", suggest = pick.ambiguous.ifEmpty { pool }.take(6).map { "$text (${it.name})" })
                var wallet: Wallet? = null
                if (!isDue) {
                    val wp = pickWallet(tokens, wallets)
                    wallet = wp.wallet ?: if (wp.ambiguous.isNotEmpty()) null else defaultWallet
                    if (wallet == null) return reply(
                        if (wp.ambiguous.isNotEmpty()) tr("একাধিক ওয়ালেট মিলেছে: {0}।", wp.ambiguous.joinToString(", ") { it.name }) else tr("কোন ওয়ালেট ব্যবহার করব?"),
                        ask = "wallet", suggest = wp.ambiguous.ifEmpty { wallets }.map { "$text ${it.name}" })
                }
                val own = nameTokens(category.name) + wallets.flatMap { nameTokens(it.name) }
                val qty = extractQty(text)
                val skip = amount.used + (qty?.let { tokenize(it.raw) } ?: emptyList()) + nset("তারিখ তারিখে") + MONTH_INDEX.keys
                val title = titleFrom(text, skip, own).ifEmpty { category.name }
                val lines = mutableListOf(
                    tr("ধরন") to if (isDue) (if (kind == "expense") tr("বাকি (দিতে হবে)") else tr("বাকি (পাবেন)")) else if (kind == "expense") tr("খরচ") else tr("আয়"),
                    tr("শিরোনাম") to title, tr("পরিমাণ") to fmt(a),
                )
                if (qty != null) lines.add(tr("মাপ") to "${Money.formatQuantity(qty.milli)} ${qty.unit}")
                lines.add(tr("ক্যাটাগরি") to category.name)
                lines.add(tr("তারিখ") to Dates.format(date))
                lines.add(if (isDue) tr("অবস্থা") to tr("বাকি (এখনো মেটেনি)") else tr("ওয়ালেট") to wallet!!.name)
                return reply(tr(vary(text, DRAFT_OK)), Draft("add", if (isDue) tr("নতুন বাকি") else if (kind == "expense") tr("নতুন খরচ") else tr("নতুন আয়"), lines,
                    linkedMapOf("kind" to kind, "title" to title, "amount" to a, "categoryId" to category.id, "walletId" to wallet?.id, "date" to date,
                        "paid" to !isDue, "party" to if (isDue) title else null, "qtyMilli" to qty?.milli, "unit" to qty?.unit)))
            }
        }
        return reply(tr("কথাটা ঠিক ধরতে পারিনি। আমি ছোট একটা অফলাইন মডেল — হিসাবের কথা (খরচ, আয়, বাকি, বাজেট, ওয়ালেট) সবচেয়ে ভালো বুঝি। একটু অন্যভাবে লিখবেন?"))
    }

    fun suggestIcon(name: String): String? {
        val lower = name.lowercase()
        for (rule in AssistantData.json["icons"] as List<*>) {
            rule as List<*>
            if (rx(rule[0] as String, true).containsMatchIn(lower)) return rule[1] as String
        }
        return null
    }
}
