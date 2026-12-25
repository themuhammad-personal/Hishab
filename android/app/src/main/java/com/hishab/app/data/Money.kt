package com.hishab.app.data

import java.math.BigInteger
import kotlin.math.abs

/**
 * Exact integer-poisha money engine (port of `src/lib/money.ts`).
 * Never uses binary floating-point for parsing, storage, or calculation.
 */
object Money {
    private val BN_DIGITS = charArrayOf('০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯')
    const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L // 2^53 - 1 (exact parity with Web JS)
    const val MAX_POISHA = 99_999_999_999_99L

    @Volatile
    private var digitMode: String = "bn"

    fun setDigitMode(mode: String) {
        digitMode = if (mode == "en") "en" else "bn"
    }

    fun getDigitMode(): String = digitMode

    /** Convert any Bengali digits in a string to ASCII digits. */
    fun normalizeDigits(input: String): String {
        val sb = StringBuilder(input.length)
        for (ch in input) {
            if (ch in '০'..'৯') sb.append(('0'.code + (ch.code - 0x09E6)).toChar())
            else sb.append(ch)
        }
        return sb.toString()
    }

    /** Render ASCII digits according to the user's digit preference. */
    fun localizeDigits(input: String, mode: String = digitMode): String {
        if (mode == "en") return input
        val sb = StringBuilder(input.length)
        for (ch in input) {
            if (ch in '0'..'9') sb.append(BN_DIGITS[ch - '0'])
            else sb.append(ch)
        }
        return sb.toString()
    }

    /** Indian-style grouping (12,34,567), as used in Bangladesh. */
    fun groupIndian(n: Long): String {
        val s = if (n == Long.MIN_VALUE) "9223372036854775808" else abs(n).toString()
        if (s.length <= 3) return s
        val last3 = s.substring(s.length - 3)
        val rest = s.substring(0, s.length - 3)
        val grouped = StringBuilder()
        var rem = rest.length % 2
        if (rem == 0) rem = 2
        var idx = 0
        while (idx < rest.length) {
            if (idx > 0) grouped.append(',')
            val take = if (idx == 0) rem else 2
            grouped.append(rest, idx, idx + take)
            idx += take
        }
        return "$grouped,$last3"
    }

    fun formatNumber(n: Long): String = localizeDigits(groupIndian(n))
    fun formatNumber(n: Int): String = localizeDigits(groupIndian(n.toLong()))

    /** Format poisha as ৳১২,৫০০ (decimals only if present). Uses Unicode minus − (\u2212). */
    fun formatMoney(poisha: Long, sign: Boolean = false, symbol: Boolean = true): String {
        val sym = if (symbol) "৳" else ""
        val neg = poisha < 0L
        val absVal = abs(poisha)
        val taka = absVal / 100L
        val paisa = absVal % 100L
        val body = buildString {
            append(groupIndian(taka))
            if (paisa != 0L) {
                append('.')
                if (paisa < 10L) append('0')
                append(paisa)
            }
        }
        val signStr = when {
            neg -> "−"
            sign -> "+"
            else -> ""
        }
        return localizeDigits("$signStr$sym$body")
    }

    /** Compact integer-scaled label for charts: ৳১.২ লাখ / ৳৩৫ হাজার / ৳২.৭হা. */
    fun formatCompact(poisha: Long, short: Boolean = false): String {
        val absP = abs(poisha)
        val en = I18n.isEn()
        fun unit(longBn: String, shortBn: String, latin: String): String =
            if (en) latin else if (short) shortBn else " $longBn"

        // Pure integer tenth-rounding: (absP * 10 + denom / 2) / denom
        fun formatTenths(denomPoisha: Long): String {
            val tenths = (BigInteger.valueOf(absP).multiply(BigInteger.TEN)
                .add(BigInteger.valueOf(denomPoisha / 2L)))
                .divide(BigInteger.valueOf(denomPoisha))
                .toLong()
            val whole = tenths / 10L
            val frac = tenths % 10L
            return if (frac == 0L) whole.toString() else "$whole.$frac"
        }

        val crorePoisha = 10_000_000L * 100L
        val lakhPoisha = 100_000L * 100L
        val thousandPoisha = 1_000L * 100L

        return when {
            absP >= crorePoisha -> localizeDigits("৳${formatTenths(crorePoisha)}${unit("কোটি", "কো", " crore")}")
            absP >= lakhPoisha -> localizeDigits("৳${formatTenths(lakhPoisha)}${unit("লাখ", "লা", " lakh")}")
            absP >= thousandPoisha -> localizeDigits("৳${formatTenths(thousandPoisha)}${unit("হাজার", "হা", "K")}")
            else -> {
                val roundedTaka = (absP + 50L) / 100L
                localizeDigits("৳$roundedTaka")
            }
        }
    }

