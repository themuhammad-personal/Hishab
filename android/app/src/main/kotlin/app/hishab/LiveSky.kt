package app.hishab

import android.graphics.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import app.hishab.core.Environment
import kotlin.math.*

/**
 * Compose Canvas port of src/scene/LiveSky.tsx: sky above, water below; sun and moon on their
 * Dhaka arc, true lunar phase, clouds lit by the disc and smeared on the water, perspective
 * swell, column of light, touch ripples, stars, birds, mist, rain, cold-pressed paper tooth.
 * Nothing is fetched — every pixel is drawn here.
 */
object LiveSkyPainter {
    private const val TAU = Math.PI * 2
    private const val HORIZON = 0.62f

    private class Drop(val u: Float, val v: Float, val a: Float, val b: Float, val c: Float)
    private val drops = run {
        var seed = 79821
        fun rand(): Float { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646f }
        List(420) { Drop(rand(), rand(), rand(), rand(), rand()) }
    }
    data class Ripple(val x: Float, val y: Float, val start: Float)
    data class Disc(val x: Float, val y: Float, val r: Float, val moon: Boolean, val strength: Float)

    private typealias RGB = FloatArray
    private fun hex(h: String): RGB = floatArrayOf(h.substring(0, 2).toInt(16).toFloat(), h.substring(2, 4).toInt(16).toFloat(), h.substring(4, 6).toInt(16).toFloat())
    private fun mix(a: RGB, b: RGB, p: Float): RGB = floatArrayOf(a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p)
    private fun rgb(a: RGB, alpha: Float = 1f): Int = Color.argb(
        (Environment.clamp(alpha.toDouble()) * 255).roundToInt().coerceIn(0, 255),
        Environment.clamp(a[0].toDouble(), 0.0, 255.0).roundToInt(),
        Environment.clamp(a[1].toDouble(), 0.0, 255.0).roundToInt(),
        Environment.clamp(a[2].toDouble(), 0.0, 255.0).roundToInt())
    private fun clamp(v: Float, lo: Float = 0f, hi: Float = 1f) = v.coerceIn(lo, hi)
    private fun smooth(a: Float, b: Float, v: Float): Float {
        val p = clamp((v - a) / (b - a)); return p * p * (3 - 2 * p)
    }
    private fun pigment(l: Environment.Light, stops: Array<String>): RGB {
        val acc = floatArrayOf(0f, 0f, 0f)
        Environment.tones.forEachIndexed { i, tone ->
            val c = hex(stops[i]); val w = l[tone].toFloat()
            acc[0] += c[0] * w; acc[1] += c[1] * w; acc[2] += c[2] * w
        }
        return acc
    }
    private fun skyDepth(l: Environment.Light) = clamp((l.night + l.dusk * 0.72).toFloat())

