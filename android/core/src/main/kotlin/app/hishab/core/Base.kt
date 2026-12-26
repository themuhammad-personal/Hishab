package app.hishab.core

import java.math.BigDecimal
import java.math.BigInteger

const val MAX_SAFE_INTEGER = 9007199254740991L

/* ---------------- JSON (no dependency; unknown keys survive a round trip) ---------------- */

object Json {
    class ParseError(message: String) : RuntimeException(message)

    fun parse(text: String): Any? {
        val p = Parser(text)
        val v = p.value(0)
        p.ws()
        if (p.i != text.length) throw ParseError("trailing data")
        return v
    }

    private class Parser(val s: String) {
        var i = 0
        fun ws() { while (i < s.length && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) i++ }
        fun value(depth: Int): Any? {
            if (depth > 64) throw ParseError("too deep")
            ws()
            if (i >= s.length) throw ParseError("eof")
            return when (s[i]) {
                '{' -> obj(depth)
                '[' -> arr(depth)
                '"' -> string()
                't' -> word("true", true)
                'f' -> word("false", false)
                'n' -> word("null", null)
                else -> number()
            }
        }
        fun obj(depth: Int): Map<String, Any?> {
            i++
            val m = LinkedHashMap<String, Any?>()
            ws()
            if (peek('}')) return m
            while (true) {
                ws()
                if (i >= s.length || s[i] != '"') throw ParseError("key")
                val k = string()
                ws(); expect(':')
                m[k] = value(depth + 1)
                ws()
                if (peek('}')) return m
                expect(',')
            }
        }
        fun arr(depth: Int): List<Any?> {
            i++
            val l = ArrayList<Any?>()
            ws()
            if (peek(']')) return l
            while (true) {
                l.add(value(depth + 1))
                ws()
                if (peek(']')) return l
                expect(',')
            }
        }
        fun peek(c: Char): Boolean = if (i < s.length && s[i] == c) { i++; true } else false
        fun expect(c: Char) { if (!peek(c)) throw ParseError("expected $c at $i") }
        fun word(w: String, v: Any?): Any? { if (!s.startsWith(w, i)) throw ParseError("word"); i += w.length; return v }
        fun string(): String {
            i++
            val b = StringBuilder()
            while (true) {
                if (i >= s.length) throw ParseError("unterminated")
                val c = s[i++]
                if (c == '"') return b.toString()
                if (c < ' ') throw ParseError("control char")
                if (c != '\\') { b.append(c); continue }
                if (i >= s.length) throw ParseError("escape")
                when (val e = s[i++]) {
                    '"', '\\', '/' -> b.append(e)
                    'b' -> b.append('\b')
                    'f' -> b.append('\u000c')
                    'n' -> b.append('\n')
                    'r' -> b.append('\r')
                    't' -> b.append('\t')
                    'u' -> {
                        if (i + 4 > s.length) throw ParseError("unicode")
                        b.append((s.substring(i, i + 4).toIntOrNull(16) ?: throw ParseError("unicode")).toChar()); i += 4
                    }
                    else -> throw ParseError("escape")
                }
            }
        }
        /** Whole numbers come back as Long; anything with a real fraction stays a Double (and so is rejected as money). */
        fun number(): Any {
            val m = NUMBER.matchAt(s, i) ?: throw ParseError("number at $i")
            i = m.range.last + 1
            val d = BigDecimal(m.value)
            return if (d.abs() <= BigDecimal.valueOf(MAX_SAFE_INTEGER) && (d.signum() == 0 || d.stripTrailingZeros().scale() <= 0)) d.toLong() else d.toDouble()
        }
    }

    private val NUMBER = Regex("-?(0|[1-9]\\d*)(\\.\\d+)?([eE][+-]?\\d+)?")

    fun write(v: Any?, indent: Int = 0): String = StringBuilder().also { write(it, v, indent, 0) }.toString()

