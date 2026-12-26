package app.hishab.core

import kotlin.math.*
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * Live Environment Engine — port of src/lib/environment.ts (itself after দিনলিপি's
 * clock.ts · palette.ts · daylight.ts). One source for the solar hour at Dhaka,
 * reproducible seasonal weather, the painted sky and every colour of the app.
 * No network, no GPS, no API. Nothing here is displayed as a clock.
 */
object Environment {
    const val HOUR = 3_600_000L
    const val DAY = 24 * HOUR
    private const val RAD = PI / 180
    private const val J1970 = 2440588.0
    private const val J2000 = 2451545.0
    private const val J0 = 0.0009
    private const val LAT = 23.8
    private const val LON = 90.4

    val tones = listOf("night", "dusk", "dawn", "day", "gold")
    private val cycle: List<Pair<Double, String>> = listOf(
        0.0 to "night", 4.8 to "night", 5.46 to "dusk", 6.09 to "dawn", 7.55 to "dawn",
        10.22 to "day", 13.8 to "day", 16.68 to "gold", 17.92 to "gold",
        18.52 to "dusk", 19.35 to "night", 24.0 to "night"
    )
    private val skies: Map<String, Map<String, Double>> = mapOf(
        "clear" to mapOf("cloud" to 0.0, "fog" to 0.0, "rainfall" to 0.0, "breeze" to 0.74),
        "fair" to mapOf("cloud" to 0.06, "fog" to 0.0, "rainfall" to 0.0, "breeze" to 1.06),
        "cloudy" to mapOf("cloud" to 0.68, "fog" to 0.11, "rainfall" to 0.0, "breeze" to 1.65),
        "rain" to mapOf("cloud" to 1.0, "fog" to 0.23, "rainfall" to 1.0, "breeze" to 2.4),
        "mist" to mapOf("cloud" to 0.32, "fog" to 1.0, "rainfall" to 0.0, "breeze" to 0.4)
    )

    fun clamp(v: Double, lo: Double = 0.0, hi: Double = 1.0) = max(lo, min(hi, v))
    fun smooth(a: Double, b: Double, v: Double): Double {
        val p = clamp((v - a) / (b - a)); return p * p * (3 - 2 * p)
    }

    data class Forecast(val now: String, val next: String, val fraction: Double)
    data class Light(
        val night: Double, val dusk: Double, val dawn: Double, val day: Double, val gold: Double,
        val sun: Double, val moon: Double, val moonHeight: Double, val altitude: Double,
        val cloud: Double, val fog: Double, val rainfall: Double, val breeze: Double
    ) {
        operator fun get(tone: String) = when (tone) {
            "night" -> night; "dusk" -> dusk; "dawn" -> dawn; "day" -> day; "gold" -> gold
            else -> 0.0
        }
    }
    data class Moment(val at: Long, val skyHour: Double, val light: Light, val weather: String, val moonFraction: Double)
    data class SceneColors(
        val top: String, val middle: String, val low: String, val mist: String, val water: String, val deep: String,
        val cloud: String, val haze: String, val ambient: String, val interior: RGB, val lamps: Double, val depth: Double
    )
    data class EnvPalette(val vars: Map<String, String>, val dark: Boolean)

    /** Wall time of this device as a calendar whose UTC accessors read local hours. */
    fun dateAt(time: Long): LocalDateTime = LocalDateTime.ofInstant(Instant.ofEpochMilli(time), ZoneId.systemDefault())

