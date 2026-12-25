package app.hishab.nativeapp

import android.content.Context
import android.util.AtomicFile
import androidx.compose.runtime.*
import app.hishab.core.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
import java.io.File
import java.io.FileOutputStream
import java.time.LocalDate

data class RecoveryCopy(val file: File, val date: String, val reason: String)

class NativeStore(val context: Context) {
    private val dir = File(context.filesDir, "ledger").apply { mkdirs() }
    private val file = AtomicFile(File(dir, "ledger.json"))
    private val mirror = AtomicFile(File(dir, "mirror.json"))
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    var bootIssue by mutableStateOf<String?>(null); private set
    private fun read(atomic: AtomicFile): Ledger? = runCatching { Backups.parseRaw(atomic.openRead().bufferedReader().use { it.readText() }).ledger }.getOrNull()
    private val initial: Ledger = read(file) ?: read(mirror)?.also { bootIssue = "নিরাপত্তা কপি থেকে খাতা ফেরানো হয়েছে। একটি ব্যাকআপ নিন।" }
        ?: Defaults.emptyLedger().also { if (File(dir, "ledger.json").exists() || File(dir, "mirror.json").exists()) bootIssue = "খাতা পড়া যায়নি। মূল ফাইল অক্ষত আছে; ফাইল থেকে ব্যাকআপ ফিরিয়ে আনুন।" }
    private var locked = bootIssue?.startsWith("খাতা পড়া যায়নি") == true
    private val session = LedgerSession(initial) { next ->
        check(!locked) { "আগে ব্যাকআপ ফিরিয়ে আনুন; পুরোনো ফাইলের ওপর লেখা বন্ধ আছে" }
        write(file, ledgerJson.encodeToString(next))
        runCatching { write(mirror, ledgerJson.encodeToString(next)); daily(next) }
    }
    var ledger by mutableStateOf(initial); private set
    var settings by mutableStateOf(runCatching { ledgerJson.decodeFromString<Settings>(prefs.getString("settings", null) ?: "{}") }.getOrDefault(Settings())); private set
    var lastBackupAt by mutableLongStateOf(prefs.getLong("last-backup", 0)); private set
    var error by mutableStateOf<String?>(null)
    var message by mutableStateOf<String?>(null)
    var saveCount by mutableIntStateOf(0); private set
    val drafts = mutableStateMapOf<String, String>()
    init {
        runCatching { ledgerJson.decodeFromString<Map<String, String>>(prefs.getString("drafts", null) ?: "{}") }.getOrNull()?.let { drafts.putAll(it) }
    }
    val derived: Derived get() = derive(ledger)
    private fun write(atomic: AtomicFile, text: String) {
        var stream: FileOutputStream? = null
        try { stream = atomic.startWrite(); stream.write(text.toByteArray(Charsets.UTF_8)); atomic.finishWrite(stream) }
        catch (e: Exception) { atomic.failWrite(stream); throw e }
    }
    private fun daily(l: Ledger) {
        val copies = File(dir, "daily").apply { mkdirs() }
        write(AtomicFile(File(copies, "${LocalDate.now()}.json")), makeBackup(l))
        copies.listFiles()?.filter { it.extension == "json" }?.sortedByDescending { it.name }?.drop(7)?.forEach { it.delete() }
    }
    fun save(transform: (Ledger) -> Ledger): Boolean {
        val result = session.commit(transform)
        return result.fold(onSuccess = { ledger = it; error = null; message = "সংরক্ষিত হয়েছে"; saveCount++; true }, onFailure = { error = it.message ?: "সংরক্ষণ হয়নি। আপনার লেখা অক্ষত আছে।"; false })
    }
    fun updateSettings(next: Settings): Boolean {
        if (!prefs.edit().putString("settings", ledgerJson.encodeToString(next)).commit()) { error = "সেটিংস সংরক্ষণ হয়নি"; return false }
        settings = next; return true
    }
    fun draft(key: String, value: String) {
        drafts[key] = value
        if (!prefs.edit().putString("drafts", ledgerJson.encodeToString(drafts.toMap())).commit()) error = "খসড়া ডিস্কে রাখা যায়নি। অ্যাপ বন্ধ করবেন না; লেখা পর্দায় আছে।"
    }
    fun clearDraft(prefix: String) {
        drafts.keys.filter { it.startsWith(prefix) }.toList().forEach { drafts.remove(it) }
        prefs.edit().putString("drafts", ledgerJson.encodeToString(drafts.toMap())).commit()
    }
    fun exportedSuccessfully() { lastBackupAt = now(); prefs.edit().putLong("last-backup", lastBackupAt).commit() }
    fun safety(reason: String): Boolean = runCatching {
        val copies = File(dir, "safety").apply { mkdirs() }
        write(AtomicFile(File(copies, "${now()}-$reason.json")), makeBackup(ledger))
        copies.listFiles()?.filter { it.extension == "json" }?.sortedByDescending { it.name }?.drop(3)?.forEach { it.delete() }
    }.fold({ true }, { error = "নিরাপত্তা কপি রাখা যায়নি; খাতা বদলানো হয়নি"; false })
    fun replace(incoming: Ledger, merge: Boolean): Boolean {
        if (!safety(if (merge) "merge" else "replace")) return false
        val wasLocked = locked; locked = false
        val ok = save { if (merge) Backups.merge(it, incoming) else incoming }
        if (!ok) locked = wasLocked else bootIssue = null
        return ok
    }
    fun reset(): Boolean = if (safety("reset")) { val was = locked; locked = false; save { Defaults.emptyLedger() }.also { if (!it) locked = was } } else false
    fun copies(): List<RecoveryCopy> = listOf("daily", "safety").flatMap { kind ->
        File(dir, kind).listFiles()?.filter { it.extension == "json" }?.map { RecoveryCopy(it, it.nameWithoutExtension, if (kind == "daily") "দিনের শেষ অবস্থা" else "নিরাপত্তা কপি") } ?: emptyList()
    }.sortedByDescending { it.file.lastModified() }
    fun chat(): List<ChatMessage> = runCatching { ledgerJson.decodeFromString<List<ChatMessage>>(File(dir, "chat.json").readText()) }.getOrDefault(emptyList())
    fun saveChat(messages: List<ChatMessage>): Boolean = runCatching { write(AtomicFile(File(dir, "chat.json")), ledgerJson.encodeToString(messages.takeLast(150))) }.fold({ true }, { error = "আলাপের কপি সংরক্ষণ হয়নি; লেখা পর্দায় আছে"; false })
}

@Serializable data class ChatMessage(val id: String = uid(), val user: Boolean, val text: String, val draft: Voucher? = null, val state: String = "open", val source: String? = null)