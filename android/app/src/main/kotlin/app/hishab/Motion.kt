package app.hishab

import androidx.compose.animation.core.*
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import app.hishab.core.I18n
import app.hishab.core.tb

import kotlinx.coroutines.delay

/** the web's --ease */
val Ease = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

/** false when the user turned animations off (the web's prefers-reduced-motion) */
@Composable
fun motionAllowed(): Boolean {
    val context = LocalContext.current
    return remember { android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f }
}

/** CSS entry keyframes: from an offset (and optionally transparent) to rest, once per [key]. */
@Composable
fun Modifier.enter(key: Any?, x: Dp = 0.dp, y: Dp = 0.dp, millis: Int = 340, delayMillis: Int = 0, fade: Boolean = true): Modifier {
    val p = remember(key) { Animatable(0f) }
    LaunchedEffect(key) { p.animateTo(1f, tween(millis, delayMillis, Ease)) }
    return graphicsLayer {
        translationX = x.toPx() * (1 - p.value)
        translationY = y.toPx() * (1 - p.value)
        if (fade) alpha = p.value
    }
}

private val MARKS_BN = listOf("হি" to "coins", "সা" to "wallet", "ব" to "basket")
private val MARKS_EN = listOf("H" to "coins", "i" to "banknote", "s" to "scale", "h" to "wallet", "a" to "piggy", "b" to "basket")

private fun lerpKeys(p: Float, vararg keys: Pair<Float, Float>): Float {
    val i = keys.indexOfFirst { it.first >= p }
    if (i <= 0) return keys.first().second
    val (a, va) = keys[i - 1]
    val (b, vb) = keys[i]
    return va + (vb - va) * CubicBezierEasing(0.4f, 0f, 0.24f, 1f).transform(((p - a) / (b - a)).coerceIn(0f, 1f))
}

/** The animated wordmark: each letter in turn gives way to a small drawing and settles back. */
@Composable
fun Wordmark(size: TextUnit) {
    val marks = if (I18n.isEn) MARKS_EN else MARKS_BN
    val name = tb("হিসাব", "Hishab")
    val stagger = if (I18n.isEn) 300 else 440
    val motion = motionAllowed()
    var time by remember { mutableLongStateOf(0L) }
    if (motion) LaunchedEffect(Unit) {
        var start = 0L
        while (true) withInfiniteAnimationFrameMillis { if (start == 0L) start = it; time = it - start }
    }
    Row(Modifier.clearAndSetSemantics { contentDescription = name }, verticalAlignment = Alignment.CenterVertically) {
        marks.forEachIndexed { i, (glyph, icon) ->
            fun phase(): Float {
                val since = time - 1100 - i * stagger
                return if (since < 0) 0f else (since % 6200) / 6200f
            }
            Box(contentAlignment = Alignment.Center) {
                Box(Modifier.graphicsLayer {
                    val p = phase()
                    alpha = lerpKeys(p, 0f to 1f, 0.035f to 0f, 0.21f to 0f, 0.255f to 1f, 1f to 1f)
                    translationY = lerpKeys(p, 0f to 0f, 0.035f to -0.32f, 0.21f to -0.32f, 0.255f to 0.015f, 0.28f to 0f, 1f to 0f) * size.toPx()
                    rotationX = lerpKeys(p, 0f to 0f, 0.035f to 68f, 0.21f to 68f, 0.255f to 0f, 1f to 0f)
                    val s = lerpKeys(p, 0f to 1f, 0.035f to 0.72f, 0.21f to 0.72f, 0.255f to 1.025f, 0.28f to 1f, 1f to 1f)
                    scaleX = s
                    scaleY = s
                }) { T(glyph, size, pal.primary, font = wordmarkFont, lines = 1) }
                Box(Modifier.graphicsLayer {
                    val p = phase()
                    alpha = lerpKeys(p, 0f to 0f, 0.007f to 0f, 0.052f to 1f, 0.205f to 1f, 0.25f to 0f, 1f to 0f)
                    translationY = lerpKeys(p, 0f to 0.32f, 0.007f to 0.32f, 0.052f to -0.015f, 0.08f to 0f, 0.205f to 0f, 0.25f to 0.32f, 1f to 0.32f) * size.toPx()
                    rotationX = lerpKeys(p, 0f to -68f, 0.007f to -68f, 0.052f to 0f, 0.205f to 0f, 0.25f to -68f, 1f to -68f)
                }) { Icon(icon, with(androidx.compose.ui.platform.LocalDensity.current) { size.toDp() } * (if (I18n.isEn) 0.56f else 0.72f), pal.primary, 2.1f) }
            }
        }
    }
}