    private fun toDays(time: Long): Double = time / DAY.toDouble() - 0.5 + J1970 - J2000
    private fun fromJulian(j: Double): Long = ((j + 0.5 - J1970) * DAY).toLong()
    private fun deltaT(d: Double): Double {
        val y = 2000 + d / 365.2425
        val t: Double
        if (y < 1920) { t = y - 1900; return -2.79 + t * (1.494119 + t * (-0.0598939 + t * (0.0061966 - t * 197e-6))) }
        if (y < 1941) { t = y - 1920; return 21.2 + t * (0.84493 + t * (-0.0761 + t * 0.0020936)) }
        if (y < 1961) { t = y - 1950; return 29.07 + t * (0.407 + t * (-1 / 233.0 + t / 2547.0)) }
        if (y < 1986) { t = y - 1975; return 45.45 + t * (1.067 + t * (-1 / 260.0 - t / 718.0)) }
        if (y < 2005) { t = y - 2000; return 63.86 + t * (0.3345 + t * (-0.060374 + t * (0.0017275 + t * (651814e-9 + t * 2373599e-11)))) }
        if (y < 2050) { t = y - 2000; return 62.92 + t * (0.32217 + t * 0.005589) }
        t = (y - 1820) / 100; return -20 + 32 * t * t - 0.5628 * (2150 - y)
    }
    private fun toDaysTT(d: Double) = d + deltaT(d) / 86400.0
    private fun siderealTime(d: Double, lw: Double) = RAD * (280.46061837 + 360.98564736629 * d) - lw
    private fun wrapPi(a: Double) = a - 2 * PI * round(a / (2 * PI))

    private class SunCoords(val ra: Double, val dec: Double, val lon: Double)
    private fun sunCoords(d: Double): SunCoords {
        val t = d / 36525
        val l0 = RAD * (280.46646 + t * (36000.76983 + t * 3032e-7))
        val m = RAD * (357.52911 + t * (35999.05029 - t * 1537e-7))
        val sinM = sin(m); val cosM = cos(m)
        val c = RAD * ((1.914602 - t * (0.004817 + t * 14e-6)) * sinM + (0.019993 - 101e-6 * t) * 2 * sinM * cosM + 289e-6 * sinM * (3 - 4 * sinM * sinM))
        val om = RAD * (125.04 - 1934.136 * t)
        val l = l0 + c - RAD * (0.00569 + 0.00478 * sin(om))
        val e = RAD * (23.439291 - t * (0.0130042 + t * (16e-8 - t * 504e-9))) + RAD * 0.00256 * cos(om)
        return SunCoords(atan2(cos(e) * sin(l), cos(l)), asin(sin(e) * sin(l)), l)
    }
    private fun solarTransit(dt0: Double, lw: Double): Double {
        var dt = dt0
        repeat(3) { dt -= wrapPi(siderealTime(dt, lw) - sunCoords(toDaysTT(dt)).ra) / (2 * PI) }
        return dt
    }
    private fun solarDayTransit(date: Long, lw: Double): Double {
        val lon = J0 + lw / (2 * PI)
        return solarTransit(round(toDays(date) - lon) + lon, lw)
    }
    private fun altAngle(H: Double, phi: Double, dec: Double) = asin(sin(phi) * sin(dec) + cos(phi) * cos(dec) * cos(H))
    private fun getSetJ(h0: Double, a0: Double, b0: Double, sa: Double, sb: Double, dt: Double, lw: Double, phi: Double, decT: Double): Double {
        val s0 = sin(h0)
        val rising = sa < sb
        if (!((sa - s0) * (sb - s0) <= 0)) return Double.NaN
        val cosH0 = (s0 - sin(phi) * sin(decT)) / (cos(phi) * cos(decT))
        val H0 = when { cosH0 <= -1 -> PI; cosH0 >= 1 -> 0.0; else -> acos(cosH0) }
        var a = a0; var b = b0
        var d = dt + (if (rising) -H0 else H0) / (2 * PI)
        var dx = b - a
        while (true) {
            val c = sunCoords(toDaysTT(d))
            val H = siderealTime(d, lw) - c.ra
            val k = cos(phi) * cos(c.dec)
            val f = sin(phi) * sin(c.dec) + k * cos(H) - s0
            if ((f < 0) == rising) a = d else b = d
            val step = f / (2 * PI * k * sin(H))
            if (d + step > a && d + step < b && abs(step) <= abs(dx) / 2) {
                dx = step; d += step
                if (abs(step) < 1e-5) return d
            } else {
                dx = (b - a) / 2; d = a + dx
                if (b - a < 1e-8) return d
            }
        }
    }
    /** SunCalc 2.1.4's sunrise/sunset for Dhaka on the civil day of [dateMs] (UTC-like wall time). */
    private fun sunTimes(dateMs: Long): Triple<Long, Long, Double> {
        val lw = RAD * -LON
        val phi = RAD * LAT
        val dh = -2.076 * sqrt(0.0) / 60 * RAD
        fun day(date: Long): Pair<Long, Long> {
            val dt = solarDayTransit(date, lw)
            val dec = sunCoords(toDaysTT(dt)).dec
            val decPrev = sunCoords(toDaysTT(dt - 0.5)).dec
            val decNext = sunCoords(toDaysTT(dt + 0.5)).dec
            val sNoon = cos(phi - dec)
            val sNadir1 = -cos(phi + decPrev)
            val sNadir2 = -cos(phi + decNext)
            val start = dt - 0.5
            val end = start + 1
            val prev = start < dt - 0.5
            val next = end > dt + 0.5
            val dt2 = if (prev) solarTransit(dt - 1, lw) else if (next) solarTransit(dt + 1, lw) else dt
            val dec2 = if (dt2 == dt) dec else sunCoords(toDaysTT(dt2)).dec
            val sNoon2 = cos(phi - dec2)
            val h0 = (-0.833 + dh) * RAD
            var jrise = getSetJ(h0, dt - 0.5, dt, sNadir1, sNoon, dt, lw, phi, dec)
            var jset = getSetJ(h0, dt, dt + 0.5, sNoon, sNadir2, dt, lw, phi, dec)
            if (next && !(jrise >= start)) jrise = getSetJ(h0, dt + 0.5, dt2, sNadir2, sNoon2, dt2, lw, phi, dec2)
            if (prev && !(jset < end)) jset = getSetJ(h0, dt2, dt - 0.5, sNoon2, sNadir1, dt2, lw, phi, dec2)
            val rise = if (jrise >= start && jrise < end) fromJulian(jrise + J2000) else Long.NaN
            val set = if (jset >= start && jset < end) fromJulian(jset + J2000) else Long.NaN
            return rise to set
        }
        val (rise, set) = day(dateMs)
        val (_, prevSet) = day(dateMs - DAY)
        val (nextRise, _) = day(dateMs + DAY)
        return Triple(rise, set, prevSet.toDouble())
    }

