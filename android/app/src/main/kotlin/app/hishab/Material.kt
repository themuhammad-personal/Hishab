package app.hishab

import android.graphics.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hishab.core.*
import kotlin.math.*

/**
 * উপকরণ — the web's `src/components/material/` drawn on Compose Canvas.
 * Fictional হিসাব currency only (RESEARCH_NOTES.md): no real banknote, logo or portrait.
 */
object MaterialPaint {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private fun hex(c: Color) = c.toArgb() and 0xFFFFFF
    private fun shade(c: Color, f: Float): Color = Color(
        min(255, (hex(c) shr 16 and 0xff) * f).toInt(),
        min(255, (hex(c) shr 8 and 0xff) * f).toInt(),
        min(255, (hex(c) and 0xff) * f).toInt())

    /** Milled brass coin: 64 notches, bevel, embossed ৳, light from the hour's side. */
    fun coin(c: android.graphics.Canvas, cx: Float, cy: Float, r: Float, brass: Color, lightX: Float, label: String = "৳", enamel: Color? = null) {
        val paint = fill
        val notch = 64
        val path = Path()
        for (i in 0 until notch * 2) {
            val a = (i * PI / notch).toFloat()
            val rad = if (i % 2 == 0) r else r * 0.963f
            val x = cx + cos(a) * rad; val y = cy + sin(a) * rad
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
        val lx = cx + lightX * r * 0.45f
        paint.shader = RadialGradient(lx, cy - r * 0.35f, r * 0.06f, cx, cy, r,
            intArrayOf(shade(brass, 1.24f).toArgb(), brass.toArgb(), shade(brass, 0.64f).toArgb()),
            floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
        c.drawPath(path, paint)
        paint.shader = null
        stroke.color = shade(brass, 0.56f).toArgb(); stroke.strokeWidth = maxOf(1f, r * 0.045f)
        c.drawCircle(cx, cy, r * 0.83f, stroke)
        paint.color = (enamel ?: shade(brass, 1.12f)).toArgb()
        c.drawCircle(cx, cy, r * 0.76f, paint)
        stroke.color = shade(brass, 1.35f).toArgb(); stroke.strokeWidth = maxOf(1f, r * 0.03f)
        c.drawCircle(cx, cy, r * 0.76f, stroke)
        if (label.isNotEmpty()) {
            val tp = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = (if (enamel != null) Color.White else shade(brass, 0.45f)).toArgb()
                textAlign = Paint.Align.CENTER; textSize = r * 0.92f; isFakeBoldText = true
                typeface = Typeface.create("serif", Typeface.BOLD)
            }
            c.drawText(label, cx + r * 0.025f, cy + r * 0.32f, tp)
            tp.color = shade(brass, 1.32f).copy(alpha = 0.55f).toArgb()
            c.drawText(label, cx, cy + r * 0.29f, tp)
        }
    }

    /** Fictional হিসাব note: two guilloche sine ribbons + parametric rosette + paper fibres. */
    fun note(c: android.graphics.Canvas, w: Float, h: Float, paper: Color, ink: Color, lightX: Float) {
        val r = minOf(w, h) * 0.06f
        val path = Path().apply { addRoundRect(RectF(0f, 0f, w, h), r, r, Path.Direction.CW) }
        fill.shader = LinearGradient(0f, 0f, w, h,
            intArrayOf(shade(paper, 1.03f).toArgb(), paper.toArgb(), shade(paper, 0.93f).toArgb()),
            floatArrayOf(0f, 0.5f, 1f), Shader.TileMode.CLAMP)
        c.drawPath(path, fill); fill.shader = null
        stroke.color = shade(paper, 0.76f).toArgb(); stroke.strokeWidth = maxOf(1f, h * 0.015f)
        c.drawPath(path, stroke)
        val g = Path()
        for (band in 0 until 2) {
            val cy = h * (if (band == 0) 0.27f else 0.74f)
            for (layer in 0..3) {
                g.reset()
                for (x in 0..60) {
                    val px = x / 60f * w
                    val py = cy + sin(x * 0.32f + layer * 0.8f + band) * h * 0.07f + cos(x * 0.13f - layer) * h * 0.02f
                    if (x == 0) g.moveTo(px, py) else g.lineTo(px, py)
                }
                stroke.color = ink.copy(alpha = 0.14f).toArgb(); stroke.strokeWidth = maxOf(0.8f, h * 0.008f)
                c.drawPath(g, stroke)
            }
        }
        // rosette r(θ) = R + a cos(kθ)
        val cx = w * 0.5f; val ry = h * 0.5f; val R = minOf(w * 0.18f, h * 0.28f)
        for (phase in 0..1) {
            g.reset()
            for (i in 0..180) {
                val th = i * TAU / 180
                val rad = R + R * 0.18f * cos(8 * th + phase * PI)
                val px = cx + cos(th) * rad; val py = ry + sin(th) * rad * 0.9f
                if (i == 0) g.moveTo(px, py) else g.lineTo(px, py)
            }
            g.close()
            stroke.color = ink.copy(alpha = 0.18f).toArgb(); stroke.strokeWidth = maxOf(0.8f, h * 0.007f)
            c.drawPath(g, stroke)
        }
        val tp = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = ink.copy(alpha = 0.62f).toArgb(); textAlign = Paint.Align.CENTER
            textSize = h * 0.16f; typeface = Typeface.create("serif", Typeface.BOLD)
        }
        c.drawText(tb("হিসাব", "Hishab"), cx + lightX * 1.5f, ry + tp.textSize * 0.34f, tp)
        stroke.color = ink.copy(alpha = 0.22f).toArgb(); stroke.strokeWidth = maxOf(0.8f, h * 0.008f)
        c.drawRoundRect(RectF(w * 0.04f, h * 0.04f, w * 0.96f, h * 0.96f), r * 0.7f, r * 0.7f, stroke)
    }

