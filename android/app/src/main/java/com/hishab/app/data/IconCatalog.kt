package com.hishab.app.data

import android.content.Context
import kotlinx.serialization.Serializable
import java.io.File

/**
 * Loads all 197 exact Lucide & Hishab SVG paths (`assets/icons.json`)
 * and implements category icon suggestions (`src/lib/iconmap.ts`).
 */
@Serializable
data class IconGroup(val title: String, val icons: List<String>)

@Serializable
private data class IconBundle(
    val paths: Map<String, String> = emptyMap(),
    val groups: List<IconGroup> = emptyList(),
)

object IconCatalog {
    @Volatile
    private var loaded = false

    var paths: Map<String, String> = emptyMap()
        private set

    var groups: List<IconGroup> = emptyList()
        private set

    /** ৳ — exact Noto Serif Bengali glyph path from `Icon.tsx`. */
    const val TAKA_PATH =
        "M295 12Q256 12 223.0 29.5Q190 47 170.0 78.0Q150 109 150 150V673L184 669Q183 655 177.0 641.5Q171 628 158.5 620.0Q146 612 124 612Q94 612 74.0 632.0Q54 652 54 684Q54 717 75.0 738.5Q96 760 133 760Q178 760 202.0 730.5Q226 701 226 650V151Q226 126 241.0 112.0Q256 98 280 98Q312 98 343.5 122.5Q375 147 397.0 191.5Q419 236 421 296L463 263Q451 250 438.0 242.0Q425 234 404 234Q362 234 339.5 258.5Q317 283 317 323Q317 360 342.5 387.5Q368 415 415 415Q446 415 471.5 401.5Q497 388 513.0 358.5Q529 329 529 282Q529 232 511.0 184.0Q493 136 460.0 97.0Q427 58 385.0 35.0Q343 12 295 12ZM68 470 30 533H515L550 470Z"

    fun init(context: Context) {
        if (loaded) return
        try {
            val raw = context.assets.open("icons.json").bufferedReader().use { it.readText() }
            loadFromJson(raw)
        } catch (_: Exception) {
            /* ignore */
        }
    }

    fun ensureLoadedForTest() {
        if (loaded) return
        val candidates = listOf(
            File("src/main/assets/icons.json"),
            File("app/src/main/assets/icons.json"),
            File("android/app/src/main/assets/icons.json"),
        )
        for (f in candidates) {
            if (f.exists()) {
                loadFromJson(f.readText())
                return
            }
        }
    }

    fun loadFromJson(raw: String) {
        val bundle = HishabJson.strict.decodeFromString(IconBundle.serializer(), raw)
        paths = bundle.paths
        groups = bundle.groups
        loaded = true
    }

    fun pathOf(name: String): String {
        if (!loaded) ensureLoadedForTest()
        return paths[name] ?: paths["tag"] ?: "M12 2L2 12l10 10 10-10z"
    }

    fun exists(name: String): Boolean {
        if (!loaded) ensureLoadedForTest()
        return paths.containsKey(name)
    }

