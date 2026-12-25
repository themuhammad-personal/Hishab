package com.hishab.app.data

import android.content.Context
import kotlinx.serialization.Serializable
import java.io.File

/**
 * Bilingual dictionary (`src/lib/i18n.ts` + `src/lib/i18n-en.ts`) +
 * v3-enhancements `displayCatName` & `displayWalletName`.
 * Bangla is the source language; English is looked up from bundled `assets/i18n-en.json`.
 */
object I18n {
    @Serializable
    private data class I18nBundle(
        val EN: Map<String, String> = emptyMap(),
        val EN_NAMES: Map<String, String> = emptyMap(),
    )

    @Volatile
    private var lang: String = "bn"

    @Volatile
    private var loaded = false

    private var enMap: Map<String, String> = emptyMap()
    private var enNames: Map<String, String> = emptyMap()

    /** v3-enhancements exact category & wallet English display mapping (without mutating stored data). */
    private val CAT_DISPLAY_EN = mapOf(
        "বাজার সদাই" to "Groceries & Bazar",
        "মাছ ও মাংস" to "Fish & Meat",
        "যাতায়াত ও ভাড়া" to "Transport & Fares",
        "মাসিক বিল" to "Monthly Bills",
        "মোবাইল ও ইন্টারনেট" to "Mobile & Internet",
        "স্বাস্থ্য" to "Health",
        "শিক্ষা" to "Education",
        "পোশাক" to "Clothing",
        "বিনোদন" to "Entertainment",
        "দোকান বাকি" to "Shop Credit",
        "অন্যান্য" to "Other",
        "অন্যান্য আয়" to "Other Income",
        "বেতন" to "Salary",
        "ব্যবসা ও ফ্রিল্যান্স" to "Business & Freelance",
        "উপহার ও অন্যান্য আয়" to "Gifts & Other Income",
    )

    private val WALLET_DISPLAY_EN = mapOf(
        "নগদ টাকা" to "Cash in Hand",
        "বিকাশ" to "bKash",
        "নগদ (মোবাইল)" to "Nagad",
        "নগদ" to "Nagad",
        "রকেট" to "Rocket",
        "ব্যাংক হিসাব" to "Bank Account",
        "ব্যাংক" to "Bank",
    )

    fun init(context: Context) {
        if (loaded) return
        try {
            val raw = context.assets.open("i18n-en.json").bufferedReader().use { it.readText() }
            loadFromJson(raw)
        } catch (_: Exception) {
            /* fallback to embedded defaults */
        }
    }

    fun ensureLoadedForTest() {
        if (loaded) return
        val candidates = listOf(
            File("src/main/assets/i18n-en.json"),
            File("app/src/main/assets/i18n-en.json"),
            File("android/app/src/main/assets/i18n-en.json"),
        )
        for (f in candidates) {
            if (f.exists()) {
                loadFromJson(f.readText())
                return
            }
        }
    }

    fun loadFromJson(raw: String) {
        val b = HishabJson.strict.decodeFromString(I18nBundle.serializer(), raw)
        enMap = b.EN
        enNames = b.EN_NAMES
        loaded = true
    }

    fun setLang(next: String) {
        lang = if (next == "en") "en" else "bn"
    }

    fun getLang(): String = lang
    fun isEn(): Boolean = lang == "en"

    fun tb(bn: String, en: String): String = if (lang == "en") en else bn

    private val PLACEHOLDER_RX = Regex("""\{(\d+)\}""")

    fun tr(bn: String, vararg args: Any?): String {
        if (!loaded) ensureLoadedForTest()
        val template = if (lang == "en") enMap[bn] ?: bn else bn
        if (args.isEmpty()) return template
        return PLACEHOLDER_RX.replace(template) { m ->
            val idx = m.groupValues[1].toInt()
            args.getOrNull(idx)?.toString() ?: ""
        }
    }

    fun hasEnglish(bn: String): Boolean {
        if (!loaded) ensureLoadedForTest()
        return enMap.containsKey(bn)
    }

    fun tn(name: String?): String {
        if (name.isNullOrEmpty()) return ""
        if (!loaded) ensureLoadedForTest()
        return if (lang == "en") enNames[name] ?: name else name
    }

    /** v3-enhancements: maps built-in category names cleanly without mutating stored data. */
    fun displayCatName(name: String, targetLang: String = lang): String {
        if (targetLang != "en") return name
        if (!loaded) ensureLoadedForTest()
        return CAT_DISPLAY_EN[name] ?: enNames[name] ?: name
    }

    /** v3-enhancements: maps built-in wallet names cleanly without mutating stored data. */
    fun displayWalletName(name: String, targetLang: String = lang): String {
        if (targetLang != "en") return name
        if (!loaded) ensureLoadedForTest()
        return WALLET_DISPLAY_EN[name] ?: enNames[name] ?: name
    }
}
