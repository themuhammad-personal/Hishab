package app.hishab

import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import androidx.compose.animation.core.withInfiniteAnimationFrameNanos
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hishab.core.Dates
import app.hishab.core.Environment
import app.hishab.core.Environment.Light
import app.hishab.core.Environment.clamp
import app.hishab.core.Environment.smooth
import kotlin.math.*

/** The web's src/scene/LiveSky.tsx drawn on an Android canvas, layer by layer, in the same order. */

private const val HORIZON = 0.62f
private const val TAU = (Math.PI * 2).toFloat()

private class Drop(val u: Float, val v: Float, val a: Float, val b: Float, val c: Float)

// the same fixed table of random numbers as the web, so stars and clouds sit in the same places
private val drops: List<Drop> = run {
    var seed = 79821L
    fun rand(): Float { seed = (seed * 16807) % 2147483647; return ((seed - 1) / 2147483646.0).toFloat() }
    List(420) { Drop(rand(), rand(), rand(), rand(), rand()) }
}

private fun rgb(h: String) = Environment.parse(h)
private fun mix(a: DoubleArray, b: DoubleArray, p: Double) = Environment.mix(a, b, p)
private fun col(a: DoubleArray, alpha: Double = 1.0): Int = android.graphics.Color.argb(
    (clamp(alpha) * 255).roundToInt(), a[0].roundToInt().coerceIn(0, 255), a[1].roundToInt().coerceIn(0, 255), a[2].roundToInt().coerceIn(0, 255),
)
private fun c3(r: Int, g: Int, b: Int, alpha: Double = 1.0) = android.graphics.Color.argb((clamp(alpha) * 255).roundToInt(), r, g, b)

private class Disc(val x: Float, val y: Float, val r: Float, val moon: Boolean, val strength: Float)
class Ripple(val x: Float, val y: Float, val start: Float)

