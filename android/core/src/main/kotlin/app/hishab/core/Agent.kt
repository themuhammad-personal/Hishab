package app.hishab.core

import app.hishab.core.I18n.tr
import app.hishab.core.Assistant.extractAmount
import app.hishab.core.Assistant.extractDate
import app.hishab.core.Assistant.findTx
import app.hishab.core.Assistant.matchTx
import app.hishab.core.Assistant.mentionedWallets
import app.hishab.core.Assistant.pickCategory
import app.hishab.core.Assistant.pickWallet
import app.hishab.core.Assistant.scoreName
import app.hishab.core.Assistant.tokenize

/** Port of the web's agent.ts (commands for everything beyond a plain entry) and dialogue.ts. */
internal object Agent {
    private fun taka(p: Long) = if (p % 100 == 0L) "${p / 100}" else "${p / 100.0}"
    private fun act(k: String, summary: String, lines: List<Pair<String, String>>, auto: Boolean = false, vararg extra: Pair<String, Any?>): Draft {
        val action = LinkedHashMap<String, Any?>()
        action["k"] = k
        for ((key, v) in extra) if (v != null || key == "walletId") action[key] = v
        return Draft("action", summary, lines.toMutableList(), linkedMapOf("action" to action, "auto" to auto))
    }
    private fun nav(path: String, label: String) = Draft("navigate", tr("পেজে যাওয়া"), mutableListOf(tr("পেজ") to label), linkedMapOf("path" to path, "auto" to true))
    private fun setting(label: String, value: String, vararg patch: Pair<String, String>, summary: String = tr("থিম")) =
        Draft("settings", summary, mutableListOf(label to value), linkedMapOf("auto" to true, "patch" to linkedMapOf(*patch)))

    private val PAGES = listOf(
        Triple("রিপোর্ট|report|বিশ্লেষণ", "/reports", "রিপোর্ট"), Triple("বাকির খাতা|বাকির পেজ|বাকি|dues?\\b", "/dues", "বাকির খাতা"),
        Triple("ওয়ালেট|wallets?\\b", "/wallets", "ওয়ালেট"), Triple("বাজেট|budget", "/budget", "বাজেট"),
        Triple("কেনার তালিকা|শপিং|shopping|বাজারের তালিকা|কেনাকাটা", "/shopping", "কেনার তালিকা"),
        Triple("লেনদেন|transactions?\\b|হিসাবের তালিকা", "/transactions", "লেনদেন"), Triple("ক্যাটাগরি|categor", "/categories", "ক্যাটাগরি"),
        Triple("সেটিংস|settings?\\b|সেটিং", "/settings", "সেটিংস"), Triple("হোম|home\\b|প্রথম পাতা|ড্যাশবোর্ড", "/", "হোম"),
    )
    private val MONTH_ALIASES = listOf(
        "জানুয়ারি জানুয়ারী january jan", "ফেব্রুয়ারি ফেব্রুয়ারী february feb", "মার্চ march mar", "এপ্রিল april apr", "মে may", "জুন june jun",
        "জুলাই july jul", "আগস্ট আগষ্ট august aug", "সেপ্টেম্বর september sep", "অক্টোবর october oct", "নভেম্বর november nov", "ডিসেম্বর december dec",
    ).map { nset(it) }

    fun monthFromText(lower: String, today: String): String? {
        val cur = Dates.monthKeyOf(today)
        if (lower.has("গত\\s*মাস|আগের\\s*মাস|last month|previous month")) return Dates.shiftMonth(cur, -1)
        if (lower.has("আগামী\\s*মাস|পরের\\s*মাস|next month")) return Dates.shiftMonth(cur, 1)
        if (lower.has("এই\\s*মাস|চলতি\\s*মাস|এখনকার\\s*মাস|this month")) return cur
        val toks = tokenize(lower)
        for (i in MONTH_ALIASES.indices) {
            if (MONTH_ALIASES[i].none { it in toks }) continue
            if (i == 4 && !lower.has("মে\\s*মাস|\\bmay\\b")) continue
            val year = cur.substring(0, 4).toInt()
            val y = if (i + 1 > cur.substring(5, 7).toInt()) year - 1 else year
            return "$y-${(i + 1).toString().padStart(2, '0')}"
        }
        return null
    }

    private const val VIEW_VERB = "(খোল|খুল|যাও|যান\\b|চলো|নিয়ে\\s*যাও|নিয়ে\\s*চল|দেখাও|দেখান|দেখি|দেখতে|দেখব|open|show|go\\s*to|goto|switch|বদল|সুইচ)"
    private const val QUERYISH = "(কত|কয়টি|কয়টা|কতগুলো|কেমন|how much|how many)"
    private const val CREATE = "(নতুন|যোগ\\s*কর|বানা|তৈরি|add\\b|create|লিখ)"
    private const val LISTY = "(তালিকা|লিস্ট|ফর্দ|\\blist\\b|শপিং)"
    private val SEARCH_STOP = nset("খুঁজে খুঁজো খুঁজুন খুঁজ খোঁজো খোঁজ সার্চ search find দাও দিন দেখাও দেখান করো কর করুন লেনদেন হিসাব হিসাবে আমার এন্ট্রি টা টি একটু আমাকে আমায় বের জন্য সব থেকে নামে লেনদেনগুলো হিসাবগুলো related me for show the my কি কী কোথায় আছে")

    private fun text(key: String) = AssistantData.json[key] as String
    fun pageHelp(page: String?): Pair<String, List<String>> {
        val help = AssistantData.json["pageHelp"] as Map<*, *>
        val key = help.keys.map { it as String }.firstOrNull { it != "/" && (page ?: "/").startsWith(it) } ?: "/"
        val h = help[key] as Map<*, *>
        return (h["text"] as String) to (h["suggest"] as List<*>).map { it as String }
    }
    private fun clip(s: String) = s.replace(rx("^[\\s\"'“”‘’]+|[\\s\"'“”‘’।.!?]+$"), "").trim()

    private fun duePhrase(t: String, today: String): Pair<String, String>? {
        rx("(\\d{1,3})\\s*দিন\\s*(?:পরে|পর|মধ্যে|ভেতরে)").find(t)?.let { return Dates.addDays(today, it.groupValues[1].toInt()) to it.value }
        rx("(আগামী\\s*সপ্তাহে?|এক\\s*সপ্তাহ\\s*(?:পরে|মধ্যে)?)").find(t)?.let { return Dates.addDays(today, 7) to it.value }
        rx("আগামী\\s*মাসে?").find(t)?.let { return Dates.addDays(today, 30) to it.value }
        rx("(\\d{1,2})\\s*তারিখ(?:ে|ের\\s*মধ্যে)?").find(t)?.let {
            val day = it.groupValues[1].padStart(2, '0')
            var cand = "${today.substring(0, 7)}-$day"
            if (!Dates.isValid(cand) || cand < today) cand = "${Dates.shiftMonth(today.substring(0, 7), 1)}-$day"
            if (Dates.isValid(cand)) return cand to it.value
        }
        return null
    }

