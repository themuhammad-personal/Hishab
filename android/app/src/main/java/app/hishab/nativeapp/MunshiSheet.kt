package app.hishab.nativeapp

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.hishab.core.*
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import java.time.LocalDate

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun MunshiSheet(page: String, month: String, close: () -> Unit, execute: (Voucher) -> Boolean) {
    val store = LocalStore.current; val context = LocalContext.current
    val models = remember { NativeModels(context.applicationContext) }; val scope = rememberCoroutineScope()
    val messages = remember { mutableStateListOf<ChatMessage>().apply { addAll(store.chat()) } }
    var dialogue by remember { mutableStateOf(runCatching { ledgerJson.decodeFromString<DialogueState>(store.drafts["munshi:dialogue"] ?: "{}") }.getOrDefault(DialogueState())) }
    var thinking by remember { mutableStateOf(false) }; val input = store.drafts["munshi:input"] ?: ""
    val scroll = rememberScrollState(); val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    fun persist() { store.saveChat(messages.toList()); store.draft("munshi:dialogue", ledgerJson.encodeToString(dialogue)) }
    fun settle(msg: ChatMessage, state: String) {
        val index = messages.indexOfFirst { it.id == msg.id }
        if (index >= 0) messages[index] = msg.copy(state = state)
        if (state == "done" && msg.draft?.type == "add") dialogue = dialogue.copy(lastEntry = msg.source, lastTxId = msg.draft.id)
        persist()
    }
    fun confirm(msg: ChatMessage): Boolean {
        val voucher = msg.draft ?: return false
        val ok = execute(voucher)
        if (ok) settle(msg, "done")
        return ok
    }
    fun send() {
        val text = input.trim(); if (text.isEmpty() || thinking) return
        val waiting = messages.lastOrNull { it.draft != null && it.state == "open" }
        if (waiting != null && Munshi.yesNo(text) != null) {
            if (Munshi.yesNo(text) == "no") { settle(waiting, "cancelled"); store.draft("munshi:input", "") }
            else if (confirm(waiting)) store.draft("munshi:input", "")
            return
        }
        val user = ChatMessage(user = true, text = text)
        if (!store.saveChat(messages + user)) return
        messages += user; store.draft("munshi:input", ""); thinking = true
        scope.launch {
            try {
                val revised = if (waiting?.source != null) Munshi.reviseWaitingDraft(text, waiting.source, store.ledger) else null
                val turn = models.converse(revised ?: text, store.ledger, dialogue, LocalDate.now().toString())
                dialogue = turn.state
                if (revised != null && waiting != null && turn.reply.draft != null) {
                    val index = messages.indexOfFirst { it.id == waiting.id }
                    if (index >= 0) messages[index] = waiting.copy(text = turn.reply.text, draft = turn.reply.draft, source = revised)
                } else {
                    val v = turn.reply.draft
                    if (v?.action == "clear-chat") {
                        if (store.saveChat(emptyList())) { messages.clear(); dialogue = DialogueState() }
                    } else {
                        val msg = ChatMessage(user = false, text = turn.reply.text, draft = v, source = turn.said)
                        messages += msg
                        if (v?.auto == true) confirm(msg)
                    }
                }
                persist()
            } catch (error: Exception) {
                messages += ChatMessage(user = false, text = "কথাটি প্রক্রিয়া করা যায়নি। আপনার লেখা অক্ষত আছে। আবার চেষ্টা করুন।")
                store.draft("munshi:input", text); store.error = error.message
            } finally { thinking = false }
        }
    }
    LaunchedEffect(messages.size, thinking) { scroll.animateScrollTo(scroll.maxValue) }
    DisposableEffect(Unit) { onDispose { models.close() } }
    ModalBottomSheet(onDismissRequest = close, sheetState = sheet, containerColor = MaterialTheme.colorScheme.background, dragHandle = { BottomSheetDefaults.DragHandle() }) {
        Column(Modifier.fillMaxWidth().fillMaxHeight(.96f).imePadding().padding(horizontal = 18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) { Token("pen", Gold, 42); Column(Modifier.weight(1f).padding(start = 10.dp)) { HText("মুনশি", size = 25, color = MaterialTheme.colorScheme.primary, weight = FontWeight.SemiBold); HText("খাতার লেখক · সম্পূর্ণ অফলাইন", size = 12, color = MaterialTheme.colorScheme.onSurfaceVariant) }; IButton("close", "বন্ধ", onClick = close) }
            HorizontalDivider(Modifier.padding(top = 13.dp))
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(scroll).padding(vertical = 15.dp), verticalArrangement = Arrangement.spacedBy(15.dp)) {
                if (messages.isEmpty()) {
                    Artwork("munshi", Modifier.fillMaxWidth().height(185.dp), MaterialTheme.colorScheme.background.luminanceCompat() < .3f)
                    HText("আমি মুনশি, খাতার লেখক। কী হিসাব লিখবেন?", size = 20, weight = FontWeight.SemiBold)
                    HText("খাতা বদলায় এমন প্রতিটি কাজ আগে খসড়া দেখাই। আপনি নিশ্চিত না করলে কিছুই ওঠে না।", size = 14, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    val suggestions = when (page) { "wallets" -> listOf("বিকাশে কত টাকা আছে", "ব্যাংক থেকে বিকাশে ৫০০০ টাকা পাঠাও", "নগদের ব্যালান্স ৩২০০ টাকা ঠিক করো"); "dues" -> listOf("কার কাছে কত বাকি আছে", "রহিমকে ৫০০ টাকা ধার দিলাম", "কোন বাকির তারিখ পেরিয়ে গেছে"); else -> listOf("আজ বাজারে ৫০০ টাকা খরচ", "বেতন পেলাম ৩৫০০০ টাকা", "এই মাসে কত খরচ হলো", "১০০০ টাকার বাজার, ৬০০ দিলাম") }
                    suggestions.forEach { text -> OutlinedButton({ store.draft("munshi:input", text) }, Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) { HText(text, size = 14) } }
                }
                messages.forEach { msg ->
                    Column(Modifier.fillMaxWidth().padding(start = if (msg.user) 24.dp else 0.dp, end = if (msg.user) 0.dp else 5.dp).clip(RoundedCornerShape(16.dp)).background(if (msg.user) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface).padding(14.dp)) {
                        HText(if (msg.user) "আপনি" else "মুনশি", size = 11, color = MaterialTheme.colorScheme.primary, weight = FontWeight.SemiBold)
                        HText(msg.text, Modifier.padding(top = 5.dp), 15)
                        msg.draft?.let { v ->
                            HorizontalDivider(Modifier.padding(vertical = 12.dp)); HText(v.summary, size = 19, weight = FontWeight.SemiBold)
                            if (v.lines.isNotEmpty()) v.lines.forEach { (key, value) -> Row(Modifier.fillMaxWidth().padding(top = 5.dp), horizontalArrangement = Arrangement.SpaceBetween) { HText(key, Modifier.weight(1f), 12, MaterialTheme.colorScheme.onSurfaceVariant); HText(value, Modifier.weight(1.5f), 14, weight = FontWeight.SemiBold) } }
                            else {
                                if (v.title.isNotBlank()) HText(v.title, size = 16)
                                v.amount?.let { MoneyText(it, 26) }
                                v.wallet?.let { HText("${it.name} · ${Money.format(it.openingPoisha, store.settings.digits)}", size = 14) }
                                v.category?.let { HText(it.name, size = 16) }
                                v.patch.forEach { (key, value) -> HText("$key: $value", size = 13) }
                            }
                            if (msg.state == "open") {
                                store.error?.let { HText(it, Modifier.padding(top = 8.dp), 13, Rose) }
                                Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) { HButton("থাক", secondary = true) { settle(msg, "cancelled") }; HButton(if (v.type in listOf("add", "pay", "transfer")) "খাতায় তুলুন" else "নিশ্চিত করুন", "check", Modifier.weight(1f)) { confirm(msg) } }
                            } else HText(if (msg.state == "done") "খাতায় তোলা হয়েছে" else "বাতিল করা হয়েছে", Modifier.padding(top = 11.dp), 13, if (msg.state == "done") Leaf else MaterialTheme.colorScheme.onSurfaceVariant, FontWeight.SemiBold)
                        }
                    }
                }
                if (thinking) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) { CircularProgressIndicator(Modifier.size(17.dp), strokeWidth = 2.dp); HText("মুনশি ভাবছে...", size = 13) }
            }
            Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(input, { store.draft("munshi:input", it.take(1000)) }, Modifier.weight(1f), placeholder = { HText("কী হিসাব লিখবেন?", size = 14) }, maxLines = 4, shape = RoundedCornerShape(17.dp))
                IconButton({ send() }, Modifier.size(52.dp), enabled = !thinking && input.isNotBlank()) { HIcon("send", 25, MaterialTheme.colorScheme.primary) }
            }
        }
    }
}
private fun androidx.compose.ui.graphics.Color.luminanceCompat(): Float = .2126f * red + .7152f * green + .0722f * blue