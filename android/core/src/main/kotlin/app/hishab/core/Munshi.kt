package app.hishab.core

import java.math.BigDecimal
import java.text.Normalizer

/**
 * মুনশি, the offline assistant. A rule parser written for the app (it is NOT a line-by-line port of
 * the web's assistant.ts/agent.ts). It only ever proposes; the user confirms before anything is written.
 */
data class Sketch(
    val type: String,                 // expense income payable receivable todo todo-edit pay-due navigate insight settings backup answer negated foreign ask-amount unknown
    val amount: Long? = null,
    val title: String = "",
    val categoryId: String? = null,
    val walletId: String? = null,
    val date: String = "",
    val party: String? = null,
    val target: String? = null,       // route, setting "key=value", todo id, category id
    val qtyMilli: Long? = null,
    val unit: String? = null,
    val priority: String? = null,
    val text: String = "",            // what Munshi says
)

object Munshi {
    private fun n(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC)
    private fun words(s: String) = n(s).split(' ').filter { it.isNotEmpty() }.toSet()

    private val NUMBERS: Map<String, BigDecimal> = buildMap {
        fun put(v: String, names: String) = words(names).forEach { put(it, BigDecimal(v)) }
        put("1", "এক ek ak"); put("2", "দুই দু dui du"); put("3", "তিন tin teen"); put("4", "চার char chaar"); put("5", "পাঁচ পাচ pach panch paanch")
        put("6", "ছয় ছ choy chhoy"); put("7", "সাত saat sat"); put("8", "আট aat at"); put("9", "নয় noy"); put("10", "দশ dosh")
        put("11", "এগারো এগার egaro"); put("12", "বারো বার baro"); put("13", "তেরো তের tero"); put("14", "চৌদ্দ choddo"); put("15", "পনেরো পনের ponero poner")
        put("16", "ষোল ষোলো sholo"); put("17", "সতেরো সতের sotero"); put("18", "আঠারো আঠার atharo"); put("19", "উনিশ unish"); put("20", "বিশ কুড়ি bish kuri")
        put("22", "বাইশ baish"); put("25", "পঁচিশ পচিশ pochish"); put("30", "ত্রিশ তিরিশ trish tirish"); put("35", "পঁয়ত্রিশ poytrish"); put("40", "চল্লিশ chollish")
        put("45", "পঁয়তাল্লিশ poytallish"); put("50", "পঞ্চাশ ponchash poncash"); put("55", "পঞ্চান্ন"); put("60", "ষাট shat"); put("65", "পঁয়ষট্টি"); put("70", "সত্তর sottor")
        put("75", "পঁচাত্তর pochattor"); put("80", "আশি ashi"); put("85", "পঁচাশি"); put("90", "নব্বই nobboi"); put("95", "পঁচানব্বই")
        put("1.5", "দেড় দেড der ded"); put("2.5", "আড়াই আড়াই আরাই arai adai araai")
    }
    private val MULT: List<Pair<String, Long>> = listOf("হাজার" to 1000L, "hajar" to 1000L, "hazar" to 1000L, "thousand" to 1000L,
        "লাখ" to 100000L, "লক্ষ" to 100000L, "lakh" to 100000L, "lac" to 100000L, "কোটি" to 10000000L, "koti" to 10000000L, "crore" to 10000000L,
        "শত" to 100L, "শো" to 100L, "শ" to 100L, "hundred" to 100L, "sho" to 100L, "so" to 100L, "shoo" to 100L, "shoto" to 100L).map { n(it.first) to it.second }
    private val MULT_WORD = MULT.toMap() + mapOf("k" to 1000L)
    private val MODIFIER = mapOf(n("সাড়ে") to "0.5", n("সাড়ে") to "0.5", "sare" to "0.5", "share" to "0.5", "sharey" to "0.5",
        n("পৌনে") to "-0.25", "poune" to "-0.25", n("সোয়া") to "0.25", "soa" to "0.25", "showa" to "0.25")
    private val MONEY_WORD = words("টাকা টাকার টাকায় টাকাই টাহা taka tk takar takay bdt ৳")
    private val QUANTITY_WORD = words("কেজি কেজির লিটার হালি ডজন টা টি টায় জন তারিখ তারিখে দিন মাস গ্রাম পিস kg kgs litre liter ta ti jon tarikh din mas gram pcs dozon hali")
    private val FOREIGN = Regex(n("ডলার|dollar|\\busd\\b|\\$|ইউরো|\\beuro|€|পাউন্ড স্টার্লিং|পাউন্ড পাঠ|pound sterling|\\bpound\\b|\\bgbp\\b|£|রিয়াল|রিয়েল|riyal|\\bsar\\b|রুপি|rupee|rupi|\\binr\\b|₹|দিরহাম|dirham|রিংগিত|ringgit|দিনার|\\bdinar|ইয়েন|\\byen\\b"), RegexOption.IGNORE_CASE)