    private data class Almanac(val midnight: Long, val rise: Long, val set: Long, val previousSet: Long, val nextRise: Long)
    private var almanac: Almanac? = null

    /** Stretches the day so 6 is always sunrise and 18 always sunset at Dhaka, in any season. */
    fun solarTime(date: LocalDateTime): Pair<Double, Double> {
        // Convert local calendar fields to a UTC-epoch-like number so arithmetic matches JS dateAt()
        val wall = date.toInstant(java.time.ZoneOffset.UTC).toEpochMilli()
        val midnight = Math.floorDiv(wall, DAY) * DAY
        val a = almanac
        val al = if (a != null && a.midnight == midnight) a else {
            val (rise, set, prevSet) = sunTimes(midnight + 12 * HOUR)
            Almanac(midnight, rise, set, prevSet.toLong(), 0L).also { almanac = it }
        }
        val instant = wall - 6 * HOUR
        val solar = when {
            instant < al.rise -> 6 - 12 * (al.rise - instant) / (al.rise - al.previousSet).toDouble()
            instant > al.set -> 18 + 12 * (instant - al.set) / (al.set - al.previousSet).toDouble()
            else -> 6 + 12 * (instant - al.rise) / (al.set - al.rise).toDouble()
        }
        val skyHour = (solar + 24) % 24
        val moon = ((skyHour + 6) % 24) / 12
        return skyHour to if (moon <= 1) moon else -1.0
    }

