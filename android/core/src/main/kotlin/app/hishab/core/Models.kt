package app.hishab.core

import kotlinx.serialization.Serializable
import java.util.UUID

fun uid(): String = UUID.randomUUID().toString()
fun now(): Long = System.currentTimeMillis()

@Serializable data class Wallet(
    val id: String = uid(), val name: String, val type: String = "cash", val openingPoisha: Long = 0,
    val color: String = "#145443", val archived: Boolean = false, val createdAt: Long = now(), val updatedAt: Long = createdAt,
)
@Serializable data class Category(
    val id: String = uid(), val name: String, val kind: String = "expense", val color: String = "#5B6B3A",
    val icon: String = "tag", val sortOrder: Int = 0, val archived: Boolean = false,
    val createdAt: Long = now(), val updatedAt: Long = createdAt,
)
@Serializable data class Tx(
    val id: String = uid(), val kind: String = "expense", val title: String, val amount: Long, val categoryId: String,
    val walletId: String? = null, val date: String, val dueDirection: String? = null, val dueDate: String? = null,
    val party: String? = null, val qtyMilli: Long? = null, val unit: String? = null, val unitPrice: Long? = null,
    val note: String? = null, val sourceTodoId: String? = null, val createdAt: Long = now(),
    val updatedAt: Long = createdAt, val deletedAt: Long? = null,
)
@Serializable data class Payment(
    val id: String = uid(), val txId: String, val walletId: String, val amount: Long, val date: String,
    val note: String? = null, val createdAt: Long = now(), val updatedAt: Long? = null, val deletedAt: Long? = null,
)
@Serializable data class Transfer(
    val id: String = uid(), val fromWalletId: String, val toWalletId: String, val amount: Long, val date: String,
    val note: String? = null, val createdAt: Long = now(), val updatedAt: Long? = null, val deletedAt: Long? = null,
)
@Serializable data class Todo(
    val id: String = uid(), val title: String, val qtyMilli: Long? = null, val unit: String? = null,
    val estimate: Long? = null, val categoryId: String, val priority: String = "normal", val dueDate: String? = null,
    val done: Boolean = false, val convertedTxId: String? = null, val createdAt: Long = now(),
    val updatedAt: Long = createdAt, val deletedAt: Long? = null,
)
@Serializable data class Budget(val monthKey: String, val limit: Long, val updatedAt: Long = now())
@Serializable data class CategoryBudget(val monthKey: String, val categoryId: String, val limit: Long, val updatedAt: Long = now())
@Serializable data class Ledger(
    val schema: Int = 1, val wallets: List<Wallet> = emptyList(), val categories: List<Category> = emptyList(),
    val transactions: List<Tx> = emptyList(), val payments: List<Payment> = emptyList(),
    val transfers: List<Transfer> = emptyList(), val todos: List<Todo> = emptyList(),
    val budgets: List<Budget> = emptyList(), val categoryBudgets: List<CategoryBudget> = emptyList(), val updatedAt: Long = now(),
)
@Serializable data class Settings(val theme: String = "time", val digits: String = "bn", val lang: String = "bn", val reduceMotion: Boolean = false)

object Defaults {
    val palette = listOf("#145443", "#2F628A", "#C99B48", "#A83E3E", "#6B5B95", "#3D7A5F", "#B5651D", "#4A6FA5", "#8A4F7D", "#5B6B3A", "#C0584A", "#37474F")
    val units = listOf("কেজি", "গ্রাম", "লিটার", "পিস", "হালি", "ডজন", "প্যাকেট", "বোতল")
    val walletTypes = listOf("cash", "bkash", "nagad", "rocket", "bank", "custom")
    fun emptyLedger(): Ledger {
        val rows = listOf(
            listOf("বেতন", "income", "bank", "#145443"), listOf("ব্যবসা ও ফ্রিল্যান্স", "income", "briefcase", "#2F628A"),
            listOf("উপহার ও অন্যান্য আয়", "income", "gift", "#C99B48"), listOf("বাজার সদাই", "expense", "basket", "#B5651D"),
            listOf("মাছ ও মাংস", "expense", "utensils", "#A83E3E"), listOf("যাতায়াত ও ভাড়া", "expense", "bus", "#4A6FA5"),
            listOf("মাসিক বিল", "expense", "bolt", "#C99B48"), listOf("মোবাইল ও ইন্টারনেট", "expense", "phone", "#6B5B95"),
            listOf("স্বাস্থ্য", "expense", "heart", "#C0584A"), listOf("শিক্ষা", "expense", "book", "#3D7A5F"),
            listOf("পোশাক", "expense", "shirt", "#8A4F7D"), listOf("বিনোদন", "expense", "tv", "#37474F"),
            listOf("দোকান বাকি", "expense", "receipt", "#A83E3E"), listOf("অন্যান্য", "expense", "tag", "#5B6B3A"),
        )
        return Ledger(wallets = listOf(Wallet(name = "নগদ টাকা"), Wallet(name = "বিকাশ", type = "bkash", color = "#A83E3E"), Wallet(name = "ব্যাংক হিসাব", type = "bank", color = "#2F628A")),
            categories = rows.mapIndexed { i, r -> Category(name = r[0], kind = r[1], icon = r[2], color = r[3], sortOrder = i) })
    }
}