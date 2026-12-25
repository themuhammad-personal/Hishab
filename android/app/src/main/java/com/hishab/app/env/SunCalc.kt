package com.hishab.app.env

import kotlin.math.PI
import kotlin.math.acos
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.round
import kotlin.math.sin
import kotlin.math.tan

/**
 * Pure Kotlin port of Mourner's SunCalc (`suncalc` npm library) for offline
 * Dhaka (23.8° N, 90.4° E) sunrise/sunset and true lunar illumination phase/fraction.
 */
object SunCalc {
    private const val RAD = PI / 180.0
    private const val DAY_MS = 1000.0 * 60.0 * 60.0 * 24.0
    private const val J1970 = 2440588.0
    private const val J2000 = 2451545.0
    private const val E = RAD * 23.4397 // obliquity of the Earth
    private const val J0 = 0.0009

    private fun toJulian(ms: Long): Double = ms / DAY_MS - 0.5 + J1970
    private fun fromJulian(j: Double): Long = ((j + 0.5 - J1970) * DAY_MS).toLong()
    private fun toDays(ms: Long): Double = toJulian(ms) - J2000

    private fun rightAscension(l: Double, b: Double): Double =
        atan2(sin(l) * cos(E) - tan(b) * sin(E), cos(l))

    private fun declination(l: Double, b: Double): Double =
        asin(sin(b) * cos(E) + cos(b) * sin(E) * sin(l))

    private fun solarMeanAnomaly(d: Double): Double = RAD * (357.5291 + 0.98560028 * d)

    private fun eclipticLongitude(m: Double): Double {
        val c = RAD * (1.9148 * sin(m) + 0.02 * sin(2 * m) + 0.0003 * sin(3 * m))
        val p = RAD * 102.9372 // perihelion of the Earth
        return m + c + p + PI
    }

    private fun julianCycle(d: Double, lw: Double): Double = round(d - J0 - lw / (2 * PI))
    private fun approxTransit(ht: Double, lw: Double, n: Double): Double = J0 + (ht + lw) / (2 * PI) + n
    private fun solarTransitJ(ds: Double, m: Double, l: Double): Double =
        J2000 + ds + 0.0053 * sin(m) - 0.0069 * sin(2 * l)

    private fun hourAngle(h: Double, phi: Double, d: Double): Double {
        val v = ((sin(h) - sin(phi) * sin(d)) / (cos(phi) * cos(d))).coerceIn(-1.0, 1.0)
        return acos(v)
    }

    private fun getSetJ(h: Double, lw: Double, phi: Double, dec: Double, n: Double, m: Double, l: Double): Double {
        val w = hourAngle(h, phi, dec)
        val a = approxTransit(w, lw, n)
        return solarTransitJ(a, m, l)
    }

    data class SunTimes(val sunriseMs: Long, val sunsetMs: Long)

    fun getTimes(ms: Long, lat: Double, lng: Double): SunTimes {
        val lw = RAD * -lng
        val phi = RAD * lat
        val d = toDays(ms)
        val n = julianCycle(d, lw)
        val ds = approxTransit(0.0, lw, n)
        val m = solarMeanAnomaly(ds)
        val l = eclipticLongitude(m)
        val dec = declination(l, 0.0)
        val jNoon = solarTransitJ(ds, m, l)
        val h0 = -0.833 * RAD
        val jSet = getSetJ(h0, lw, phi, dec, n, m, l)
        val jRise = jNoon - (jSet - jNoon)
        return SunTimes(fromJulian(jRise), fromJulian(jSet))
    }

    data class MoonIllumination(val fraction: Double, val phase: Double, val angle: Double)

    fun getMoonIllumination(ms: Long): MoonIllumination {
        val d = toDays(ms)
        // Sun coords
        val sm = solarMeanAnomaly(d)
        val sl = eclipticLongitude(sm)
        val sDec = declination(sl, 0.0)
        val sRa = rightAscension(sl, 0.0)
        val sDist = 149598000.0

        // Moon coords
        val ml = RAD * (218.316 + 13.176396 * d)
        val mm = RAD * (134.963 + 13.064993 * d)
        val mf = RAD * (93.272 + 13.229350 * d)
        val lon = ml + RAD * 6.289 * sin(mm)
        val lat = RAD * 5.128 * sin(mf)
        val mDist = 385001.0 - 20905.0 * cos(mm)
        val mRa = rightAscension(lon, lat)
        val mDec = declination(lon, lat)

        val phi = acos((sin(sDec) * sin(mDec) + cos(sDec) * cos(mDec) * cos(sRa - mRa)).coerceIn(-1.0, 1.0))
        val inc = atan2(sDist * sin(phi), mDist - sDist * cos(phi))
        val angle = atan2(
            cos(sDec) * sin(sRa - mRa),
            sin(sDec) * cos(mDec) - cos(sDec) * sin(mDec) * cos(sRa - mRa),
        )
        val fraction = (1.0 + cos(inc)) / 2.0
        val phase = 0.5 + 0.5 * inc * (if (angle < 0) -1.0 else 1.0) / PI
        val normPhase = phase - floor(phase)
        return MoonIllumination(fraction = fraction, phase = normPhase, angle = angle)
    }
}