    /** Seasonal, reproducible weather in 90-minute windows. */
    fun forecast(date: LocalDateTime): Forecast {
        val period = date.toInstant(java.time.ZoneOffset.UTC).toEpochMilli() / (HOUR * 1.5)
        fun scene(i: Long): String {
            val stamp = LocalDateTime.ofInstant(Instant.ofEpochMilli(i * HOUR * 1.5), java.time.ZoneOffset.UTC)
            val m = stamp.monthValue - 1
            val h = stamp.hour
            val monsoon = m in 4..8
            var n = (i xor (i ushr 16)) * 0x7feb352dL
            n = (n xor (n ushr 15)) * 0x846ca68bL
            val key = ((n xor (n ushr 16)) ushr 0) % 100
            if ((m == 11 || m < 2) && h in 4..7 && key < 26) return "mist"
            if (key < (if (monsoon) 23 else 3)) return "rain"
            if (key < (if (monsoon) 46 else 12)) return "cloudy"
            return if (key < 62) "fair" else "clear"
        }
        val i = Math.floorDiv(period, 1)
        return Forecast(scene(i), scene(i + 1), period - i)
    }

    fun lightFor(hour: Double, moon: Double, sky: Forecast): Light {
        var idx = cycle.indexOfFirst { it.first > hour }
        if (idx < 0) idx = cycle.size - 1
        val (a, from) = cycle[idx - 1]
        val (b, to) = cycle[idx]
        val ratio = smooth(a, b, hour)
        val s = skies.getValue(sky.now)
        val m = clamp(moon)
        val res = DoubleArray(5)
        val byName = tones.withIndex().associate { it.value to it.index }
        res[byName.getValue(from)] += 1 - ratio
        res[byName.getValue(to)] += ratio
        val keys = listOf("cloud", "fog", "breeze", "rainfall")
        val vals = keys.associateWith { k -> s.getValue(k) }.toMutableMap()
        val blend = smooth(0.91, 1.0, sky.fraction)
        for (k in keys) vals[k] = vals.getValue(k) + (skies.getValue(sky.next).getValue(k) - vals.getValue(k)) * blend
        return Light(res[0], res[1], res[2], res[3], res[4],
            clamp((hour - 6) / 12), m, if (moon < 0) 0.0 else sin(moon * PI),
            sin((hour - 6) * PI / 12), vals.getValue("cloud"), vals.getValue("fog"),
            vals.getValue("rainfall"), vals.getValue("breeze"))
    }

    /** Lit share of the moon, 0 (new) – 1 (full): SunCalc's moonCoords + sunCoords. */
    fun moonFraction(now: Long): Double {
        val d = toDays(now)
        val m = RAD * (357.5291 + 0.98560028 * d)
        val l = m + RAD * (1.9148 * sin(m) + 0.02 * sin(2 * m) + 0.0003 * sin(3 * m)) + RAD * 102.9372 + PI
        val sunDec = asin(sin(l) * sin(RAD * 23.4397))
        val sunRa = atan2(cos(RAD * 23.4397) * sin(l), cos(l))
        val L = RAD * (218.316 + 13.176396 * d)
        val M = RAD * (134.963 + 13.064993 * d)
        val F = RAD * (93.272 + 13.229350 * d)
        val lon = L + RAD * 6.289 * sin(M)
        val lat = RAD * 5.128 * sin(F)
        val dist = 385001 - 20905 * cos(M)
        val moonDec = asin(sin(lat) * cos(RAD * 23.4397) + cos(lat) * sin(RAD * 23.4397) * sin(lon - atan2(cos(RAD * 23.4397) * sin(l), cos(l))))
        val moonRa = atan2(sin(lon) * cos(RAD * 23.4397) - tan(lat) * sin(RAD * 23.4397),
            cos(lon))
        val phi = acos(clamp(sin(sunDec) * sin(moonDec) + cos(sunDec) * cos(moonDec) * cos(sunRa - moonRa), -1.0, 1.0))
        val inc = atan2(149598e3 * sin(phi), dist - 149598e3 * cos(phi))
        return (1 + cos(inc)) / 2
    }