    /** Stitched leather wallet with three peeking notes and a brass clasp. */
    fun leatherWallet(c: android.graphics.Canvas, w: Float, h: Float, leather: Color, paper: Color, ink: Color, lightX: Float) {
        val pad = w * 0.07f
        // notes peeking from the mouth
        for (i in 0..2) {
            c.save()
            c.translate(w * (0.14f + i * 0.07f), h * (0.14f - i * 0.035f))
            c.rotate((i - 1) * 4f, w * 0.3f, h * 0.2f)
            note(c, w * 0.72f, h * 0.42f, shade(paper, 0.97f - i * 0.03f), ink, lightX)
            c.restore()
        }
        val body = Path().apply { addRoundRect(RectF(pad, h * 0.3f, w - pad, h * 0.94f), w * 0.08f, w * 0.08f, Path.Direction.CW) }
        fill.shader = LinearGradient(w * (0.5f + lightX * 0.4f), h * 0.3f, w * 0.5f, h * 0.95f,
            intArrayOf(shade(leather, 1.18f).toArgb(), leather.toArgb(), shade(leather, 0.72f).toArgb()),
            floatArrayOf(0f, 0.5f, 1f), Shader.TileMode.CLAMP)
        c.drawPath(body, fill); fill.shader = null
        // stitching
        stroke.color = shade(paper, 0.95f).copy(alpha = 0.72f).toArgb()
        stroke.strokeWidth = maxOf(1f, w * 0.012f)
        stroke.pathEffect = DashPathEffect(floatArrayOf(w * 0.03f, w * 0.022f), 0f)
        val inner = RectF(pad + w * 0.04f, h * 0.34f, w - pad - w * 0.04f, h * 0.9f)
        c.drawRoundRect(inner, w * 0.06f, w * 0.06f, stroke)
        stroke.pathEffect = null
        // brass button
        coin(c, w * 0.5f, h * 0.62f, w * 0.075f, Color(0xffbd7f16), lightX, "")
    }

    /** Thread-bound khero (খেরো) ledger cover: cloth weave, corner binding, white string. */
    fun khero(c: android.graphics.Canvas, w: Float, h: Float, cloth: Color, thread: Color, lightX: Float) {
        fill.color = shade(cloth, 0.86f).toArgb(); c.drawRoundRect(RectF(0f, 0f, w, h), w * 0.04f, w * 0.04f, fill)
        val pad = w * 0.06f
        fill.color = cloth.toArgb(); c.drawRect(RectF(pad, pad * 0.4f, w - pad, h - pad * 0.4f), fill)
        stroke.color = shade(cloth, 1.15f).copy(alpha = 0.22f).toArgb(); stroke.strokeWidth = maxOf(0.7f, w * 0.006f)
        var x = pad
        while (x < w - pad) { c.drawLine(x, pad * 0.4f, x, h - pad * 0.4f, stroke); x += w * 0.025f }
        var y = pad * 0.4f
        while (y < h - pad * 0.4f) { c.drawLine(pad, y, w - pad, y, stroke); y += h * 0.02f }
        // corner bindings & thread knots
        fill.color = shade(cloth, 0.68f).toArgb()
        for (kx in listOf(pad, w - pad - w * 0.08f)) for (ky in listOf(pad * 0.4f, h - pad * 0.4f - h * 0.06f))
            c.drawRect(RectF(kx, ky, kx + w * 0.08f, ky + h * 0.06f), fill)
        stroke.color = thread.toArgb(); stroke.strokeWidth = maxOf(1.2f, w * 0.014f)
        c.drawLine(w * 0.2f, pad * 0.4f, w * 0.8f, pad * 0.4f, stroke)
        for (i in 0..3) {
            val kx = w * (0.25f + i * 0.16f)
            c.drawCircle(kx, pad * 0.4f, w * 0.012f, fill.apply { color = thread.toArgb() })
        }
        // four-point glint that follows the hour's light
        val gx = w * (0.5f + lightX * 0.28f); val gy = h * 0.46f; val gr = w * 0.09f
        val gp = Path().apply {
            moveTo(gx, gy - gr); quadTo(gx + gr * 0.12f, gy - gr * 0.12f, gx + gr, gy)
            quadTo(gx + gr * 0.12f, gy + gr * 0.12f, gx, gy + gr)
            quadTo(gx - gr * 0.12f, gy + gr * 0.12f, gx - gr, gy)
            quadTo(gx - gr * 0.12f, gy - gr * 0.12f, gx, gy - gr); close()
        }
        fill.color = Color(0xffe8b84a).copy(alpha = 0.5f).toArgb(); c.drawPath(gp, fill)
    }

