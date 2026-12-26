package app.hishab

import android.app.DatePickerDialog
import android.content.Context
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.hishab.core.*
import org.json.JSONObject

/* Pigments from the web's index.css */
data class Palette(
    val dark: Boolean, val paper: Color, val solid: Color, val surface2: Color, val ink: Color, val muted: Color, val line: Color,
    val primary: Color, val onPrimary: Color, val leaf: Color, val gold: Color, val goldSoft: Color, val goldInk: Color,
    val rose: Color, val roseSoft: Color, val blue: Color, val wash: List<Color>,
    val env: Environment.EnvPalette = defaultEnv,
)
private fun c(v: Long) = Color(0xFF000000 or v)
private val defaultEnv: Environment.EnvPalette =
    Environment.paletteFor(Environment.measure(Environment.at(2026, 6, 21, 12), "clear"), "light", false)

/** Builds the Compose palette from the live environment's CSS variables, so every screen
 *  follows the hour and the weather exactly as the web app does. */
fun paletteFrom(e: Environment.EnvPalette): Palette {
    fun v(k: String) = hex(e.vars[k] ?: "#000000")
    return Palette(e.dark, v("paper"), v("solid"), v("surface2"), v("ink"), v("muted"), v("line"),
        v("primary"), v("onprimary"), v("leaf"), v("gold"), v("goldsoft"), v("goldink"),
        v("rose"), v("rosesoft"), v("blue"),
        listOf(v("w1"), v("w2"), v("w3"), v("w4"), v("w5"), v("w6")), e)
}
val Light = Palette(false, c(0xf6f2e9), c(0xfffdf8), c(0xebe5d7), c(0x1b2a33), c(0x58666c), c(0xdcd4c2), c(0x0f5a6b), Color.White,
    c(0x2c7548), c(0xbd7f16), c(0xf5e5bd), c(0x6c4706), c(0xb53b2c), c(0xf7ddd3), c(0x2c5f94),
    listOf(c(0x1b7184), c(0xd19a2e), c(0xa65a33), c(0x5a8f4a), c(0x2e4a7d), c(0xc2452f)))
val Dark = Palette(true, c(0x0d151a), c(0x162128), c(0x20303a), c(0xebe6d9), c(0x9aa8ac), c(0x293a43), c(0x7cc5d2), c(0x06232a),
    c(0x8fcd9d), c(0xe0b45c), c(0x3a2f15), c(0xf0d792), c(0xf0917f), c(0x41231d), c(0x9cc0e6),
    listOf(c(0x3b93a5), c(0xd5a443), c(0xb06a44), c(0x6c9c5a), c(0x5373b3), c(0xcf5b45)))

val LocalPalette = staticCompositionLocalOf { Light }
val pal: Palette @Composable get() = LocalPalette.current

fun hex(s: String): Color = runCatching { Color(android.graphics.Color.parseColor(s)) }.getOrDefault(Color.Gray)

val Hind = FontFamily(Font(R.font.hind_regular, FontWeight.Normal), Font(R.font.hind_semibold, FontWeight.SemiBold))
val Figures = FontFamily(Font(R.font.figures_regular, FontWeight.Normal), Font(R.font.figures_semibold, FontWeight.SemiBold))
val Brush_ = FontFamily(Font(R.font.kothakoli))
val Cormorant = FontFamily(Font(R.font.cormorant_semibold, FontWeight.SemiBold))
val displayFont get() = if (I18n.isEn) Cormorant else Brush_

@Composable
fun T(text: String, size: TextUnit = 15.sp, color: Color = pal.ink, bold: Boolean = false, modifier: Modifier = Modifier,
      font: FontFamily = Hind, lines: Int = Int.MAX_VALUE) =
    Text(text, modifier, color = color, fontSize = size, fontFamily = font, fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal,
        lineHeight = size * 1.45f, maxLines = lines, overflow = TextOverflow.Ellipsis)

@Composable
fun Num(text: String, size: TextUnit = 15.sp, color: Color = pal.ink, modifier: Modifier = Modifier, bold: Boolean = true) =
    T(text, size, color, bold, modifier, Figures, 1)

/* ---------------- icons: the web's own 24px stroke paths ---------------- */

