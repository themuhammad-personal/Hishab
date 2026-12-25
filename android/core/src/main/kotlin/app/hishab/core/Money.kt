package app.hishab.core

import java.math.BigInteger

object Money {
    const val JS_MAX_SAFE = 9_007_199_254_740_991L
    const val MAX_INPUT = 9_999_999_999_999L
    private val BN = "০১২৩৪৫৬৭৮৯"
    fun normalize(input: String): String = input.map { if (it in '০'..'৯') '0' + (it - '০') else it }.joinToString("")
    fun localize(input: String, digits: String = "bn"): String = if (digits == "en") input else input.map { if (it in '0'..'9') BN[it - '0'] else it }.joinToString("")
    private fun parse(input: String, places: Int, max: Long): Long? {
        val s = normalize(input).replace(Regex(if (places == 2) "[,\\s৳]" else "[,\\s]"), "")
        if (!s.matches(Regex("\\d+(\\.\\d{0,$places})?"))) return null
        val parts = s.split('.', limit = 2)
        val result = (parts[0] + parts.getOrElse(1) { "" }.padEnd(places, '0')).toBigIntegerOrNull() ?: return null
        return result.takeIf { it <= BigInteger.valueOf(max) }?.toLong()
    }
    fun parseTaka(input: String): Long? = parse(input, 2, MAX_INPUT)
    fun parseQuantity(input: String): Long? = parse(input, 3, JS_MAX_SAFE)?.takeIf { it > 0 }
    fun groupIndian(n: Long): String {
        val s = BigInteger.valueOf(n).abs().toString()
        if (s.length <= 3) return s
        val prefix = s.dropLast(3)
        return prefix.reversed().chunked(2).joinToString(",").reversed() + "," + s.takeLast(3)
    }
    fun format(poisha: Long, digits: String = "bn", symbol: Boolean = true, sign: Boolean = false): String {
        val a = BigInteger.valueOf(poisha).abs()
        val rem = a.mod(BigInteger.valueOf(100)).toInt()
        val body = groupIndian(a.divide(BigInteger.valueOf(100)).longValueExact()) + if (rem == 0) "" else "." + rem.toString().padStart(2, '0')
        return localize((if (poisha < 0) "−" else if (sign) "+" else "") + (if (symbol) "৳" else "") + body, digits)
    }
    fun decimal(poisha: Long): String {
        val a = BigInteger.valueOf(poisha).abs()
        return (if (poisha < 0) "-" else "") + a.divide(BigInteger.valueOf(100)) + "." + a.mod(BigInteger.valueOf(100)).toString().padStart(2, '0')
    }
    fun input(poisha: Long?): String = poisha?.let { decimal(it).trimEnd('0').trimEnd('.') } ?: ""
    fun milliInput(value: Long?): String = value?.let { "${it / 1000}.${(it % 1000).toString().padStart(3, '0')}".trimEnd('0').trimEnd('.') } ?: ""
    fun lineTotal(qtyMilli: Long, unitPrice: Long): Long? {
        if (qtyMilli < 0 || unitPrice < 0) return null
        val v = (BigInteger.valueOf(qtyMilli) * BigInteger.valueOf(unitPrice) + BigInteger.valueOf(500)) / BigInteger.valueOf(1000)
        return v.takeIf { it <= BigInteger.valueOf(JS_MAX_SAFE) }?.toLong()
    }
    fun scaleToPoisha(whole: String, frac: String, takaFactor: Long): Long? {
        if (!whole.matches(Regex("\\d+")) || (frac.isNotEmpty() && !frac.matches(Regex("\\d+"))) || frac.length > 1000 || takaFactor < 0) return null
        val numerator = (whole + frac).toBigInteger() * BigInteger.valueOf(takaFactor) * BigInteger.valueOf(100)
        val division = numerator.divideAndRemainder(BigInteger.TEN.pow(frac.length))
        return division[0].takeIf { division[1] == BigInteger.ZERO && it <= BigInteger.valueOf(JS_MAX_SAFE) }?.toLong()
    }
}