    private fun glow(c: android.graphics.Canvas, x: Float, y: Float, rx: Float, ry: Float, color: RGB, strength: Float) {
        if (strength <= 0.003f || rx <= 0 || ry <= 0) return
        c.save()
        c.translate(x, y); c.scale(rx, ry)
        val shader = RadialGradient(0f, 0f, 1f,
            intArrayOf(rgb(color, strength), rgb(color, strength * 0.52f), rgb(color, 0f)),
            floatArrayOf(0f, 0.36f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(-1f, -1f, 1f, 1f, Paint(Paint.ANTI_ALIAS_FLAG).apply { this.shader = shader })
        c.restore()
    }
    private fun glow(c: android.graphics.Canvas, x: Float, y: Float, rx: Float, ry: Float, color: String, strength: Float) {
        val parts = color.split(',').map { it.toFloat() }
        glow(c, x, y, rx, ry, floatArrayOf(parts[0], parts[1], parts[2]), strength)
    }
    private fun oval(c: android.graphics.Canvas, x: Float, y: Float, rx: Float, ry: Float, color: Int, paint: Paint) {
        paint.color = color; paint.style = Paint.Style.FILL
        c.drawOval(x - rx, y - ry, x + rx, y + ry, paint)
    }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }

    /** The moon in its phase, painted once per size and phase, then blitted. */
    private var moonKey = ""
    private var moonBitmap: Bitmap? = null
    private fun moon(r: Float, fraction: Double): Bitmap {
        val size = maxOf(8, ceil((r * 2.4).toDouble()).toInt())
        val key = "$size:${(fraction * 40).roundToInt()}"
        if (key == moonKey && moonBitmap != null && moonBitmap!!.width == size) return moonBitmap!!
        moonKey = key
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val m = android.graphics.Canvas(bmp)
        val o = size / 2f
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        p.color = Color.argb(33, 214, 226, 246)
        m.drawCircle(o, o, r, p)
        val k = clamp(fraction.toFloat(), 0.04f, 1f) * 2 - 1
        val path = Path()
        m.save(); m.translate(o, o); m.rotate(-0.42f)
        path.arcTo(RectF(-r, -r, r, r), -90f, 180f)
        if (k >= 0) {
            // bright right limb, terminator ellipse closing it
            path.addArc(RectF(-r * k, -r, r * k, r), 90f, 180f)
        } else {
            val kr = -r * k
            path.moveTo(0f, -r)
            path.addArc(RectF(-kr, -r, kr, r), 90f, -180f, true)
        }
        path.close()
        val g = RadialGradient(r * 0.3f, -r * 0.2f, r * 0.1f, 0f, 0f, r,
            intArrayOf(Color.parseColor("#fffdf2"), Color.parseColor("#efe9cf")), floatArrayOf(0f, 1f), Shader.TileMode.CLAMP)
        p.shader = g
        m.drawPath(path, p)
        m.clipPath(path)
        p.shader = null; p.color = Color.argb(51, 150, 160, 170)
        for ((sx, sy, ss) in listOf(floatArrayOf(0.28f, -0.3f, 0.26f), floatArrayOf(0.5f, 0.18f, 0.2f), floatArrayOf(0.08f, 0.36f, 0.22f), floatArrayOf(-0.3f, -0.1f, 0.24f))) {
            m.drawOval(r * sx - r * ss, r * sy - r * ss * 0.8f, r * sx + r * ss, r * sy + r * ss * 0.8f, p)
        }
        m.restore()
        moonBitmap = bmp
        return bmp
    }

    private fun drawBirds(c: android.graphics.Canvas, w: Float, horizon: Float, l: Environment.Light, t: Float) {
        val opacity = (1 - maxOf(l.night, l.rainfall).toFloat()) * (1 - l.fog.toFloat() * 0.6f)
        if (opacity < 0.03f) return
        val flock = listOf(floatArrayOf(0f, 0f, 1f), floatArrayOf(-40f, 25f, 0.78f), floatArrayOf(55f, -18f, 0.69f), floatArrayOf(85f, 10f, 0.62f), floatArrayOf(-84f, 6f, 0.51f))
        val factor = min(w / 1100f, horizon / 190f) * 0.72f
        val p = (t * 0.012f + 0.31f) % 1f
        val x = (0.3f + p * 0.62f) * w
        val y = horizon * (0.5f + cos(p * 5.9f) * 0.1f)
        val path = Path()
        for (i in flock.indices) {
            val (dx, dy, scale) = flock[i]
            val bx = x + factor * (dx + sin(t * 0.8f + 4 * i) * 7f)
            val by = y + factor * (dy + sin(t * 1.45f + i) * 5f)
            val k = factor * scale
            val wing = 4.9f + (2.3f + 3.35f * sin(t * 1.3f + i)) * sin(t * (10.2f + i * 0.52f) + i * 9f)
            fill.color = Color.argb((opacity * 0.8f * smooth(0f, 0.13f, p) * smooth(1f, 0.81f, p) * 255).roundToInt(), 0x2b, 0x2a, 0x30)
            path.reset()
            path.moveTo(bx - 11 * k, by - (wing + 1) * k)
            path.quadTo(bx - 4.8f * k, by - wing * k, bx, by - k)
            path.quadTo(bx + 4 * k, by - wing * k, bx + 10.5f * k, by - wing * k)
            path.quadTo(bx + 4 * k, by - 0.47f * wing * k, bx + 1.1f * k, by + 1.3f * k)
            path.lineTo(bx - 1.5f * k, by + 1.45f * k)
            path.quadTo(bx - 5 * k, by - wing * 0.62f * k, bx - 11 * k, by - (wing + 1) * k)
            c.drawPath(path, fill)
        }
    }

    private fun drawClouds(c: android.graphics.Canvas, w: Float, h: Float, horizon: Float, l: Environment.Light, disc: Disc, t: Float) {
        val density = clamp(0.18f + l.cloud.toFloat() * 0.88f + l.fog.toFloat() * 0.25f)
        val depth = skyDepth(l)
        val bodyBase = pigment(l, arrayOf("1b2c44", "5b4d6d", "f2dfd5", "f8faf5", "f7d6a6"))
        val grey = mix(hex("8fa2ad"), hex("1b2b3d"), depth)
        val body = mix(bodyBase, grey, l.cloud.toFloat() * 0.65f)
        val rim = mix(pigment(l, arrayOf("557499", "eb9d7e", "ffe9cc", "ffffff", "ffdf9c")), body, l.cloud.toFloat() * 0.45f)
        val shade = mix(body, mix(hex("64788a"), hex("0c1826"), depth), 0.5f)
        val count = (5 + density * 9).roundToInt()
        val riverH = h - horizon
        val puffs = listOf(floatArrayOf(-0.32f, 0.16f, 0.36f, 0.48f), floatArrayOf(-0.1f, -0.08f, 0.42f, 0.68f),
            floatArrayOf(0.14f, 0.02f, 0.38f, 0.58f), floatArrayOf(0.34f, 0.18f, 0.3f, 0.42f))
        for (i in 0 until 4) {
            val d = drops[60 + i]
            val cx = (((d.u + t * 0.0016f * (0.6f + l.breeze.toFloat() * 0.4f)) % 1.4f) - 0.2f) * w
            oval(c, cx, horizon * (0.08f + d.v * 0.2f), w * (0.16f + d.a * 0.14f), h * 0.006f * (1 + d.b), rgb(rim, (0.1f + density * 0.14f) * (0.5f + d.c * 0.5f)), fill)
        }
        for (i in 0 until count) {
            val d = drops[30 + i]
            val layer = i % 3
            val speed = (0.0028f + layer * 0.0018f) * (0.65f + l.breeze.toFloat() * 0.55f)
            val span = w * (0.24f + d.a * 0.26f + l.cloud.toFloat() * 0.12f)
            val ch = h * (0.055f + d.b * 0.058f + l.cloud.toFloat() * 0.025f)
            val cx = (((d.u + t * speed) % 1.38f) - 0.19f) * w
            val cy = horizon * (0.16f + layer * 0.22f + d.v * 0.14f)
            val alpha = clamp((0.26f + density * 0.52f) * (0.65f + d.c * 0.35f), 0.12f, 0.86f)
            val toward = clamp((disc.x - cx) / (w * 0.5f), -1f, 1f) * disc.strength
            val ry = horizon + (horizon - cy) * 0.5f
            if (ry < h) oval(c, cx, ry, span * 0.46f, maxOf(1f, ch * 0.34f + riverH * 0.012f), rgb(mix(body, rim, 0.4f), alpha * 0.2f * (1 - l.fog.toFloat() * 0.5f)), fill)
            oval(c, cx, cy + ch * 0.46f, span * 0.4f, ch * 0.3f, rgb(shade, alpha * 0.3f), fill)
            for ((ox, oy, rx, ryy) in puffs) {
                val px = cx + ox * span
                val py = cy + oy * ch
                c.save()
                c.translate(px, py); c.scale(rx * span, ryy * ch * 1.45f)
                val g = RadialGradient(toward * rx * span * 0.3f / (rx * span), -ryy * ch * 0.32f / (ryy * ch * 1.45f), 1f,
                    intArrayOf(rgb(rim, alpha), rgb(body, alpha * 0.82f), rgb(body, 0f)), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
                c.drawRect(-1f, -1f, 1f, 1f, Paint(Paint.ANTI_ALIAS_FLAG).apply { shader = g })
                c.restore()
            }
        }
    }

    private fun drawDisc(c: android.graphics.Canvas, w: Float, h: Float, horizon: Float, cssWidth: Float, l: Environment.Light, moonFraction: Double): Disc {
        val lunar = l.altitude < 0
        val phase = (if (lunar) l.moon else l.sun).toFloat()
        val elevation = (if (lunar) l.moonHeight else sin(PI * l.sun)).toFloat()
        val east = 0.44f + 0.08f * smooth(760f, 380f, cssWidth)
        val west = 0.88f
        val travel = phase * 0.74f + smooth(0f, 1f, phase) * 0.26f
        val x = w * (east + (west - east) * travel)
        val r = min(w * 0.052f, h * 0.105f) * (if (lunar) 0.92f - 0.08f * elevation else 1.08f - 0.24f * elevation)
        val highY = h * (if (lunar) 0.2f else 0.17f)
        val lowY = horizon + r * 0.58f
        val y = lowY + (highY - lowY) * elevation.pow(0.78f)
        val visibility = clamp(1 - l.cloud.toFloat() * 1.08f) * (1 - 0.72f * l.fog.toFloat())
        val strength = visibility * smooth(0f, 0.025f, elevation) * (if (lunar) smooth(0f, 0.65f, (l.dusk + l.night).toFloat()) else 1f)
        if (strength <= 0.01f) return Disc(x, y, r, lunar, strength)
        c.save()
        c.clipRect(0f, 0f, w, horizon + 1f)
        c.save(); c.alpha = (clamp(strength) * 255).roundToInt()
        if (lunar) {
            val low = smooth(0.32f, 0f, elevation)
            glow(c, x, y, r * 4.4f, r * 4.4f, "${(176 + low * 72).roundToInt()},${(214 - low * 18).roundToInt()},${(252 - low * 110).roundToInt()}", 0.44f)
            glow(c, x, y, r * 1.9f, r * 1.9f, "245,248,255", 0.4f)
            val pic = moon(r, moonFraction)
            c.drawBitmap(pic, x - pic.width / 2f, y - pic.height / 2f, null)
        } else {
            val low = smooth(0.62f, 0.12f, elevation)
            val warm = clamp((l.gold * (0.48 + low * 0.52) + l.dusk * 0.78 + l.dawn * (0.3 + low * 0.65)).toFloat())
            glow(c, x, horizon, w * 0.6f, h * 0.2f, "255,150,70", 0.34f * low * warm)
            glow(c, x, y, r * 5.6f, r * 2.5f, "255,142,58", 0.46f * low)
            glow(c, x, y, r * 5.2f, r * 4.2f, "255,218,108", 0.2f + 0.34f * low)
            glow(c, x, y, r * 2.4f, r * 2.4f, "255,168,54", warm * 0.78f)
            glow(c, x, y, r * 1.65f, r * 1.65f, "255,252,216", 0.78f - 0.32f * warm)
            val g = RadialGradient(x - r * 0.2f, y - r * 0.2f, r * 0.1f, x, y, r,
                intArrayOf(Color.parseColor("#fffff2"), rgb(mix(hex("fff7cc"), hex("ffd47e"), warm)), rgb(mix(hex("ffe08a"), hex("f58a3c"), warm))),
                floatArrayOf(0f, 0.65f, 1f), Shader.TileMode.CLAMP)
            fill.shader = g
            c.drawCircle(x, y, r * 0.96f, fill)
            fill.shader = null
        }
        c.restore(); c.restore()
        return Disc(x, y, r, lunar, strength)
    }

    private fun drawWater(c: android.graphics.Canvas, w: Float, h: Float, horizon: Float, l: Environment.Light, sky: RGB, disc: Disc, t: Float, ripples: List<Ripple>) {
        val depth = skyDepth(l)
        val overcast = clamp((l.cloud * 0.58 + l.fog * 0.32).toFloat(), 0f, 0.85f)
        val top = mix(pigment(l, arrayOf("142c44", "6f5b72", "d9c1b0", "8dc9cd", "d89f6b")), mix(hex("879fa8"), hex("132436"), depth), overcast)
        val deep = mix(pigment(l, arrayOf("081829", "2a354d", "6d8ea0", "3d7e8a", "7c5442")), mix(hex("5f7680"), hex("0a1724"), depth), overcast)
        val riverH = h - horizon
        val unit = maxOf(0.7f, w / 900f)
        val g = LinearGradient(0f, horizon, 0f, h,
            intArrayOf(rgb(mix(sky, top, 0.38f)), rgb(top), rgb(deep)), floatArrayOf(0f, 0.2f, 1f), Shader.TileMode.CLAMP)
        fill.shader = g; fill.style = Paint.Style.FILL
        c.drawRect(0f, horizon, w, h, fill); fill.shader = null
        c.save(); c.clipRect(0f, horizon, w, h)
        stroke.strokeCap = Paint.Cap.ROUND
        for (i in 1..13) {
            val p = i / 13f
            val y = horizon + riverH * p.pow(1.7f)
            val amp = (0.5f + 2.4f * p) * unit
            val len = (46f + 190f * p) * unit
            val shift = t * (5 + 16 * p) * unit * (0.5f + l.breeze.toFloat() * 0.5f) + i * 97
            for ((dy, tone, alpha) in listOf(Triple(0f, deep, 0.2f), Triple(amp * 1.3f + 1f, sky, 0.12f))) {
                stroke.color = rgb(tone, alpha * (0.35f + 0.65f * p))
                stroke.strokeWidth = (0.6f + 1.3f * p) * unit
                val path = Path()
                var x = -len
                while (x < w + len) {
                    val x0 = x + (shift % len)
                    val gap = (drops[(i * 7 + ((x + len) / len).toInt().coerceIn(0, 419)) % drops.size].a * 0.5f + 0.2f) * len
                    path.moveTo(x0, y + dy)
                    path.quadTo(x0 + (len - gap) / 2, y + dy - amp * 2, x0 + len - gap, y + dy)
                    x += len
                }
                c.drawPath(path, stroke)
            }
        }
        val power = disc.strength * (if (disc.moon) 0.82f else 1.15f - l.day.toFloat() * 0.55f)
        if (power > 0.01f) {
            val cool = if (disc.moon) 1f else smooth(0.56f, 0.96f, l.day.toFloat())
            val col = floatArrayOf(255 - 46 * cool, 176 + 62 * cool, 44 + 210 * cool)
            val gleam = floatArrayOf(255f, 248 + cool * 5, 212 + cool * 22)
            glow(c, disc.x, horizon + riverH * 0.24f, disc.r * 2.5f, riverH * 0.9f, col, power * (0.48f - 0.16f * cool))
            glow(c, disc.x, horizon + riverH * 0.32f, disc.r * 0.95f, riverH * 0.88f, col, power * 0.6f)
            for (i in 0 until 86) {
                val d = drops[i]
                val p = (i + d.a) / 86f
                val spread = (0.24f + 1.05f * p) * disc.r * 1.45f
                val wave = sin(p * 54 + t * 1.8f + d.a * 3) + 0.45f * cos(p * 90 - t * 1.3f)
                val shine = 0.52f + 0.48f * sin(d.v * 58 + t * (1.2f + d.a * 0.8f))
                val px = disc.x + spread * (wave * 0.28f + (d.u - 0.5f) * (0.7f + d.a * 1.35f))
                val py = horizon + 2 + p * riverH + cos(t * 1.8f + 18 * d.v) * 1.2f
                fill.color = rgb(if (i % 3 == 0) col else gleam, clamp(power * (0.22f + shine * 0.72f) * (1 - smooth(0.5f, 1.02f, p))))
                c.drawOval(px - disc.r * (0.1f + 0.52f * d.b) * (0.55f + p * 0.95f), py - maxOf(0.8f, (0.55f + d.v * 1.45f) * (riverH / 160f)),
                    px + disc.r * (0.1f + 0.52f * d.b) * (0.55f + p * 0.95f), py + maxOf(0.8f, (0.55f + d.v * 1.45f) * (riverH / 160f)), fill)
            }
        }
        for (i in 0 until 64) {
            val d = drops[180 + i]
            val pulse = cos(d.u * 42 + t * (1.35f + d.a))
            fill.color = Color.argb((((if (disc.moon) 0.24f else 0.36f) * (1 - l.cloud.toFloat() * 0.7f) * (0.45f + pulse * 0.5f) * (0.5f + d.b * 0.5f)) * 255).roundToInt().coerceIn(0, 255),
                *(if (disc.moon) intArrayOf(0xc6, 0xdd, 0xff) else intArrayOf(0xff, 0xf7, 0xd6)))
            val px = d.u * w + sin(t * 0.65f + d.b * 18) * 6
            val py = horizon + 4 + d.v * d.v * (riverH - 6)
            val rx = (5 + 16 * d.a) * (0.3f + d.v * 0.9f) * unit
            val ry = (0.6f + d.b * 0.85f) * (0.5f + d.v * 0.6f) * unit
            c.drawOval(px - rx, py - ry, px + rx, py + ry, fill)
        }
        for (rp in ripples) {
            val d = clamp((rp.y - horizon) / maxOf(1f, riverH))
            for (i in 0 until 3) {
                val age = (t - rp.start - 0.17f * i) / 1.85f
                if (age <= 0 || age > 1) continue
                val rad = (24 + 44 * d) * age.pow(0.68f) * unit
                stroke.color = if (disc.moon) Color.parseColor("#cfe3ff") else Color.parseColor("#fff8dc")
                stroke.alpha = ((1 - age) * (0.7f - i * 0.12f) * 255).roundToInt()
                stroke.strokeWidth = maxOf(1f, 1.8f - age) * unit
                c.drawOval(rp.x - rad, rp.y - rad * (0.14f + 0.1f * d), rp.x + rad, rp.y + rad * (0.14f + 0.1f * d), stroke)
                stroke.alpha = 255
            }
        }
        c.restore()
        val tone = pigment(l, arrayOf("344e6b", "cf9784", "f7e3c9", "eef4e8", "f8dca8"))
        val band = maxOf(8f, h * 0.035f)
        fill.shader = LinearGradient(0f, horizon - band, 0f, horizon + band * 1.6f,
            intArrayOf(rgb(tone, 0f), rgb(tone, 0.34f + l.fog.toFloat() * 0.35f), rgb(tone, 0f)),
            floatArrayOf(0f, 0.4f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(0f, horizon - band, w, horizon + band * 1.6f, fill)
        fill.shader = null
    }

    private fun drawWeather(c: android.graphics.Canvas, w: Float, h: Float, horizon: Float, l: Environment.Light, t: Float) {
        if (l.fog > 0.015 || l.dawn > 0.2) {
            val power = clamp((l.fog * 0.78 + l.dawn * 0.16).toFloat())
            val tone = if (l.night > 0.55) "78,104,136" else "244,242,232"
            if (l.fog > 0.01) {
                val p = tone.split(',').map { it.toFloat() }
                c.drawRect(0f, 0f, w, h, Paint().apply { color = rgb(floatArrayOf(p[0], p[1], p[2]), l.fog.toFloat() * 0.26f) })
            }
            for (i in 0 until 6) {
                val d = drops[110 + i]
                val mx = (((d.u + t * (0.003f + d.a * 0.002f)) % 1.4f) - 0.2f) * w
                glow(c, mx, horizon + (d.a - 0.45f) * h * 0.26f, w * (0.34f + d.b * 0.24f), h * (0.16f + d.a * 0.12f), tone, power * (0.32f + d.b * 0.24f))
            }
        }
        if (l.rainfall > 0.015) {
            val rain = l.rainfall.toFloat()
            val unit = maxOf(0.75f, w / 900f)
            val count = minOf(210, ((w * h) / 2600 + 80).roundToInt())
            stroke.color = Color.parseColor("#e4f4ff")
            for (k in 0 until 3) {
                stroke.alpha = ((0.24f + k * 0.07f) * rain * 255).roundToInt()
                stroke.strokeWidth = (0.85f + 0.35f * k) * unit
                val path = Path()
                var i = k
                while (i < count) {
                    val d = drops[i % drops.size]
                    val phase = (d.a + t * (1.4f + d.b * 0.8f)) % 1f
                    val x = d.u * w + t * 22 * unit
                    val y = phase * h - 20
                    val len = (18 + 24 * d.c) * unit
                    path.moveTo(x, y); path.lineTo(x - len * 0.18f, y + len)
                    i += 3
                }
                c.drawPath(path, stroke)
            }
            stroke.alpha = 255
            for (i in 0 until 42) {
                val d = drops[250 + i]
                val phase = (d.a + t * (1.25f + d.b * 0.55f)) % 1f
                stroke.color = Color.argb((rain * (1 - phase) * 0.58f * 255).roundToInt(), 0xe4, 0xf4, 0xff)
                stroke.strokeWidth = (0.9f + d.a * 0.6f) * unit
                val rx = (2 + phase * 13) * unit; val ry = (0.7f + phase * 2.1f) * unit
                val py = horizon + 6 + d.v * (h - horizon - 10)
                c.drawOval(d.u * w - rx, py - ry, d.u * w + rx, py + ry, stroke)
            }
        }
    }

    private val paperTile: Bitmap by lazy {
        val bmp = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888)
        var s = 1337
        val px = IntArray(96 * 96)
        for (i in px.indices) {
            s = (s * 16807) % 2147483647
            val v = 222 + (s % 34)
            px[i] = Color.argb(22, v, v - 2, v - 8)
        }
        bmp.setPixels(px, 0, 96, 0, 0, 96, 96)
        bmp
    }

    fun draw(c: android.graphics.Canvas, w: Float, h: Float, t: Float, moment: Environment.Moment, ripples: List<Ripple>) {
        val l = moment.light
        val horizon = (h * HORIZON).roundToInt().toFloat()
        val depth = skyDepth(l)
        val overcast = clamp((l.cloud * 0.54 + l.fog * 0.3).toFloat(), 0f, 0.82f)
        fun grey(day: String, night: String) = mix(hex(day), hex(night), depth)
        val top = mix(pigment(l, arrayOf("061326", "343855", "a9cae0", "6bbbe2", "d39869")), grey("94acb5", "162638"), overcast)
        val mid = mix(pigment(l, arrayOf("132d4a", "6f5b7c", "edd0bd", "a9dae6", "f2ba74")), grey("aebfc6", "1d3043"), overcast)
        val low = mix(pigment(l, arrayOf("24435b", "db917a", "fae2be", "edf4df", "fcd796")), grey("c8d4d6", "293a49"), overcast)
        fill.shader = LinearGradient(0f, 0f, 0f, horizon + 4,
            intArrayOf(rgb(top), rgb(mid), rgb(low)), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, w, horizon + 4, fill); fill.shader = null
        for (i in 0 until 5) {
            val d = drops[400 + i]
            glow(c, d.u * w, d.v * horizon * 0.8f, w * (0.16f + d.a * 0.14f), horizon * (0.2f + d.b * 0.2f),
                if (i % 2 == 1) "255,255,255" else "20,40,70", 0.05f)
        }
        val starAlpha = ((l.night + l.dusk * 0.4) * (1 - l.cloud * 0.92) * (1 - l.fog * 0.75)).toFloat()
        if (starAlpha > 0.02f) {
            for (i in 0 until 92) {
                val d = drops[i]
                val sx = d.u * w; val sy = d.v * horizon * 0.9f
                fill.color = Color.argb((starAlpha * (0.55f + sin(t * (0.5f + d.b) + 75 * d.a) * 0.4f) * smooth(1f, 0.7f, d.v) * 255).roundToInt().coerceIn(0, 255), 0xff, 0xfd, 0xe4)
                val sr = (0.5f + d.b * 1.1f) * maxOf(0.85f, w / 900f)
                c.drawCircle(sx, sy, sr, fill)
                if (d.b > 0.9f) glow(c, sx, sy, sr * 5, sr * 5, "198,232,255", 0.42f)
            }
        }
        val disc = drawDisc(c, w, h, horizon, w, l, moment.moonFraction)
        drawWater(c, w, h, horizon, l, low, disc, t, ripples)
        drawClouds(c, w, h, horizon, l, disc, t)
        drawBirds(c, w, horizon, l, t)
        drawWeather(c, w, h, horizon, l, t)
        // cold-pressed paper tooth
        c.drawPaint(Paint().apply { shader = BitmapShader(paperTile, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT); alpha = 40 })
        glow(c, w * 0.55f, h * 0.45f, maxOf(w, h) * 0.78f, maxOf(w, h) * 0.78f, "10,24,38", 0.16f + depth * 0.12f)
        // quiet wash behind the greeting on the left
        val tone = if (depth > 0.5f) "7,18,28" else "250,247,238"
        val a = if (depth > 0.5f) 0.5f else 0.56f
        fill.shader = LinearGradient(0f, 0f, w * 0.62f, 0f,
            intArrayOf(rgb(hex(tone), a), rgb(hex(tone), a * 0.36f), rgb(hex(tone), 0f)),
            floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, w * 0.62f, horizon, fill)
        fill.shader = null
    }

    fun describe(l: Environment.Light): String {
        val hour = when (Environment.phaseOf(l)) {
            "night" -> tb("রাত", "night"); "dusk" -> tb("গোধূলি", "twilight"); "dawn" -> tb("ভোর", "dawn")
            "gold" -> tb("পড়ন্ত বিকেল", "late afternoon"); else -> tb("দিন", "daytime")
        }
        val sky = when {
            l.rainfall > 0.5 -> tb("বৃষ্টি পড়ছে", "raining")
            l.fog > 0.5 -> tb("কুয়াশা", "misty")
            l.cloud > 0.5 -> tb("মেঘলা", "overcast")
            else -> tb("পরিষ্কার আকাশ", "clear sky")
        }
        return tb("আকাশ ও জলের আঁকা দৃশ্য — এখন $hour, $sky।", "A painted view of sky and water — $hour, $sky.")
    }
}

/** The home scene. Tapping the water leaves ripples; the frame loop stops when reduced motion is on. */
@Composable
fun LiveSky(moment: Environment.Moment, modifier: Modifier = Modifier, reducedMotion: Boolean = false) {
    val context = LocalContext.current
    val ripples = remember { mutableStateListOf<LiveSkyPainter.Ripple>() }
    var tick by remember { mutableLongStateOf(0L) }
    if (!reducedMotion) {
        LaunchedEffect(Unit) {
            while (true) { tick = System.nanoTime(); kotlinx.coroutines.delay(40L) }
        }
    }
    Canvas(modifier.semantics { contentDescription = LiveSkyPainter.describe(moment.light) }
        .pointerInput(reducedMotion) {
            detectTapGestures { off ->
                if (!reducedMotion && off.y > size.height * 0.62f) {
                    if (ripples.size >= 6) ripples.removeAt(0)
                    ripples.add(LiveSkyPainter.Ripple(off.x, off.y, tick / 1_000_000_000f))
                }
            }
        }) {
        val t = if (reducedMotion) 0f else tick / 1_000_000_000f
        if (!reducedMotion) while (ripples.isNotEmpty() && t - ripples[0].start > 2.2f) ripples.removeAt(0)
        drawIntoCanvas { canvas -> LiveSkyPainter.draw(canvas.nativeCanvas, size.width, size.height, t, moment, ripples) }
    }
}