    private val grainTile: Bitmap by lazy {
        val b = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888)
        var s = 4242
        val px = IntArray(64 * 64)
        for (i in px.indices) { s = (s * 16807) % 2147483647; val v = 190 + s % 50; px[i] = Color.argb(10, v, v - 4, v - 12) }
        b.setPixels(px, 0, 64, 0, 0, 64, 64); b
    }
}

/** Cold-pressed paper tooth + pooled pigment at the edges, drawn over any surface. */
fun Modifier.paperTooth(): Modifier = this.drawWithContent {
    drawContent()
    drawIntoCanvas { c ->
        val shader = BitmapShader(MaterialPaint.grainTile, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
        c.nativeCanvas.drawPaint(Paint().apply { this.shader = shader })
    }
}

@Composable
fun Coin(size: Dp = 48.dp, brass: Color = pal.gold, glyph: String = "৳", enamel: Color? = null) {
    val lx = rememberMoment().light.let { (if (it.altitude < 0) it.moon else it.sun) * 2 - 1 }.toFloat()
    Canvas(Modifier.size(size)) {
        drawIntoCanvas { c -> MaterialPaint.coin(c.nativeCanvas, size.width / 2, size.height / 2, size.minDimension / 2 * 0.96f, brass, lx, glyph, enamel) }
    }
}

@Composable
fun NoteCard(modifier: Modifier = Modifier, paper: Color = Color(0xfff6f2e9), ink: Color = pal.primary) {
    val lx = rememberMoment().light.sun.toFloat() * 2 - 1
    Canvas(modifier) { drawIntoCanvas { c -> MaterialPaint.note(c.nativeCanvas, size.width, size.height, paper, ink, lx) } }
}

@Composable
fun LeatherWallet(modifier: Modifier = Modifier, leather: Color = Color(0xff0f5a6b)) {
    val lx = rememberMoment().light.sun.toFloat() * 2 - 1
    Canvas(modifier) { drawIntoCanvas { c -> MaterialPaint.leatherWallet(c.nativeCanvas, size.width, size.height, leather, pal.solid, pal.primary, lx) } }
}

@Composable
fun KheroCover(modifier: Modifier = Modifier, cloth: Color = Color(0xffa65a33)) {
    val lx = rememberMoment().light.sun.toFloat() * 2 - 1
    Canvas(modifier) { drawIntoCanvas { c -> MaterialPaint.khero(c.nativeCanvas, size.width, size.height, cloth, pal.solid, lx) } }
}

/** Remembers the live moment, refreshed every minute (Compose's own clock, no system bar). */
@Composable
fun rememberMoment(): Environment.Moment {
    var minute by remember { mutableLongStateOf(System.currentTimeMillis() / 60_000L) }
    LaunchedEffect(Unit) { while (true) { kotlinx.coroutines.delay(60_000L); minute = System.currentTimeMillis() / 60_000L } }
    return remember(minute) { Environment.measure(System.currentTimeMillis()) }
}

/** Golden four-point glint at (x, y), as in the web's masthead ink-mark-glint animation. */
@Composable
fun Glint(size: Dp = 16.dp, alpha: Float = 1f) {
    Canvas(Modifier.size(size)) {
        val cx = size.width / 2; val cy = size.height / 2; val r = size.minDimension / 2
        val p = Path().apply {
            moveTo(cx, cy - r); quadTo(cx + r * 0.12f, cy - r * 0.12f, cx + r, cy)
            quadTo(cx + r * 0.12f, cy + r * 0.12f, cx, cy + r)
            quadTo(cx - r * 0.12f, cy + r * 0.12f, cx - r, cy)
            quadTo(cx - r * 0.12f, cy - r * 0.12f, cx, cy - r); close()
        }
        drawPath(p, Color(0xffe8b84a).copy(alpha = alpha))
    }
}

/** A single coin flip (3D illusion via horizontal scale + shade), for the + button and coin drop. */
@Composable
fun AnimatedCoin(size: Dp = 48.dp, trigger: Long, glyph: String = "৳") {
    val transition = rememberInfiniteTransition(label = "coin")
    val spin by transition.animateFloat(0f, 1f, infiniteRepeatable(tween(700, easing = FastOutSlowInEasing)), label = "spin")
    val active = trigger > 0L
    val scaleX = if (active) abs(cos(spin * TAU)) else 1f
    Box(Modifier.size(size), androidx.compose.ui.Alignment.Center) {
        Canvas(Modifier.size(size * scaleX.coerceAtLeast(0.06f))) {
            drawIntoCanvas { c -> MaterialPaint.coin(c.nativeCanvas, size.width / 2, size.height / 2, size.minDimension / 2 * 0.96f, pal.gold, 0.3f, glyph) }
        }
    }
}

private val TAU = 2 * kotlin.math.PI