private class SkyPainter {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val path = Path()
    private val rect = RectF()
    private var moonKey = ""
    private var moonPicture: Bitmap? = null
    private val paper: Paint = Paint().apply {
        val px = IntArray(96 * 96)
        var s = 1337L
        for (i in px.indices) {
            s = (s * 16807) % 2147483647
            val v = 222 + (s % 34).toInt()
            px[i] = android.graphics.Color.argb(22, v, v - 2, v - 8)
        }
        shader = BitmapShader(Bitmap.createBitmap(px, 96, 96, Bitmap.Config.ARGB_8888), Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
    }

    private fun solid(color: Int): Paint { fill.shader = null; fill.color = color; return fill }
    private fun gradient(shader: Shader, alpha: Double = 1.0): Paint { fill.color = android.graphics.Color.BLACK; fill.alpha = (clamp(alpha) * 255).toInt(); fill.shader = shader; return fill }
    private fun stroke(color: Int, width: Float): Paint { line.color = color; line.strokeWidth = width; return line }
    private fun Canvas.ellipse(x: Float, y: Float, rx: Float, ry: Float, p: Paint) {
        if (rx <= 0f || ry <= 0f) return
        rect.set(x - rx, y - ry, x + rx, y + ry)
        drawOval(rect, p)
    }

    private fun glow(c: Canvas, x: Float, y: Float, rx: Float, ry: Float, r: Int, g: Int, b: Int, strength: Double) {
        if (strength <= 0.003 || rx <= 0 || ry <= 0) return
        c.save()
        c.translate(x, y)
        c.scale(rx, ry)
        val shader = RadialGradient(0f, 0f, 1f, intArrayOf(c3(r, g, b, strength), c3(r, g, b, strength * 0.52), c3(r, g, b, 0.0)), floatArrayOf(0f, 0.36f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(-1f, -1f, 1f, 1f, gradient(shader))
        c.restore()
    }

    private fun makeMoon(r: Float, fraction: Double): Bitmap {
        val size = max(8, ceil(r * 2.4f).toInt())
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val m = Canvas(bmp)
        val o = size / 2f
        m.drawCircle(o, o, r, solid(c3(214, 226, 246, 0.13)))
        val k = (clamp(fraction, 0.04, 1.0) * 2 - 1).toFloat()
        m.save()
        m.translate(o, o)
        m.rotate(-0.42f * 180f / PI.toFloat())
        val lit = Path()
        lit.arcTo(RectF(-r, -r, r, r), -90f, 180f, true)
        val rx = max(0.01f, abs(r * k))
        lit.arcTo(RectF(-rx, -r, rx, r), 90f, if (k >= 0) 180f else -180f, false)
        lit.close()
        m.drawPath(lit, gradient(RadialGradient(r * 0.2f, -r * 0.13f, r * 1.1f, col(rgb("fffdf2")), col(rgb("efe9cf")), Shader.TileMode.CLAMP)))
        m.clipPath(lit)
        for ((x, y, s) in listOf(Triple(0.28f, -0.3f, 0.26f), Triple(0.5f, 0.18f, 0.2f), Triple(0.08f, 0.36f, 0.22f), Triple(-0.3f, -0.1f, 0.24f))) {
            m.ellipse(r * x, r * y, r * s, r * s * 0.8f, solid(c3(150, 160, 170, 0.2)))
        }
        m.restore()
        return bmp
    }

    private fun drawDisc(c: Canvas, w: Float, h: Float, horizon: Float, cssWidth: Float, light: Light, moonFraction: Double): Disc {
        val lunar = light.altitude < 0
        val phase = if (lunar) light.moon else light.sun
        val elevation = if (lunar) light.moonHeight else sin(PI * phase)
        val east = 0.44 + 0.08 * smooth(760.0, 380.0, cssWidth.toDouble())
        val travel = phase * 0.74 + smooth(0.0, 1.0, phase) * 0.26
        val x = (w * (east + (0.88 - east) * travel)).toFloat()
        val r = (min(w * 0.052, h * 0.105) * (if (lunar) 0.92 - 0.08 * elevation else 1.08 - 0.24 * elevation)).toFloat()
        val highY = h * (if (lunar) 0.2f else 0.17f)
        val lowY = horizon + r * 0.58f
        val y = lowY + (highY - lowY) * max(0.0, elevation).pow(0.78).toFloat()
        val visibility = clamp(1 - light.cloud * 1.08) * (1 - 0.72 * light.fog)
        val strength = visibility * smooth(0.0, 0.025, elevation) * (if (lunar) smooth(0.0, 0.65, light.dusk + light.night) else 1.0)
        val disc = Disc(x, y, r, lunar, strength.toFloat())
        if (strength <= 0.01) return disc
        c.save()
        c.clipRect(0f, 0f, w, horizon + 1)
        c.saveLayerAlpha(0f, 0f, w, horizon + 1, (strength * 255).toInt().coerceIn(0, 255))
        if (lunar) {
            val low = smooth(0.32, 0.0, elevation)
            glow(c, x, y, r * 4.4f, r * 4.4f, (176 + low * 72).toInt(), (214 - low * 18).toInt(), (252 - low * 110).toInt(), 0.44)
            glow(c, x, y, r * 1.9f, r * 1.9f, 245, 248, 255, 0.4)
            val key = "${r.roundToInt()}:${(moonFraction * 40).roundToInt()}"
            if (key != moonKey || moonPicture == null) { moonKey = key; moonPicture = makeMoon(r, moonFraction) }
            val pic = moonPicture!!
            c.drawBitmap(pic, x - pic.width / 2f, y - pic.height / 2f, null)
        } else {
            val low = smooth(0.62, 0.12, elevation)
            val warm = clamp(light.gold * (0.48 + low * 0.52) + light.dusk * 0.78 + light.dawn * (0.3 + low * 0.65))
            glow(c, x, horizon, w * 0.6f, h * 0.2f, 255, 150, 70, 0.34 * low * warm)
            glow(c, x, y, r * 5.6f, r * 2.5f, 255, 142, 58, 0.46 * low)
            glow(c, x, y, r * 5.2f, r * 4.2f, 255, 218, 108, 0.2 + 0.34 * low)
            glow(c, x, y, r * 2.4f, r * 2.4f, 255, 168, 54, warm * 0.78)
            glow(c, x, y, r * 1.65f, r * 1.65f, 255, 252, 216, 0.78 - 0.32 * warm)
            val shader = RadialGradient(x - r * 0.1f, y - r * 0.1f, r * 1.1f,
                intArrayOf(col(rgb("fffff2")), col(mix(rgb("fff7cc"), rgb("ffd47e"), warm)), col(mix(rgb("ffe08a"), rgb("f58a3c"), warm))),
                floatArrayOf(0f, 0.65f, 1f), Shader.TileMode.CLAMP)
            c.drawCircle(x, y, r * 0.96f, gradient(shader))
        }
        c.restore()
        c.restore()
        return disc
    }

    private fun drawWater(c: Canvas, w: Float, h: Float, horizon: Float, light: Light, sky: DoubleArray, disc: Disc, t: Float, ripples: List<Ripple>) {
        val depth = Environment.skyDepth(light)
        val overcast = clamp(light.cloud * 0.58 + light.fog * 0.32, 0.0, 0.85)
        val top = mix(Environment.pigment(light, "142c44", "6f5b72", "d9c1b0", "8dc9cd", "d89f6b"), mix(rgb("879fa8"), rgb("132436"), depth), overcast)
        val deep = mix(Environment.pigment(light, "081829", "2a354d", "6d8ea0", "3d7e8a", "7c5442"), mix(rgb("5f7680"), rgb("0a1724"), depth), overcast)
        val riverH = h - horizon
        val unit = max(0.7f, w / 900f)
        c.drawRect(0f, horizon, w, h, gradient(LinearGradient(0f, horizon, 0f, h, intArrayOf(col(mix(sky, top, 0.38)), col(top), col(deep)), floatArrayOf(0f, 0.2f, 1f), Shader.TileMode.CLAMP)))
        c.save()
        c.clipRect(0f, horizon, w, h)

        // the swell, in perspective
        for (i in 1..13) {
            val p = i / 13f
            val y = horizon + riverH * p.pow(1.7f)
            val amp = (0.5f + 2.4f * p) * unit
            val len = (46 + 190 * p) * unit
            val shift = t * (5 + 16 * p) * unit * (0.5f + light.breeze.toFloat() * 0.5f) + i * 97
            for ((dy, tone, alpha) in listOf(Triple(0f, deep, 0.2), Triple(amp * 1.3f + 1, sky, 0.12))) {
                path.rewind()
                var x = -len
                while (x < w + len) {
                    val x0 = x + (shift % len)
                    val gap = (drops[(i * 7 + floor((x + len) / len).toInt()) % drops.size].a * 0.5f + 0.2f) * len
                    path.moveTo(x0, y + dy)
                    path.quadTo(x0 + (len - gap) / 2, y + dy - amp * 2, x0 + len - gap, y + dy)
                    x += len
                }
                c.drawPath(path, stroke(col(tone, alpha * (0.35 + 0.65 * p)), (0.6f + 1.3f * p) * unit))
            }
        }

        // the column of light under the sun or the moon
        val power = disc.strength * (if (disc.moon) 0.82 else 1.15 - light.day * 0.55)
        if (power > 0.01) {
            val cool = if (disc.moon) 1.0 else smooth(0.56, 0.96, light.day)
            val r = (255 - 46 * cool).roundToInt()
            val g = (176 + 62 * cool).roundToInt()
            val b = (44 + 210 * cool).roundToInt()
            val gg = (248 + cool * 5).roundToInt()
            val gb = (212 + cool * 22).roundToInt()
            glow(c, disc.x, horizon + riverH * 0.24f, disc.r * 2.5f, riverH * 0.9f, r, g, b, power * (0.48 - 0.16 * cool))
            glow(c, disc.x, horizon + riverH * 0.32f, disc.r * 0.95f, riverH * 0.88f, r, g, b, power * 0.6)
            val stripes = 86
            for (i in 0 until stripes) {
                val d = drops[i]
                val p = (i + d.a) / stripes
                val spread = (0.24f + 1.05f * p) * disc.r * 1.45f
                val wave = sin(p * 54 + t * 1.8f + d.a * 3) + 0.45f * cos(p * 90 - t * 1.3f)
                val shine = 0.52f + 0.48f * sin(d.v * 58 + t * (1.2f + d.a * 0.8f))
                val px = disc.x + spread * (wave * 0.28f + (d.u - 0.5f) * (0.7f + d.a * 1.35f))
                val py = horizon + 2 + p * riverH + cos(t * 1.8f + 18 * d.v) * 1.2f
                val alpha = clamp(power * (0.22 + shine * 0.72) * (1 - smooth(0.5, 1.02, p.toDouble())))
                c.ellipse(px, py, disc.r * (0.1f + 0.52f * d.b) * (0.55f + p * 0.95f), max(0.8f, (0.55f + d.v * 1.45f) * (riverH / 160)),
                    solid(if (i % 3 == 0) c3(r, g, b, alpha) else c3(255, gg.coerceIn(0, 255), gb.coerceIn(0, 255), alpha)))
            }
        }

        // small lights scattered over the whole river
        for (i in 0 until 64) {
            val d = drops[180 + i]
            val pulse = cos(d.u * 42 + t * (1.35f + d.a))
            val alpha = (if (disc.moon) 0.24 else 0.36) * (1 - light.cloud * 0.7) * (0.45 + pulse * 0.5) * (0.5 + d.b * 0.5)
            val color = if (disc.moon) c3(0xc6, 0xdd, 0xff, alpha) else c3(0xff, 0xf7, 0xd6, alpha)
            c.ellipse(d.u * w + sin(t * 0.65f + d.b * 18) * 6, horizon + 4 + d.v * d.v * (riverH - 6), (5 + 16 * d.a) * (0.3f + d.v * 0.9f) * unit, (0.6f + d.b * 0.85f) * (0.5f + d.v * 0.6f) * unit, solid(color))
        }

        // a touch on the water leaves rings
        for (rp in ripples) {
            val dist = ((rp.y - horizon) / max(1f, riverH)).coerceIn(0f, 1f)
            for (i in 0 until 3) {
                val age = (t - rp.start - 0.17f * i) / 1.85f
                if (age <= 0 || age > 1) continue
                val rad = (24 + 44 * dist) * age.pow(0.68f) * unit
                val alpha = (1.0 - age) * (0.7 - i * 0.12)
                val color = if (disc.moon) c3(0xcf, 0xe3, 0xff, alpha) else c3(0xff, 0xf8, 0xdc, alpha)
                c.ellipse(rp.x, rp.y, rad, rad * (0.14f + 0.1f * dist), stroke(color, max(1f, 1.8f - age) * unit))
            }
        }
        c.restore()

        // the seam: a breath of mist where water and sky meet
        val tone = Environment.pigment(light, "344e6b", "cf9784", "f7e3c9", "eef4e8", "f8dca8")
        val band = max(8f, h * 0.035f)
        c.drawRect(0f, horizon - band, w, horizon + band * 1.6f, gradient(LinearGradient(0f, horizon - band, 0f, horizon + band * 1.6f,
            intArrayOf(col(tone, 0.0), col(tone, 0.34 + light.fog * 0.35), col(tone, 0.0)), floatArrayOf(0f, 0.4f, 1f), Shader.TileMode.CLAMP)))
    }

    private val puffs = listOf(floatArrayOf(-0.32f, 0.16f, 0.36f, 0.48f), floatArrayOf(-0.1f, -0.08f, 0.42f, 0.68f), floatArrayOf(0.14f, 0.02f, 0.38f, 0.58f), floatArrayOf(0.34f, 0.18f, 0.3f, 0.42f))

    private fun drawClouds(c: Canvas, w: Float, h: Float, horizon: Float, light: Light, disc: Disc, t: Float) {
        val density = clamp(0.18 + light.cloud * 0.88 + light.fog * 0.25)
        val depth = Environment.skyDepth(light)
        val bodyBase = Environment.pigment(light, "1b2c44", "5b4d6d", "f2dfd5", "f8faf5", "f7d6a6")
        val body = mix(bodyBase, mix(rgb("8fa2ad"), rgb("1b2b3d"), depth), light.cloud * 0.65)
        val rim = mix(Environment.pigment(light, "557499", "eb9d7e", "ffe9cc", "ffffff", "ffdf9c"), body, light.cloud * 0.45)
        val shade = mix(body, mix(rgb("64788a"), rgb("0c1826"), depth), 0.5)
        val count = (5 + density * 9).roundToInt()
        val riverH = h - horizon
        val breeze = light.breeze.toFloat()
        for (i in 0 until 4) {
            val d = drops[60 + i]
            val cx = (((d.u + t * 0.0016f * (0.6f + breeze * 0.4f)) % 1.4f) - 0.2f) * w
            val cy = horizon * (0.08f + d.v * 0.2f)
            c.save()
            c.rotate(-0.05f * 180 / PI.toFloat(), cx, cy)
            c.ellipse(cx, cy, w * (0.16f + d.a * 0.14f), h * 0.006f * (1 + d.b), solid(col(rim, (0.1 + density * 0.14) * (0.5 + d.c * 0.5))))
            c.restore()
        }
        for (i in 0 until count) {
            val d = drops[30 + i]
            val layer = i % 3
            val speed = (0.0028f + layer * 0.0018f) * (0.65f + breeze * 0.55f)
            val span = w * (0.24f + d.a * 0.26f + light.cloud.toFloat() * 0.12f)
            val ch = h * (0.055f + d.b * 0.058f + light.cloud.toFloat() * 0.025f)
            val cx = (((d.u + t * speed) % 1.38f) - 0.19f) * w
            val cy = horizon * (0.16f + layer * 0.22f + d.v * 0.14f)
            val alpha = clamp((0.26 + density * 0.52) * (0.65 + d.c * 0.35), 0.12, 0.86)
            val toward = ((disc.x - cx) / (w * 0.5f)).coerceIn(-1f, 1f) * disc.strength
            val ry = horizon + (horizon - cy) * 0.5f
            if (ry < h) c.ellipse(cx, ry, span * 0.46f, max(1f, ch * 0.34f + riverH * 0.012f), solid(col(mix(body, rim, 0.4), alpha * 0.2 * (1 - light.fog * 0.5))))
            c.ellipse(cx, cy + ch * 0.46f, span * 0.4f, ch * 0.3f, solid(col(shade, alpha * 0.3)))
            for (p in puffs) {
                val px = cx + p[0] * span
                val py = cy + p[1] * ch
                val rx = p[2] * span
                val ryy = p[3] * ch * 1.45f
                if (rx <= 0 || ryy <= 0) continue
                // an elliptical gradient fitted to the puff, its bright heart turned to the light
                c.save()
                c.translate(px, py)
                c.scale(rx, ryy)
                val shader = RadialGradient(toward * 0.3f, -0.22f, 1.15f, intArrayOf(col(rim, alpha), col(body, alpha * 0.82), col(body, 0.0)), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
                c.drawCircle(0f, 0f, 1f, gradient(shader))
                c.restore()
            }
        }
    }

    private val flock = listOf(floatArrayOf(0f, 0f, 1f), floatArrayOf(-40f, 25f, 0.78f), floatArrayOf(55f, -18f, 0.69f), floatArrayOf(85f, 10f, 0.62f), floatArrayOf(-84f, 6f, 0.51f))

    private fun birds(c: Canvas, w: Float, horizon: Float, light: Light, t: Float) {
        val opacity = (1 - max(light.night, light.rainfall)) * (1 - light.fog * 0.6)
        if (opacity < 0.03) return
        val factor = min(w / 1100f, horizon / 190f) * 0.72f
        val p = (t * 0.012f + 0.31f) % 1
        val x = (0.3f + p * 0.62f) * w
        val y = horizon * (0.5f + cos(p * 5.9f) * 0.1f)
        flock.forEachIndexed { i, (dx, dy, scale) ->
            val bx = x + factor * (dx + sin(t * 0.8f + 4 * i) * 7)
            val by = y + factor * (dy + sin(t * 1.45f + i) * 5)
            val k = factor * scale
            val wing = 4.9f + (2.3f + 3.35f * sin(t * 1.3f + i)) * sin(t * (10.2f + i * 0.52f) + i * 9)
            val alpha = opacity * 0.8 * smooth(0.0, 0.13, p.toDouble()) * smooth(1.0, 0.81, p.toDouble())
            path.rewind()
            path.moveTo(bx - 11 * k, by - (wing + 1) * k)
            path.quadTo(bx - 4.8f * k, by - wing * k, bx, by - k)
            path.quadTo(bx + 4 * k, by - wing * k, bx + 10.5f * k, by - wing * k)
            path.quadTo(bx + 4 * k, by - 0.47f * wing * k, bx + 1.1f * k, by + 1.3f * k)
            path.lineTo(bx - 1.5f * k, by + 1.45f * k)
            path.quadTo(bx - 5 * k, by - wing * 0.62f * k, bx - 11 * k, by - (wing + 1) * k)
            c.drawPath(path, solid(c3(0x2b, 0x2a, 0x30, alpha)))
        }
    }

    private fun drawWeather(c: Canvas, w: Float, h: Float, horizon: Float, light: Light, t: Float) {
        if (light.fog > 0.015 || light.dawn > 0.2) {
            val power = clamp(light.fog * 0.78 + light.dawn * 0.16)
            val night = light.night > 0.55
            val r = if (night) 78 else 244
            val g = if (night) 104 else 242
            val b = if (night) 136 else 232
            if (light.fog > 0.01) c.drawRect(0f, 0f, w, h, solid(c3(r, g, b, light.fog * 0.26)))
            for (i in 0 until 6) {
                val d = drops[110 + i]
                val mx = (((d.u + t * (0.003f + d.a * 0.002f)) % 1.4f) - 0.2f) * w
                glow(c, mx, horizon + (d.a - 0.45f) * h * 0.26f, w * (0.34f + d.b * 0.24f), h * (0.16f + d.a * 0.12f), r, g, b, power * (0.32 + d.b * 0.24))
            }
        }
        if (light.rainfall > 0.015) {
            val rain = light.rainfall
            val unit = max(0.75f, w / 900f)
            val count = min(210, (w * h / 2600 + 80).roundToInt())
            for (k in 0 until 3) {
                path.rewind()
                var i = k
                while (i < count) {
                    val d = drops[i]
                    val y = ((d.v + t * (0.78f + d.a * 0.36f + k * 0.2f)) % 1) * (h + 36) - 18
                    val x = ((d.u * (w + 0.26f * h) - y * 0.18f + w) % (w + 0.22f * h)) - h * 0.1f
                    val len = (10 + d.b * 14 + k * 4) * unit
                    path.moveTo(x, y)
                    path.lineTo(x - len * 0.18f, y + len)
                    i += 3
                }
                c.drawPath(path, stroke(c3(0xe4, 0xf4, 0xff, (0.24 + k * 0.07) * rain), (0.85f + 0.35f * k) * unit))
            }
            for (i in 0 until 42) {
                val d = drops[250 + i]
                val phase = (d.a + t * (1.25f + d.b * 0.55f)) % 1
                c.ellipse(d.u * w, horizon + 6 + d.v * (h - horizon - 10), (2 + phase * 13) * unit, (0.7f + phase * 2.1f) * unit,
                    stroke(c3(0xe4, 0xf4, 0xff, rain * (1 - phase) * 0.58), (0.9f + d.a * 0.6f) * unit))
            }
        }
    }

    /** One whole frame. [w] and [h] are in dp units, so the picture matches the web's CSS pixels. */
    fun paint(c: Canvas, w: Float, h: Float, moment: Environment.Moment, t: Float, ripples: List<Ripple>) {
        val horizon = (h * HORIZON).roundToInt().toFloat()
        val l = moment.light
        val depth = Environment.skyDepth(l)
        val overcast = clamp(l.cloud * 0.54 + l.fog * 0.3, 0.0, 0.82)
        fun grey(a: String, b: String) = mix(rgb(a), rgb(b), depth)
        // 1. the sky: three washes laid one into the next
        val top = mix(Environment.pigment(l, "061326", "343855", "a9cae0", "6bbbe2", "d39869"), grey("94acb5", "162638"), overcast)
        val mid = mix(Environment.pigment(l, "132d4a", "6f5b7c", "edd0bd", "a9dae6", "f2ba74"), grey("aebfc6", "1d3043"), overcast)
        val low = mix(Environment.pigment(l, "24435b", "db917a", "fae2be", "edf4df", "fcd796"), grey("c8d4d6", "293a49"), overcast)
        c.drawRect(0f, 0f, w, horizon + 4, gradient(LinearGradient(0f, 0f, 0f, horizon + 4, intArrayOf(col(top), col(mid), col(low)), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)))
        for (i in 0 until 5) {
            val d = drops[400 + i]
            val white = i % 2 == 1
            glow(c, d.u * w, d.v * horizon * 0.8f, w * (0.16f + d.a * 0.14f), horizon * (0.2f + d.b * 0.2f), if (white) 255 else 20, if (white) 255 else 40, if (white) 255 else 70, 0.05)
        }
        // 2. stars
        val starAlpha = (l.night + l.dusk * 0.4) * (1 - l.cloud * 0.92) * (1 - l.fog * 0.75)
        if (starAlpha > 0.02) {
            for (i in 0 until 92) {
                val d = drops[i]
                val sx = d.u * w
                val sy = d.v * horizon * 0.9f
                val alpha = starAlpha * (0.55 + sin(t * (0.5f + d.b) + 75 * d.a) * 0.4) * smooth(1.0, 0.7, d.v.toDouble())
                val sr = (0.5f + d.b * 1.1f) * max(0.85f, w / 900f)
                c.drawCircle(sx, sy, sr, solid(c3(0xff, 0xfd, 0xe4, alpha)))
                if (d.b > 0.9f) glow(c, sx, sy, sr * 5, sr * 5, 198, 232, 255, 0.42 * alpha)
            }
        }
        // 3. sun or moon on its arc
        val disc = drawDisc(c, w, h, horizon, w, l, moment.moonFraction)
        // 4. water, then clouds and their smears, then birds and weather
        drawWater(c, w, h, horizon, l, low, disc, t, ripples)
        drawClouds(c, w, h, horizon, l, disc, t)
        birds(c, w, horizon, l, t)
        drawWeather(c, w, h, horizon, l, t)
        // the tooth of cold-pressed paper
        c.drawRect(0f, 0f, w, h, paper)
    }
}

/** Debug builds and tests can pin the hour and the weather, like the web's ?time= and ?weather=. */
object SkyClock {
    var fixedMillis: Long? = null
    var fixedWeather: String? = null
    fun measure(): Environment.Moment {
        val now = fixedMillis ?: System.currentTimeMillis()
        return Environment.measure(now, java.util.TimeZone.getDefault().getOffset(now), fixedWeather)
    }
}

/** True while a panel covers the page. */
val LocalSkyPaused = compositionLocalOf { false }

/** The top of the home page: greeting and date written on the live sky. */
@Composable
fun Scene(moment: Environment.Moment) {
    val painter = remember { SkyPainter() }
    val context = LocalContext.current
    val motion = remember { android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f }
    var elapsed by remember { mutableFloatStateOf(0f) }
    val ripples = remember { mutableListOf<Ripple>() }
    if (motion && !LocalSkyPaused.current) LaunchedEffect(Unit) {
        var last = 0L
        while (true) {
            withInfiniteAnimationFrameNanos { now ->
                if (last == 0L) last = now
                if (now - last >= 31_000_000L) { // about 30 frames a second is plenty for water and cloud
                    elapsed += ((now - last) / 1e9f).coerceAtMost(0.09f)
                    last = now
                }
            }
        }
    }
    val dark = Environment.skyDepth(moment.light) > 0.5
    val ink = if (dark) Color(0xFFF6F1DF) else Color(0xFF14262E)
    val shadow = TextStyle(shadow = Shadow(if (dark) Color(0x99040C16) else Color(0x8CFFFCF0), blurRadius = 20f))
    val hour = java.time.Instant.ofEpochMilli(moment.wall).atZone(java.time.ZoneOffset.UTC).hour
    val hello = Environment.greeting(hour, app.hishab.core.I18n.isEn)
    val today = Dates.today()
    Box(Modifier.fillMaxWidth().height(272.dp).clipToBounds().semantics { contentDescription = hello }) {
        androidx.compose.foundation.Canvas(Modifier.fillMaxSize().pointerInput(Unit) {
            detectTapGestures { o ->
                if (motion && o.y / density > size.height / density * HORIZON) {
                    ripples.add(Ripple(o.x / density, o.y / density, elapsed))
                    if (ripples.size > 6) ripples.removeAt(0)
                }
            }
        }) {
            val t = elapsed
            ripples.removeAll { t - it.start > 2.2f }
            drawIntoCanvas {
                val c = it.nativeCanvas
                c.save()
                c.scale(density, density)
                painter.paint(c, size.width / density, size.height / density, moment, t, ripples)
                c.restore()
            }
        }
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 28.dp)) {
            androidx.compose.material3.Text(hello, color = ink, fontSize = 34.sp, fontFamily = displayFont, style = shadow)
            androidx.compose.material3.Text(Dates.formatLong(today), color = ink, fontSize = 14.sp, fontFamily = Figures, fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold, style = shadow)
            androidx.compose.material3.Text(Dates.banglaDate(today), color = ink.copy(alpha = 0.85f), fontSize = 12.5.sp, fontFamily = Figures, style = shadow)
        }
    }
}
