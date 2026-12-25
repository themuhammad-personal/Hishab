package com.hishab.app.env

import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime
import kotlin.math.PI
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Unified Live Environment Engine (exact port of `src/lib/environment.ts` + `clock.ts` + `daylight.ts` + `palette.ts`).
 * Computes Dhaka sunrise/sunset solar hours, lunar arc, deterministic seasonal 90-min weather,
 * WCAG contrast-safe adaptive palette for all 4 ThemeModes (`time`, `light`, `dark`, `system`),
 * and live scene colors — 100% offline.
 */
enum class Weather(val key: String) {
    CLEAR("clear"), FAIR("fair"), CLOUDY("cloudy"), RAIN("rain"), MIST("mist");

    companion object {
        fun fromKey(k: String?): Weather? = entries.firstOrNull { it.key == k?.trim()?.lowercase() }
    }
}

enum class Tone { NIGHT, DUSK, DAWN, DAY, GOLD }

enum class DayStage(val key: String) {
    DAWN("dawn"), MORNING("morning"), NOON("noon"), AFTERNOON("afternoon"),
    GOLDEN("golden"), DUSK("dusk"), NIGHT("night"),
}

data class EnvOverrides(
    val timeMinutes: Int? = null,
    val weather: Weather? = null,
    val speed: Double = 1.0,
)

data class Forecast(val now: Weather, val next: Weather, val fraction: Double)

data class Light(
    val night: Double,
    val dusk: Double,
    val dawn: Double,
    val day: Double,
    val gold: Double,
    val sun: Double,
    val moon: Double,
    val moonHeight: Double,
    val altitude: Double,
    val cloud: Double,
    val fog: Double,
    val rainfall: Double,
    val breeze: Double,
) {
    operator fun get(tone: Tone): Double = when (tone) {
        Tone.NIGHT -> night
        Tone.DUSK -> dusk
        Tone.DAWN -> dawn
        Tone.DAY -> day
        Tone.GOLD -> gold
    }
}

data class SolarTimeResult(
    val skyHour: Double,
    val moon: Double,
    val moonPhase: Double,
    val moonFraction: Double,
)

data class Moment(
    val at: Long,
    val wallHour: Int,
    val wallMinute: Int,
    val skyHour: Double,
    val stage: DayStage,
    val light: Light,
    val weather: Weather,
    val moonFraction: Double,
    val moonPhase: Double,
)

data class Rgb(val r: Double, val g: Double, val b: Double) {
    fun toHex(): String {
        val rr = r.coerceIn(0.0, 255.0).roundToInt()
        val gg = g.coerceIn(0.0, 255.0).roundToInt()
        val bb = b.coerceIn(0.0, 255.0).roundToInt()
        return "#%02x%02x%02x".format(rr, gg, bb)
    }

    fun toArgbInt(alpha: Float = 1f): Int {
        val a = (alpha.coerceIn(0f, 1f) * 255f).roundToInt()
        val rr = r.coerceIn(0.0, 255.0).roundToInt()
        val gg = g.coerceIn(0.0, 255.0).roundToInt()
        val bb = b.coerceIn(0.0, 255.0).roundToInt()
        return (a shl 24) or (rr shl 16) or (gg shl 8) or bb
    }
}

data class SceneColors(
    val top: Rgb,
    val middle: Rgb,
    val low: Rgb,
    val mist: Rgb,
    val water: Rgb,
    val deep: Rgb,
    val cloud: Rgb,
    val haze: Rgb,
    val ambient: Rgb,
    val interior: Rgb,
    val lamps: Double,
    val depth: Double,
)

