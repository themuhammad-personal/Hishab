package app.hishab.nativeapp

import android.graphics.Paint
import android.graphics.Picture
import android.graphics.RectF
import android.provider.Settings as AndroidSettings
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import app.hishab.core.*
import com.caverock.androidsvg.SVG
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import java.time.LocalDateTime
import kotlin.math.*

val Teal = Color(0xFF0F5A6B)
val Gold = Color(0xFFBD7F16)
val Rose = Color(0xFFB53B2C)
val Leaf = Color(0xFF2C7548)
val Paper = Color(0xFFF6F2E9)
val Hind = FontFamily(Font(R.font.hind_regular), Font(R.font.hind_semibold, FontWeight.SemiBold))
val Figures = FontFamily(Font(R.font.noto_serif_bengali_17))
val Hadi = FontFamily(Font(R.font.hadi_rounded_27))
val EnglishDisplay = FontFamily(Font(R.font.cormorant_garamond_19))
val BrandFont = FontFamily(Font(R.font.fn_kothakoli_24))
val LocalStore = staticCompositionLocalOf<NativeStore> { error("NativeStore missing") }
val LocalWords = staticCompositionLocalOf<Map<String, String>> { emptyMap() }
fun hex(s: String): Color = runCatching { Color(android.graphics.Color.parseColor(s)) }.getOrDefault(Teal)