    private val RULES: List<Pair<Regex, String>> = listOf(
        Regex("মাছ|ইলিশ|শুঁটকি") to "fish",
        Regex("মুরগি|চিকেন") to "drumstick",
        Regex("মাংস|গরুর|খাসি") to "beef",
        Regex("ডিম") to "egg",
        Regex("দুধ|দই") to "milk",
        Regex("চাল|ডাল|আটা|গম|ধান") to "wheat",
        Regex("সবজি|শাক|তরকারি|কাঁচা") to "carrot",
        Regex("ফল") to "apple",
        Regex("মিষ্টি|কেক") to "cake",
        Regex("চা\\b|চা-|কফি|নাস্তা") to "coffee",
        Regex("রান্না|মসলা|তেল-নুন") to "cooking-pot",
        Regex("খাবার|খাওয়া|রেস্টুরেন্ট|হোটেল") to "utensils",
        Regex("বাজার|সদাই|মুদি") to "basket",
        Regex("কেনাকাটা|শপিং") to "shopping-bag",
        Regex("রিকশা|সাইকেল|বাইক") to "bike",
        Regex("সিএনজি|ট্যাক্সি|উবার|পাঠাও|গাড়ি") to "car-taxi-front",
        Regex("ট্রেন|রেল") to "train-front",
        Regex("লঞ্চ|নৌকা|জাহাজ|ফেরি") to "ship",
        Regex("বিমান|ফ্লাইট") to "plane",
        Regex("পেট্রোল|অকটেন|ডিজেল|জ্বালানি") to "fuel",
        Regex("ভ্রমণ|বেড়ানো|ঘোরা") to "luggage",
        Regex("বাসা|বাড়ি|ঘর") to "home",
        Regex("যাতায়াত|বাস(?!া)|ভাড়া") to "bus",
        Regex("বিদ্যুৎ|কারেন্ট") to "bolt",
        Regex("গ্যাস") to "flame",
        Regex("পানি|ওয়াসা") to "droplet",
        Regex("আসবাব|ফার্নিচার") to "sofa",
        Regex("মেরামত|সার্ভিসিং|মিস্ত্রি") to "wrench",
        Regex("বিল") to "receipt-text",
        Regex("ইন্টারনেট|ওয়াইফাই|ব্রডব্যান্ড") to "wifi",
        Regex("মোবাইল|রিচার্জ|ফোন") to "phone",
        Regex("ডিশ|কেবল|টিভি") to "tv",
        Regex("ওষুধ|ঔষধ") to "pill",
        Regex("হাসপাতাল|ক্লিনিক") to "hospital",
        Regex("ডাক্তার|চিকিৎসা|স্বাস্থ্য") to "stethoscope",
        Regex("বই|খাতা-কলম") to "book",
        Regex("স্কুল|কলেজ|শিক্ষা|পড়া|টিউশন|কোচিং") to "graduation",
        Regex("জুতা|স্যান্ডেল") to "footprints",
        Regex("গয়না|সোনা|অলংকার") to "gem",
        Regex("সেলুন|চুল|পার্লার") to "scissors",
        Regex("পোশাক|জামা|কাপড়") to "shirt",
        Regex("সিনেমা|বিনোদন|নাটক") to "film",
        Regex("খেলা") to "trophy",
        Regex("ঈদ|উৎসব|পূজা|কোরবানি") to "moon-star",
        Regex("দান|যাকাত|সদকা|ফিতরা") to "hand-heart",
        Regex("উপহার") to "gift",
        Regex("বেতন|মাইনে|মজুরি") to "banknote",
        Regex("ফ্রিল্যান্স|অফিস|চাকরি") to "briefcase",
        Regex("ব্যবসা|দোকান") to "store",
        Regex("সঞ্চয়|জমানো") to "piggy",
        Regex("ঋণ|লোন|কিস্তি|ধার|বাকি") to "hand-coins",
        Regex("ব্যাংক") to "bank",
        Regex("বিকাশ|নগদ|রকেট") to "wallet-cards",
        Regex("ট্যাক্স|সুদ|চার্জ|ফি\\b") to "percent",
        Regex("বিনিয়োগ|শেয়ার|লাভ") to "trending-up",
        Regex("কৃষি|জমি|চাষ") to "tractor",
        Regex("পশু|পোষা|গবাদি") to "paw",
        Regex("বাচ্চা|শিশু") to "baby",
        Regex("সিগারেট|পান") to "cigarette",
        Regex("পরিবার|সংসার") to "users",
    )

    fun suggestIcon(name: String): String? {
        val n = name.trim()
        if (n.isEmpty()) return null
        for ((rx, icon) in RULES) {
            if (rx.containsMatchIn(n)) return icon
        }
        return null
    }
}
