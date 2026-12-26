package app.hishab

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.caverock.androidsvg.SVG

private fun css(c: Color) = "#%06X".format(c.toArgb() and 0xFFFFFF)

/** The painted scene at the foot of each page: the web's own SVG, rendered from components/Backdrop.tsx. */
@Composable
fun Backdrop(route: String, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val p = pal
    val svg = remember(route, p.dark) {
        val wet = listOf("t", "o", "s", "g", "i", "r").mapIndexed { i, k -> ".$k{fill:${css(p.wash[i])};fill-opacity:0.74;stroke:none}" }.joinToString("")
        val paper = if (p.dark) "#D9CFB4" else "#FFF6DE"
        val line = if (p.dark) "#D8CDB6" else "#3A2C22"
        val rules = "$wet.p{fill:$paper;fill-opacity:0.74;stroke:none}.k{fill:none;stroke:$line;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;stroke-opacity:0.62}"
        runCatching { SVG.getFromString(context.assets.open("backdrop/$route.svg").bufferedReader().readText().replace("/*PIGMENTS*/", rules)) }.getOrNull()
    } ?: return
    val opacity = if (p.dark) 0.42f else 0.4f
    Canvas(modifier.fillMaxWidth().height(260.dp)) {
        // .backdrop: opacity var(--backdrop) and a mask fading in from the top
        drawIntoCanvas { canvas ->
            val native = canvas.nativeCanvas
            val layer = native.saveLayerAlpha(0f, 0f, size.width, size.height, (opacity * 255).toInt())
            svg.renderToCanvas(native, android.graphics.RectF(0f, 0f, size.width, size.height))
            drawRect(Brush.verticalGradient(0.08f to Color.Transparent, 0.40f to Color.Black.copy(alpha = 0.45f), 0.72f to Color.Black), blendMode = BlendMode.DstIn)
            native.restoreToCount(layer)
        }
    }
}