@Composable fun tr(text: String): String = if (LocalStore.current.settings.lang == "en") LocalWords.current[text] ?: text else text
@Composable fun HText(text: String, modifier: Modifier = Modifier, size: Int = 15, color: Color = LocalContentColor.current,
    weight: FontWeight = FontWeight.Normal, lines: Int = Int.MAX_VALUE, style: TextStyle = LocalTextStyle.current) {
    Text(tr(text), modifier, color, fontSize = size.sp, fontWeight = weight, fontFamily = Hind, maxLines = lines, overflow = TextOverflow.Ellipsis, style = style)
}
@Composable fun MoneyText(value: Long, size: Int = 24, color: Color = LocalContentColor.current, modifier: Modifier = Modifier) {
    Text(Money.format(value, LocalStore.current.settings.digits), modifier, color = color, fontSize = size.sp, fontWeight = FontWeight.SemiBold, fontFamily = Figures)
}
@Composable fun HButton(label: String, icon: String? = null, modifier: Modifier = Modifier, secondary: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) {
    val content: @Composable RowScope.() -> Unit = { if (icon != null) { HIcon(icon, 18); Spacer(Modifier.width(7.dp)) }; HText(label, size = 14, weight = FontWeight.SemiBold) }
    if (secondary) OutlinedButton(onClick, modifier.heightIn(min = 46.dp), enabled, shape = RoundedCornerShape(16.dp), content = content)
    else Button(onClick, modifier.heightIn(min = 46.dp), enabled, shape = RoundedCornerShape(16.dp), content = content)
}
@Composable fun IButton(name: String, label: String, color: Color = LocalContentColor.current, onClick: () -> Unit) {
    IconButton(onClick, Modifier.size(44.dp)) { HIcon(name, tint = color, label = tr(label)) }
}
@Composable fun HIcon(name: String, size: Int = 22, tint: Color = LocalContentColor.current, label: String? = null) {
    val context = LocalContext.current
    val paths = remember { ledgerJson.decodeFromString<Map<String, String>>(context.assets.open("art/icons.json").bufferedReader().use { it.readText() }) }
    val path = remember(name) { PathParser().parsePathString(paths[name] ?: paths["tag"] ?: "M5 12h14").toPath() }
    Canvas(Modifier.size(size.dp).then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier)) {
        val factor = this.size.width / 24f
        withTransform({ scale(factor, factor, Offset.Zero) }) { drawPath(path, tint, style = Stroke(1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
    }
}
@Composable fun Token(icon: String, color: Color, size: Int = 44) {
    Box(Modifier.size(size.dp).background(color.copy(alpha = 0.13f), CircleShape).border(1.dp, color.copy(alpha = 0.25f), CircleShape), contentAlignment = Alignment.Center) { HIcon(icon, (size * .47).toInt(), color) }
}
@Composable fun Coin(icon: String = "plus", size: Int = 46, label: String = if (icon == "plus") "নতুন হিসাব" else "মুনশি", onClick: () -> Unit) {
    val context = LocalContext.current; val reduce = LocalStore.current.settings.reduceMotion || AndroidSettings.Global.getFloat(context.contentResolver, AndroidSettings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    val angle = remember { Animatable(0f) }; val scope = rememberCoroutineScope()
    Box(Modifier.size(size.dp).semantics { contentDescription = label }.graphicsLayer { rotationY = if (reduce) 0f else angle.value; cameraDistance = 10 * density }
        .clip(CircleShape).background(Brush.radialGradient(listOf(Color(0xFFF7DE8D), Color(0xFFD8A93E), Color(0xFF8B5D10))))
        .border(2.dp, Color(0xFFBD8A28), CircleShape).clickable {
            if (!reduce) scope.launch { angle.snapTo(0f); angle.animateTo(360f, tween(420)) }
            onClick()
        }, contentAlignment = Alignment.Center) {
        Canvas(Modifier.matchParentSize()) { repeat(48) { i -> val a = i * 2 * PI / 48; val r = this.size.width / 2; drawLine(Color(0xFF845408).copy(alpha = .5f), Offset(r + cos(a).toFloat() * (r - 2), r + sin(a).toFloat() * (r - 2)), Offset(r + cos(a).toFloat() * (r - 5), r + sin(a).toFloat() * (r - 5)), 1f) }; drawCircle(Color(0xFF865D15), radius = this.size.width / 2 - 7, style = Stroke(1f)) }
        HIcon(icon, size / 2, Color(0xFF4A3104))
    }
}
@Composable fun Section(label: String, trailing: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().padding(top = 24.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        HText(label, Modifier.weight(1f), 18, weight = FontWeight.SemiBold)
        trailing?.invoke()
    }
}
@Composable fun SurfaceBlock(modifier: Modifier = Modifier, color: Color = MaterialTheme.colorScheme.surface, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(color).border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(20.dp)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
}
@Composable fun Segments(value: String, options: List<Pair<String, String>>, onChange: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceVariant).padding(4.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        options.forEach { (id, label) -> Box(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(if (id == value) MaterialTheme.colorScheme.surface else Color.Transparent).clickable { onChange(id) }.padding(vertical = 12.dp, horizontal = 3.dp), Alignment.Center) {
            HText(label, size = 13, color = if (id == value) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant, weight = if (id == value) FontWeight.SemiBold else FontWeight.Normal, lines = 1)
        } }
    }
}
@Composable fun Empty(title: String, body: String = "", art: String = "pouch") {
    Column(Modifier.fillMaxWidth().padding(vertical = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Token(if (art == "pouch") "wallet" else art, Gold, 64); Spacer(Modifier.height(14.dp)); HText(title, size = 20, weight = FontWeight.SemiBold)
        if (body.isNotBlank()) HText(body, Modifier.padding(top = 7.dp), size = 14, color = MaterialTheme.colorScheme.onSurfaceVariant, style = LocalTextStyle.current.copy(textAlign = androidx.compose.ui.text.style.TextAlign.Center))
    }
}
@Composable fun Progress(percent: Long, tint: Color = Teal) {
    val p by animateFloatAsState(percent.coerceIn(0, 100).toFloat() / 100f, tween(if (LocalStore.current.settings.reduceMotion) 0 else 600), label = "budget-progress")
    Canvas(Modifier.fillMaxWidth().height(8.dp)) { drawRoundRect(tint.copy(alpha = .12f), cornerRadius = CornerRadius(10f)); drawRoundRect(tint, size = Size(size.width * p, size.height), cornerRadius = CornerRadius(10f)) }
}

@Composable fun Artwork(name: String, modifier: Modifier = Modifier, dark: Boolean = false) {
    val context = LocalContext.current
    val manifest = remember { ledgerJson.parseToJsonElement(context.assets.open("art/layers.json").bufferedReader().use { it.readText() }).jsonObject }
    val layers = remember(name) {
        manifest[name]?.jsonArray?.mapNotNull { layer -> runCatching {
            val obj = layer.jsonObject
            Triple(obj["className"]!!.jsonPrimitive.content, obj["origin"]!!.jsonPrimitive.content,
                SVG.getFromAsset(context.assets, "art/" + obj["file"]!!.jsonPrimitive.content).renderToPicture(720, 400))
        }.getOrNull() } ?: emptyList()
    }
    val transition = rememberInfiniteTransition(label = "material-light")
    val phase by transition.animateFloat(0f, 1f, infiniteRepeatable(tween(6500, easing = LinearEasing), RepeatMode.Reverse), label = "lamplight")
    val reduce = LocalStore.current.settings.reduceMotion
    Canvas(modifier) {
        drawIntoCanvas { canvas ->
            val c = canvas.nativeCanvas
            layers.forEach { (kind, _, picture) ->
                val alpha = when { kind.contains("sc-lit") -> if (dark) .6f else 0f; kind.contains("sc-glow") -> if (dark) .75f + if (reduce) 0f else phase * .15f else .08f; kind.contains("sc-sun") || kind.contains("sc-rays") -> if (dark) 0f else .22f; kind.contains("sc-glint") -> if (reduce) .5f else .3f + phase * .7f; else -> 1f }
                c.saveLayerAlpha(0f, 0f, size.width, size.height, (alpha * 255).toInt())
                if (kind.contains("sc-sway") && !reduce) c.rotate((phase - .5f) * 2.4f, size.width * .828f, size.height * .3735f)
                if (kind.contains("sc-steam") && !reduce) c.translate(0f, -phase * 3)
                c.drawPicture(picture, RectF(0f, 0f, size.width, size.height)); c.restore()
            }
        }
    }
}
@Composable fun PageHeading(page: String, title: String, subtitle: String) {
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    Box(Modifier.fillMaxWidth().height(172.dp)) {
        Artwork(page, Modifier.fillMaxSize(), dark)
        Column(Modifier.align(Alignment.BottomStart).fillMaxWidth(.68f).padding(bottom = 17.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(tr(title), fontFamily = if (LocalStore.current.settings.lang == "en") EnglishDisplay else Hadi, fontSize = 34.sp, color = MaterialTheme.colorScheme.primary, lineHeight = 42.sp)
            HText(subtitle, size = 14)
        }
    }
}

@Composable fun LeatherBalance(value: Long, wallets: Boolean = true, onWallet: () -> Unit = {}) {
    val store = LocalStore.current; val d = store.derived
    Column(Modifier.fillMaxWidth().padding(top = 18.dp).clip(RoundedCornerShape(22.dp)).background(Brush.linearGradient(listOf(Color(0xFF236957), Color(0xFF14564A), Color(0xFF0B3D35)))).border(1.dp, Color(0xFFB9C4A5).copy(alpha = .5f), RoundedCornerShape(22.dp)).padding(19.dp)) {
        HText(if (wallets) "হাতে আছে" else "হাতে আছে · সব ওয়ালেট মিলিয়ে", size = 14, color = Color(0xFFF7EDD6), weight = FontWeight.SemiBold)
        MoneyText(value, 43, if (value < 0) Color(0xFFFFC2B5) else Color(0xFFF7EDD6))
        if (wallets) Row(Modifier.fillMaxWidth().padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            store.ledger.wallets.filterNot { it.archived }.take(3).forEach { w ->
                Column(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(Color.Black.copy(alpha = .18f)).clickable(onClick = onWallet).padding(9.dp)) {
                    HText(w.name, size = 11, color = Color(0xFFE0E4CC), lines = 1)
                    MoneyText(d.balances[w.id] ?: 0, 15, Color(0xFFF7EDD6))
                }
            }
        } else HText("শুধু প্রকৃত পরিশোধ ও স্থানান্তরে বদলায়, বাকি এতে ধরা হয় না।", Modifier.padding(top = 8.dp), 13, Color(0xFFDFE2CC))
    }
}

@Composable fun WeekChart(data: List<Pair<String, Long>>) {
    val max = maxOf(data.maxOfOrNull { it.second } ?: 0, 1L); val color = MaterialTheme.colorScheme.primary
    val anim by animateFloatAsState(1f, tween(if (LocalStore.current.settings.reduceMotion) 0 else 650), label = "bar-reveal")
    Column {
        Canvas(Modifier.fillMaxWidth().height(95.dp)) {
            val cell = size.width / 7
            data.forEachIndexed { i, day -> val h = maxOf(3f, size.height * (day.second.toDouble() / max).toFloat() * anim); drawRoundRect(if (i == 6) color else color.copy(alpha = .27f), Offset(i * cell + 4, size.height - h), Size(cell - 8, h), CornerRadius(5f)) }
        }
        Row(Modifier.fillMaxWidth()) { data.forEach { day -> HText(Money.localize(day.first.takeLast(2), LocalStore.current.settings.digits), Modifier.weight(1f).padding(top = 5.dp), 11, MaterialTheme.colorScheme.onSurfaceVariant, style = LocalTextStyle.current.copy(textAlign = androidx.compose.ui.text.style.TextAlign.Center)) } }
    }
}
@Composable fun DonutChart(rows: List<CategorySpend>) {
    val store = LocalStore.current; val total = exactSum(rows.map { it.amount })
    Box(Modifier.fillMaxWidth().height(190.dp), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(184.dp)) {
            var start = -90f
            rows.forEach { row -> val sweep = if (total > 0) (row.amount.toDouble() * 360 / total).toFloat() else 0f; drawArc(hex(store.ledger.categories.find { it.id == row.categoryId }?.color ?: "#145443"), start, (sweep - 1.6f).coerceAtLeast(0f), false, Offset(13f, 13f), Size(size.width - 26, size.height - 26), style = Stroke(31f)); start += sweep }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) { HText("মোট খরচ", size = 13, color = MaterialTheme.colorScheme.onSurfaceVariant); MoneyText(total, 24) }
    }
}