    private fun write(b: StringBuilder, v: Any?, indent: Int, level: Int) {
        fun nl(l: Int) { if (indent > 0) { b.append('\n'); repeat(indent * l) { b.append(' ') } } }
        when (v) {
            null -> b.append("null")
            is String -> quote(b, v)
            is Boolean, is Long, is Int -> b.append(v.toString())
            is Double -> b.append(if (v.isFinite()) v.toString() else "null")
            is Map<*, *> -> {
                b.append('{')
                var first = true
                for ((k, x) in v) {
                    if (!first) b.append(',')
                    first = false
                    nl(level + 1); quote(b, k as String); b.append(if (indent > 0) ": " else ":"); write(b, x, indent, level + 1)
                }
                if (!first) nl(level)
                b.append('}')
            }
            is List<*> -> {
                b.append('[')
                v.forEachIndexed { n, x -> if (n > 0) b.append(','); nl(level + 1); write(b, x, indent, level + 1) }
                if (v.isNotEmpty()) nl(level)
                b.append(']')
            }
            else -> error("not JSON: $v")
        }
    }

    private fun quote(b: StringBuilder, s: String) {
        b.append('"')
        for (c in s) when (c) {
            '"' -> b.append("\\\"")
            '\\' -> b.append("\\\\")
            '\b' -> b.append("\\b")
            '\u000c' -> b.append("\\f")
            '\n' -> b.append("\\n")
            '\r' -> b.append("\\r")
            '\t' -> b.append("\\t")
            else -> if (c < ' ') b.append("\\u%04x".format(c.code)) else b.append(c)
        }
        b.append('"')
    }
}

/* ---------------- language (the Bangla sentence is the key, as on the web) ---------------- */

object I18n {
    @Volatile var lang = "bn"
    val isEn get() = lang == "en"

    private val dict: Map<*, *> by lazy {
        Json.parse(I18n::class.java.getResourceAsStream("/i18n.json")!!.readBytes().toString(Charsets.UTF_8)) as Map<*, *>
    }
    private fun table(name: String) = dict[name] as Map<*, *>

    fun tr(bn: String, vararg args: Any): String {
        var out = if (isEn) table("en")[bn] as String? ?: bn else bn
        args.forEachIndexed { i, a -> out = out.replace("{$i}", a.toString()) }
        return out
    }

    /** Built-in category/wallet names in the current language; user names pass through. */
    fun tn(name: String?, language: String = lang): String {
        if (name.isNullOrEmpty()) return ""
        return if (language == "en") table("names")[name] as String? ?: name else name
    }
    // the longer forms the web's v3 test asks for; screens keep using tn() so they match the web app as it is today
    fun displayCatName(name: String, language: String = lang) = if (language == "en" && name == "বাজার সদাই") "Groceries & Bazar" else tn(name, language)
    fun displayWalletName(name: String, language: String = lang) = if (language == "en" && name == "নগদ টাকা") "Cash in Hand" else tn(name, language)
}

fun tr(bn: String, vararg args: Any) = I18n.tr(bn, *args)
fun tb(bn: String, en: String) = if (I18n.isEn) en else bn

/* ---------------- money: integer poisha only ---------------- */

object Money {
    @Volatile var digits = "bn"
    private const val BN = "০১২৩৪৫৬৭৮৯"

    fun normalizeDigits(s: String): String = buildString { for (c in s) append(if (c in '০'..'৯') '0' + (c - '০') else c) }
    fun localizeDigits(s: String): String =
        if (digits == "en") s else buildString { for (c in s) append(if (c in '0'..'9') BN[c - '0'] else c) }

    fun groupIndian(n: Long): String {
        val s = Math.abs(n).toString()
        if (s.length <= 3) return s
        val rest = s.dropLast(3)
        val grouped = rest.reversed().chunked(2).joinToString(",").reversed()
        return "$grouped,${s.takeLast(3)}"
    }

    fun formatNumber(n: Long) = localizeDigits(groupIndian(n))

    fun format(poisha: Long, sign: Boolean = false, symbol: Boolean = true): String {
        val abs = Math.abs(poisha)
        var body = groupIndian(abs / 100)
        if (abs % 100 != 0L) body += "." + (abs % 100).toString().padStart(2, '0')
        val s = if (poisha < 0) "−" else if (sign) "+" else ""
        return localizeDigits("$s${if (symbol) "৳" else ""}$body")
    }