    /** Lower-case, ASCII digits, numbers split from attached words ("৫০০টাকা", "5k"). */
    fun tokens(input: String): List<String> {
        var s = Money.normalizeDigits(n(input)).lowercase()
        s = s.replace(Regex("(?<=\\d),(?=\\d)"), "")
        s = s.replace("৳", " টাকা ")
        s = s.replace(Regex("(\\d+(?:\\.\\d+)?)"), " $1 ")
        return s.split(Regex("[\\s,;:!?।\"'()\\-]+")).map { it.trim('.') }.filter { it.isNotEmpty() }
    }

    /** "আড়াইশ" → [2.5, ×100]; "পাঁচশো" → [5, ×100]. */
    private fun splitFused(t: String): Pair<BigDecimal?, Long>? {
        for ((suffix, m) in MULT) {
            if (!t.endsWith(suffix) || t.length <= suffix.length) continue
            val head = t.dropLast(suffix.length)
            val v = NUMBERS[head] ?: mapOf("ak" to BigDecimal.ONE, "pac" to BigDecimal(5), n("পাঁ") to BigDecimal(5), n("এক্") to BigDecimal.ONE)[head] ?: continue
            return v to m
        }
        return null
    }

    data class Amount(val poisha: Long, val start: Int, val end: Int, val marked: Boolean, val quantity: Boolean)

    fun amounts(tok: List<String>): List<Amount> {
        val out = ArrayList<Amount>()
        var i = 0
        while (i < tok.size) {
            val start = i
            var total = BigDecimal.ZERO
            var cur: BigDecimal? = null
            var mod: BigDecimal? = null
            var strong = false // digits, a multiplier or a fraction word: certainly a number
            while (i < tok.size) {
                val t = tok[i]
                val digit = if (t[0] in '0'..'9') t.toBigDecimalOrNull() else null
                val word = NUMBERS[t]
                val mult = MULT_WORD[t]
                val fused = if (digit == null && word == null && mult == null) splitFused(t) else null
                if (digit != null) { if (cur != null) { if (cur.remainder(BigDecimal(100)).signum() == 0 && digit < BigDecimal(100) && cur.signum() > 0) cur += digit else break } else cur = digit; strong = true }
                else if (MODIFIER[t] != null) mod = BigDecimal(MODIFIER[t])
                else if (word != null) { cur = (cur ?: BigDecimal.ZERO) + word + (mod ?: BigDecimal.ZERO); mod = null; if (word.scale() > 0 || word >= BigDecimal(20)) strong = true }
                else if (mult != null && (cur != null || mult >= 100 && t != "so" && t != "sho" && t != n("শ") || mod != null)) {
                    val base = (cur ?: BigDecimal.ONE) + (mod ?: BigDecimal.ZERO); mod = null; strong = true
                    if (mult == 100L) cur = base * BigDecimal(100) else { total += base * BigDecimal(mult); cur = null }
                } else if (fused != null) {
                    val base = fused.first!! + (mod ?: BigDecimal.ZERO); mod = null; strong = true
                    if (fused.second == 100L) cur = (cur ?: BigDecimal.ZERO) + base * BigDecimal(100) else { total += base * BigDecimal(fused.second); cur = null }
                } else break
                i++
            }
            if (i == start) { i++; continue }
            val value = total + (cur ?: BigDecimal.ZERO)
            val next = tok.getOrNull(i)
            val prev = tok.getOrNull(start - 1)
            val marked = next in MONEY_WORD || prev in MONEY_WORD
            if (value.signum() > 0 && (strong || marked)) {
                val poisha = value.movePointRight(2)
                if (poisha <= BigDecimal(99_999_999_999_99L)) out.add(Amount(poisha.toLong(), start, i, marked, next in QUANTITY_WORD))
            }
        }
        return out
    }

