package com.hishab.app.data

import java.util.UUID

/**
 * Default wallets, categories, color palette, wallet types & units (`src/lib/defaults.ts`).
 */
object Defaults {
    fun uid(): String = UUID.randomUUID().toString()

    val PALETTE = listOf(
        "#145443", "#2F628A", "#C99B48", "#A83E3E", "#6B5B95", "#3D7A5F",
        "#B5651D", "#4A6FA5", "#8A4F7D", "#5B6B3A", "#C0584A", "#37474F",
    )

    data class WalletTypeMeta(val value: String, val label: String, val icon: String, val color: String)

    val WALLET_TYPES = listOf(
        WalletTypeMeta("cash", "নগদ টাকা", "banknote", "#145443"),
        WalletTypeMeta("bkash", "বিকাশ", "smartphone", "#A83E3E"),
        WalletTypeMeta("nagad", "নগদ (মোবাইল)", "smartphone", "#C99B48"),
        WalletTypeMeta("rocket", "রকেট", "smartphone", "#6B5B95"),
        WalletTypeMeta("bank", "ব্যাংক", "bank", "#2F628A"),
        WalletTypeMeta("custom", "অন্য", "wallet", "#37474F"),
    )

    val UNITS = listOf("কেজি", "গ্রাম", "লিটার", "পিস", "হালি", "ডজন", "প্যাকেট", "বোতল")

    fun defaultWallets(ts: Long = System.currentTimeMillis()): List<Wallet> = listOf(
        Wallet(uid(), "নগদ টাকা", "cash", 0L, "#145443", false, ts, ts),
        Wallet(uid(), "বিকাশ", "bkash", 0L, "#A83E3E", false, ts, ts),
        Wallet(uid(), "ব্যাংক হিসাব", "bank", 0L, "#2F628A", false, ts, ts),
    )

    fun defaultCategories(ts: Long = System.currentTimeMillis()): List<Category> {
        val rows = listOf(
            listOf("বেতন", "income", "bank", "#145443"),
            listOf("ব্যবসা ও ফ্রিল্যান্স", "income", "briefcase", "#2F628A"),
            listOf("উপহার ও অন্যান্য আয়", "income", "gift", "#C99B48"),
            listOf("বাজার সদাই", "expense", "basket", "#B5651D"),
            listOf("মাছ ও মাংস", "expense", "utensils", "#A83E3E"),
            listOf("যাতায়াত ও ভাড়া", "expense", "bus", "#4A6FA5"),
            listOf("মাসিক বিল", "expense", "bolt", "#C99B48"),
            listOf("মোবাইল ও ইন্টারনেট", "expense", "phone", "#6B5B95"),
            listOf("স্বাস্থ্য", "expense", "heart", "#C0584A"),
            listOf("শিক্ষা", "expense", "book", "#3D7A5F"),
            listOf("পোশাক", "expense", "shirt", "#8A4F7D"),
            listOf("বিনোদন", "expense", "tv", "#37474F"),
            listOf("দোকান বাকি", "expense", "receipt", "#A83E3E"),
            listOf("অন্যান্য", "expense", "tag", "#5B6B3A"),
        )
        return rows.mapIndexed { i, r ->
            Category(
                id = uid(),
                name = r[0],
                kind = r[1],
                icon = r[2],
                color = r[3],
                sortOrder = i,
                archived = false,
                createdAt = ts,
                updatedAt = ts,
            )
        }
    }

    fun emptyLedger(ts: Long = System.currentTimeMillis()): Ledger = Ledger(
        schema = 1,
        wallets = defaultWallets(ts),
        categories = defaultCategories(ts),
        transactions = emptyList(),
        payments = emptyList(),
        transfers = emptyList(),
        todos = emptyList(),
        budgets = emptyList(),
        categoryBudgets = emptyList(),
        updatedAt = ts,
    )
}