data class HishabPalette(
    val dark: Boolean,
    val daylight: Float,
    val lamp: Float,
    val lightX: Float,
    val lightWarmth: Float,
    val skyTop: Rgb,
    val skyLow: Rgb,
    val paper: Rgb,
    val solid: Rgb,
    val surfaceAlpha: Float,
    val surface2: Rgb,
    val line: Rgb,
    val ink: Rgb,
    val muted: Rgb,
    val primary: Rgb,
    val onPrimary: Rgb,
    val primarySoft: Rgb,
    val leaf: Rgb,
    val leafSoft: Rgb,
    val gold: Rgb,
    val goldSoft: Rgb,
    val goldInk: Rgb,
    val rose: Rgb,
    val roseSoft: Rgb,
    val blue: Rgb,
    val blueSoft: Rgb,
    val scrimAlpha: Float,
    val w1: Rgb, val w2: Rgb, val w3: Rgb, val w4: Rgb, val w5: Rgb, val w6: Rgb,
    val wp: Rgb, val wl: Rgb,
    val washTop: Rgb,
    val washLow: Rgb,
    val backdropAlpha: Float,
    val pageTints: Map<String, Rgb>,
)

object EnvironmentEngine {
    private const val HOUR_MS = 3_600_000L
    private const val DAY_MS = 24L * HOUR_MS
    private const val DHAKA_LAT = 23.8
    private const val DHAKA_LON = 90.4

    private val CYCLE: List<Pair<Double, Tone>> = listOf(
        0.0 to Tone.NIGHT, 4.8 to Tone.NIGHT, 5.46 to Tone.DUSK, 6.09 to Tone.DAWN, 7.55 to Tone.DAWN,
        10.22 to Tone.DAY, 13.8 to Tone.DAY, 16.68 to Tone.GOLD, 17.92 to Tone.GOLD,
        18.52 to Tone.DUSK, 19.35 to Tone.NIGHT, 24.0 to Tone.NIGHT,
    )

    private data class SkyProfile(val cloud: Double, val fog: Double, val rainfall: Double, val breeze: Double)

    private val SKIES = mapOf(
        Weather.CLEAR to SkyProfile(0.0, 0.0, 0.0, 0.74),
        Weather.FAIR to SkyProfile(0.06, 0.0, 0.0, 1.06),
        Weather.CLOUDY to SkyProfile(0.68, 0.11, 0.0, 1.65),
        Weather.RAIN to SkyProfile(1.0, 0.23, 1.0, 2.4),
        Weather.MIST to SkyProfile(0.32, 1.0, 0.0, 0.4),
    )

    fun clamp(v: Double, lo: Double = 0.0, hi: Double = 1.0): Double = max(lo, min(hi, v))

    fun smooth(a: Double, b: Double, v: Double): Double {
        val p = clamp((v - a) / (b - a))
        return p * p * (3.0 - 2.0 * p)
    }

    fun parseHex(hex: String): Rgb {
        val h = hex.removePrefix("#")
        return Rgb(
            h.substring(0, 2).toInt(16).toDouble(),
            h.substring(2, 4).toInt(16).toDouble(),
            h.substring(4, 6).toInt(16).toDouble(),
        )
    }

    fun mix(a: Rgb, b: Rgb, p: Double): Rgb =
        Rgb(a.r + (b.r - a.r) * p, a.g + (b.g - a.g) * p, a.b + (b.b - a.b) * p)

    private val WHITE = Rgb(255.0, 255.0, 255.0)
    private val BLACK = Rgb(0.0, 0.0, 0.0)

    fun luma(a: Rgb): Double {
        fun ch(v: Double): Double {
            val s = v / 255.0
            return if (s <= 0.04045) s / 12.92 else ((s + 0.055) / 1.055).pow(2.4)
        }
        return ch(a.r) * 0.2126 + ch(a.g) * 0.7152 + ch(a.b) * 0.0722
    }

