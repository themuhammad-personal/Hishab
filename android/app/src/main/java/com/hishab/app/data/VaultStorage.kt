package com.hishab.app.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import java.io.File
import java.io.IOException

/**
 * Atomic offline storage engine (`localStorage` + `vault.ts` + `safety.ts` equivalent):
 *  - Primary ledger file (`ledger_v1.json`) written atomically via temp file + rename
 *  - Mirror copy (`mirror_v1.json`) for automatic corruption recovery
 *  - Daily copies (`daily/day_YYYY-MM-DD.json`, last 7 days)
 *  - Safety snapshots (`safety.json`, last 3 before destructive operations)
 *  - Explicit `SaveResult` so callers NEVER lose user input if disk write fails!
 */
@Serializable
data class SafetySnapshot(
    val at: Long,
    val reason: String,
    val raw: String,
)

@Serializable
data class DailyVaultCopy(
    val key: String, // "day:YYYY-MM-DD"
    val at: Long,
    val raw: String,
)

sealed class SaveResult {
    data object Success : SaveResult()
    data class Failure(val error: String) : SaveResult()
}

interface LedgerPersistence {
    fun loadPrimaryRaw(): String?
    fun loadMirrorRaw(): String?
    fun savePrimaryAndMirror(raw: String, day: String): SaveResult
    fun loadSettings(): Settings
    fun saveSettings(settings: Settings): SaveResult
    fun loadLastBackupAt(): Long
    fun saveLastBackupAt(ts: Long)
    fun loadLastWalletId(): String?
    fun saveLastWalletId(id: String)
    fun listSafetySnapshots(): List<SafetySnapshot>
    fun pushSafetySnapshot(reason: String, raw: String): Boolean
    fun removeSafetySnapshot(at: Long)
    fun listDailyCopies(): List<DailyVaultCopy>
    fun loadLearnedJson(): String?
    fun saveLearnedJson(raw: String)
    fun loadChatJson(): String?
    fun saveChatJson(raw: String)
}

class FileVaultStorage(private val rootDir: File) : LedgerPersistence {
    private val primaryFile get() = File(rootDir, "ledger_v1.json")
    private val mirrorFile get() = File(rootDir, "mirror_v1.json")
    private val dailyDir get() = File(rootDir, "daily")
    private val settingsFile get() = File(rootDir, "settings.json")
    private val metaFile get() = File(rootDir, "meta.json")
    private val safetyFile get() = File(rootDir, "safety.json")
    private val learnedFile get() = File(rootDir, "assistant_learned.json")
    private val chatFile get() = File(rootDir, "assistant_chat.json")

    @Serializable
    private data class MetaState(
        val lastBackupAt: Long = 0L,
        val lastWalletId: String? = null,
    )

    init {
        rootDir.mkdirs()
        dailyDir.mkdirs()
    }

    /** Atomic write: write to temp file, fsync, then rename over target. */
    private fun atomicWrite(target: File, content: String) {
        target.parentFile?.mkdirs()
        val tmp = File(target.parentFile, "${target.name}.tmp")
        tmp.outputStream().use { out ->
            out.write(content.toByteArray(Charsets.UTF_8))
            out.fd.sync()
        }
        if (!tmp.renameTo(target)) {
            target.writeText(content, Charsets.UTF_8)
            tmp.delete()
        }
    }

    override fun loadPrimaryRaw(): String? =
        try { primaryFile.takeIf { it.exists() }?.readText(Charsets.UTF_8) } catch (_: Exception) { null }

    override fun loadMirrorRaw(): String? =
        try { mirrorFile.takeIf { it.exists() }?.readText(Charsets.UTF_8) } catch (_: Exception) { null }

    override fun savePrimaryAndMirror(raw: String, day: String): SaveResult {
        return try {
            atomicWrite(primaryFile, raw)
            // Mirror & daily copies are best-effort once primary is durably saved
            try {
                atomicWrite(mirrorFile, raw)
                val dFile = File(dailyDir, "day_$day.json")
                atomicWrite(dFile, raw)
                pruneDailyCopies()
            } catch (_: Exception) {
                /* mirror is best-effort */
            }
            SaveResult.Success
        } catch (e: IOException) {
            SaveResult.Failure(I18n.tr("ডিভাইসে জায়গা নেই — ডেটা সংরক্ষণ করা যায়নি"))
        } catch (e: Exception) {
            SaveResult.Failure(I18n.tr("ডেটা সংরক্ষণ করা যায়নি: {0}", e.message ?: ""))
        }
    }

    private fun pruneDailyCopies() {
        val files = dailyDir.listFiles { f -> f.name.startsWith("day_") && f.name.endsWith(".json") }
            ?.sortedByDescending { it.name } ?: return
        if (files.size > 7) {
            files.drop(7).forEach { it.delete() }
        }
    }

    override fun loadSettings(): Settings = try {
        val raw = settingsFile.takeIf { it.exists() }?.readText(Charsets.UTF_8)
        if (raw != null) HishabJson.strict.decodeFromString(Settings.serializer(), raw)
        else Settings()
    } catch (_: Exception) {
        Settings()
    }

    override fun saveSettings(settings: Settings): SaveResult = try {
        atomicWrite(settingsFile, HishabJson.strict.encodeToString(Settings.serializer(), settings))
        SaveResult.Success
    } catch (_: Exception) {
        SaveResult.Failure(I18n.tr("সেটিংস সংরক্ষণ করা যায়নি"))
    }

    private fun loadMeta(): MetaState = try {
        val raw = metaFile.takeIf { it.exists() }?.readText(Charsets.UTF_8)
        if (raw != null) HishabJson.strict.decodeFromString(MetaState.serializer(), raw) else MetaState()
    } catch (_: Exception) {
        MetaState()
    }