    fun parse(text: String, s: Scope): Reply? {
        val ledger = s.ledger
        val d = s.d
        val today = s.today
        val ctx = s.ctx
        val lower = text.lowercase()
        val tokens = tokenize(text)
        val amount = extractAmount(text, s.fix)
        val wallets = ledger.wallets.filter { !it.archived }
        val cats = ledger.categories.filter { !it.archived }
        fun has(re: String) = lower.has(re)
        val allWallets = ledger.wallets
        val noMoney = amount.poisha == null && !amount.multiple
        val viewMonth = monthFromText(lower, today) ?: Dates.monthKeyOf(today)
        val currentMonth = Dates.monthKeyOf(today)
        val liveTodos = ledger.todos.filter { !it.deleted }
        fun fmt(p: Long) = Money.format(p)
        fun num(n: Int) = Money.formatNumber(n.toLong())
        fun party(t: Tx) = t.party?.ifEmpty { null } ?: t.title
        fun say(t: String, vararg suggest: String) = Reply(t, suggest = suggest.toList().ifEmpty { null })
        fun answer(t: String, suggest: List<String>? = null) = Reply(t, answer = true, suggest = suggest)
        fun offer(t: String, draft: Draft) = Reply(t, draft)

        if (noMoney && has("(তুমি|আপনি|তুই)\\s*(আসলে\\s*)?(কে(?![\\p{L}\\p{M}])|কি\\s*মানুষ|কি\\s*রোবট|কি\\s*এআই|কি\\s*ai|কী\\s*ধরনের|কোন\\s*মডেল)|তোমার\\s*নাম|তোমাকে\\s*কে\\s*বানি|chatgpt|চ্যাটজিপিটি|\\bgpt\\b|gemini|এআই|\\bai\\b|কৃত্রিম\\s*বুদ্ধি|সীমাবদ্ধতা|তোমার\\s*সীমা|(কী|কি)\\s*(কী\\s*|কি\\s*)?(পারো|পার|পারেন)\\s*না|ভুল\\s*কর(ো|তে\\s*পার)"))
            return say(tr(text("limits")), "তুমি কী কী করতে পারো", "আমার তথ্য নিরাপদ তো")
        if (noMoney && has("এই\\s*(পেজ|পাতা|স্ক্রিন|জায়গা)|এখানে\\s*(কী|কি)") && has("(কী|কি|কীভাবে|কিভাবে|সাহায্য|বুঝ)")) {
            val h = pageHelp(ctx?.page)
            return say(tr(h.first), *h.second.toTypedArray())
        }
        if (noMoney && has("সিঙ্ক|\\bsync\\b|ক্লাউড|\\bcloud\\b|সার্ভার|অন্য\\s*(ফোন|ডিভাইস|মোবাইল)|নতুন\\s*(ফোন|ডিভাইস|মোবাইল)"))
            return say(tr(text("noSync")), "ব্যাকআপ ডাউনলোড করো", "ব্যাকআপ থেকে রিস্টোর করব")
        if (noMoney && has("(চ্যাট|কথোপকথন|আলাপ|কথাবার্তা|মেসেজ)") && has("(মুছ|পরিষ্কার|নতুন|\\bclear\\b|রিসেট|খালি)"))
            return offer(tr("আলাপের পাতা পরিষ্কার করছি — এতে খাতার কোনো হিসাব বদলায় না।"), act("clear-chat", tr("নতুন আলাপ"), listOf(tr("কাজ") to tr("আগের কথাবার্তা মুছে নতুন শুরু")), true))
        if (has("(কী|কি)\\s*(কী|কি)?\\s*(কাজ\\s*)?(করতে\\s*)?পার|ক্ষমতা|সাহায্য\\s*কর|what can you do|\\bhelp\\b|কিভাবে ব্যবহার|কীভাবে ব্যবহার") && !has("টাকা|খরচ করলাম"))
            return say(tr(text("capabilities")), "আজ বাজারে ৫০০ টাকা খরচ", "গত মাসের রিপোর্ট দেখাও", "ব্যাকআপ ডাউনলোড করো", "ডার্ক মোড চালু করো")
        if (has("রিসেট|\\breset\\b|(সব|পুরো|সমস্ত)\\s*(ডেটা|ডাটা|হিসাব|তথ্য|খাতা)\\s*(মুছ|ডিলিট|পরিষ্কার|খালি)|খাতা\\s*খালি\\s*কর"))
            return offer(tr("সব ডেটা মোছা বিপজ্জনক। নিশ্চিত করলে আরেকটি ধাপে শব্দ লিখে নিশ্চিত করতে হবে; মোছার আগে একটি নিরাপত্তা কপি রাখা হবে।"),
                act("reset", tr("সব ডেটা মোছা"), listOf(tr("কী হবে") to tr("খাতা সম্পূর্ণ খালি হবে"), tr("নিরাপত্তা কপি") to tr("স্বয়ংক্রিয়ভাবে রাখা হবে"))))

        // settings
        if (!has(QUERYISH) && has("(ডার্ক|\\bdark\\b|রাতের\\s*মোড|রাত\\s*মোড|অন্ধকার)")) {
            val off = has("বন্ধ|\\boff\\b|লাইট|\\blight\\b")
            return offer(if (off) tr("হালকা থিম করে দিচ্ছি।") else tr("গাঢ় (ডার্ক) থিম করে দিচ্ছি।"), setting(tr("থিম"), if (off) tr("হালকা") else tr("গাঢ়"), "theme" to if (off) "light" else "dark"))
        }
        if (!has(QUERYISH) && has("(লাইট|\\blight\\b)\\s*(মোড|থিম|mode|theme)|দিনের\\s*(মোড|থিম)|আলোর\\s*মোড"))
            return offer(tr("হালকা থিম করে দিচ্ছি।"), setting(tr("থিম"), tr("হালকা"), "theme" to "light"))
        if (has("(সময়|আবহাওয়া|লাইভ|\\btime\\b|\\blive\\b)\\s*(অনুযায়ী|মতো|ভিত্তিক)?\\s*(থিম|মোড|theme)"))
            return offer(tb("সময় ও আবহাওয়া অনুযায়ী থিম করে দিচ্ছি।", "Setting the theme to follow the hour and the weather."), setting(tr("থিম"), tb("সময় অনুযায়ী", "Follows the time"), "theme" to "time"))
        if (has("(ফোনের\\s*মতো|সিস্টেম|অটো|\\bauto\\b)\\s*(থিম|মোড|theme)"))
            return offer(tr("ফোনের সেটিং অনুযায়ী থিম করে দিচ্ছি।"), setting(tr("থিম"), tr("ফোনের মতো"), "theme" to "system"))
        if (has("(ইংরেজি|ইংলিশ|english)\\s*(সংখ্যা|ডিজিট|digit|নম্বর)|(সংখ্যা|ডিজিট|নম্বর)\\s*(ইংরেজি|ইংলিশ|english)"))
            return offer(tr("সংখ্যা ইংরেজিতে (123) দেখাচ্ছি।"), setting(tr("সংখ্যা"), "English (123)", "digits" to "en", summary = tr("সংখ্যার ধরন")))
        if (has("বাংলা\\s*(সংখ্যা|ডিজিট|digit|নম্বর)|(সংখ্যা|ডিজিট|নম্বর)\\s*বাংলা"))
            return offer(tr("সংখ্যা বাংলায় (১২৩) দেখাচ্ছি।"), setting(tr("সংখ্যা"), tr("বাংলা (১২৩)"), "digits" to "bn", summary = tr("সংখ্যার ধরন")))
        if (!has("সংখ্যা|ডিজিট|নম্বর|digit") && has("ভাষা|language|\\bapp\\b|অ্যাপ") && has("ইংরেজি|ইংলিশ|english|বাংলা|bangla|bengali")) {
            val en = has("ইংরেজি|ইংলিশ|english")
            return offer(if (en) "Switching the app to English." else "অ্যাপ বাংলায় করে দিচ্ছি।",
                setting(if (en) "Language" else "ভাষা", if (en) "English" else "বাংলা", "lang" to if (en) "en" else "bn", "digits" to if (en) "en" else "bn", summary = if (en) "Language" else "ভাষা"))
        }

        // backup, restore, export, install, reminder
        if (has("ব্যাকআপ|backup|ফাইল|\\bcsv\\b|সিএসভি|\\bjson\\b") && has("(রিস্টোর|\\brestore\\b|ইমপোর্ট|\\bimport\\b|আমদানি|ফিরিয়ে\\s*আন|থেকে\\s*আন|ঢোকা|ঢুকা|আপলোড|\\bupload\\b)"))
            return offer(tr("সেটিংসের ব্যাকআপ অংশ খুলছি। ফাইলটা আপনাকেই বেছে দিতে হবে — ব্রাউজার আমাকে নিজে থেকে আপনার ফাইল খুলতে দেয় না। বাছার পর আগে প্রিভিউ দেখাবে, তারপর আপনার সম্মতিতে খাতায় উঠবে।"),
                nav("/settings?do=import", tr("ব্যাকআপ থেকে ফেরানো")))
        if (has("নিরাপত্তা\\s*কপি|দৈনিক\\s*কপি|স্বয়ংক্রিয়\\s*কপি|safety\\s*copy"))
            return offer(tr("সেটিংসের নিরাপত্তা কপির তালিকা খুলছি — ওখান থেকে আগের দিনের খাতা ফিরিয়ে আনা বা নামিয়ে রাখা যায়।"), nav("/settings?do=safety", tr("নিরাপত্তা কপি")))
        if (has("ব্যাকআপ|backup") && has("(কবে|কখন|শেষ|সর্বশেষ|কত\\s*দিন|নিয়েছি|নেওয়া\\s*(আছে|হয়েছে))") && !has("(ডাউনলোড|নামাও|নামিয়ে\\s*দাও|করো|করুন|সেভ)")) {
            val at = ctx?.lastBackupAt ?: 0L
            val days = if (at != 0L) ((System.currentTimeMillis() - at) / 86_400_000L).toInt() else -1
            return Reply(
                if (at != 0L) tr("এই ডিভাইস থেকে শেষ ব্যাকআপ ফাইল নেওয়া হয়েছে {0}। এরপর যা লিখেছেন তা শুধু এই ডিভাইসেই আছে।", if (days <= 0) tr("আজ") else tr("{0} দিন আগে", num(days)))
                else tr("এই ডিভাইস থেকে এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি। খাতা শুধু এখানেই আছে — ফোন হারালে বা ব্রাউজারের ডেটা মুছে গেলে ফেরানোর একমাত্র উপায় ব্যাকআপ ফাইল।"),
                answer = true, suggest = listOf("ব্যাকআপ ডাউনলোড করো"))
        }
        if (has("(ইনস্টল|\\binstall\\b)") && has("অ্যাপ|\\bapp\\b|হোম\\s*স্ক্রিন|ফোনে|করো|করুন"))
            return offer(tr("ইনস্টল প্রম্পট খুলছি।"), act("install", tr("অ্যাপ ইনস্টল"), listOf(tr("কাজ") to tr("হোম স্ক্রিনে যোগ")), true))
        if (has("csv|সিএসভি|এক্সেল|excel|স্প্রেডশিট")) {
            val all = has("(সব|সম্পূর্ণ|পুরো|\\ball\\b)")
            return offer(if (all) tr("সব লেনদেনের CSV নামাচ্ছি।") else tr("নির্বাচিত মাসের লেনদেনের CSV নামাচ্ছি।"),
                act("export", tr("CSV এক্সপোর্ট"), listOf(tr("পরিধি") to if (all) tr("সব সময়") else tr("নির্বাচিত মাস")), true, "what" to if (all) "csv-all" else "csv-month"))
        }
        if (has("ব্যাকআপ|backup|এক্সপোর্ট|export") && has("(ডাউনলোড|নামাও|নাও|নিন|করো|করুন|দাও|সেভ|পাঠাও)"))
            return offer(tr("পূর্ণ ব্যাকআপ ফাইল (JSON) নামাচ্ছি। ফাইলটা ফোনের বাইরে কোথাও (ড্রাইভ, ইমেইল, পেনড্রাইভ) রেখে দিন — এটাই খাতার একমাত্র বাড়তি কপি।"),
                act("export", tr("পূর্ণ ব্যাকআপ"), listOf(tr("ফাইল") to "hishab-backup.json"), true, "what" to "backup"))
        if (has("রিমাইন্ডার|reminder|ক্যালেন্ডার|calendar")) {
            val open = Accounting.dueItems(d).filter { it.remaining > 0 && !it.tx.dueDate.isNullOrEmpty() }
            val named = findTx(tokens, d, null, null)
            var cands = open.filter { i -> named.any { it.id == i.tx.id } }
            if (cands.isEmpty() && open.size == 1) cands = open
            if (cands.size == 1) {
                val t = cands[0].tx
                return offer(tr("ক্যালেন্ডার ফাইল (.ics) বানাচ্ছি — খুললেই রিমাইন্ডার যোগ হবে।"),
                    act("reminder", tr("ক্যালেন্ডার রিমাইন্ডার"), listOf(tr("বাকি") to party(t), tr("শেষ তারিখ") to Dates.format(t.dueDate!!)), true, "txId" to t.id))
            }
            return say(if (open.isNotEmpty()) tr("কোন বাকির রিমাইন্ডার চান? নাম লিখে বলুন।") else tr("শেষ তারিখসহ কোনো খোলা বাকি নেই, তাই রিমাইন্ডার বানানোর কিছু নেই।"),
                *open.take(4).map { "${party(it.tx)}-এর রিমাইন্ডার দাও" }.toTypedArray())
        }

        // bring back an archived wallet or category
        if (has("(ওয়ালেট|ক্যাটাগরি|খাত)") && has("(ফিরিয়ে\\s*আন|আবার\\s*চালু|সক্রিয়\\s*কর|আনআর্কাইভ|\\bunarchive\\b)")) {
            val w = mentionedWallets(text, allWallets.filter { it.archived })
            if (has("ওয়ালেট") && w.size == 1) return offer(tr("ওয়ালেট ফিরিয়ে আনার খসড়া করেছি।"), Draft("wallet-archive", tr("ওয়ালেট ফিরিয়ে আনা"),
                mutableListOf(tr("ওয়ালেট") to w[0].name, tr("অবস্থা") to tr("আর্কাইভ → সক্রিয়")), linkedMapOf("walletId" to w[0].id, "archived" to false)))
            val c = ledger.categories.filter { it.archived && scoreName(tokens, it.name) > 0 }
            if (c.size == 1) return offer(tr("ক্যাটাগরি ফিরিয়ে আনার খসড়া করেছি।"), Draft("category-archive", tr("ক্যাটাগরি ফিরিয়ে আনা"),
                mutableListOf(tr("ক্যাটাগরি") to c[0].name, tr("অবস্থা") to tr("আর্কাইভ → সক্রিয়")), linkedMapOf("categoryId" to c[0].id, "archived" to false)))
            return say(tr("আর্কাইভে এই নামে কিছু পাইনি। ওয়ালেট বা ক্যাটাগরির পেজের নিচে “আর্কাইভ করা” তালিকায় দেখে নামটা লিখুন।"))
        }

        // rename
        val rename = if (has(CREATE) || !has("(বদল|পাল্ট|পরিবর্তন|\\brename\\b)")) null
        else rx("^(.*?)\\s*(?:এর|ের|র)?\\s*(?:নাম|শিরোনাম)(?!ে)\\s*(?:টা\\s*)?(?:বদলে|বদলিয়ে|পাল্টে|পরিবর্তন\\s*করে)?\\s+(.+?)\\s*(?:করে\\s*দাও|করে\\s*দিন|করো|করুন|কর|রাখো|রাখুন|দাও|দিন)\\s*[।.!]?$").find(text)
        if (rename != null) {
            val subject = rename.groupValues[1]
            val next = clip(rename.groupValues[2]).take(60)
            val st = tokenize(subject)
            val w = mentionedWallets(subject, allWallets)
            val catHit = ledger.categories.map { it to scoreName(st, it.name) }.filter { it.second > 0 }.sortedByDescending { it.second }
            val txs = findTx(st, d, null, ctx)
            val wantsWallet = rx("ওয়ালেট|wallet", true).containsMatchIn(subject)
            val wantsCat = rx("ক্যাটাগরি|খাত(?!া)|category", true).containsMatchIn(subject)
            if (next.isNotEmpty() && (wantsWallet || (!wantsCat && txs.isEmpty())) && w.size == 1) return offer(tr("ওয়ালেটের নাম বদলের খসড়া করেছি। ব্যালান্স ও পুরোনো হিসাব একই থাকবে।"),
                Draft("wallet-save", tr("ওয়ালেটের নাম বদল"), mutableListOf(tr("নাম") to "${w[0].name} → $next"),
                    linkedMapOf("walletId" to w[0].id, "name" to next, "walletType" to w[0].type, "openingPoisha" to w[0].openingPoisha, "color" to w[0].color)))
            if (next.isNotEmpty() && (wantsCat || txs.isEmpty()) && catHit.isNotEmpty() && (catHit.size == 1 || catHit[0].second > catHit[1].second)) {
                val c = catHit[0].first
                return offer(tr("ক্যাটাগরির নাম বদলের খসড়া করেছি। পুরোনো হিসাব এই খাতেই থাকবে।"), Draft("category-save", tr("ক্যাটাগরির নাম বদল"), mutableListOf(tr("নাম") to "${c.name} → $next"),
                    linkedMapOf("categoryId" to c.id, "name" to next, "kind" to c.kind, "color" to c.color, "icon" to c.icon)))
            }
            if (next.isNotEmpty() && !wantsWallet && !wantsCat && txs.size == 1) return offer(tr("হিসাবের নাম বদলের খসড়া করেছি।"), Draft("edit", tr("হিসাব এডিট"),
                mutableListOf(tr("হিসাব") to txs[0].title, tr("নাম") to "${txs[0].title} → $next"), linkedMapOf("txId" to txs[0].id, "patch" to linkedMapOf("title" to next))))
            return say(if (txs.size > 1) tr("একাধিক হিসাব মিলেছে — কোনটার নাম বদলাব? পরিমাণসহ লিখুন।") else tr("কোনটার নাম বদলাব বুঝিনি। যেমন: “বিকাশ ওয়ালেটের নাম বদলে বিকাশ পার্সোনাল করো”।"))
        }

        // due date
        if (has("শেষ\\s*তারিখ|সময়সীমা|ডেডলাইন|deadline|due\\s*date|মেয়াদ") && has("(কর|বদল|পিছ|এগ|সেট|দাও|রাখ|বাড়া|তুলে|সরিয়ে|মুছ)") && !has(QUERYISH)) {
            val open = Accounting.dueItems(d).filter { it.remaining > 0 }
            val named = open.filter { matchTx(tokens, it.tx) }
            val cands = named.ifEmpty { if (open.size == 1) open else emptyList() }
            val clear = has("(তুলে|সরিয়ে|মুছ|বাদ)")
            val due = if (clear) null else duePhrase(Money.normalizeDigits(text), today)
            if (cands.size == 1 && (clear || due != null)) {
                val t = cands[0].tx
                return offer(tr("শেষ তারিখ বদলের খসড়া করেছি।"), Draft("edit", tr("শেষ তারিখ"), mutableListOf(tr("বাকি") to party(t),
                    tr("শেষ তারিখ") to "${t.dueDate?.ifEmpty { null }?.let { Dates.format(it) } ?: tr("নেই")} → ${due?.let { Dates.format(it.first) } ?: tr("নেই")}"),
                    linkedMapOf("txId" to t.id, "patch" to linkedMapOf("dueDate" to due?.first))))
            }
            return say(if (open.isEmpty()) tr("এখন কোনো বাকি খোলা নেই।") else if (cands.size != 1) tr("কোন বাকির শেষ তারিখ বদলাব? দোকান বা ব্যক্তির নাম লিখুন।") else tr("নতুন শেষ তারিখটা কবে? যেমন: “১৫ তারিখ” বা “৭ দিন পরে”।"),
                *open.take(3).map { "${party(it.tx)}-এর শেষ তারিখ ১৫ তারিখ করো" }.toTypedArray())
        }

        // note on a record
        val noteM = rx("^(.*?)(?:নোট|note)\\s*(?:লেখো|লিখো|লিখুন|দাও|যোগ\\s*করো|রাখো)?\\s*[:：-]?\\s*(.+)$", true).find(text)
        if (noteM != null && noteM.groupValues[1].has("(হিসাব|লেনদেন|ওটা|ওইটা|সেটা|শেষ|এন্ট্রি)")) {
            val head = extractAmount(noteM.groupValues[1], s.fix)
            val txs = if (head.poisha == null && !head.multiple) findTx(tokenize(noteM.groupValues[1]), d, null, ctx) else emptyList()
            val note = clip(noteM.groupValues[2]).take(300)
            if (txs.size == 1 && note.isNotEmpty()) return offer(tr("নোট যোগের খসড়া করেছি।"), Draft("edit", tr("হিসাবে নোট"),
                mutableListOf(tr("হিসাব") to txs[0].title, tr("নোট") to note), linkedMapOf("txId" to txs[0].id, "patch" to linkedMapOf("note" to note))))
        }

        // history
        if (noMoney && has("ইতিহাস|\\bhistory\\b|কিস্তি") && !has(CREATE)) {
            val txs = findTx(tokens, d, null, ctx).filter { it.dueDirection != null || (d.paymentsByTx[it.id]?.size ?: 0) > 0 }
            if (txs.size == 1) return offer(tr("“{0}”-এর পরিশোধের ইতিহাস খুলছি।", party(txs[0])),
                act("sheet", tr("পরিশোধের ইতিহাস"), listOf(tr("বাকি") to party(txs[0])), true, "sheet" to "history", "id" to txs[0].id))
            if (txs.size > 1) return say(tr("একাধিক হিসাব মিলেছে — কোনটার ইতিহাস দেখবেন?"), *txs.take(4).map { "${party(it)} ${taka(it.amount)} টাকার ইতিহাস দেখাও" }.toTypedArray())
        }

        // undo delete, undo payment, undo transfer
        if ((has("\\bundo\\b|আনডু|রিস্টোর|\\brestore\\b") || (has("(ফিরিয়ে\\s*আন|ফিরিয়ে\\s*দাও|ফেরাও|পূর্বাবস্থা)") && has("(মুছ|ডিলিট|\\bdelete\\b|মোছা)"))) && !has("পরিশোধ|পেমেন্ট|ট্রান্সফার|স্থানান্তর")) {
            val deleted = ledger.transactions.filter { it.deleted }.sortedByDescending { it.deletedAt ?: 0L }
            val named = deleted.filter { scoreName(tokens, it.title) > 0 || (!it.party.isNullOrEmpty() && scoreName(tokens, it.party) > 0) }
            val pick = named.firstOrNull() ?: deleted.firstOrNull() ?: return say(tr("ফিরিয়ে আনার মতো মোছা লেনদেন এখন নেই।"))
            return offer(tr("মোছা লেনদেনটি ফিরিয়ে আনার খসড়া করেছি।"), act("restore-tx", tr("মোছা ফিরিয়ে আনা"),
                listOf(tr("শিরোনাম") to pick.title, tr("পরিমাণ") to fmt(pick.amount), tr("তারিখ") to Dates.format(pick.date)), false, "txId" to pick.id))
        }
        if (has("(পরিশোধ|পেমেন্ট|শোধ)") && has("(বাতিল|মুছ|ডিলিট|\\bcancel\\b|ফেরত\\s*নি|তুলে\\s*নাও|উঠিয়ে|ভুল)") && !has("ফেরত\\s*(দিলাম|দিয়েছি)")) {
            val txs = findTx(tokens, d, null, ctx)
            var pays = txs.flatMap { d.paymentsByTx[it.id] ?: emptyList() }
            if (txs.isEmpty() && has("শেষ|সর্বশেষ|\\blast\\b")) pays = d.paymentsByTx.values.flatten()
            if (amount.poisha != null) pays = pays.filter { it.amount == amount.poisha }
            pays = pays.sortedByDescending { it.createdAt }
            if (pays.isEmpty()) return say(tr("কোন পরিশোধ বাতিল করব বুঝিনি। বাকির নাম বা পরিশোধের পরিমাণ লিখুন।"), "শেষ পরিশোধটা বাতিল করো")
            val p = pays[0]
            val tx = d.txById[p.txId]
            return offer(if (pays.size > 1) tr("{0}টি পরিশোধ মিলেছে — সবচেয়ে সাম্প্রতিকটির খসড়া করেছি।", num(pays.size)) else tr("পরিশোধ বাতিলের খসড়া করেছি।"),
                act("delete-payment", tr("পরিশোধ বাতিল"), listOf(tr("বাকি") to (tx?.let { party(it) } ?: "—"), tr("পরিশোধ") to fmt(p.amount), tr("তারিখ") to Dates.format(p.date)), false, "paymentId" to p.id))
        }
        if (has("(ট্রান্সফার|স্থানান্তর|\\btransfer\\b)") && has("(মুছ|বাতিল|ডিলিট|\\bdelete\\b|\\bcancel\\b|ফিরিয়ে নাও)")) {
            var list = ledger.transfers.filter { !it.deleted }
            if (amount.poisha != null) list = list.filter { it.amount == amount.poisha }
            val named = mentionedWallets(text, ledger.wallets)
            if (named.isNotEmpty()) list = list.filter { t -> named.any { it.id == t.fromWalletId || it.id == t.toWalletId } }
            list = list.sortedByDescending { it.createdAt }
            if (list.isEmpty()) return say(tr("মেলে এমন কোনো ট্রান্সফার পাইনি।"))
            val t = list[0]
            fun name(id: String) = ledger.wallets.find { it.id == id }?.name ?: "—"
            return offer(tr("ট্রান্সফার বাতিলের খসড়া করেছি।"), act("delete-transfer", tr("ট্রান্সফার বাতিল"),
                listOf(tr("থেকে") to name(t.fromWalletId), tr("যাচ্ছে") to name(t.toWalletId), tr("পরিমাণ") to fmt(t.amount), tr("তারিখ") to Dates.format(t.date)), false, "transferId" to t.id))
        }

        // shopping list
        if (has(LISTY) && has("(কী\\s*কী|কি\\s*কি|কী\\s*আছে|কি\\s*আছে|কয়টা|কয়টি|কতগুলো|কত\\s*টাকা|পড়ে\\s*শোনাও|(কী|কি)\\s*কিনতে)") && !has(CREATE)) {
            val open = liveTodos.filter { !it.done }
            if (open.isEmpty()) return answer(tr("কেনার তালিকায় এখন বাকি কিছু নেই।"), listOf("কেনার তালিকায় চাল যোগ করো"))
            val est = open.sumOf { it.estimate ?: 0L }
            return answer(tr("কেনার তালিকায় {0}টি জিনিস বাকি{1}:\n", num(open.size), if (est != 0L) tr(", আনুমানিক {0}", fmt(est)) else "") +
                open.take(10).joinToString("\n") { t ->
                    "• ${t.title}" + (if ((t.qtyMilli ?: 0L) != 0L) " — ${Money.formatQuantity(t.qtyMilli!!)} ${t.unit ?: ""}".trimEnd() else "") +
                        (if ((t.estimate ?: 0L) != 0L) " (≈ ${fmt(t.estimate!!)})" else "")
                }, listOf("কেনার তালিকা খোলো"))
        }
        fun removeTodo(t: Todo) = Draft("todo-delete", tr("তালিকা থেকে বাদ"), mutableListOf(tr("জিনিস") to t.title), linkedMapOf("todoId" to t.id))
        if (has(LISTY) && has("(বাদ|মুছ|সরাও|সরিয়ে|কেটে|\\bremove\\b|\\bdelete\\b)")) {
            if (has("কেনা\\s*(হওয়া|হয়ে\\s*যাওয়া|জিনিস|আইটেম|গুলো)|সব\\s*কেনা")) {
                val done = liveTodos.filter { it.done }.take(12)
                if (done.isEmpty()) return say(tr("তালিকায় কেনা হয়ে যাওয়া কিছু নেই।"))
                val drafts = done.map { removeTodo(it) }
                return Reply(tr("কেনা হয়ে যাওয়া {0}টি জিনিস তালিকা থেকে সরানোর খসড়া করেছি।", num(done.size)), drafts[0], if (drafts.size > 1) drafts else null)
            }
            val hits = liveTodos.filter { scoreName(tokens, it.title) > 0 }
            if (hits.size == 1) return offer(tr("তালিকা থেকে বাদ দেওয়ার খসড়া করেছি।"), removeTodo(hits[0]))
            return say(if (hits.size > 1) tr("একাধিক জিনিস মিলেছে — নামটা আরেকটু স্পষ্ট করুন।") else tr("তালিকায় এই নামে কিছু পাইনি।"),
                *hits.ifEmpty { liveTodos }.take(4).map { "কেনার তালিকা থেকে ${it.title} বাদ দাও" }.toTypedArray())
        }
        if (has("(আবার\\s*কিনতে|কেনা\\s*হয়নি|কিনিনি|কিনি\\s*নাই|টিক\\s*(তুলে|উঠিয়ে)|আনচেক|\\buncheck\\b)")) {
            val done = liveTodos.filter { it.done && it.convertedTxId.isNullOrEmpty() && scoreName(tokens, it.title) > 0 }
            if (done.size == 1) return offer(tr("জিনিসটা আবার “কিনতে হবে” করার খসড়া করেছি।"), Draft("todo-toggle", tr("আবার কিনতে হবে"),
                mutableListOf(tr("জিনিস") to done[0].title, tr("অবস্থা") to tr("কেনা হয়েছে → বাকি")), linkedMapOf("todoId" to done[0].id, "done" to false)))
            if (liveTodos.any { it.done }) return say(tr("কোন জিনিসটা আবার কিনতে হবে? নামটা লিখুন।"), *liveTodos.filter { it.done }.take(4).map { "${it.title} আবার কিনতে হবে" }.toTypedArray())
        }
        if (has("(খরচে|খরচ\\s*হিসে?বে|খরচ\\s*হিসাবে|হিসাবে\\s*তোল|খাতায়\\s*তোল)") && ledger.todos.isNotEmpty()) {
            val todos = ledger.todos.filter { !it.deleted && it.convertedTxId.isNullOrEmpty() && scoreName(tokens, it.title) > 0 }
            if (todos.size == 1) {
                val todo = todos[0]
                val cost = amount.poisha ?: todo.estimate ?: return say(tr("“{0}” কত টাকায় কিনলেন? সংখ্যাটা লিখুন।", todo.title), "${todo.title} খরচে তোলো ৫০০ টাকা")
                val w = pickWallet(tokens, wallets).wallet ?: wallets.find { it.type == "cash" } ?: wallets.firstOrNull()
                val paid = !has("বাকি|ধারে|ধার\\b")
                if (paid && w == null) return say(tr("কোন ওয়ালেট থেকে দিলেন? ওয়ালেটের নাম লিখুন।"))
                val date = extractDate(text, today)
                return offer(tr("কেনার তালিকার আইটেমটি খরচে তোলার খসড়া করেছি।"), act("todo-convert", tr("তালিকা থেকে খরচ"),
                    listOf(tr("আইটেম") to todo.title, tr("পরিমাণ") to fmt(cost), tr("পরিশোধ") to if (paid) tr("{0} থেকে", w!!.name) else tr("বাকি"), tr("তারিখ") to Dates.format(date)),
                    false, "todoId" to todo.id, "walletId" to if (paid) w!!.id else null, "amount" to cost, "paid" to paid, "date" to date))
            }
            if (todos.size > 1) return say(tr("একাধিক আইটেম মিলেছে — নাম আরেকটু স্পষ্ট করুন।"), *todos.take(4).map { "${it.title} খরচে তোলো" }.toTypedArray())
        }

        // budgets
        if (noMoney && has("বাজেট|budget") && has("(কপি|\\bcopy\\b|মতো\\s*(রাখ|কর|বসা)|মতোই|একই\\s*(রাখ|বাজেট)|আগের\\s*মতো)")) {
            val to = if (has("আগামী\\s*মাস|পরের\\s*মাস")) Dates.shiftMonth(currentMonth, 1) else currentMonth
            val from = Dates.shiftMonth(to, -1)
            val total = ledger.budgets.find { it.monthKey == from }?.limit ?: 0L
            val per = ledger.categoryBudgets.count { it.monthKey == from && it.limit > 0 }
            if (total == 0L && per == 0) return say(tr("{0}-এ কোনো বাজেট ছিল না, তাই কপি করার কিছু নেই। বলুন: “এই মাসের বাজেট ৩০০০০ টাকা”।", Dates.monthLabel(from)))
            return offer(tr("গত মাসের বাজেট কপির খসড়া করেছি।"), act("copy-budget", tr("বাজেট কপি"), listOf(tr("থেকে") to Dates.monthLabel(from), tr("যাবে") to Dates.monthLabel(to),
                tr("মাসের সীমা") to if (total != 0L) fmt(total) else tr("নেই"), tr("খাতের সীমা") to tr("{0}টি", num(per))), false, "from" to from, "to" to to))
        }
        if (has("বাজেট|budget") && has("(তুলে|বাতিল|মুছ|বন্ধ|সরিয়ে|\\bremove\\b|ডিলিট)") && amount.poisha == null) {
            val month = monthFromText(lower, today) ?: currentMonth
            val pick = pickCategory(tokens, cats.filter { it.kind == "expense" }).category
            val cat = if (pick != null && scoreName(tokens, pick.name) > 0) pick else null
            return offer(tr("বাজেট তুলে দেওয়ার খসড়া করেছি।"), Draft("budget", tr("বাজেট তোলা"),
                mutableListOf(tr("মাস") to Dates.monthLabel(month), tr("খাত") to (cat?.name ?: tr("মাসের মোট বাজেট")), tr("নতুন সীমা") to tr("নেই")),
                linkedMapOf("monthKey" to month, "categoryId" to cat?.id, "limit" to 0L)))
        }
        if (has("(ব্যালান্স|ব্যালেন্স|\\bbalance\\b)") && has("(ঠিক\\s*কর|সেট|বদলে|বদলাও|করে\\s*দাও|আপডেট|মিলিয়ে)") && amount.poisha != null && mentionedWallets(text, wallets).size == 1) {
            val w = mentionedWallets(text, wallets)[0]
            val current = d.balances[w.id] ?: 0L
            val target = amount.poisha
            if (target == current) return say(tr("{0}-এ এখনই {1} আছে — বদলানোর কিছু নেই।", w.name, fmt(current)))
            return offer(tr("ওয়ালেটের ব্যালান্স মেলানোর খসড়া করেছি (প্রারম্ভিক ব্যালান্স সমন্বয় হবে, কোনো লেনদেন মুছবে না)।"), Draft("wallet-save", tr("ব্যালান্স ঠিক করা"),
                mutableListOf(tr("ওয়ালেট") to w.name, tr("এখন") to fmt(current), tr("হবে") to fmt(target)),
                linkedMapOf("walletId" to w.id, "name" to w.name, "walletType" to w.type, "openingPoisha" to w.openingPoisha + (target - current), "color" to w.color)))
        }

        // questions about the books
        if (noMoney && has("(কোন\\s*(কোন\\s*)?(জিনিস|আইটেম)|আইটেম\\s*অনুযায়ী|ভেঙে\\s*(দেখাও|বলো)|কীসে\\s*কীসে|কিসে\\s*কিসে)")) {
            val pick = pickCategory(tokens, cats).category
            if (pick != null && scoreName(tokens, pick.name) > 0) {
                val rows = Accounting.itemInsights(d, pick.id, viewMonth).take(6)
                if (rows.isEmpty()) return answer(tr("{0}-এ {1}-এ কোনো লেনদেন নেই।", Dates.monthLabel(viewMonth), pick.name))
                return answer("${pick.name} — ${Dates.monthLabel(viewMonth)}:\n" + rows.joinToString("\n") { tr("• {0}: {1} ({2} বার)", it.title, fmt(it.amount), num(it.count)) })
            }
        }
        if (noMoney && has("(কোন|কোথায়|কিসে|কীসে)\\s*(খাতে|ক্যাটাগরিতে|জায়গায়)?\\s*(সবচেয়ে\\s*)?(বেশি|বেশী)|খরচের\\s*(ভাগ|খাত)|খাত\\s*অনুযায়ী") && has("খরচ|টাকা|যাচ্ছে|গেছে|গেল|ভাগ|খাত")) {
            val spend = Accounting.categorySpend(d, viewMonth)
            if (spend.isEmpty()) return answer(tr("{0}-এ এখনো কোনো খরচ লেখা হয়নি।", Dates.monthLabel(viewMonth)))
            val pct = Accounting.largestRemainder(spend.map { it.amount })
            return answer(tr("{0}-এ খরচ সবচেয়ে বেশি গেছে:\n", Dates.monthLabel(viewMonth)) +
                spend.take(4).mapIndexed { i, x -> "• ${d.catById[x.categoryId]?.name ?: tr("অজানা")}: ${fmt(x.amount)} (${num(pct[i])}%)" }.joinToString("\n"),
                listOf("রিপোর্ট দেখাও", "বাজেটের অবস্থা কী"))
        }
        if (noMoney && has("(কত\\s*(টাকা\\s*)?(বাঁচ|বাচ|জম|সঞ্চয়|উদ্বৃত্ত|রইল|থাকল)|উদ্বৃত্ত|ঘাটতি|লাভ\\s*ক্ষতি)") && !has("(কীভাবে|কিভাবে|উপায়|পরামর্শ|মানে)")) {
            val m = Accounting.monthSummary(d, viewMonth)
            val net = m.incomeTotal - m.expenseTotal
            return answer(tr("{0}: আয় {1}, খরচ {2} — {3} {4} (বাকিসহ হিসাব)।", Dates.monthLabel(viewMonth), fmt(m.incomeTotal), fmt(m.expenseTotal), if (net >= 0) tr("উদ্বৃত্ত") else tr("ঘাটতি"), fmt(Math.abs(net))),
                listOf("কোন খাতে সবচেয়ে বেশি খরচ"))
        }
        fun side(t: Tx) = if (t.kind == "income") tr("পাবেন") else tr("দেবেন")
        if (noMoney && has("(দেরি|পেরিয়ে|পার\\s*হয়ে|\\boverdue\\b|মেয়াদ\\s*(শেষ|উত্তীর্ণ))") && has("(বাকি|দেনা|পাওনা|তারিখ)")) {
            val late = Accounting.dueItems(d).filter { it.remaining > 0 && !it.tx.dueDate.isNullOrEmpty() && it.tx.dueDate < today }
            if (late.isEmpty()) return answer(tr("কোনো বাকির তারিখ পেরোয়নি।"))
            return answer(tr("{0}টি বাকির তারিখ পেরিয়ে গেছে:\n", num(late.size)) + late.take(6).joinToString("\n") {
                val days = java.time.temporal.ChronoUnit.DAYS.between(java.time.LocalDate.parse(it.tx.dueDate), java.time.LocalDate.parse(today)).toInt()
                tr("• {0}: {1} — {2} দিন দেরি ({3})", party(it.tx), fmt(it.remaining), num(days), side(it.tx))
            }, listOf("বাকির খাতা খোলো"))
        }
        if (noMoney && has("(আজ|আজকে|আজকের|গতকাল|গতকালের)") && has("(কী\\s*কী|কি\\s*কি|লেনদেন|এন্ট্রি|হিসাবগুলো|পাতা)") && has("(লিখ|দেখাও|বলো|আছে|হয়েছে)") && !has(QUERYISH)) {
            val day = if (has("গতকাল")) Dates.addDays(today, -1) else today
            val rows = d.active.filter { it.date == day }.sortedByDescending { it.createdAt }
            if (rows.isEmpty()) return answer(tr("{0} এখনো কিছু লেখা হয়নি।", if (day == today) tr("আজ") else tr("গতকাল")), listOf("আজ বাজারে ৫০০ টাকা খরচ"))
            return answer(tr("{0} পাতায় {1}টি লেখা:\n", if (day == today) tr("আজকের") else tr("গতকালের"), num(rows.size)) +
                rows.take(10).joinToString("\n") { "• ${it.title}: ${if (it.kind == "expense") "−" else "+"}${fmt(it.amount)}" })
        }
        if (has("(আজ|আজকে|\\btoday\\b|এই\\s*সপ্তাহ|সপ্তাহে|সাত\\s*দিন|৭\\s*দিন|গত\\s*সপ্তাহ|গতকাল)") && has(QUERYISH) && has("খরচ|ব্যয়|আয়|income|expense") && !has("এই\\s*মাস|গত\\s*মাস")) {
            var from = today
            var to = today
            var label = tr("আজ")
            if (has("গতকাল|yesterday")) { from = Dates.addDays(today, -1); to = from; label = tr("গতকাল") }
            else if (has("গত\\s*সপ্তাহ")) { from = Dates.addDays(today, -13); to = Dates.addDays(today, -7); label = tr("গত সপ্তাহে") }
            else if (has("এই\\s*সপ্তাহ|সপ্তাহে|সাত\\s*দিন|৭\\s*দিন")) { from = Dates.addDays(today, -6); label = tr("গত ৭ দিনে") }
            val range = d.active.filter { it.date >= from && it.date <= to }
            return answer(tr("{0} খরচ {1}, আয় {2} ({3}টি এন্ট্রি, বাকিসহ)।", label, fmt(range.filter { it.kind == "expense" }.sumOf { it.amount }),
                fmt(range.filter { it.kind == "income" }.sumOf { it.amount }), num(range.size)), listOf("এই মাসে কত খরচ হলো", "সর্বশেষ ৫টি লেনদেন দেখাও"))
        }
        if (has("(সর্বশেষ|সাম্প্রতিক|\\blatest\\b|\\brecent\\b|শেষ)") && has("(লেনদেন|হিসাব|এন্ট্রি|transactions?)") && has("(দেখাও|দেখান|বলো|\\bবল\\b|লিস্ট|তালিকা|\\bshow\\b)") && !has("মুছ|এডিট|বদল")) {
            val n = (tokens.firstOrNull { it.matches(Regex("\\d+")) }?.toIntOrNull() ?: 5).coerceIn(1, 10)
            val rows = d.active.sortedWith(compareByDescending<Tx> { it.date }.thenByDescending { it.createdAt }).take(n)
            if (rows.isEmpty()) return say(tr("খাতায় এখনো কোনো লেনদেন নেই।"))
            return answer(tr("সর্বশেষ {0}টি লেনদেন:\n", num(rows.size)) + rows.joinToString("\n") { "• ${Dates.format(it.date)} — ${it.title}: ${if (it.kind == "expense") "−" else "+"}${fmt(it.amount)}" },
                listOf("সব লেনদেন দেখাও"))
        }
        if (has("বাজেট") && has("(অবস্থা|কেমন|কতটা|কতটুকু|স্ট্যাটাস|কত\\s*(বাকি|আছে|খরচ))") && amount.poisha == null && !has("তুলে|বাতিল")) {
            val mk = monthFromText(lower, today) ?: currentMonth
            val limit = ledger.budgets.find { it.monthKey == mk }?.limit ?: 0L
            if (limit == 0L) return say(tr("{0}-এর কোনো বাজেট ঠিক করা নেই। বলুন: “এই মাসের বাজেট ৩০০০০ টাকা”।", Dates.monthLabel(mk)))
            val spent = Accounting.monthSummary(d, mk).expenseTotal
            val b = Accounting.budgetState(limit, spent)
            return answer(tr("{0}: বাজেট {1}, খরচ {2} ({3}%)। ", Dates.monthLabel(mk), fmt(limit), fmt(spent), b.percent) +
                (if (b.warning == "full") tr("সীমা ছাড়িয়েছে {0}।", fmt(-b.remaining)) else tr("আর {0} খরচের সুযোগ আছে।", fmt(b.remaining))))
        }
        if (has("ওয়ালেট") && has("(কী\\s*কী|কি\\s*কি|তালিকা|লিস্ট|কয়টা|কয়টি)") && !has(CREATE))
            return answer(tr("ওয়ালেট {0}টি:\n", num(wallets.size)) + wallets.joinToString("\n") { "• ${it.name}: ${fmt(d.balances[it.id] ?: 0)}" } + tr("\nমোট {0}।", fmt(Accounting.totalBalance(ledger, d))))
        if (amount.poisha == null && has("বাকি|দেনা|পাওনা") && has("(কার\\b|কাকে|কে\\b|কত\\s*বাকি|বাকি\\s*কত|মোট\\s*বাকি|কয়টা|কয়টি|তালিকা|লিস্ট)") && !has("শোধ|পরিশোধ|মুছ|বাতিল|নতুন|যোগ|খোল|খুল")) {
            val items = Accounting.dueItems(d).filter { it.remaining > 0 }
            if (items.isEmpty()) return say(tr("এখন কোনো বাকি খোলা নেই।"))
            val t = Accounting.openDueTotals(items)
            return answer(tr("পাবেন {0}, দিতে হবে {1}।\n", fmt(t.receivable), fmt(t.payable)) + items.take(6).joinToString("\n") { "• ${party(it.tx)}: ${fmt(it.remaining)} (${side(it.tx)})" }, listOf("বাকির খাতা খোলো"))
        }
        if (has("(কত|মোট)") && has("(দেনা|দেব|দিতে হবে|পাব|পাওনা)") && !has("শোধ|পরিশোধ")) {
            val t = Accounting.openDueTotals(Accounting.dueItems(d))
            return answer(tr("মোট পাবেন {0} ({1}টি), দিতে হবে {2} ({3}টি)।", fmt(t.receivable), num(t.receivableCount), fmt(t.payable), num(t.payableCount)), listOf("বাকির খাতা খোলো"))
        }

        // search, month, forms, pages
        if (has("(খুঁজ|খোঁজ|সার্চ|\\bsearch\\b|\\bfind\\b)")) {
            val q = tokens.filter { it !in SEARCH_STOP }.joinToString(" ").trim()
            val path = if (q.isNotEmpty()) "/transactions?q=${java.net.URLEncoder.encode(q, "UTF-8").replace("+", "%20")}&scope=all" else "/transactions"
            return offer(if (q.isNotEmpty()) tr("“{0}” দিয়ে সব লেনদেনে খুঁজছি।", q) else tr("লেনদেনের পেজ খুলছি — উপরে খোঁজার ঘর আছে।"), nav(path, if (q.isNotEmpty()) tr("খোঁজা: {0}", q) else tr("লেনদেন")))
        }
        val month = monthFromText(lower, today)
        if (month != null && has(VIEW_VERB) && !has(QUERYISH) && amount.poisha == null) {
            val page = if (has("রিপোর্ট|report")) "/reports" to tr("রিপোর্ট") else if (has("লেনদেন")) "/transactions" to tr("লেনদেন") else if (has("বাজেট")) "/budget" to tr("বাজেট") else "/" to tr("হোম")
            return offer(tr("{0} মাসের {1} খুলছি।", Dates.monthLabel(month), page.second),
                act("month", tr("মাস বদল"), listOf(tr("মাস") to Dates.monthLabel(month), tr("পেজ") to page.second), true, "monthKey" to month, "path" to page.first))
        }
        if (has("(ফর্ম|\\bform\\b|বিস্তারিত|ম্যানুয়াল|নিজে\\s*লিখ)") && has("(খোল|খুল|\\bopen\\b|\\bshow\\b|লিখ|যোগ|দাও|এন্ট্রি|হিসাব|দেখ)")) {
            if (!has("নতুন")) {
                val fw = mentionedWallets(text, allWallets)
                val fc = ledger.categories.filter { scoreName(tokens, it.name) > 0 }
                val ft = liveTodos.filter { scoreName(tokens, it.title) > 0 }
                val fx = findTx(tokens, d, null, ctx)
                fun open(sheet: String, id: String, name: String) = offer(tr("“{0}”-এর ফর্ম খুলছি।", name), act("sheet", tr("ফর্ম খোলা"), listOf(tr("ফর্ম") to name), true, "sheet" to sheet, "id" to id))
                if (has("ওয়ালেট") && fw.size == 1) return open("wallet", fw[0].id, fw[0].name)
                if (has("ক্যাটাগরি|খাত(?!া)") && fc.size == 1) return open("category", fc[0].id, fc[0].name)
                if (has(LISTY) && ft.size == 1) return open("todo", ft[0].id, ft[0].title)
                if (!has("ট্রান্সফার|স্থানান্তর|ওয়ালেট|ক্যাটাগরি") && !has(LISTY) && fx.size == 1) return open("entry", fx[0].id, fx[0].title)
            }
            val extra = ArrayList<Pair<String, Any?>>()
            val label: String
            if (has("ট্রান্সফার|স্থানান্তর")) { extra.add("sheet" to "transfer"); label = tr("ট্রান্সফার ফর্ম") }
            else if (has("ওয়ালেট")) { extra.add("sheet" to "wallet"); label = tr("নতুন ওয়ালেট ফর্ম") }
            else if (has("ক্যাটাগরি")) { extra.add("sheet" to "category"); label = tr("নতুন ক্যাটাগরি ফর্ম") }
            else if (has("কেনার|তালিকা|শপিং")) { extra.add("sheet" to "todo"); label = tr("কেনার তালিকার ফর্ম") }
            else if (has("বাকি|ধার")) { extra.add("sheet" to "entry"); extra.add("direction" to if (has("পাব|পাওনা|receiv")) "receivable" else "payable"); label = tr("বাকির ফর্ম") }
            else if (has("আয়|income")) { extra.add("sheet" to "entry"); extra.add("kind" to "income"); label = tr("আয়ের ফর্ম") }
            else { extra.add("sheet" to "entry"); extra.add("kind" to "expense"); label = tr("নতুন হিসাবের ফর্ম") }
            return offer(tr("{0} খুলছি।", label), act("sheet", label, listOf(tr("ফর্ম") to label), true, *extra.toTypedArray()))
        }
        if (has(VIEW_VERB) && !has(QUERYISH) && !has(CREATE) && amount.poisha == null) {
            val page = PAGES.find { lower.has(it.first) }
            if (page != null) {
                var path = page.second
                if (path == "/transactions") {
                    val f = if (has("আয়|income")) "income" else if (has("খরচ|expense")) "expense" else if (has("বাকি|\\bdue\\b")) "due" else ""
                    val params = ArrayList<String>()
                    if (f.isNotEmpty()) params.add("filter=$f")
                    if (has("(সব\\s*সময়|সব\\s*মাস|সবগুলো|all\\s*time)")) params.add("scope=all")
                    val cat = pickCategory(tokens, ledger.categories).category
                    if (f.isEmpty() && cat != null && scoreName(tokens, cat.name) > 0) params.add("cat=${cat.id}")
                    val w = mentionedWallets(text, allWallets)
                    if (w.size == 1) params.add("wallet=${w[0].id}")
                    if (params.isNotEmpty()) path += "?" + params.joinToString("&")
                }
                return offer(tr("{0} খুলছি।", tr(page.third)), nav(path, tr(page.third)))
            }
        }
        return null
    }

