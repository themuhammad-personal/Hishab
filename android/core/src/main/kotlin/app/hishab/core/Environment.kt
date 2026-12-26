package app.hishab.core

import java.util.Locale
import kotlin.math.*

/**
 * Port of the web's lib/environment.ts: one source for the hour, the weather, the painted
 * scene and every colour of the app. Times are epoch milliseconds plus the device's offset
 * ("wall" milliseconds), exactly like the web's dateAt().
 */
object Environment {
    const val HOUR = 3_600_000L
    const val DAY = 24 * HOUR

    fun clamp(v: Double, min: Double = 0.0, max: Double = 1.0) = max(min, min(max, v))
    fun smooth(a: Double, b: Double, v: Double): Double {
        val p = clamp((v - a) / (b - a))
        return p * p * (3 - 2 * p)
    }

    /** Tone order: night, dusk, dawn, day, gold. */
    class Light(
        val tone: DoubleArray, val sun: Double, val moon: Double, val moonHeight: Double, val altitude: Double,
        val cloud: Double, val fog: Double, val rainfall: Double, val breeze: Double,
    ) {
        val night get() = tone[0]
        val dusk get() = tone[1]
        val dawn get() = tone[2]
        val day get() = tone[3]
        val gold get() = tone[4]
    }

    private val cycle = listOf(
        0.0 to 0, 4.8 to 0, 5.46 to 1, 6.09 to 2, 7.55 to 2, 10.22 to 3, 13.8 to 3, 16.68 to 4, 17.92 to 4,
        18.52 to 1, 19.35 to 0, 24.0 to 0,
    )
    val WEATHERS = listOf("clear", "fair", "cloudy", "rain", "mist")

    private fun sky(w: String): DoubleArray = when (w) { // cloud, fog, rainfall, breeze
        "fair" -> doubleArrayOf(0.06, 0.0, 0.0, 1.06)
        "cloudy" -> doubleArrayOf(0.68, 0.11, 0.0, 1.65)
        "rain" -> doubleArrayOf(1.0, 0.23, 1.0, 2.4)
        "mist" -> doubleArrayOf(0.32, 1.0, 0.0, 0.4)
        else -> doubleArrayOf(0.0, 0.0, 0.0, 0.74)
    }

    data class Forecast(val now: String, val next: String, val fraction: Double)

    fun lightFor(hour: Double, moon: Double, forecast: Forecast): Light {
        val i = cycle.indexOfFirst { it.first > hour }.let { if (it > 0) it else cycle.size - 1 }
        val (a, from) = cycle[i - 1]
        val (b, to) = cycle[i]
        val ratio = smooth(a, b, hour)
        val tone = DoubleArray(5)
        tone[from] += 1 - ratio
        tone[to] += ratio
        val v = sky(forecast.now)
        val next = sky(forecast.next)
        val blend = smooth(0.91, 1.0, forecast.fraction)
        for (k in 0..3) v[k] += (next[k] - v[k]) * blend
        return Light(
            tone, clamp((hour - 6) / 12), clamp(moon), if (moon < 0) 0.0 else sin(moon * PI),
            sin((hour - 6) * PI / 12), v[0], v[1], v[2], v[3],
        )
    }

    // -- sun at Dhaka (the parts of SunCalc the web uses) ------------------------------------
    private const val RAD = PI / 180
    private const val J1970 = 2440588.0
    private const val J2000 = 2451545.0

    private fun toDays(ms: Double) = ms / DAY - 0.5 + J1970 - J2000
    private fun fromDays(d: Double) = (d + J2000 + 0.5 - J1970) * DAY

    /** right ascension and declination of the sun */
    private fun sunCoords(d: Double): Pair<Double, Double> {
        val t = (d + 69.0 / 86400) / 36525 // Terrestrial Time, ~69 s ahead of UT in this century
        val l0 = RAD * (280.46646 + t * (36000.76983 + t * 0.0003032))
        val m = RAD * (357.52911 + t * (35999.05029 - t * 0.0001537))
        val c = RAD * ((1.914602 - t * (0.004817 + t * 0.000014)) * sin(m) + (0.019993 - 0.000101 * t) * sin(2 * m) + 0.000289 * sin(3 * m))
        val om = RAD * (125.04 - 1934.136 * t)
        val l = l0 + c - RAD * (0.00569 + 0.00478 * sin(om))
        val e = RAD * (23.439291 - t * 0.0130042) + RAD * 0.00256 * cos(om)
        return atan2(cos(e) * sin(l), cos(l)) to asin(sin(e) * sin(l))
    }