    private fun saveMeta(meta: MetaState) {
        try {
            atomicWrite(metaFile, HishabJson.strict.encodeToString(MetaState.serializer(), meta))
        } catch (_: Exception) {
            /* best-effort */
        }
    }

    override fun loadLastBackupAt(): Long = loadMeta().lastBackupAt
    override fun saveLastBackupAt(ts: Long) = saveMeta(loadMeta().copy(lastBackupAt = ts))
    override fun loadLastWalletId(): String? = loadMeta().lastWalletId
    override fun saveLastWalletId(id: String) = saveMeta(loadMeta().copy(lastWalletId = id))

    override fun listSafetySnapshots(): List<SafetySnapshot> = try {
        val raw = safetyFile.takeIf { it.exists() }?.readText(Charsets.UTF_8)
        if (raw != null) HishabJson.strict.decodeFromString(ListSerializer(SafetySnapshot.serializer()), raw)
        else emptyList()
    } catch (_: Exception) {
        emptyList()
    }

    override fun pushSafetySnapshot(reason: String, raw: String): Boolean {
        if (raw.isEmpty()) return false
        var list = (listOf(SafetySnapshot(System.currentTimeMillis(), reason, raw)) + listSafetySnapshots()).take(3)
        while (list.isNotEmpty()) {
            try {
                atomicWrite(safetyFile, HishabJson.strict.encodeToString(ListSerializer(SafetySnapshot.serializer()), list))
                return true
            } catch (_: Exception) {
                list = list.dropLast(1)
            }
        }
        return false
    }

    override fun removeSafetySnapshot(at: Long) {
        try {
            val next = listSafetySnapshots().filter { it.at != at }
            atomicWrite(safetyFile, HishabJson.strict.encodeToString(ListSerializer(SafetySnapshot.serializer()), next))
        } catch (_: Exception) {
            /* ignore */
        }
    }

    override fun listDailyCopies(): List<DailyVaultCopy> {
        val files = dailyDir.listFiles { f -> f.name.startsWith("day_") && f.name.endsWith(".json") }
            ?.sortedByDescending { it.name } ?: return emptyList()
        return files.mapNotNull { f ->
            try {
                val datePart = f.name.removePrefix("day_").removeSuffix(".json")
                DailyVaultCopy(key = "day:$datePart", at = f.lastModified(), raw = f.readText(Charsets.UTF_8))
            } catch (_: Exception) {
                null
            }
        }
    }

    override fun loadLearnedJson(): String? =
        try { learnedFile.takeIf { it.exists() }?.readText(Charsets.UTF_8) } catch (_: Exception) { null }

    override fun saveLearnedJson(raw: String) {
        try { atomicWrite(learnedFile, raw) } catch (_: Exception) { /* best-effort */ }
    }

    override fun loadChatJson(): String? =
        try { chatFile.takeIf { it.exists() }?.readText(Charsets.UTF_8) } catch (_: Exception) { null }

    override fun saveChatJson(raw: String) {
        try { atomicWrite(chatFile, raw) } catch (_: Exception) { /* best-effort */ }
    }
}

/** In-memory persistence for fast unit tests & save-failure simulation! */
class MemoryVaultStorage(var failNextSave: Boolean = false) : LedgerPersistence {
    var primaryRaw: String? = null
    var mirrorRaw: String? = null
    var settingsState: Settings = Settings()
    var lastBackup: Long = 0L
    var lastWallet: String? = null
    val snapshots = mutableListOf<SafetySnapshot>()
    val daily = LinkedHashMap<String, DailyVaultCopy>()
    var learned: String? = null
    var chat: String? = null

    override fun loadPrimaryRaw(): String? = primaryRaw
    override fun loadMirrorRaw(): String? = mirrorRaw
    override fun savePrimaryAndMirror(raw: String, day: String): SaveResult {
        if (failNextSave) {
            return SaveResult.Failure(I18n.tr("ডিভাইসে জায়গা নেই — ডেটা সংরক্ষণ করা যায়নি"))
        }
        primaryRaw = raw
        mirrorRaw = raw
        daily["day:$day"] = DailyVaultCopy("day:$day", System.currentTimeMillis(), raw)
        return SaveResult.Success
    }
    override fun loadSettings(): Settings = settingsState
    override fun saveSettings(settings: Settings): SaveResult {
        if (failNextSave) return SaveResult.Failure(I18n.tr("সেটিংস সংরক্ষণ করা যায়নি"))
        settingsState = settings
        return SaveResult.Success
    }
    override fun loadLastBackupAt(): Long = lastBackup
    override fun saveLastBackupAt(ts: Long) { lastBackup = ts }
    override fun loadLastWalletId(): String? = lastWallet
    override fun saveLastWalletId(id: String) { lastWallet = id }
    override fun listSafetySnapshots(): List<SafetySnapshot> = snapshots.toList()
    override fun pushSafetySnapshot(reason: String, raw: String): Boolean {
        snapshots.add(0, SafetySnapshot(System.currentTimeMillis(), reason, raw))
        while (snapshots.size > 3) snapshots.removeAt(snapshots.lastIndex)
        return true
    }
    override fun removeSafetySnapshot(at: Long) { snapshots.removeAll { it.at == at } }
    override fun listDailyCopies(): List<DailyVaultCopy> = daily.values.sortedByDescending { it.key }
    override fun loadLearnedJson(): String? = learned
    override fun saveLearnedJson(raw: String) { learned = raw }
    override fun loadChatJson(): String? = chat
    override fun saveChatJson(raw: String) { chat = raw }
}