    private fun pick(list: List<Amount>) = list.lastOrNull { it.marked } ?: list.lastOrNull { !it.quantity }

    private fun rx(p: String) = Regex(n(p))
    // Verb and negation patterns are matched against the space-joined tokens, padded with spaces.
    private val NEG = rx(" (করিনি|করিনাই|করি নি|করি নাই|হয়নি|হয় নি|হয় নাই|হয়নাই|দিইনি|দেইনি|দিনি|দিই নি|দেই নি|দিই নাই|দেই নাই|দিলাম না|দেইনাই|লাগেনি|লাগে নি|লাগে নাই|কিনিনি|কিনি নি|কিনি নাই|কিনলাম না|খাইনি|পাইনি|পাই নি|পাই নাই|পাইনাই|পাঠাইনি|নেইনি|নিইনি|দেয়নি|দেয় নি|দেয় নাই|korini|kori ni|kori nai|korinai|hoyni|hoy ni|hoy nai|dei ni|deini|dei nai|dini|diini|dilam na|lageni|lage nai|kinini|kini nai|kinlam na|paini|pai ni|pai nai|dey nai|deyni|pailam na|pelam na|paelam na|peyechi ni|পেলাম না|পাইলাম না|পেলাম নাই|পাইলাম নাই) ")
    private val DONT = rx("(লিখো না|লিখবে না|লিখবেন না|যোগ করো না|যোগ কোরো না|যোগ করবেন না|রেখো না|likho na|add koro na|add korona|jog koro na|save koro na|don't|do not)")
    private val BOUGHT = rx("(কিনলাম|কিনেছি|কিনছি|কিনে|নিলাম|নিয়েছি|খেলাম|খেয়েছি|kinlam|kinechi|kinsi|nilam|khelam)")
    private val DUE = rx("(বাকি|বাকী|ধার|হাওলাত|পাওনা|দেনা|ঋণ|কর্জ|bakee|baki|dhar |dhare|haolat|hawlat|paona|paowna|dena |karz|karj|kharz)")
    private val RECEIVABLE = rx(" (পাব|পাবো|পাওনা|পাইবো|পামু|pabo|pab|paona|paowna|pamu) |(ধার|হাওলাত|কর্জ) (দিলাম|দিয়েছি|দিছি|দিলুম)|(dhar|haolat) (dilam|diyechi|disi|dichi)|বাকিতে (বিক্রি|বেচ|দিলাম)|baki(te)? (bikri|bech|dilam)|আমার কাছ থেকে .*(ধার|বাকি)|amar kach theke .*(dhar|baki)| (বাকি|baki) (নিল|nil|nilo) |বাকিতে .*(বিক্রি|বেচ)|baki(te)? .*(bikri|bech)")
    private val PAYABLE = rx(" (পাবে|পাইবে|পাবেন|দেব|দেবো|দিব|দিবো|দিমু|pabe|paben|debo|dibo|dimu) |(দিতে হবে|dite hobe|dite hbe)|(ধার|হাওলাত|কর্জ) (নিলাম|নিয়েছি|নিছি|করলাম|করেছি|আনলাম)|(dhar|haolat) (nilam|niyechi|nisi|korlam|anlam)|(karz|karj|kharz) (korlam|nilam|niyechi|korechi)")
    private val SETTLE = rx("(শোধ|পরিশোধ|ফেরত|shodh|shod |porishodh|ferot|ferat|মিটিয়ে|mitiye|sodh|fere |ফিরিয়ে|বাকির টাকা দিয়ে|bakir taka diye)")
    private val GIVE = rx(" (দিলাম|দিয়েছি|দিছি|দিয়ে দিলাম|দিলুম|পাঠালাম|পাঠাইলাম|পাঠিয়েছি|করলাম খরচ|dilam|diyechi|diyesi|disi|dichi|pathalam|pathaisi|pathiyechi) ")
    private val GOT = rx("(পেলাম|পেয়েছি|পাইলাম|পাইছি|পেয়ে গেলাম|পেইছি| এলো |এসেছে|আসলো|আসছে|ঢুকলো|ঢুকছে|ঢুকেছে|জমা হলো|বিক্রি|বেচলাম|বেচে|pelam|peyechi|pailam|paisi|paichi|paelam|paelm|peyesi| elo |esheche|aslo|asche|dhuklo|dhukse|bikri|bechlam|beche |received|(কাছ থেকে|কাছে থেকে|kach theke|kache theke) .*(নিলাম|নিলুম|nilam|nilum))")
    private val TO_ME = rx("(আমাকে|আমারে|amake|amare) .*(দিল|দিলো|দিলেন|দিয়েছে|দিছে|পাঠাল|পাঠালো|পাঠিয়েছে|পাঠাইছে|dilo|dilen|diyeche|dise|pathalo|pathiyeche|pathaise)|(পাঠিয়েছে|পাঠাইছে|পাঠালো|pathiyeche|pathaise|pathalo) |(থেকে|theke) .*(দিল|দিলো|দিয়েছে|dilo|diyeche) | (দিল|দিলো|দিলেন|dilo|dilen) | (পাঠাল|পাঠালেন|pathal|pathalen) ")
    private val SPEND = rx("(খরচ|বাজার করলাম|bazar korlam|কিনলাম|কিনেছি|খেলাম|খেয়েছি|লাগলো|লাগল|লেগেছে|গেলো|গেল |গেছে|khoroch|khorcha|kharoch|kinlam|kinechi|khelam|laglo|lagse|gelo|geche|spent)")
    private val EARN_NOUN = rx("(আয়|ইনকাম|বেতন|মাইনে|উপার্জন|উপহার পেল|income|salary|beton|betan| ay )")