    private fun hourAngle(d: Double, lw: Double): Double {
        val h = RAD * (280.46061837 + 360.98564736629 * d) - lw - sunCoords(d).first
        return h - 2 * PI * round(h / (2 * PI))
    }

    /** sunrise and sunset (epoch ms) of the solar day around [ms] */
    fun sunTimes(ms: Double, lat: Double = 23.8, lon: Double = 90.4): Pair<Double, Double> {
        val lw = RAD * -lon
        val phi = RAD * lat
        val j = 0.0009 + lw / (2 * PI)
        var transit = round(toDays(ms) - j) + j
        repeat(3) { transit -= hourAngle(transit, lw) / (2 * PI) }
        val h0 = -0.833 * RAD
        fun solve(rising: Boolean): Double {
            var d = transit + if (rising) -0.25 else 0.25
            repeat(4) {
                val dec = sunCoords(d).second
                val target = acos(clamp((sin(h0) - sin(phi) * sin(dec)) / (cos(phi) * cos(dec)), -1.0, 1.0))
                var diff = (if (rising) -target else target) - hourAngle(d, lw)
                diff -= 2 * PI * round(diff / (2 * PI))
                d += diff / (2 * PI)
            }
            return fromDays(d)
        }
        return solve(true) to solve(false)
    }

    /** lit share of the moon, 0 (new) – 1 (full); low-precision series, good to about 1% */
    fun moonFraction(ms: Double): Double {
        val t = toDays(ms) / 36525
        val d = RAD * (297.8501921 + 445267.1114034 * t)
        val m = RAD * (357.5291092 + 35999.0502909 * t)
        val mp = RAD * (134.9633964 + 477198.8675055 * t)
        val i = 180 - d / RAD - 6.289 * sin(mp) + 2.100 * sin(m) - 1.274 * sin(2 * d - mp) - 0.658 * sin(2 * d) - 0.214 * sin(2 * mp) - 0.110 * sin(d)
        return (1 + cos(i * RAD)) / 2
    }

    /** web solarTime(): 6 is always sunrise and 18 always sunset. Returns skyHour to moon arc (-1 by day). */
    fun solarTime(wall: Long): Pair<Double, Double> {
        val midnight = Math.floorDiv(wall, DAY) * DAY
        val origin = midnight - 6 * HOUR
        fun sun(day: Int) = sunTimes((origin + day * DAY + 12 * HOUR).toDouble())
        val (rise, set) = sun(0)
        val previousSet = sun(-1).second
        val nextRise = sun(1).first
        val instant = (wall - 6 * HOUR).toDouble()
        val solar = if (instant < rise) 6 - 12 * (rise - instant) / (rise - previousSet)
        else if (instant > set) 18 + 12 * (instant - set) / (nextRise - set)
        else 6 + 12 * (instant - rise) / (set - rise)
        val skyHour = (solar + 24) % 24
        val moon = ((skyHour + 6) % 24) / 12
        return skyHour to (if (moon <= 1) moon else -1.0)
    }

    fun forecast(wall: Long): Forecast {
        val period = wall.toDouble() / (HOUR * 1.5)
        fun scene(i: Int): String {
            val stamp = java.time.Instant.ofEpochMilli(i.toLong() * (HOUR * 3 / 2)).atZone(java.time.ZoneOffset.UTC)
            val month = stamp.monthValue - 1
            val h = stamp.hour
            val monsoon = month in 4..8
            var n = (i xor (i ushr 16)) * 0x7feb352d
            n = (n xor (n ushr 15)) * 0x846ca68b.toInt()
            val key = ((n xor (n ushr 16)).toLong() and 0xffffffffL) % 100
            if ((month == 11 || month < 2) && h in 4..7 && key < 26) return "mist"
            if (key < (if (monsoon) 23 else 3)) return "rain"
            if (key < (if (monsoon) 46 else 12)) return "cloudy"
            return if (key < 62) "fair" else "clear"
        }
        val i = floor(period).toInt()
        return Forecast(scene(i), scene(i + 1), period - i)
    }

    data class Moment(val wall: Long, val skyHour: Double, val light: Light, val weather: String, val moonFraction: Double)

    fun measure(now: Long, offsetMillis: Int, fixed: String? = null): Moment {
        val wall = now + offsetMillis
        val (skyHour, moon) = solarTime(wall)
        val f = if (fixed != null) Forecast(fixed, fixed, 0.0) else forecast(wall)
        return Moment(wall, skyHour, lightFor(skyHour, moon, f), if (f.fraction > 0.955) f.next else f.now, moonFraction(now.toDouble()))
    }