    fun measure(now: Long, fixed: String? = null): Moment {
        val date = dateAt(now)
        val (skyHour, moon) = solarTime(date)
        val sky = if (fixed != null) Forecast(fixed, fixed, 0.0) else forecast(date)
        return Moment(now, skyHour, lightFor(skyHour, moon, sky), if (sky.fraction > 0.955) sky.next else sky.now, moonFraction(now))
    }

    /* ---------------- colour (daylight.ts) ---------------- */
    type RGB = DoubleArray

    fun hexToRgb(hex: String): RGB {
        val s = hex.removePrefix("#")
        return doubleArrayOf(s.substring(0, 2).toInt(16).toDouble(), s.substring(2, 4).toInt(16).toDouble(), s.substring(4, 6).toInt(16).toDouble())
    }
    private fun color(a: RGB): String = "#" + a.joinToString("") { Math.round(clamp(it, 0.0, 255.0)).toInt().toString(16).padStart(2, '0') }
    private fun triple(a: RGB) = a.joinToString(",") { Math.round(clamp(it, 0.0, 255.0)).toString() }
    private fun mix(a: RGB, b: RGB, p: Double): RGB = doubleArrayOf(a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p)
    private val WHITE = doubleArrayOf(255.0, 255.0, 255.0)
    private val BLACK = doubleArrayOf(0.0, 0.0, 0.0)