    private val CATEGORY_WORDS: List<Pair<String, Regex>> = listOf(
        "বেতন" to "বেতন|মাইনে|salary|beton|betan", "ব্যবসা ও ফ্রিল্যান্স" to "ব্যবসা|ফ্রিল্যান্স|বিক্রি|বেচ|client|freelanc|byabsa|babsha|bikri|bechlam|project",
        "উপহার ও অন্যান্য আয়" to "উপহার পেল|সালামি|বকশিশ|salami|bonus|বোনাস", "মাছ ও মাংস" to "মাছ|মাংস|মুরগি|ইলিশ|গরুর|খাসি|mach |mas kin|mangsho|mangso|murgi|chicken|ilish",
        "বাজার সদাই" to "বাজার|সদাই|চাল|ডাল|তেল|সবজি|শাক|ডিম|দুধ|আলু|পেঁয়াজ|মুদি|bazar|bajar|chal |chaal|dal |sobji|dim |dudh|alu |peyaj|grocery",
        "যাতায়াত ও ভাড়া" to "রিকশা|রিক্সা|বাস ভাড়া|বাসে|সিএনজি|উবার|পাঠাও|ট্রেন|যাতায়াত|গাড়ি ভাড়া|পেট্রোল|rickshaw|riksha|bus |cng|uber|pathao|train|vara|bhara|petrol",
        "মাসিক বিল" to "বিদ্যুৎ|কারেন্ট|গ্যাস|পানির বিল|বাসা ভাড়া|বাড়ি ভাড়া|current bill|electric|gas bill|basa vara|basa bhara|bill",
        "মোবাইল ও ইন্টারনেট" to "মোবাইল|রিচার্জ|ইন্টারনেট|ওয়াইফাই|ফোন|recharge|mobile|internet|wifi|flexiload|ফ্লেক্সি",
        "স্বাস্থ্য" to "ওষুধ|ঔষধ|ডাক্তার|হাসপাতাল|চিকিৎসা|osudh|oshudh|doctor|daktar|medicine|hospital",
        "শিক্ষা" to "স্কুল|কলেজ|বই|টিউশন|কোচিং|পড়া|school|college|boi |tuition|coaching",
        "পোশাক" to "জামা|কাপড়|শার্ট|প্যান্ট|শাড়ি|জুতা|jama|kapor|shirt|pant|sharee|saree|juta",
        "বিনোদন" to "সিনেমা|ঘুরতে|বেড়াতে|cinema|movie|netflix|ghurte",
    ).map { it.first to rx(it.second) }