    class Extras(val text: String, val dueDate: String?, val note: String?, val removed: String, val priority: String?)

    fun pullExtras(text: String, today: String): Extras {
        var t = Money.normalizeDigits(text)
        var note: String? = null
        var dueDate: String? = null
        val removed = ArrayList<String>()
        var priority: String? = null
        if (t.has("(কেনার\\s*তালিকা|তালিকায়|লিস্টে|শপিং)")) {
            if (t.has("কম\\s*জরুরি|গুরুত্ব\\s*কম|পরে\\s*কিনলেও\\s*চলবে")) { priority = "low"; t = t.replace(rx("কম\\s*জরুরি|গুরুত্ব\\s*কম|পরে\\s*কিনলেও\\s*চলবে"), " ") }
            else if (rx("জরুরি|\\burgent\\b|খুব\\s*দরকারি", true).containsMatchIn(t)) { priority = "high"; t = t.replace(rx("জরুরি(?:ভাবে)?|\\burgent\\b|খুব\\s*দরকারি", true), " ") }
        }
        val n = rx("(?:^|\\s)(?:নোট|note)\\s*[:：-]?\\s*(.+)$", true).find(t)
        if (n != null) {
            note = n.groupValues[1].trim().take(200).ifEmpty { null }
            if (note != null) removed.add(t.substring(n.range.first).trim())
            t = t.substring(0, n.range.first).trim()
        }
        if (rx("বাকি|ধার|baki|dhar|দেব|দিব|দেবো|শোধ|ফেরত|পাব", true).containsMatchIn(t)) {
            val due = duePhrase(t, today)
            if (due != null) { dueDate = due.first; removed.add(due.second); t = t.replaceFirst(due.second, " ") }
        }
        return Extras(t.replace(Regex("\\s{2,}"), " ").trim().ifEmpty { text }, dueDate, note, removed.joinToString(" "), priority)
    }