    fun formatCompact(poisha: Long, short: Boolean = false): String {
        val p = Math.abs(poisha)
        val en = I18n.isEn
        fun unit(long: String, bn: String, latin: String) = if (en) latin else if (short) bn else " $long"
        // one decimal, rounded half-up, with integer arithmetic
        fun trim(perUnit: Long): String {
            val tenths = (p * 10 + perUnit / 2) / perUnit
            return if (tenths % 10 == 0L) "${tenths / 10}" else "${tenths / 10}.${tenths % 10}"
        }
        return localizeDigits(when {
            p >= 1_000_000_000L -> "৳${trim(1_000_000_000L)}${unit("কোটি", "কো", " crore")}"
            p >= 10_000_000L -> "৳${trim(10_000_000L)}${unit("লাখ", "লা", " lakh")}"
            p >= 100_000L -> "৳${trim(100_000L)}${unit("হাজার", "হা", "K")}"
            else -> "৳${(p + 50) / 100}"
        })
    }

    private val TAKA = Regex("\\d+(\\.\\d{0,2})?")
    private val QTY = Regex("\\d+(\\.\\d{0,3})?")
    private val SPACE_COMMA_TAKA = Regex("[,\\s\\u00a0৳]")

    private fun scaled(s: String, places: Int): Long? {
        val whole = s.substringBefore('.')
        val frac = s.substringAfter('.', "").padEnd(places, '0')
        val v = BigInteger(whole + frac)
        return if (v <= BigInteger.valueOf(MAX_SAFE_INTEGER)) v.toLong() else null
    }

    fun parseTaka(input: String): Long? {
        val s = normalizeDigits(input).replace(SPACE_COMMA_TAKA, "")
        if (!TAKA.matches(s)) return null
        return scaled(s, 2)?.takeIf { it <= 99_999_999_999_99L }
    }

    fun parseQuantity(input: String): Long? {
        val s = normalizeDigits(input).replace(Regex("[,\\s\\u00a0]"), "")
        if (!QTY.matches(s)) return null
        return scaled(s, 3)?.takeIf { it > 0 }
    }

    fun poishaToInput(p: Long?): String {
        if (p == null) return ""
        if (p % 100 == 0L) return "${p / 100}"
        return "${p / 100}." + (p % 100).toString().padStart(2, '0').removeSuffix("0")
    }

    fun milliToInput(m: Long?): String {
        if (m == null) return ""
        if (m % 1000 == 0L) return "${m / 1000}"
        return "${m / 1000}." + (m % 1000).toString().padStart(3, '0').trimEnd('0')
    }

    fun formatQuantity(m: Long) = localizeDigits(milliToInput(m))

    fun lineTotal(qtyMilli: Long, unitPrice: Long): Long? {
        val t = (BigInteger.valueOf(qtyMilli) * BigInteger.valueOf(unitPrice) + BigInteger.valueOf(500)) / BigInteger.valueOf(1000)
        return if (t <= BigInteger.valueOf(MAX_SAFE_INTEGER)) t.toLong() else null
    }

    fun poishaToDecimal(p: Long): String {
        val abs = Math.abs(p)
        return "${if (p < 0) "-" else ""}${abs / 100}.${(abs % 100).toString().padStart(2, '0')}"
    }

    fun scaleToPoisha(whole: String, frac: String, takaFactor: Long): Long? {
        val d = Regex("\\d+")
        if (!d.matches(whole) || (frac.isNotEmpty() && !d.matches(frac))) return null
        val num = BigInteger(whole + frac) * BigInteger.valueOf(takaFactor) * BigInteger.valueOf(100)
        val den = BigInteger.TEN.pow(frac.length)
        if (num.mod(den).signum() != 0) return null
        val v = num / den
        return if (v <= BigInteger.valueOf(MAX_SAFE_INTEGER)) v.toLong() else null
    }
}