    private fun categoryFor(padded: String, kind: String, l: Ledger): Category? {
        val cats = l.categories.filter { !it.archived && it.kind == kind }
        cats.firstOrNull { padded.contains(n(it.name).lowercase()) }?.let { return it } // user's own names first
        for ((name, re) in CATEGORY_WORDS) if (re.containsMatchIn(padded)) cats.firstOrNull { n(it.name) == n(name) }?.let { return it }
        return null
    }
    private fun named(l: Ledger, kind: String, name: String) = l.categories.firstOrNull { !it.archived && it.kind == kind && n(it.name) == n(name) }
    private fun fallback(l: Ledger, kind: String) = named(l, kind, if (kind == "income") "উপহার ও অন্যান্য আয়" else "অন্যান্য") ?: l.categories.first { !it.archived && it.kind == kind }

    private fun walletFor(padded: String, l: Ledger): Wallet? {
        val wallets = l.wallets.filter { !it.archived }
        wallets.firstOrNull { padded.contains(" " + n(it.name).lowercase()) }?.let { return it }
        val type = when {
            rx("বিকাশ|bkash|bikash").containsMatchIn(padded) -> "bkash"
            rx("রকেট|rocket").containsMatchIn(padded) -> "rocket"
            rx("ব্যাংক|bank").containsMatchIn(padded) -> "bank"
            rx("নগদে|ক্যাশ|হাতে|cash|hate ").containsMatchIn(padded) -> "cash"
            padded.contains("nagad") -> "nagad"
            else -> return null
        }
        return wallets.firstOrNull { it.type == type }
    }

    private fun dateFor(padded: String, today: String): String = when {
        rx("গত পরশু| পরশু|porshu|porsu").containsMatchIn(padded) -> Dates.addDays(today, -2)
        rx("গতকাল|গত কাল| কাল |কালকে|gotokal|goto kal| kal |kalke|yesterday").containsMatchIn(padded) && !padded.contains(n("আগামী")) -> Dates.addDays(today, -1)
        else -> Regex(n(" (\\d{1,2}) (তারিখ|tarikh)")).find(padded)?.let { m ->
            Dates.parse(today.take(8) + m.groupValues[1].padStart(2, '0'))?.toString()
        } ?: today
    }

    private val FILLER = words("আজ আজকে আজকের গতকাল কাল কালকে পরশু গত টাকা টাকার tk taka দিয়ে দিলাম দিয়েছি দিছি দিল দিলো পেলাম পেয়েছি পাইলাম পাইছি খরচ করলাম করেছি হলো হল হয়েছে লাগলো লাগল গেলো গেল কিনলাম কিনেছি নিলাম খেলাম জন্য বাবদ থেকে তে এ আমি আমার আমাকে মোট বাকি বাকিতে ধার ধারে আয় aj ajke gotokal kal dilam diyechi pelam peyechi khoroch korlam holo laglo gelo kinlam nilam khelam er e te theke jonno ami amar baki dhar")

    private fun titleFor(tok: List<String>, used: List<Amount>): String {
        val drop = used.flatMap { it.start until it.end }.toSet()
        return tok.filterIndexed { i, t -> i !in drop && t !in FILLER && t[0] !in '0'..'9' }.take(4).joinToString(" ").take(80)
    }

    private fun party(tok: List<String>): String? {
        for ((i, t) in tok.withIndex()) {
            val next = tok.getOrNull(i + 1)
            if (next == n("কাছে") || next == n("কাছ") || next == "kache" || next == "kach" || next == n("থেকে") || next == "theke") {
                val name = t.removeSuffix(n("ের")).removeSuffix(n("র")).removeSuffix("er")
                if (name.length > 1 && name !in FILLER && !name[0].isDigit()) return name
            }
            if (t.length > 2 && t.endsWith(n("কে")) && t !in FILLER) return t.removeSuffix(n("কে"))
            if (t.length > 3 && t.endsWith("ke") && t !in FILLER && t != "amake") return t.removeSuffix("ke")
        }
        return null
    }

    private fun say(bn: String, en: String) = if (I18n.isEn) en else bn

