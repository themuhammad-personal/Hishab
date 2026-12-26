package app.hishab

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.runtime.Composable
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** The web's materials (components/material): dyed leather, notes and the three kinds of wallet. */

private fun DrawScope.stitches(inset: Float, radius: Float, color: Color) = drawRoundRect(
    color, Offset(inset, inset), Size(size.width - inset * 2, size.height - inset * 2), CornerRadius(radius),
    style = Stroke(1.5.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx()))),
)

@Composable
private fun NoteMouth() {
    Canvas(Modifier.fillMaxWidth().padding(horizontal = 18.dp).height(34.dp)) {
        // three notes peeking from the mouth, each a little askew
        listOf(Triple(0xFFB9744A, -2.2f, 2f), Triple(0xFF3F7FA3, 1.6f, 5f), Triple(0xFF3F8A5C, 0f, 9f)).forEach { (argb, angle, drop) ->
            val c = Color(argb)
            val dy = drop.dp.toPx()
            rotate(angle, Offset(size.width / 2, size.height)) {
                drawRoundRect(Brush.verticalGradient(listOf(lerp(Color(0xFFF8F1DC), c, 0.42f), lerp(Color(0xFFD9CBA4), c, 0.7f)), dy, size.height + dy), Offset(0f, dy), size, CornerRadius(6.dp.toPx()))
                drawRoundRect(c.copy(alpha = 0.35f), Offset(2.dp.toPx(), dy + 2.dp.toPx()), Size(size.width - 4.dp.toPx(), size.height - 4.dp.toPx()), CornerRadius(5.dp.toPx()), style = Stroke(2.dp.toPx()))
                // the lathe-work band along the top edge
                val step = 12.dp.toPx()
                var x = 0f
                while (x < size.width) {
                    drawOval(Color.White.copy(alpha = 0.35f), Offset(x, dy + 3.dp.toPx()), Size(step * 1.5f, 8.dp.toPx()), style = Stroke(0.8.dp.toPx()))
                    x += step
                }
            }
        }
    }
}

/** Dyed leather with a flap, saddle stitching and a brass snap; notes show at its mouth. */
@Composable
fun LeatherPurse(modifier: Modifier = Modifier, color: Color = Color(0xFF14564A), content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(20.dp, 20.dp, 26.dp, 26.dp)
    val moment = LocalMoment.current
    val lightX = ((if (moment.light.altitude < 0) maxOf(moment.light.moon, 0.0) else moment.light.sun) * 2 - 1).toFloat()
    Box(modifier.fillMaxWidth()) {
        NoteMouth()
        Column(Modifier.fillMaxWidth().padding(top = 18.dp).shadow(14.dp, shape).clip(shape).drawBehind {
            drawRect(Brush.linearGradient(listOf(lerp(color, Color.White, 0.14f), color, lerp(color, Color.Black, 0.28f)), Offset.Zero, Offset(size.width * 0.35f, size.height)))
            // the light of the hour falls on the hide
            drawRect(Brush.radialGradient(listOf(Color(0x26FFF1C8), Color.Transparent), Offset(size.width * (0.5f + lightX * 0.36f), 0f), size.width * 0.7f))
            drawRect(Brush.verticalGradient(listOf(Color.Transparent, Color(0x42000000)), size.height - 40.dp.toPx(), size.height))
            drawRoundRect(Color(0x1AFFFFFF), Offset.Zero, Size(size.width, 30.dp.toPx()), CornerRadius(20.dp.toPx()))
            stitches(7.dp.toPx(), 16.dp.toPx(), Color(0x8CF7E2AA))
            val snap = Offset(size.width - 8.dp.toPx(), 45.dp.toPx())
            drawCircle(Color(0x66281802), 11.dp.toPx(), snap + Offset(1.dp.toPx(), 3.dp.toPx()))
            drawCircle(Brush.radialGradient(listOf(Color(0xFFFFF0BD), Color(0xFFE0B24A), Color(0xFFA27114)), snap - Offset(0f, 5.dp.toPx()), 16.dp.toPx()), 11.dp.toPx(), snap)
            drawCircle(Color(0x667E5408), 7.5.dp.toPx(), snap, style = Stroke(2.dp.toPx()))
        }.padding(horizontal = 20.dp, vertical = 18.dp), content = content)
    }
}

/** Cash lives in leather, mobile money on a plain phone, bank money in a passbook. */
@Composable
fun WalletThumb(type: String, color: Color, width: Dp = 40.dp) {
    val kind = when (type) { "bank" -> "bank"; "bkash", "nagad", "rocket" -> "mobile"; else -> "cash" }
    Box(Modifier.size(width, width * 0.76f), Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val r = CornerRadius((if (kind == "bank") 6 else 8).dp.toPx())
            drawRoundRect(Brush.verticalGradient(listOf(lerp(color, Color.Black, 0.12f), lerp(color, Color.Black, 0.45f))), cornerRadius = r)
            drawRoundRect(Color(0x38FFFFFF), size = Size(size.width, size.height * 0.45f), cornerRadius = r)
            when (kind) {
                "cash" -> {
                    stitches(2.5.dp.toPx(), 6.dp.toPx(), Color(0x99F7E2AA))
                    drawCircle(Color(0xFFD2A23C), 3.5.dp.toPx(), Offset(size.width - 7.dp.toPx(), size.height / 2))
                }
                "mobile" -> {
                    drawRoundRect(Color(0xFF1B232C), cornerRadius = r, style = Stroke(3.dp.toPx()))
                    drawRoundRect(Color(0x6B000000), Offset(size.width / 2 - 6.dp.toPx(), 3.dp.toPx()), Size(12.dp.toPx(), 2.dp.toPx()), CornerRadius(1.dp.toPx()))
                }
                else -> {
                    drawRect(Color(0x52000000), size = Size(4.dp.toPx(), size.height))
                    drawRoundRect(Color(0xBFF1CF74), Offset(6.dp.toPx(), 3.dp.toPx()), Size(size.width - 9.dp.toPx(), size.height - 6.dp.toPx()), CornerRadius(3.dp.toPx()), style = Stroke(1.dp.toPx()))
                }
            }
        }
        Icon(when (kind) { "bank" -> "bank"; "mobile" -> "smartphone"; else -> "banknote" }, width * 0.4f, Color(0xFFFFFAF0))
    }
}
