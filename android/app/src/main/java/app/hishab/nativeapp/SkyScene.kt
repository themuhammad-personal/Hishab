package app.hishab.nativeapp

import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.provider.Settings as AndroidSettings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import app.hishab.core.*
import kotlinx.coroutines.delay
import java.time.LocalDateTime
import java.time.ZoneOffset
import kotlin.math.*

private data class SkyDrop(val u: Float, val v: Float, val a: Float, val b: Float, val c: Float)
private data class WaterRipple(val x: Float, val y: Float, val at: Long)
private val skyDrops: List<SkyDrop> = run {
    var seed = 79821L
    fun rand(): Float { seed = (seed * 16807) % 2147483647; return ((seed - 1).toDouble() / 2147483646).toFloat() }
    List(420) { SkyDrop(rand(), rand(), rand(), rand(), rand()) }
}
private fun mixColor(a: Int, b: Int, p: Float): Int {
    fun channel(shift: Int) = (((a shr shift and 255) * (1 - p) + (b shr shift and 255) * p).toInt().coerceIn(0, 255))
    return android.graphics.Color.rgb(channel(16), channel(8), channel(0))
}
private fun offlineWeather(date: LocalDateTime): String {
    val epoch = date.toEpochSecond(ZoneOffset.UTC); val i = (epoch / 5400).toInt(); val month = date.monthValue - 1
    var n = (i xor (i ushr 16)) * 0x7feb352d
    n = (n xor (n ushr 15)) * 0x846ca68b.toInt()
    val key = ((n xor (n ushr 16)).toLong() and 0xffffffffL) % 100
    if ((month == 11 || month < 2) && date.hour in 4..7 && key < 26) return "mist"
    if (key < if (month in 4..8) 23 else 3) return "rain"
    if (key < if (month in 4..8) 46 else 12) return "cloudy"
    return if (key < 62) "fair" else "clear"
}