    fun parse(input: String, l: Ledger, today: String = Dates.today()): Sketch {
        val tok = tokens(input)
        if (tok.isEmpty()) return Sketch("unknown", text = say("কিছু লিখুন।", "Write something."))
        val p = " " + tok.joinToString(" ") + " "
        val all = amounts(tok)
        val amt = pick(all)
        val date = dateFor(p, today)
        fun has(re: String) = rx(re).containsMatchIn(p)

        command(p, l, amt, all, tok, today)?.let { return it }

        if (DONT.containsMatchIn(p)) return Sketch("negated", text = say("ঠিক আছে, কিছু লিখলাম না।", "All right, nothing was written."))
        val negated = NEG.containsMatchIn(p)
        // "কিনলাম কিন্তু টাকা দিইনি" is a due, not a denial
        val unpaidPurchase = negated && has("(দিইনি|দেইনি|দিনি|দেই নি|দিই নি|দেই নাই|dei ni|deini|dini|dei nai)") && (BOUGHT.containsMatchIn(p) || has("(বাকি|baki)"))
        if (negated && !unpaidPurchase) return Sketch("negated", text = say("এটা “হয়নি” বলছেন, তাই কোনো হিসাব লিখলাম না।", "You said it did not happen, so nothing was written."))

        if (FOREIGN.containsMatchIn(p) && (amt == null || !amt.marked))
            return Sketch("foreign", date = date, text = say("খাতা শুধু টাকায় রাখা হয়। টাকায় কত হয়েছে লিখুন।", "The books are kept in taka only. Tell me the amount in taka."))

        val due = DUE.containsMatchIn(p) || unpaidPurchase || has("(কাছ|কাছে|kache|kach) .* (পাই|pai) ") || has(" (পাব|পাবো|পাবে|দেব|দেবো|pabo|pabe|debo) |দিতে হবে|dite hobe")
        if (due && SETTLE.containsMatchIn(p)) return Sketch("pay-due", amt?.poisha, party = party(tok), target = "dues", date = date,
            text = say("বাকির খাতা থেকে ঠিক বাকিটা বেছে পরিশোধ লিখুন।", "Pick the due in the dues book and record the payment."))
        if (amt == null) {
            if (due || SPEND.containsMatchIn(p) || GIVE.containsMatchIn(p) || GOT.containsMatchIn(p))
                return Sketch("ask-amount", date = date, text = say("কত টাকা?", "How much?"))
            return Sketch("unknown", text = say("বুঝতে পারিনি। যেমন লিখুন: “আজ বাজারে ৫০০ টাকা খরচ”।", "I did not understand. Try: “spent 500 taka at the bazaar”."))
        }
        val wallet = walletFor(p, l)?.id
        val title = titleFor(tok, all)

        if (due) {
            val receivable = has("(কাছ|কাছে|kache|kach) .* (পাই|pai) ") || has("(আমার|amar) .*(কাছ|কাছে|kache|kach) .*(পাবে|পাবো|pabe|pabo)") || !unpaidPurchase && RECEIVABLE.containsMatchIn(p) && !has(" (পাবে|pabe) ") ||
                !unpaidPurchase && !PAYABLE.containsMatchIn(p) && has("পাওনা|paona")
            val kind = if (receivable) "income" else "expense"
            // a loan never asks for a category
            val cat = categoryFor(p, kind, l) ?: (if (receivable) fallback(l, kind) else named(l, kind, "দোকান বাকি") ?: fallback(l, kind))
            return Sketch(if (receivable) "receivable" else "payable", amt.poisha, title, cat.id, null, date, party(tok))
        }

        val income = when {
            has("(বিল|bill) .*(আসলো|আসছে|এসেছে|aslo|asche|elo)") -> false
            TO_ME.containsMatchIn(p) -> true
            GOT.containsMatchIn(p) -> true
            GIVE.containsMatchIn(p) || SPEND.containsMatchIn(p) -> false
            else -> EARN_NOUN.containsMatchIn(p)
        }
        val kind = if (income) "income" else "expense"
        val cat = categoryFor(p, kind, l) ?: fallback(l, kind)
        return Sketch(kind, amt.poisha, title.ifEmpty { cat.name }, cat.id, wallet, date, party(tok))
    }