    // -- colour ------------------------------------------------------------------------------
    fun parse(hex: String): DoubleArray {
        val h = hex.removePrefix("#")
        return doubleArrayOf(h.substring(0, 2).toInt(16).toDouble(), h.substring(2, 4).toInt(16).toDouble(), h.substring(4).toInt(16).toDouble())
    }
    private fun jsRound(v: Double) = floor(v + 0.5).toInt()
    fun color(a: DoubleArray) = "#" + a.joinToString("") { jsRound(clamp(it, 0.0, 255.0)).toString(16).padStart(2, '0') }
    fun mix(a: DoubleArray, b: DoubleArray, p: Double) = DoubleArray(3) { a[it] + (b[it] - a[it]) * p }

    private fun luma(a: DoubleArray): Double {
        val c = a.map { val v = it / 255; if (v <= 0.04045) it / 3294.6 else ((v + 0.055) / 1.055).pow(2.4) }
        return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
    }
    fun contrast(a: DoubleArray, b: DoubleArray): Double {
        val x = luma(a)
        val y = luma(b)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    fun pigment(light: Light, vararg stops: String): DoubleArray {
        val sum = DoubleArray(3)
        for (i in 0..4) {
            val s = parse(stops[i])
            for (j in 0..2) sum[j] += s[j] * light.tone[i]
        }
        return sum
    }

    class Palette(val vars: Map<String, String>, val dark: Boolean) {
        operator fun get(key: String) = vars.getValue(key)
    }

    fun paletteFor(light: Light, mode: String, systemDark: Boolean): Palette {
        val manualDark = mode == "dark" || (mode == "system" && systemDark)
        val timed = mode == "time"
        val depth = light.night + 0.74 * light.dusk
        val manual = if (manualDark) 1.0 else 0.0
        val shade = if (timed) depth else manual
        val cloud = light.cloud * 0.23
        val paperTone = pigment(light, "0b161c", "3c3d55", "edf1ee", "f8f5ec", "f8e9cf")
        val weathered = mix(mix(paperTone, mix(parse("dbe4e2"), parse("12273a"), depth), cloud), mix(parse("eceeec"), parse("1b2b37"), depth), light.fog * 0.16)

        // surface(): paper kept out of the middle greys, inks solved for contrast against it
        var paper = parse(color(if (timed) weathered else parse(if (manualDark) "0d151a" else "f6f2e9")))
        val dark = luma(paper) < 0.179
        val deepest = parse(if (dark) "ffffff" else "000000")
        fun search(keepLow: (Double) -> Boolean): Double {
            var low = 0.0
            var high = 1.0
            repeat(10) { val p = (low + high) / 2; if (keepLow(p)) low = p else high = p }
            return high
        }
        if (contrast(paper, deepest) < 8) {
            val away = parse(if (dark) "000000" else "ffffff")
            val basis = paper
            val high = search { contrast(mix(basis, away, it), deepest) < 8 }
            paper = parse(color(mix(basis, away, high)))
        }
        val headroom = smooth(4.6, 10.5, contrast(paper, deepest))
        fun ground(l: String, n: String, fraction: Double) = mix(paper, parse(if (dark) n else l), fraction * headroom)
        fun ink(l: String, n: String, floor: Double = 6.9): String {
            val preferred = parse(if (dark) n else l)
            val target = min(contrast(paper, deepest), floor)
            if (contrast(paper, preferred) >= target) return color(preferred)
            val high = search { contrast(paper, mix(preferred, deepest, it)) < target }
            return color(mix(preferred, deepest, high))
        }

        val warmth = if (timed) light.gold * 0.92 + light.dawn * 0.4 + light.dusk * 0.32 else 0.13 * (1 - shade)
        fun pair(d: String, n: String) = color(mix(parse(d), parse(n), shade))
        val card = ground("fffdf8", "22343f", 0.62)
        val washTop = if (timed) pigment(light, "2e4a7d", "7b5c8d", "8fb9c6", "1b7184", "d9962e") else parse(if (manualDark) "3b93a5" else "1b7184")
        val washLow = if (timed) pigment(light, "1b7184", "c26a4f", "e7b98c", "d19a2e", "cf6a37") else parse(if (manualDark) "d5a443" else "d19a2e")
        val real = sceneColors(light)
        val skyTop = if (timed) real.top else if (manualDark) "#0d2041" else "#84c9ed"
        val skyLow = if (timed) real.low else if (manualDark) "#7288b2" else "#fff3d0"
        val lamp = if (timed) real.lamps else manual
        val lightX = if (timed) clamp((if (light.altitude < 0) max(light.moon, 0.0) else light.sun) * 2 - 1, -1.0, 1.0) * 0.9 else if (manualDark) 0.3 else -0.35
        val lightWarmth = if (timed) clamp(light.gold * 0.9 + light.dusk * 0.75 + light.dawn * 0.45 + light.night * 0.34 + lamp * 0.2) else if (manualDark) 0.42 else 0.14
        fun tint(d: String, n: String) = ink(d, n, 5.2)
        fun f(v: Double) = String.format(Locale.US, "%.3f", v)
        val vars = linkedMapOf(
            "daylight" to f(1 - shade), "lamp" to f(lamp), "light-x" to f(lightX), "light-warmth" to f(lightWarmth),
            "sky-top" to skyTop, "sky-low" to skyLow,
            "t-transactions" to tint("0f5a6b", "8fd0dc"), "t-dues" to tint("b53b2c", "f3a091"), "t-wallets" to tint("8a4f24", "e0b48a"), "t-shopping" to tint("3d7a34", "a5d79b"),
            "t-budget" to tint("96640b", "ecc878"), "t-reports" to tint("2c5f94", "a3c6ea"), "t-categories" to tint("0d6c70", "8fd4d2"), "t-settings" to tint("44586a", "b7c7d6"),
            "paper" to color(paper), "solid" to color(card),
            "surface2" to color(ground("cfc4a8", "7c98a8", if (dark) 0.2 else 0.42)), "line" to color(ground("8a7b5e", "9fb6c2", if (dark) 0.2 else 0.3)),
            "ink" to ink("1b2a33", "ebe6d9", 10.0), "muted" to ink("58666c", "9aa8ac", 4.6),
            "primary" to ink("0d5c50", "7fd0bd", 5.2), "onprimary" to (if (dark) "#06231c" else "#ffffff"), "primarysoft" to color(ground("5fb3a1", "3f9c88", if (dark) 0.26 else 0.3)),
            "leaf" to ink("2c7548", "8fcd9d", 4.7), "leafsoft" to color(ground("6fbf7f", "4fa76a", 0.28)),
            "gold" to ink("b97a12", "e0b45c", 3.0), "goldsoft" to color(ground("e8b84a", "b98f33", if (dark) 0.24 else 0.34)), "goldink" to ink("6c4706", "f0d792", 6.5),
            "rose" to ink("b53b2c", "f0917f", 4.7), "rosesoft" to color(ground("e58a78", "c25a47", 0.28)),
            "blue" to ink("2c5f94", "9cc0e6", 4.7), "bluesoft" to color(ground("7fa9d6", "4d7fb3", 0.26)),
            "w1" to pair("1b7184", "3b93a5"), "w2" to pair("d19a2e", "d5a443"), "w3" to pair("a65a33", "b06a44"), "w4" to pair("5a8f4a", "6c9c5a"),
            "w5" to pair("2e4a7d", "5373b3"), "w6" to pair("c2452f", "cf5b45"), "wp" to pair("fff6de", "d9cfb4"), "wl" to pair("3a2c22", "d8cdb6"),
            "wash-top" to color(washTop), "wash-low" to color(washLow),
            "backdrop" to f(0.4 - 0.08 * shade), "warmth" to f(warmth), "shade" to f(shade), "grainlight" to f(headroom),
        )
        return Palette(vars, dark)
    }

    class Scene(val top: String, val low: String, val water: String, val deep: String, val lamps: Double)

    fun sceneColors(light: Light): Scene {
        val depth = light.night + 0.74 * light.dusk
        val grey = mix(parse("9fb7c1"), parse("1b324e"), depth)
        fun atmosphere(vararg s: String) = color(mix(pigment(light, *s), grey, light.cloud * 0.54))
        return Scene(
            atmosphere("0d2041", "373554", "ffc89f", "84c9ed", "f5ad74"), atmosphere("7288b2", "e49783", "ffdfb0", "fff3d0", "ffcb81"),
            atmosphere("254f80", "7d6579", "d5bba5", "8fcfd6", "d59861"), atmosphere("112c52", "3b4662", "97b6c5", "4f9aa8", "aa7058"),
            clamp(light.night + 0.53 * light.dusk + 0.24 * light.gold + 0.24 * light.rainfall),
        )
    }

    fun skyDepth(light: Light) = clamp(light.night + light.dusk * 0.72)

    /** web dates.ts greeting() */
    fun greeting(hour: Int, en: Boolean): String = when {
        hour < 4 -> if (en) "Good night" else "শুভ রাত্রি"
        hour < 12 -> if (en) "Good morning" else "শুভ সকাল"
        hour < 16 -> if (en) "Good afternoon" else "শুভ দুপুর"
        hour < 18 -> if (en) "Good afternoon" else "শুভ বিকেল"
        hour < 20 -> if (en) "Good evening" else "শুভ সন্ধ্যা"
        else -> if (en) "Good night" else "শুভ রাত্রি"
    }
}