    fun contrast(a: Rgb, b: Rgb): Double {
        val x = luma(a)
        val y = luma(b)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    fun lightFor(hour: Double, moon: Double, sky: Forecast): Light {
        val h = ((hour % 24.0) + 24.0) % 24.0
        val idx = CYCLE.indexOfFirst { it.first > h }.let { if (it > 0) it else CYCLE.lastIndex }
        val (a, from) = CYCLE[idx - 1]
        val (b, to) = CYCLE[idx]
        val ratio = smooth(a, b, h)
        val weights = DoubleArray(5)
        weights[from.ordinal] += 1.0 - ratio
        weights[to.ordinal] += ratio
        val pNow = SKIES[sky.now]!!
        val pNext = SKIES[sky.next]!!
        val blend = smooth(0.91, 1.0, sky.fraction)
        return Light(
            night = weights[Tone.NIGHT.ordinal],
            dusk = weights[Tone.DUSK.ordinal],
            dawn = weights[Tone.DAWN.ordinal],
            day = weights[Tone.DAY.ordinal],
            gold = weights[Tone.GOLD.ordinal],
            sun = clamp((h - 6.0) / 12.0),
            moon = clamp(moon),
            moonHeight = if (moon < 0.0) 0.0 else sin(moon * PI),
            altitude = sin(((h - 6.0) * PI) / 12.0),
            cloud = pNow.cloud + (pNext.cloud - pNow.cloud) * blend,
            fog = pNow.fog + (pNext.fog - pNow.fog) * blend,
            rainfall = pNow.rainfall + (pNext.rainfall - pNow.rainfall) * blend,
            breeze = pNow.breeze + (pNext.breeze - pNow.breeze) * blend,
        )
    }

    /** Stretches the day so 6.0 = Dhaka sunrise and 18.0 = Dhaka sunset in every season. */
    fun solarTime(wallUtcMs: Long): SolarTimeResult {
        val midnight = Math.floorDiv(wallUtcMs, DAY_MS) * DAY_MS
        val origin = midnight - 6L * HOUR_MS
        val s0 = SunCalc.getTimes(origin + 12L * HOUR_MS, DHAKA_LAT, DHAKA_LON)
        val sPrev = SunCalc.getTimes(origin - DAY_MS + 12L * HOUR_MS, DHAKA_LAT, DHAKA_LON)
        val sNext = SunCalc.getTimes(origin + DAY_MS + 12L * HOUR_MS, DHAKA_LAT, DHAKA_LON)
        val rise = s0.sunriseMs
        val set = s0.sunsetMs
        val prevSet = sPrev.sunsetMs
        val nextRise = sNext.sunriseMs
        val instant = wallUtcMs - 6L * HOUR_MS
        val solar = when {
            instant < rise -> 6.0 - (12.0 * (rise - instant)) / max(1L, rise - prevSet)
            instant > set -> 18.0 + (12.0 * (instant - set)) / max(1L, nextRise - set)
            else -> 6.0 + (12.0 * (instant - rise)) / max(1L, set - rise)
        }
        val skyHour = ((solar % 24.0) + 24.0) % 24.0
        val moon = ((skyHour + 6.0) % 24.0) / 12.0
        val illum = SunCalc.getMoonIllumination(instant)
        return SolarTimeResult(
            skyHour = skyHour,
            moon = if (moon <= 1.0) moon else -1.0,
            moonPhase = illum.phase,
            moonFraction = illum.fraction,
        )
    }

    /** Deterministic seasonal offline weather in 90-minute windows (exact hash match with Web). */
    fun forecast(wallUtcMs: Long, forced: Weather? = null): Forecast {
        if (forced != null) return Forecast(forced, forced, 0.0)
        val windowMs = HOUR_MS * 1.5
        val period = wallUtcMs.toDouble() / windowMs
        fun scene(i: Int): Weather {
            val stampMs = (i.toDouble() * windowMs).toLong()
            val zdt = Instant.ofEpochMilli(stampMs).atZone(ZoneOffset.UTC)
            val m = zdt.monthValue - 1 // 0..11 matching JS getUTCMonth()
            val h = zdt.hour
            val monsoon = m in 4..8
            var n = (i xor (i ushr 16)) * 0x7feb352d
            n = (n xor (n ushr 15)) * 0x846ca68b.toInt()
            val key = ((n xor (n ushr 16)).toUInt() % 100u).toInt()
            if ((m == 11 || m < 2) && h in 4..7 && key < 26) return Weather.MIST
            if (key < if (monsoon) 23 else 3) return Weather.RAIN
            if (key < if (monsoon) 46 else 12) return Weather.CLOUDY
            return if (key < 62) Weather.FAIR else Weather.CLEAR
        }
        val i = floor(period).toInt()
        return Forecast(scene(i), scene(i + 1), period - i)
    }

    fun stageOf(skyHour: Double): DayStage = when {
        skyHour < 5.0 || skyHour >= 19.35 -> DayStage.NIGHT
        skyHour < 6.8 -> DayStage.DAWN
        skyHour < 11.5 -> DayStage.MORNING
        skyHour < 14.8 -> DayStage.NOON
        skyHour < 16.5 -> DayStage.AFTERNOON
        skyHour < 18.0 -> DayStage.GOLDEN
        else -> DayStage.DUSK
    }

    fun phaseOf(light: Light): Tone = Tone.entries.maxByOrNull { light[it] } ?: Tone.NIGHT

    /** Parses hidden dev/test overrides (?time=HH:MM&weather=...&speed=N) matching v3-enhancements. */
    fun readEnvOverrides(search: String = "", hash: String = ""): EnvOverrides {
        val hashQ = if ('?' in hash) hash.substring(hash.indexOf('?') + 1) else ""
        val searchQ = search.removePrefix("?")
        val params = LinkedHashMap<String, String>()
        fun parseParams(q: String) {
            if (q.isEmpty()) return
            for (part in q.split('&')) {
                val eq = part.indexOf('=')
                if (eq > 0) params[part.substring(0, eq)] = part.substring(eq + 1)
            }
        }
        parseParams(searchQ)
        parseParams(hashQ)

        var timeMinutes: Int? = null
        params["time"]?.trim()?.let { tp ->
            val m = Regex("""^(\d{1,2}):(\d{2})$""").matchEntire(tp)
            if (m != null) {
                val hh = m.groupValues[1].toInt()
                val mm = m.groupValues[2].toInt()
                if (hh in 0..23 && mm in 0..59) timeMinutes = hh * 60 + mm
            }
        }
        val weather = Weather.fromKey(params["weather"])
        val speed = params["speed"]?.toDoubleOrNull()?.takeIf { it > 0.0 && it <= 86400.0 } ?: 1.0
        return EnvOverrides(timeMinutes = timeMinutes, weather = weather, speed = speed)
    }

    fun measure(nowMs: Long = System.currentTimeMillis(), fixedWeather: Weather? = null, overrideMinutes: Int? = null): Moment {
        val localZdt = Instant.ofEpochMilli(nowMs).atZone(ZoneId.systemDefault())
        val effectiveZdt = if (overrideMinutes != null) {
            localZdt.toLocalDate().atTime(overrideMinutes / 60, overrideMinutes % 60).atZone(ZoneOffset.UTC)
        } else {
            ZonedDateTime.of(localZdt.toLocalDateTime(), ZoneOffset.UTC)
        }
        val wallUtcMs = effectiveZdt.toInstant().toEpochMilli()
        val solar = solarTime(wallUtcMs)
        val sky = forecast(wallUtcMs, fixedWeather)
        val light = lightFor(solar.skyHour, solar.moon, sky)
        val weather = if (sky.fraction > 0.955) sky.next else sky.now
        return Moment(
            at = nowMs,
            wallHour = effectiveZdt.hour,
            wallMinute = effectiveZdt.minute,
            skyHour = solar.skyHour,
            stage = stageOf(solar.skyHour),
            light = light,
            weather = weather,
            moonFraction = solar.moonFraction,
            moonPhase = solar.moonPhase,
        )
    }

    fun pigmentOf(light: Light, night: String, dusk: String, dawn: String, day: String, gold: String): Rgb {
        val stops = listOf(parseHex(night), parseHex(dusk), parseHex(dawn), parseHex(day), parseHex(gold))
        var r = 0.0
        var g = 0.0
        var b = 0.0
        Tone.entries.forEachIndexed { i, tone ->
            val w = light[tone]
            r += stops[i].r * w
            g += stops[i].g * w
            b += stops[i].b * w
        }
        return Rgb(r, g, b)
    }

    fun sceneColors(light: Light): SceneColors {
        val depth = light.night + 0.74 * light.dusk
        val overcast = light.cloud
        val grey = mix(parseHex("9fb7c1"), parseHex("1b324e"), depth)
        fun atmos(n: String, du: String, da: String, d: String, g: String) =
            mix(pigmentOf(light, n, du, da, d, g), grey, overcast * 0.54)
        return SceneColors(
            top = atmos("0d2041", "373554", "ffc89f", "84c9ed", "f5ad74"),
            middle = atmos("234876", "6d5881", "ffd6ae", "b0dded", "ffbc70"),
            low = atmos("7288b2", "e49783", "ffdfb0", "fff3d0", "ffcb81"),
            mist = atmos("9cbfe6", "fcc6a2", "fff0cf", "fff9e7", "ffe599"),
            water = atmos("254f80", "7d6579", "d5bba5", "8fcfd6", "d59861"),
            deep = atmos("112c52", "3b4662", "97b6c5", "4f9aa8", "aa7058"),
            cloud = mix(
                pigmentOf(light, "3a4a6e", "d9a3a8", "fff1e2", "ffffff", "ffe2b8"),
                mix(parseHex("8e9aa5"), parseHex("2b3850"), depth),
                overcast * 0.7,
            ),
            haze = atmos("5a79a8", "e0a898", "fff0d6", "eaf3f2", "ffdca0"),
            ambient = mix(
                pigmentOf(light, "2f4379", "b98a9f", "ffe1cc", "ffffff", "ffd9a3"),
                mix(parseHex("b7c3ca"), parseHex("44557a"), depth),
                overcast * 0.5 + light.rainfall * 0.14,
            ),
            interior = mix(
                pigmentOf(light, "3b3644", "86696c", "efdccd", "f3ebe0", "f7d7a8"),
                mix(parseHex("a9b0b3"), parseHex("2b3140"), depth),
                overcast * 0.42,
            ),
            lamps = clamp(light.night + 0.53 * light.dusk + 0.24 * light.gold + 0.24 * light.rainfall),
            depth = depth,
        )
    }

    /** Resolves dark polarity for all 4 ThemeModes (`time`, `light`, `dark`, `system`). */
    fun illuminate(light: Light, mode: String, systemDark: Boolean): Boolean =
        paletteFor(light, mode, systemDark).dark

    /** Exact WCAG contrast-safe adaptive palette solver (`src/lib/environment.ts` paletteFor). */
    fun paletteFor(light: Light, mode: String, systemDark: Boolean): HishabPalette {
        val manualDark = mode == "dark" || (mode == "system" && systemDark)
        val timed = mode == "time"
        val depth = light.night + 0.74 * light.dusk
        val shade = if (timed) depth else if (manualDark) 1.0 else 0.0
        val cloud = light.cloud * 0.23
        val paperTone = pigmentOf(light, "0b161c", "3c3d55", "edf1ee", "f8f5ec", "f8e9cf")
        val weathered = mix(
            mix(paperTone, mix(parseHex("dbe4e2"), parseHex("12273a"), depth), cloud),
            mix(parseHex("eceeec"), parseHex("1b2b37"), depth),
            light.fog * 0.16,
        )
        var paper = parseHex((if (timed) weathered else parseHex(if (manualDark) "0d151a" else "f6f2e9")).toHex())
        val dark = luma(paper) < 0.179
        val deepest = if (dark) WHITE else BLACK
        if (contrast(paper, deepest) < 8.0) {
            val away = if (dark) BLACK else WHITE
            var lo = 0.0
            var hi = 1.0
            repeat(10) {
                val p = (lo + hi) / 2.0
                if (contrast(mix(paper, away, p), deepest) < 8.0) lo = p else hi = p
            }
            paper = parseHex(mix(paper, away, hi).toHex())
        }
        val headroom = smooth(4.6, 10.5, contrast(paper, deepest))
        fun ground(lightHex: String, nightHex: String, fraction: Double) =
            mix(paper, parseHex(if (dark) nightHex else lightHex), fraction * headroom)

        fun ink(lightHex: String, nightHex: String, floor: Double = 6.9): Rgb {
            val preferred = parseHex(if (dark) nightHex else lightHex)
            val target = min(contrast(paper, deepest), floor)
            if (contrast(paper, preferred) >= target) return preferred
            var lo = 0.0
            var hi = 1.0
            repeat(10) {
                val p = (lo + hi) / 2.0
                if (contrast(paper, mix(preferred, deepest, p)) < target) lo = p else hi = p
            }
            return mix(preferred, deepest, hi)
        }

        fun pair(day: String, night: String) = mix(parseHex(day), parseHex(night), shade)
        fun tint(day: String, night: String) = ink(day, night, 5.2)

        val card = ground("fffdf8", "22343f", 0.62)
        val washTop = if (timed) pigmentOf(light, "2e4a7d", "7b5c8d", "8fb9c6", "1b7184", "d9962e") else parseHex(if (manualDark) "3b93a5" else "1b7184")
        val washLow = if (timed) pigmentOf(light, "1b7184", "c26a4f", "e7b98c", "d19a2e", "cf6a37") else parseHex(if (manualDark) "d5a443" else "d19a2e")
        val real = sceneColors(light)
        val skyTop = if (timed) real.top else parseHex(if (manualDark) "0d2041" else "84c9ed")
        val skyLow = if (timed) real.low else parseHex(if (manualDark) "7288b2" else "fff3d0")
        val lamp = if (timed) real.lamps else if (manualDark) 1.0 else 0.0
        val lightX = if (timed) clamp((if (light.altitude < 0) max(light.moon, 0.0) else light.sun) * 2.0 - 1.0, -1.0, 1.0) * 0.9
            else if (manualDark) 0.3 else -0.35
        val lightWarmth = if (timed) clamp(light.gold * 0.9 + light.dusk * 0.75 + light.dawn * 0.45 + light.night * 0.34 + lamp * 0.2)
            else if (manualDark) 0.42 else 0.14

        return HishabPalette(
            dark = dark,
            daylight = (1.0 - shade).toFloat(),
            lamp = lamp.toFloat(),
            lightX = lightX.toFloat(),
            lightWarmth = lightWarmth.toFloat(),
            skyTop = skyTop,
            skyLow = skyLow,
            paper = paper,
            solid = card,
            surfaceAlpha = 0.90f,
            surface2 = ground("cfc4a8", "7c98a8", if (dark) 0.2 else 0.42),
            line = ground("8a7b5e", "9fb6c2", if (dark) 0.2 else 0.3),
            ink = ink("1b2a33", "ebe6d9", 10.0),
            muted = ink("58666c", "9aa8ac", 4.6),
            primary = ink("0d5c50", "7fd0bd", 5.2),
            onPrimary = parseHex(if (dark) "06231c" else "ffffff"),
            primarySoft = ground("5fb3a1", "3f9c88", if (dark) 0.26 else 0.3),
            leaf = ink("2c7548", "8fcd9d", 4.7),
            leafSoft = ground("6fbf7f", "4fa76a", 0.28),
            gold = ink("b97a12", "e0b45c", 3.0),
            goldSoft = ground("e8b84a", "b98f33", if (dark) 0.24 else 0.34),
            goldInk = ink("6c4706", "f0d792", 6.5),
            rose = ink("b53b2c", "f0917f", 4.7),
            roseSoft = ground("e58a78", "c25a47", 0.28),
            blue = ink("2c5f94", "9cc0e6", 4.7),
            blueSoft = ground("7fa9d6", "4d7fb3", 0.26),
            scrimAlpha = (0.5 + shade * 0.16).toFloat(),
            w1 = pair("1b7184", "3b93a5"), w2 = pair("d19a2e", "d5a443"),
            w3 = pair("a65a33", "b06a44"), w4 = pair("5a8f4a", "6c9c5a"),
            w5 = pair("2e4a7d", "5373b3"), w6 = pair("c2452f", "cf5b45"),
            wp = pair("fff6de", "d9cfb4"), wl = pair("3a2c22", "d8cdb6"),
            washTop = washTop,
            washLow = washLow,
            backdropAlpha = (0.4 - 0.08 * shade).toFloat(),
            pageTints = mapOf(
                "transactions" to tint("0f5a6b", "8fd0dc"),
                "dues" to tint("b53b2c", "f3a091"),
                "wallets" to tint("8a4f24", "e0b48a"),
                "shopping" to tint("3d7a34", "a5d79b"),
                "budget" to tint("96640b", "ecc878"),
                "reports" to tint("2c5f94", "a3c6ea"),
                "categories" to tint("0d6c70", "8fd4d2"),
                "settings" to tint("44586a", "b7c7d6"),
            ),
        )
    }
}