    /** Questions and app commands (Bangla and Banglish). */
    private fun command(p: String, l: Ledger, amt: Amount?, all: List<Amount>, tok: List<String>, today: String): Sketch? {
        fun has(re: String) = rx(re).containsMatchIn(p)
        val d = Derived(l)
        val money = { v: Long -> Money.format(v) }
        // shopping list
        if (!has("বাকি|baki|লেনদেন|lenden") && has("তালিকা|ফর্দ|talika|talikay|shopping list|fordo|kinte hobe|কিনতে হবে|list e |লিস্ট")) {
            val bare = p.replace(rx("এর | টা | টি "), " ")
            val existing = l.todos.filter { !it.deleted && !it.done }.firstOrNull { bare.contains(n(it.title).lowercase()) }
            val qty = all.firstOrNull { it.quantity }
            val unit = qty?.let { tok.getOrNull(it.end) }?.let { u -> mapOf("kg" to "কেজি", "litre" to "লিটার", "liter" to "লিটার")[u] ?: u }
            val price = pick(all.filter { !it.quantity })?.poisha
            val priority = if (has("জরুরি|joruri|urgent")) "high" else null
            if (existing != null && (price != null || qty != null || priority != null) && has("করো|কর |koro|kor |বদল|bodlao|দাম|dam "))
                return Sketch("todo-edit", price, existing.title, target = existing.id, qtyMilli = qty?.let { it.poisha * 10 }, unit = unit, priority = priority)
            if (has("দেখাও|দেখান|খোল|dekhao|kholo|open")) return Sketch("navigate", target = "shopping")
            val skip = words("লিস্ট লিস্টে লিস্টের শপিং তালিকা তালিকায় তালিকাতে ফর্দ ফর্দে যোগ করো কর রাখো কিনতে হবে দাম টাকা shopping list e talikay fordo jog koro add rakho kinte hobe dam taka tk জরুরি joruri urgent")
            val used = all.flatMap { it.start until it.end + if (it.quantity) 1 else 0 }.toSet()
            val name = tok.filterIndexed { i, t -> i !in used && t !in skip }.joinToString(" ").take(80)
            if (name.isNotEmpty()) return Sketch("todo", price, name, categoryId = (categoryFor(p, "expense", l) ?: fallback(l, "expense")).id,
                qtyMilli = qty?.let { it.poisha * 10 }, unit = unit, priority = priority)
        }
        if (amt != null) return null
        // category insight
        if (has("বিস্তারিত|bistarito|details|detail")) {
            val c = l.categories.filter { !it.archived }.firstOrNull { c -> n(c.name).lowercase().split(' ').first().let { p.contains(" $it") } }
            if (c != null) return Sketch("insight", target = c.id)
        }
        // settings and backup
        if (has("dark|অন্ধকার|ডার্ক") && has("mode|theme|মোড|থিম|koro|করো|chalu|চালু")) return Sketch("settings", target = "theme=dark")
        if (has("light mode|light theme|আলো মোড|লাইট মোড|লাইট থিম")) return Sketch("settings", target = "theme=light")
        if (has("digit|সংখ্যা")) return Sketch("settings", target = if (has("english|ইংরেজি|ingreji")) "digits=en" else "digits=bn")
        if (has("language|ভাষা|bhasha") || has("(english|ইংরেজি) (koro|করো)")) return Sketch("settings", target = if (has("english|ইংরেজি|ingreji")) "lang=en" else "lang=bn")
        if (has("backup|ব্যাকআপ")) return Sketch("backup", text = say("ব্যাকআপ ফাইল কোথায় রাখবেন বেছে নিন।", "Choose where to keep the backup file."))
        // limits
        if (has("সীমা কী|কী পার|কি পার|shima ki|ki paro|what can you")) return Sketch("answer",
            text = say("আমি মুনশি। হিসাব লিখতে ও খাতার প্রশ্নের উত্তর দিতে পারি। ইন্টারনেট, লাইভ দাম বা খবর পারি না।", "I am Munshi. I can write entries and answer questions about your books. I cannot use the internet or give live prices or news."))
        // questions
        val month = if (has("গত মাস|goto mas|goto mash|last month")) Dates.shiftMonth(Dates.monthKeyOf(today), -1) else Dates.monthKeyOf(today)
        val asks = has("কত|koto|how much|[?]")
        val label = if (month != Dates.monthKeyOf(today)) say("গত মাসে", "Last month") else say("এই মাসে", "This month")
        if (asks && has("বাঁচল|বাচল|বাঁচলো|সঞ্চয়|উদ্বৃত্ত|bachlo|bachl|saving|saved")) {
            val s = Accounting.monthSummary(d, month); val net = s.incomeTotal - s.expenseTotal
            return Sketch("answer", text = "$label ${if (net >= 0) say("উদ্বৃত্ত", "surplus") else say("ঘাটতি", "shortfall")} ${money(Math.abs(net))}")
        }
        if (asks && has("বাকি|পাব|পাবো|পাবে|দেনা|পাওনা|baki|pabo|pabe|dena|paona")) {
            val t = Accounting.openDueTotals(Accounting.dueItems(d))
            return Sketch("answer", text = tr("মোট পাবেন {0} ({1}টি), দিতে হবে {2} ({3}টি)।", money(t.receivable), Money.formatNumber(t.receivableCount.toLong()), money(t.payable), Money.formatNumber(t.payableCount.toLong())))
        }
        if (asks && has("খরচ|khoroch|khorcha|spent|spend")) {
            if (has("আজ|aj |ajke|today")) return Sketch("answer", text = say("আজ খরচ ", "Spent today ") + money(d.active.filter { it.kind == "expense" && it.date == today }.sumOf { it.amount }))
            return Sketch("answer", text = "$label ${say("খরচ", "spent")} ${money(Accounting.monthSummary(d, month).expenseTotal)}")
        }
        if (asks && has("আয়|ইনকাম|income|ay ")) return Sketch("answer", text = "$label ${say("আয়", "income")} ${money(Accounting.monthSummary(d, month).incomeTotal)}")
        if (asks && has("টাকা আছে|কত আছে|koto ache|ব্যালেন্স|balance|taka ache|হাতে")) return Sketch("answer", text = say("হাতে আছে ", "In hand ") + money(Accounting.totalBalance(l, d)))
        // navigation
        if (has("দেখাও|দেখান|খোলো|খুলুন|যাও|dekhao|dekhan|kholo|khulo|jao|open|show")) {
            val route = listOf("reports" to "রিপোর্ট|report", "dues" to "বাকি|baki|due", "wallets" to "ওয়ালেট|wallet", "shopping" to "কেনার|shopping",
                "budget" to "বাজেট|budget|bajet", "categories" to "ক্যাটাগরি|category|categories", "settings" to "সেটিং|setting",
                "transactions" to "লেনদেন|lenden|transaction", "home" to "হোম|home").firstOrNull { has(it.second) }?.first
            if (route != null) return Sketch("navigate", target = route)
        }
        return null
    }