/** A native, layered Canvas: sky, stars, sun/moon, clouds, water, reflection, weather and touch. */
@Composable fun SkyScene() {
    val store = LocalStore.current; val context = LocalContext.current; val lifecycle = LocalLifecycleOwner.current
    val screenHeight = LocalConfiguration.current.screenHeightDp
    var visible by remember { mutableStateOf(true) }; var millis by remember { mutableLongStateOf(android.os.SystemClock.uptimeMillis()) }
    var moment by remember { mutableStateOf(LocalDateTime.now()) }
    val reduce = store.settings.reduceMotion || AndroidSettings.Global.getFloat(context.contentResolver, AndroidSettings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    val ripples = remember { mutableStateListOf<WaterRipple>() }
    LaunchedEffect(visible, reduce, lifecycle) {
        lifecycle.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (visible) { millis = android.os.SystemClock.uptimeMillis(); moment = LocalDateTime.now(); if (reduce) delay(60_000) else delay(33) }
        }
    }
    val h = moment.hour + moment.minute / 60.0 + moment.second / 3600.0
    val weather = remember(moment.toLocalDate(), moment.hour, moment.minute / 30) { offlineWeather(moment) }
    val night = (if (h < 5) 1.0 else if (h < 7) (7 - h) / 2 else if (h < 17) 0.0 else if (h < 20) (h - 17) / 3 else 1.0).toFloat()
    val gold = (1 - abs(h - 17.2) / 2.7).coerceIn(0.0, 1.0).toFloat()
    val darkInk = Color(0xFF17333D); val ink = if (night > .55f) Color(0xFFF5EFE0) else darkInk
    Box(Modifier.fillMaxWidth().height(236.dp).onGloballyPositioned { val r = it.boundsInWindow(); visible = r.bottom > 0 && r.top < screenHeight * context.resources.displayMetrics.density }) {
        Canvas(Modifier.fillMaxSize().pointerInput(reduce) { detectTapGestures { p -> if (!reduce && p.y > size.height * .62f) { if (ripples.size >= 8) ripples.removeAt(0); ripples += WaterRipple(p.x, p.y, android.os.SystemClock.uptimeMillis()) } } }) {
            drawIntoCanvas { canvas ->
                val c = canvas.nativeCanvas; val w = size.width; val height = size.height; val horizon = height * .62f
                val t = if (reduce) 0f else millis / 1000f
                val p = Paint(Paint.ANTI_ALIAS_FLAG)
                val dayTop = mixColor(0xff7fbee0.toInt(), 0xffb67782.toInt(), gold * .8f); val dayLow = mixColor(0xfff8e9c6.toInt(), 0xffffcc86.toInt(), gold)
                val top = mixColor(dayTop, 0xff10223e.toInt(), night); val low = mixColor(dayLow, 0xff596789.toInt(), night)
                p.shader = LinearGradient(0f, 0f, 0f, horizon, top, low, Shader.TileMode.CLAMP); c.drawRect(0f, 0f, w, horizon + 1, p); p.shader = null
                if (night > .15f) skyDrops.take(60).forEach { d -> p.color = 0xffe7edec.toInt(); p.alpha = ((night - .1f) * (90 + 130 * d.a) * (.65f + .35f * sin(t * .7 + d.b * 16))).toInt().coerceIn(0, 255); c.drawCircle(d.u * w, d.v * horizon * .78f, .7f + d.c * 1.4f, p) }
                val progress = if (night > .55f) (((h + 6) % 24) / 12).coerceIn(0.0, 1.0) else ((h - 6) / 12).coerceIn(0.0, 1.0)
                val x = w * (.47f + progress.toFloat() * .4f); val y = horizon * (1 - sin(progress * PI).toFloat() * .72f)
                val radius = height * if (night > .55f) .037f else .043f
                p.alpha = 255; p.shader = RadialGradient(x, y, radius * 6, intArrayOf(if (night > .55f) 0x3577a8dd else 0x66ffda91, 0x00ffffff), null, Shader.TileMode.CLAMP); c.drawCircle(x, y, radius * 6, p); p.shader = null
                p.color = if (night > .55f) 0xffeee9d2.toInt() else 0xffffecc0.toInt(); c.drawCircle(x, y, radius, p)
                if (night > .55f) {
                    val phase = ((moment.toLocalDate().toEpochDay() - 10962) % 29.530588853 / 29.530588853 + 1) % 1
                    val lit = (1 - cos(phase * 2 * PI)).toFloat() / 2
                    c.save(); val disc = Path().apply { addCircle(x, y, radius, Path.Direction.CW) }; c.clipPath(disc)
                    p.color = mixColor(top, low, .5f); c.drawOval(RectF(x - radius * (1.8f - 2 * lit), y - radius * 1.1f, x + radius * (0.2f + 2 * lit), y + radius * 1.1f), p); c.restore()
                }
                p.shader = LinearGradient(0f, horizon, 0f, height, mixColor(low, 0xff537d8a.toInt(), .28f), mixColor(0xff5a929c.toInt(), 0xff183148.toInt(), night), Shader.TileMode.CLAMP)
                c.drawRect(0f, horizon, w, height, p); p.shader = null
                val density = when (weather) { "rain" -> .9f; "cloudy" -> .7f; "mist" -> .4f; "fair" -> .25f; else -> .13f }
                skyDrops.drop(30).take((5 + density * 9).toInt()).forEachIndexed { index, d ->
                    val layer = index % 3; val cx = (((d.u + t * (.0028f + layer * .0018f)) % 1.38f) - .19f) * w; val cy = horizon * (.16f + layer * .22f + d.v * .14f); val cw = w * (.2f + d.a * .23f); val ch = height * (.035f + d.b * .025f)
                    p.color = mixColor(mixColor(0xfff8faf5.toInt(), 0xffd2a999.toInt(), gold), 0xff364255.toInt(), night); p.alpha = (70 + density * 100).toInt()
                    listOf(-.3f, -.1f, .15f, .34f).forEachIndexed { i, shift -> c.drawOval(RectF(cx + cw * (shift - .24f), cy - ch * (1 + i % 2), cx + cw * (shift + .24f), cy + ch), p) }
                    p.alpha = (15 + density * 17).toInt(); c.drawOval(RectF(cx - cw * .5f, horizon + (horizon - cy) * .12f, cx + cw * .5f, horizon + (horizon - cy) * .12f + ch * .3f), p)
                }
                p.alpha = 255
                repeat(52) { i ->
                    val perspective = i / 51f; val yy = horizon + (height - horizon) * perspective * perspective
                    val spread = w * (.018f + perspective * .22f); val shift = sin(t * (.4 + perspective * .5) + i * 1.7).toFloat()
                    p.color = if (i % 3 == 0) low else mixColor(low, top, .45f); p.alpha = (15 + perspective * 38).toInt(); p.strokeWidth = .5f + perspective * 1.2f
                    c.drawLine(w * .13f + shift * 6, yy, w * .13f + spread + shift * 6, yy + .5f, p)
                    c.drawLine(w * .6f - shift * 10, yy + 2, w * .6f + spread * .8f - shift * 10, yy + 1, p)
                    val glowWidth = radius * (.3f + perspective * 2.5f) * (.35f + abs(sin(i * 3.2f + t)))
                    p.color = if (night > .55f) 0xffcad9e4.toInt() else 0xffffd895.toInt(); p.alpha = ((1 - density * .5f) * (18 + perspective * 70)).toInt()
                    c.drawLine(x - glowWidth + shift * 5, yy, x + glowWidth + shift * 5, yy, p)
                }
                if (night < .4f && weather != "rain") repeat(5) { i ->
                    val bx = w * (((t * .008f + .32f) % .5f) + .15f) + i * 17f; val by = horizon * .4f + sin(t + i).toFloat() * 3 + i % 2 * 8f; val wing = sin(t * (5 + i) + i).toFloat() * 3 + 3
                    p.color = 0xff31363d.toInt(); p.alpha = 140; p.style = Paint.Style.STROKE; p.strokeWidth = 1.2f
                    val bird = Path().apply { moveTo(bx - 5, by - wing); quadTo(bx - 2, by - wing, bx, by); quadTo(bx + 2, by - wing, bx + 5, by - wing) }; c.drawPath(bird, p); p.style = Paint.Style.FILL
                }
                if (weather == "rain") skyDrops.take(130).forEach { d ->
                    val xx = d.u * w; val yy = ((d.v + t * (.6f + d.a * .5f)) % 1) * height
                    p.color = 0xffb5cbda.toInt(); p.alpha = 80; p.strokeWidth = .8f; c.drawLine(xx, yy, xx - 4, yy + 9 + d.b * 8, p)
                }
                if (weather == "mist") { p.shader = LinearGradient(0f, horizon * .3f, 0f, height, intArrayOf(0x00e8eddf, 0x77e8eddf, 0x00e8eddf), null, Shader.TileMode.CLAMP); p.alpha = 255; c.drawRect(0f, 0f, w, height, p); p.shader = null }
                ripples.toList().forEach { ripple -> val age = (millis - ripple.at) / 1000f; if (age in 0f..2.5f) { p.style = Paint.Style.STROKE; p.strokeWidth = 1f; p.color = low; p.alpha = (100 * (1 - age / 2.5f)).toInt().coerceIn(0, 255); repeat(3) { r -> val radiusRipple = (age * 32 - r * 8).coerceAtLeast(0f); c.drawOval(RectF(ripple.x - radiusRipple, ripple.y - radiusRipple * .25f, ripple.x + radiusRipple, ripple.y + radiusRipple * .25f), p) }; p.style = Paint.Style.FILL } }
                skyDrops.forEach { d -> p.color = if (d.a > .5f) 0xfff9f0d8.toInt() else 0xff163943.toInt(); p.alpha = 7; c.drawCircle(d.u * w, d.v * height, .4f + d.c * .7f, p) }
                p.alpha = 255; val background = if (store.settings.theme == "dark" || (store.settings.theme == "time" && night > .6f)) 0xff0d151a.toInt() else 0xfff6f2e9.toInt()
                p.shader = LinearGradient(0f, height * .79f, 0f, height, intArrayOf(background and 0x00ffffff, background), null, Shader.TileMode.CLAMP); c.drawRect(0f, height * .79f, w, height, p)
            }
        }
        Column(Modifier.padding(start = 4.dp, top = 24.dp)) {
            val greeting = when { h < 5 || h >= 20 -> "শুভ রাত্রি"; h < 12 -> "শুভ সকাল"; h < 15.5 -> "শুভ দুপুর"; h < 18 -> "শুভ বিকেল"; else -> "শুভ সন্ধ্যা" }
            androidx.compose.material3.Text(tr(greeting), fontFamily = if (store.settings.lang == "en") EnglishDisplay else Hadi, fontSize = 35.sp, color = ink)
            HText(DateText.date(moment.toLocalDate().toString(), store.settings), Modifier.padding(top = 8.dp), 13, ink)
            HText(DateText.bangla(moment.toLocalDate().toString(), store.settings), size = 12, color = ink.copy(alpha = .8f))
        }
    }
}