    private val TAKA_RX = Regex("""^\d+(\.\d{0,2})?$""")
    private val QTY_RX = Regex("""^\d+(\.\d{0,3})?$""")
    private val DIGITS_ONLY = Regex("""^\d+$""")

    /**
     * Parse user input like "১,২৫০.৫০" into poisha without touching binary floats.
     * Returns null for empty/invalid input. More than two decimals is rejected.
     */
    fun parseTaka(input: String): Long? {
        val s = normalizeDigits(input).replace(Regex("""[,\s৳]"""), "")
        if (s.isEmpty() || !TAKA_RX.matches(s)) return null
        val parts = s.split('.')
        val whole = parts[0]
        val frac = (if (parts.size > 1) parts[1] else "").padEnd(2, '0')
        val poisha = try {
            BigInteger(whole).multiply(BigInteger.valueOf(100L)).add(BigInteger(frac))
        } catch (_: NumberFormatException) {
            return null
        }
        if (poisha > BigInteger.valueOf(MAX_POISHA) || poisha > BigInteger.valueOf(MAX_SAFE_INTEGER)) return null
        return poisha.toLong()
    }

    /** Poisha -> editable plain text ("1250.5"), always ASCII for inputs. */
    fun poishaToInput(poisha: Long?): String {
        if (poisha == null) return ""
        val taka = poisha / 100L
        val paisa = abs(poisha % 100L)
        if (paisa == 0L) return taka.toString()
        val frac = paisa.toString().padStart(2, '0').removeSuffix("0")
        return "$taka.$frac"
    }

    /** Quantity is stored in thousandths (milli) so "2.5 kg" is exact. */
    fun parseQuantity(input: String): Long? {
        val s = normalizeDigits(input).replace(Regex("""[,\s]"""), "")
        if (s.isEmpty() || !QTY_RX.matches(s)) return null
        val parts = s.split('.')
        val w = parts[0]
        val f = (if (parts.size > 1) parts[1] else "").padEnd(3, '0')
        val milli = try {
            BigInteger(w).multiply(BigInteger.valueOf(1000L)).add(BigInteger(f))
        } catch (_: NumberFormatException) {
            return null
        }
        if (milli <= BigInteger.ZERO || milli > BigInteger.valueOf(MAX_SAFE_INTEGER)) return null
        return milli.toLong()
    }

    fun milliToInput(m: Long?): String {
        if (m == null) return ""
        val w = m / 1000L
        val f = abs(m % 1000L)
        if (f == 0L) return w.toString()
        val frac = f.toString().padStart(3, '0').trimEnd('0')
        return "$w.$frac"
    }

    fun formatQuantity(m: Long): String = localizeDigits(milliToInput(m))

    /**
     * qty (milli) * unit price (poisha) -> total poisha, rounded half-up using BigInteger.
     * Returns null if result exceeds MAX_SAFE_INTEGER.
     */
    fun lineTotal(qtyMilli: Long, unitPrice: Long): Long? {
        if (qtyMilli < 0L || unitPrice < 0L) return null
        val total = BigInteger.valueOf(qtyMilli)
            .multiply(BigInteger.valueOf(unitPrice))
            .add(BigInteger.valueOf(500L))
            .divide(BigInteger.valueOf(1000L))
        return if (total <= BigInteger.valueOf(MAX_SAFE_INTEGER)) total.toLong() else null
    }

    /** Poisha -> exact decimal text with two places ("1250.50"), no floats involved. */
    fun poishaToDecimal(poisha: Long): String {
        val neg = if (poisha < 0L) "-" else ""
        val absVal = abs(poisha)
        val whole = absVal / 100L
        val frac = (absVal % 100L).toString().padStart(2, '0')
        return "$neg$whole.$frac"
    }

    /**
     * Exact "decimal text * factor -> poisha" (e.g. "1.15" * 1000 taka-per-unit).
     * Returns null when the result would need a fraction of a poisha or exceeds MAX_SAFE_INTEGER.
     */
    fun scaleToPoisha(whole: String, frac: String, takaFactor: Long): Long? {
        if (!DIGITS_ONLY.matches(whole)) return null
        if (frac.isNotEmpty() && !DIGITS_ONLY.matches(frac)) return null
        val num = BigInteger(whole + frac)
            .multiply(BigInteger.valueOf(takaFactor))
            .multiply(BigInteger.valueOf(100L))
        val den = BigInteger.TEN.pow(frac.length)
        val qr = num.divideAndRemainder(den)
        if (qr[1] != BigInteger.ZERO) return null
        val v = qr[0]
        return if (v <= BigInteger.valueOf(MAX_SAFE_INTEGER)) v.toLong() else null
    }
}