object IconPaths {
    private var map: Map<String, String> = emptyMap()
    private val cache = HashMap<String, Path>()
    fun load(context: Context) {
        if (map.isNotEmpty()) return
        val j = JSONObject(context.assets.open("icons.json").bufferedReader().readText())
        map = j.keys().asSequence().associateWith { j.getString(it) }
    }
    val names get() = map.keys
    fun path(name: String): Path = cache.getOrPut(name) {
        androidx.core.graphics.PathParser.createPathFromPathData(map[name] ?: map["tag"]!!).asComposePath()
    }
}

@Composable
fun Icon(name: String, size: Dp = 22.dp, color: Color = pal.ink, stroke: Float = 1.9f) {
    Canvas(Modifier.size(size)) {
        val s = this.size.width / 24f
        drawContext.transform.scale(s, s, androidx.compose.ui.geometry.Offset.Zero)
        drawPath(IconPaths.path(name), color, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawContext.transform.scale(1 / s, 1 / s, androidx.compose.ui.geometry.Offset.Zero)
    }
}

/** A dab of paint behind an icon. */
@Composable
fun Dab(icon: String, color: Color, size: Dp = 44.dp) {
    val shape = RoundedCornerShape(47, 53, 50, 50)
    Box(Modifier.size(size).clip(shape).background(lerp(pal.solid, color, 0.18f)).border(1.5.dp, color.copy(alpha = 0.42f), shape), Alignment.Center) {
        Icon(icon, size * 0.48f, lerp(color, if (pal.dark) Color.White else pal.ink, if (pal.dark) 0.45f else 0.22f), 2.1f)
    }
}

/* ---------------- surfaces and controls ---------------- */

@Composable
fun Card(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, color: Color = pal.solid, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(22.dp)
    Column(modifier.fillMaxWidth().clip(shape).background(color).paperTooth().border(1.dp, pal.line, shape)
        .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(16.dp), content = content)
}

@Composable
fun SectionTitle(text: String, icon: String? = null, action: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) { Icon(icon, 19.dp, pal.gold); Spacer(Modifier.width(8.dp)) }
        T(text, 18.sp, bold = true, modifier = Modifier.weight(1f))
        action?.invoke()
    }
}

@Composable
fun Btn(label: String, modifier: Modifier = Modifier, icon: String? = null, style: String = "primary", onClick: () -> Unit) {
    val description = if (label.isEmpty()) Modifier.semantics { contentDescription = icon ?: "" } else Modifier
    val (bg, fg, border) = when (style) {
        "soft" -> Triple(pal.primary.copy(alpha = 0.14f), pal.primary, Color.Transparent)
        "outline" -> Triple(Color.Transparent, pal.ink, pal.line)
        "danger" -> Triple(pal.rose, Color.White, Color.Transparent)
        else -> Triple(pal.primary, pal.onPrimary, Color.Transparent)
    }
    val shape = RoundedCornerShape(16.dp)
    Row(modifier.then(description).heightIn(min = 48.dp).clip(shape).background(bg).border(1.dp, border, shape).clickable(onClick = onClick).padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) Icon(icon, 18.dp, fg, 2.1f)
        if (icon != null && label.isNotEmpty()) Spacer(Modifier.width(8.dp))
        if (label.isNotEmpty()) T(label, 15.sp, fg, true)
    }
}

@Composable
fun IconBtn(icon: String, label: String, color: Color = pal.ink, onClick: () -> Unit) =
    Box(Modifier.size(48.dp).clip(RoundedCornerShape(16.dp)).clickable(onClickLabel = label, onClick = onClick).semantics { contentDescription = label }, Alignment.Center) {
        Icon(icon, 21.dp, color)
    }

@Composable
fun Segmented(options: List<Pair<String, String>>, value: String, onChange: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(pal.surface2).padding(4.dp)) {
        options.forEach { (v, label) ->
            Box(Modifier.weight(1f).heightIn(min = 40.dp).clip(RoundedCornerShape(14.dp)).background(if (v == value) pal.solid else Color.Transparent)
                .clickable { onChange(v) }, Alignment.Center) { T(label, 14.sp, if (v == value) pal.ink else pal.muted, true) }
        }
    }
}