    private fun luma(a: RGB): Double {
        fun chan(v: Double): Double { val x = v / 255.0; return if (x <= 0.04045) x / 3294.6 else ((x + 0.055) / 1.055).pow(2.4) }
        return chan(a[0]) * 0.2126 + chan(a[1]) * 0.7152 + chan(a[2]) * 0.0722
    }
    fun contrast(a: RGB, b: RGB): Double {
        val x = luma(a); val y = luma(b)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    private class Surface(val paper: RGB, val dark: Boolean, val headroom: Double) {
        val deepest get() = if (dark) WHITE else BLACK
        fun ground(light: String, night: String, fraction: Double): RGB =
            mix(paper, hexToRgb(if (dark) night else light), fraction * headroom)
        fun ink(light: String, night: String, floor: Double = 6.9): String {
            val preferred = hexToRgb(if (dark) night else light)
            val target = min(contrast(paper, deepest), floor)
            if (contrast(paper, preferred) >= target) return color(preferred)
            var low = 0.0; var high = 1.0
            repeat(10) {
                val p = (low + high) / 2
                if (contrast(paper, mix(preferred, deepest, p)) < target) low = p else high = p
            }
            return color(mix(preferred, deepest, high))
        }
    }
    private fun surface(basis: RGB): Surface {
        val paper0 = hexToRgb(color(basis))
        val dark = luma(paper0) < 0.179
        val deepest = if (dark) WHITE else BLACK
        var paper = paper0
        if (contrast(paper, deepest) < 8) {
            val away = if (dark) BLACK else WHITE
            var low = 0.0; var high = 1.0
            repeat(10) {
                val p = (low + high) / 2
                if (contrast(mix(paper, away, p), deepest) < 8) low = p else high = p
            }
            paper = hexToRgb(color(mix(paper, away, high)))
        }
        return Surface(paper, dark, smooth(4.6, 10.5, contrast(paper, deepest)))
    }
    private fun pigmentOf(light: Light) = fun(vararg stops: String): RGB {
        val acc = doubleArrayOf(0.0, 0.0, 0.0)
        tones.forEachIndexed { i, tone ->
            val c = hexToRgb(stops[i]); val w = light[tone]
            acc[0] += c[0] * w; acc[1] += c[1] * w; acc[2] += c[2] * w
        }
        return acc
    }

    fun sceneColors(light: Light): SceneColors {
        val pigment = pigmentOf(light)
        val depth = light.night + 0.74 * light.dusk
        val overcast = light.cloud
        val grey = mix(hexToRgb("9fb7c1"), hexToRgb("1b324e"), depth)
        fun atmosphere(vararg stops: String) = mix(pigment(*stops), grey, overcast * 0.54)
        return SceneColors(
            top = color(atmosphere("0d2041", "373554", "ffc89f", "84c9ed", "f5ad74")),
            middle = color(atmosphere("234876", "6d5881", "ffd6ae", "b0dded", "ffbc70")),
            low = color(atmosphere("7288b2", "e49783", "ffdfb0", "fff3d0", "ffcb81")),
            mist = color(atmosphere("9cbfe6", "fcc6a2", "fff0cf", "fff9e7", "ffe599")),
            water = color(atmosphere("254f80", "7d6579", "d5bba5", "8fcfd6", "d59861")),
            deep = color(atmosphere("112c52", "3b4662", "97b6c5", "4f9aa8", "aa7058")),
            cloud = triple(mix(pigment("3a4a6e", "d9a3a8", "fff1e2", "ffffff", "ffe2b8"),
                mix(hexToRgb("8e9aa5"), hexToRgb("2b3850"), depth), overcast * 0.7)),
            haze = triple(atmosphere("5a79a8", "e0a898", "fff0d6", "eaf3f2", "ffdca0")),
            ambient = color(mix(pigment("2f4379", "b98a9f", "ffe1cc", "ffffff", "ffd9a3"),
                mix(hexToRgb("b7c3ca"), hexToRgb("44557a"), depth), overcast * 0.5 + light.rainfall * 0.14)),
            interior = mix(pigment("3b3644", "86696c", "efdccd", "f3ebe0", "f7d7a8"),
                mix(hexToRgb("a9b0b3"), hexToRgb("2b3140"), depth), overcast * 0.42),
            lamps = clamp(light.night + 0.53 * light.dusk + 0.24 * light.gold + 0.24 * light.rainfall),
            depth = depth
        )
    }

    fun paletteFor(light: Light, mode: String, systemDark: Boolean): EnvPalette {
        val pigment = pigmentOf(light)
        val manualDark = mode == "dark" || (mode == "system" && systemDark)
        val timed = mode == "time"
        val depth = light.night + 0.74 * light.dusk
        val shade = if (timed) depth else if (manualDark) 1.0 else 0.0
        val cloud = light.cloud * 0.23
        val paperTone = pigment("0b161c", "3c3d55", "edf1ee", "f8f5ec", "f8e9cf")
        val weathered = mix(mix(paperTone, mix(hexToRgb("dbe4e2"), hexToRgb("12273a"), depth), cloud),
            mix(hexToRgb("eceeec"), hexToRgb("1b2b37"), depth), light.fog * 0.16)
        val s = surface(if (timed) weathered else hexToRgb(if (manualDark) "0d151a" else "f6f2e9"))
        val warmth = if (timed) light.gold * 0.92 + light.dawn * 0.4 + light.dusk * 0.32 else 0.13 * (1 - shade)
        fun pair(day: String, night: String) = color(mix(hexToRgb(day), hexToRgb(night), shade))
        val card = s.ground("fffdf8", "22343f", 0.62)
        val washTop = if (timed) pigment("2e4a7d", "7b5c8d", "8fb9c6", "1b7184", "d9962e") else hexToRgb(if (manualDark) "3b93a5" else "1b7184")
        val washLow = if (timed) pigment("1b7184", "c26a4f", "e7b98c", "d19a2e", "cf6a37") else hexToRgb(if (manualDark) "d5a443" else "d19a2e")
        val real = sceneColors(light)
        val skyTop = if (timed) real.top else if (manualDark) "#0d2041" else "#84c9ed"
        val skyLow = if (timed) real.low else if (manualDark) "#7288b2" else "#fff3d0"
        val lamp = if (timed) real.lamps else if (manualDark) 1.0 else 0.0
        val lightX = if (timed) clamp((if (light.altitude < 0) max(light.moon, 0.0) else light.sun) * 2 - 1, -1.0, 1.0) * 0.9
        else if (manualDark) 0.3 else -0.35
        val lightWarmth = if (timed) clamp(light.gold * 0.9 + light.dusk * 0.75 + light.dawn * 0.45 + light.night * 0.34 + lamp * 0.2)
        else if (manualDark) 0.42 else 0.14
        fun tint(day: String, night: String) = s.ink(day, night, 5.2)
        val vars = linkedMapOf(
            "daylight" to "%.3f".format(1 - shade), "lamp" to "%.3f".format(lamp),
            "light-x" to "%.3f".format(lightX), "light-warmth" to "%.3f".format(lightWarmth),
            "sky-top" to skyTop, "sky-low" to skyLow,
            "t-transactions" to tint("0f5a6b", "8fd0dc"), "t-dues" to tint("b53b2c", "f3a091"),
            "t-wallets" to tint("8a4f24", "e0b48a"), "t-shopping" to tint("3d7a34", "a5d79b"),
            "t-budget" to tint("96640b", "ecc878"), "t-reports" to tint("2c5f94", "a3c6ea"),
            "t-categories" to tint("0d6c70", "8fd4d2"), "t-settings" to tint("44586a", "b7c7d6"),
            "paper" to color(s.paper), "solid" to color(card),
            "surface2" to color(s.ground("cfc4a8", "7c98a8", if (s.dark) 0.2 else 0.42)),
            "line" to color(s.ground("8a7b5e", "9fb6c2", if (s.dark) 0.2 else 0.3)),
            "ink" to s.ink("1b2a33", "ebe6d9", 10.0), "muted" to s.ink("58666c", "9aa8ac", 4.6),
            "primary" to s.ink("0d5c50", "7fd0bd", 5.2), "onprimary" to if (s.dark) "#06231c" else "#ffffff",
            "primarysoft" to color(s.ground("5fb3a1", "3f9c88", if (s.dark) 0.26 else 0.3)),
            "leaf" to s.ink("2c7548", "8fcd9d", 4.7), "leafsoft" to color(s.ground("6fbf7f", "4fa76a", 0.28)),
            "gold" to s.ink("b97a12", "e0b45c", 3.0), "goldsoft" to color(s.ground("e8b84a", "b98f33", if (s.dark) 0.24 else 0.34)),
            "goldink" to s.ink("6c4706", "f0d792", 6.5),
            "rose" to s.ink("b53b2c", "f0917f", 4.7), "rosesoft" to color(s.ground("e58a78", "c25a47", 0.28)),
            "blue" to s.ink("2c5f94", "9cc0e6", 4.7), "bluesoft" to color(s.ground("7fa9d6", "4d7fb3", 0.26)),
            "w1" to pair("1b7184", "3b93a5"), "w2" to pair("d19a2e", "d5a443"), "w3" to pair("a65a33", "b06a44"),
            "w4" to pair("5a8f4a", "6c9c5a"), "w5" to pair("2e4a7d", "5373b3"), "w6" to pair("c2452f", "cf5b45"),
            "wp" to pair("fff6de", "d9cfb4"), "wl" to pair("3a2c22", "d8cdb6"),
            "wash-top" to color(washTop), "wash-low" to color(washLow),
            "backdrop" to "%.3f".format(0.4 - 0.08 * shade), "warmth" to "%.3f".format(warmth),
            "shade" to "%.3f".format(shade), "grainlight" to "%.3f".format(s.headroom)
        )
        return EnvPalette(vars, s.dark)
    }

    fun phaseOf(light: Light): String = tones.maxByOrNull { light[it] } ?: "night"

    /** A moment for an explicit local calendar time (used by tests and the emulator). */
    fun at(y: Int, m: Int, d: Int, h: Int, min: Int = 0): Long =
        LocalDateTime.of(y, m, d, h, min).toInstant(java.time.ZoneOffset.UTC).toEpochMilli()
}