    fun attachExtras(reply: Reply, ex: Extras): Reply {
        if (ex.removed.isNotEmpty()) reply.suggest = reply.suggest?.map { "$it ${ex.removed}" }
        for (dr in reply.all) {
            if (dr.type == "todo-add" && ex.priority != null) {
                dr.p["priority"] = ex.priority
                dr.lines.add(tr("অগ্রাধিকার") to if (ex.priority == "high") tr("জরুরি") else tr("কম জরুরি"))
                continue
            }
            if (dr.type != "add") continue
            if (ex.dueDate != null && !dr.bool("paid")) { dr.p["dueDate"] = ex.dueDate; dr.lines.add(tr("শেষ তারিখ") to Dates.format(ex.dueDate)) }
            if (ex.note != null) { dr.p["note"] = ex.note; dr.lines.add(tr("নোট") to ex.note) }
        }
        return reply
    }
}

/* ---------------- dialogue.ts: the conversation around single sentences ---------------- */

data class DialogueState(val pendingText: String? = null, val pendingNeed: String? = null, val lastQuery: String? = null, val lastEntry: String? = null)
class Turn(val said: String, val reply: Reply, val state: DialogueState)

object Dialogue {
    private const val YES = "^(হ্যাঁ|হা|হ্যা|জি|জী|ঠিক\\s*আছে|ঠিক|আচ্ছা|ওকে|হুম|করো|করে\\s*দাও|করুন|নিশ্চিত|নিশ্চিত\\s*করো|দাও|ok|okay|yes|ha|ji|thik\\s*ache|koro|confirm)[\\s।.!]*$"
    private const val NO = "^(না|নাহ|থাক|বাতিল|বাতিল\\s*করো|বাদ\\s*দাও|দরকার\\s*নেই|লাগবে\\s*না|no|na|cancel|thak|batil)[\\s।.!]*$"
    fun yesNo(text: String): String? {
        val t = nfc(text.trim())
        return if (rx(YES, true).containsMatchIn(t)) "yes" else if (rx(NO, true).containsMatchIn(t)) "no" else null
    }