    /** "না, ৫৫০ হবে" / "বিকাশ থেকে" / "গতকাল ছিল" rewrites the sentence behind the open voucher. */
    fun revise(followUp: String, base: String, l: Ledger): String? {
        val tok = tokens(followUp)
        val p = " " + tok.joinToString(" ") + " "
        val amt = pick(amounts(tok))
        if (amt != null && rx("^ (না|no|na) | (হবে|hobe|hbe) ").containsMatchIn(p) && tok.size <= 6) {
            val bt = tokens(base); val old = pick(amounts(bt)) ?: return null
            return (bt.subList(0, old.start) + Money.poishaToInput(amt.poisha) + bt.subList(old.end, bt.size)).joinToString(" ")
        }
        if (amt == null && tok.size <= 4) {
            if (walletFor(p, l) != null && rx("থেকে|theke|দিয়ে|diye|তে ").containsMatchIn(p)) return "$base ${followUp.trim()}"
            if (rx("গতকাল|পরশু|gotokal|porshu").containsMatchIn(p)) return "$base ${followUp.trim()}".replace(n("আজ "), "")
        }
        return null
    }

    /** "ar goto mashe?" after a question: the same question for the other month. */
    fun followUp(input: String, previousQuestion: String): String {
        val p = " " + tokens(input).joinToString(" ") + " "
        return if (rx("(আর|ar) .*(গত মাস|goto mas|goto mash|last month)").containsMatchIn(p)) "গত মাসে ${previousQuestion.replace(rx("এই মাসে|এ মাসে|ei mashe|e mashe"), "").trim()}" else input
    }
}