@Composable
fun Chip(label: String, selected: Boolean, color: Color = pal.primary, icon: String? = null, onClick: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Row(Modifier.heightIn(min = 40.dp).clip(shape).background(if (selected) color.copy(alpha = 0.18f) else pal.solid)
        .border(if (selected) 1.5.dp else 1.dp, if (selected) color else pal.line, shape).clickable(onClick = onClick).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) { Icon(icon, 16.dp, color); Spacer(Modifier.width(6.dp)) }
        T(label, 14.sp, bold = selected)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Flow(content: @Composable () -> Unit) =
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { content() }

@Composable
fun Field(label: String, value: String, onChange: (String) -> Unit, placeholder: String = "", number: Boolean = false, big: Boolean = false, error: String? = null) {
    Column(Modifier.fillMaxWidth()) {
        if (label.isNotEmpty()) T(label, 13.sp, pal.muted, true, Modifier.padding(bottom = 4.dp))
        val shape = RoundedCornerShape(if (big) 22.dp else 16.dp)
        BasicTextField(value, onChange, Modifier.fillMaxWidth().semantics { contentDescription = label.ifEmpty { placeholder } },
            textStyle = TextStyle(color = pal.ink, fontSize = if (big) 34.sp else 16.sp, fontFamily = if (number) Figures else Hind),
            cursorBrush = SolidColor(pal.primary),
            keyboardOptions = KeyboardOptions(keyboardType = if (number) KeyboardType.Decimal else KeyboardType.Text),
            decorationBox = { inner ->
                Box(Modifier.fillMaxWidth().clip(shape).background(if (big) pal.primary.copy(alpha = 0.07f) else pal.solid)
                    .border(1.dp, if (error != null) pal.rose else pal.line, shape).padding(horizontal = 14.dp, vertical = 12.dp)) {
                    if (value.isEmpty()) T(placeholder, if (big) 34.sp else 16.sp, pal.muted.copy(alpha = 0.6f), lines = 1)
                    inner()
                }
            })
        if (error != null) T(error, 13.sp, pal.rose)
    }
}

/** Android's own date picker; the value stays strict ISO. */
@Composable
fun DateField(label: String, value: String, onChange: (String) -> Unit) {
    val context = LocalContext.current
    Column(Modifier.fillMaxWidth()) {
        T(label, 13.sp, pal.muted, true, Modifier.padding(bottom = 4.dp))
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(16.dp)).background(pal.solid).border(1.dp, pal.line, RoundedCornerShape(16.dp))
            .clickable {
                val d = Dates.parse(value) ?: java.time.LocalDate.now()
                DatePickerDialog(context, { _, y, m, day -> onChange(java.time.LocalDate.of(y, m + 1, day).toString()) }, d.year, d.monthValue - 1, d.dayOfMonth).show()
            }.padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon("calendar", 18.dp, pal.muted); Spacer(Modifier.width(10.dp))
            T(if (value.isEmpty()) "—" else Dates.format(value, true), 15.sp)
        }
    }
}

@Composable
fun Bar(percent: Long, color: Color = pal.primary, height: Dp = 8.dp) {
    Box(Modifier.fillMaxWidth().height(height).clip(RoundedCornerShape(50)).background(pal.surface2)) {
        Box(Modifier.fillMaxWidth(percent.coerceIn(0, 100) / 100f).fillMaxHeight().background(color))
    }
}

@Composable
fun Ring(percent: Long, color: Color, size: Dp) {
    val track = pal.surface2
    Box(Modifier.size(size), Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val w = this.size.width * 0.11f
            val inset = androidx.compose.ui.geometry.Offset(w / 2, w / 2)
            val arc = androidx.compose.ui.geometry.Size(this.size.width - w, this.size.height - w)
            drawArc(track, 0f, 360f, false, inset, arc, style = Stroke(w))
            drawArc(color, -90f, 360f * percent.coerceIn(0, 100) / 100f, false, inset, arc, style = Stroke(w, cap = StrokeCap.Round))
        }
        Num(Money.formatNumber(percent) + "%", (size.value / 5).sp)
    }
}

@Composable
fun Empty(icon: String, title: String, body: String? = null) {
    Column(Modifier.fillMaxWidth().padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Dab(icon, pal.primary, 64.dp)
        T(title, 17.sp, bold = true)
        if (body != null) T(body, 14.sp, pal.muted)
    }
}

/* ---------------- drawings captured from the web app (android/tools/art.mjs) ---------------- */

@Composable
fun Art(name: String, modifier: Modifier = Modifier, scale: androidx.compose.ui.layout.ContentScale = androidx.compose.ui.layout.ContentScale.Fit) {
    val context = LocalContext.current
    val image = remember(name) { context.assets.open("art/$name.png").use { android.graphics.BitmapFactory.decodeStream(it) }.asImageBitmap() }
    Image(image, null, modifier, contentScale = scale)
}