    private const val MONTH_SCOPE = "(গত|এই|চলতি|আগের|আগামী)\\s*(মাস|সপ্তাহ)(ে|ের|টায়)?|আজকে|আজ|গতকাল|(জানুয়ারি|জানুয়ারী|ফেব্রুয়ারি|ফেব্রুয়ারী|মার্চ|এপ্রিল|জুন|জুলাই|আগস্ট|আগষ্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর)(ে|ের|তে)?(\\s*মাস(ে|ের)?)?"
    private const val WALLET_ALIAS = "(বিকাশ|নগদ|রকেট|ব্যাংক|ক্যাশ|bkash|nagad|rocket|bank|cash)(ে|এ|তে|য়|ের|র)?"

    fun resolve(input: String, state: DialogueState, ledger: Ledger, fix: Boolean = true): String {
        val t = Money.normalizeDigits(if (fix) nfc(input) else input).trim()
        val toks = Assistant.tokenize(t)
        val wallets = ledger.wallets.filter { !it.archived }
        val cats = ledger.categories.filter { !it.archived }
        if (state.lastEntry != null && rx("^(আবার|আরেকবার|আরও\\s*একবার|একই(\\s*জিনিস)?|same|abar)(\\s*(করো|দাও|লেখো|লিখো|again))?[\\s।.!]*$", true).containsMatchIn(t)) return state.lastEntry
        val pending = state.pendingText
        if (pending != null && toks.size <= 4) {
            val amount = Assistant.extractAmount(t, fix)
            if (state.pendingNeed == "amount" && amount.poisha != null) return "$pending $t" + (if (rx("টাকা|taka|tk|৳", true).containsMatchIn(t)) "" else " টাকা")
            if (state.pendingNeed == "wallet") {
                val w = Assistant.mentionedWallets(t, wallets)
                if (w.size == 1) return "$pending ${w[0].name}"
            }
            if (state.pendingNeed == "category") {
                val c = Assistant.pickCategory(toks, cats).category
                if (c != null && Assistant.scoreName(toks, c.name) > 0) return "$pending (${c.name})"
            }
        }
        if (state.lastQuery != null && toks.size <= 5 && Assistant.extractAmount(t, fix).poisha == null) {
            val lead = rx("^(?:আর|এবং|ar|and)\\s+(.+?)[\\s?？।]*$", true).find(t)
            val body = (lead?.groupValues?.get(1) ?: t.replace(rx("[\\s?？।]+$"), "")).trim()
            val hasMonth = body.has(MONTH_SCOPE)
            val hasWallet = Assistant.mentionedWallets(body, wallets).isNotEmpty()
            val catToks = Assistant.tokenize(body)
            val hasCat = cats.any { Assistant.scoreName(catToks, it.name) > 0 }
            val rest = body.replace(rx(MONTH_SCOPE), " ").replace(rx(WALLET_ALIAS, true), " ")
            val restToks = Assistant.tokenize(rest).filter { x -> cats.none { Assistant.scoreName(listOf(x), it.name) > 0 } && wallets.none { x in Assistant.nameTokens(it.name) } }
            if ((lead != null || t.endsWith("?") || toks.size <= 2) && (hasMonth || hasWallet || hasCat) && restToks.isEmpty()) {
                var prev: String = state.lastQuery
                if (hasMonth) prev = prev.replace(rx(MONTH_SCOPE), " ")
                if (hasWallet) {
                    prev = prev.replace(rx(WALLET_ALIAS, true), " ")
                    for (w in ledger.wallets) prev = prev.split(w.name).joinToString(" ")
                }
                if (hasCat) prev = prev.split(Regex("\\s+")).filter { word -> word.isNotEmpty() && cats.none { Assistant.scoreName(Assistant.tokenize(word), it.name) > 0 } }.joinToString(" ")
                return "$body $prev".replace(Regex("\\s{2,}"), " ").trim()
            }
        }
        return t
    }

    fun converse(input: String, ledger: Ledger, d: Derived, state: DialogueState, today: String = Dates.today(), ctx: Context? = null, override: Guess? = null, fix: Boolean = true): Turn {
        val said = resolve(input, state, ledger, fix)
        val reply = Assistant.parse(said, ledger, d, today, ctx, override, fix)
        val next = state.copy(
            pendingText = if (reply.ask != null) said else null, pendingNeed = reply.ask,
            lastQuery = if (reply.answer) said else if (reply.all.isNotEmpty()) null else state.lastQuery,
        )
        return Turn(said, reply, next)
    }

    /** hybrid.ts: is the small model unsure enough to ask the big one? */
    fun needsSecondOpinion(turn: Turn): Boolean {
        val r = turn.reply
        if (r.confidence == null || r.intent == null) return false
        if ((r.drafts?.size ?: 0) > 1) return false
        if (Learned.intent(turn.said) != null) return false
        return r.confidence!! < 0.5
    }

    fun starters(page: String = "/"): List<String> {
        val all = AssistantData.json["starters"] as Map<*, *>
        val key = all.keys.map { it as String }.firstOrNull { it != "/" && page.startsWith(it) } ?: "/"
        return (all[key] as List<*>).map { it as String }
    }
}
