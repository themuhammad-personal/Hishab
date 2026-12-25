package com.hishab.app.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Exact Schema v1 data models matching Hishab Web (`src/lib/types.ts`).
 * All money values are integer poisha (Long, never Float/Double).
 * All dates are strict ISO `YYYY-MM-DD`.
 */
object HishabJson {
    val strict = Json {
        encodeDefaults = true
        ignoreUnknownKeys = true
        explicitNulls = true
        prettyPrint = false
    }

    val pretty = Json {
        encodeDefaults = true
        ignoreUnknownKeys = true
        explicitNulls = true
        prettyPrint = true
    }
}

@Serializable
data class Wallet(
    val id: String,
    val name: String,
    val type: String, // "cash" | "bkash" | "nagad" | "rocket" | "bank" | "custom"
    val openingPoisha: Long,
    val color: String,
    val archived: Boolean = false,
    val createdAt: Long,
    val updatedAt: Long,
)

@Serializable
data class Category(
    val id: String,
    val name: String,
    val kind: String, // "income" | "expense"
    val color: String,
    val icon: String,
    val sortOrder: Int = 0,
    val archived: Boolean = false,
    val createdAt: Long,
    val updatedAt: Long,
)

@Serializable
data class Tx(
    val id: String,
    val kind: String, // "income" | "expense"
    val title: String,
    val amount: Long,
    val categoryId: String,
    val walletId: String? = null,
    val date: String,
    val dueDirection: String? = null, // "payable" | "receivable"
    val dueDate: String? = null,
    val party: String? = null,
    val qtyMilli: Long? = null,
    val unit: String? = null,
    val unitPrice: Long? = null,
    val note: String? = null,
    val sourceTodoId: String? = null,
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null,
)

@Serializable
data class Payment(
    val id: String,
    val txId: String,
    val walletId: String,
    val amount: Long,
    val date: String,
    val note: String? = null,
    val createdAt: Long,
    val updatedAt: Long? = null,
    val deletedAt: Long? = null,
)

@Serializable
data class Transfer(
    val id: String,
    val fromWalletId: String,
    val toWalletId: String,
    val amount: Long,
    val date: String,
    val note: String? = null,
    val createdAt: Long,
    val updatedAt: Long? = null,
    val deletedAt: Long? = null,
)

@Serializable
data class Todo(
    val id: String,
    val title: String,
    val qtyMilli: Long? = null,
    val unit: String? = null,
    val estimate: Long? = null,
    val categoryId: String,
    val priority: String = "normal", // "low" | "normal" | "high"
    val dueDate: String? = null,
    val done: Boolean = false,
    val convertedTxId: String? = null,
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null,
)

@Serializable
data class Budget(
    val monthKey: String,
    val limit: Long,
    val updatedAt: Long,
)

@Serializable
data class CategoryBudget(
    val monthKey: String,
    val categoryId: String,
    val limit: Long,
    val updatedAt: Long,
)

@Serializable
data class Ledger(
    val schema: Int = 1,
    val wallets: List<Wallet> = emptyList(),
    val categories: List<Category> = emptyList(),
    val transactions: List<Tx> = emptyList(),
    val payments: List<Payment> = emptyList(),
    val transfers: List<Transfer> = emptyList(),
    val todos: List<Todo> = emptyList(),
    val budgets: List<Budget> = emptyList(),
    val categoryBudgets: List<CategoryBudget> = emptyList(),
    val updatedAt: Long = 0L,
)

@Serializable
data class Settings(
    val theme: String = "time", // "time" | "light" | "dark" | "system"
    val digits: String = "bn",  // "bn" | "en"
    val lang: String = "bn",    // "bn" | "en"
)

@Serializable
data class BackupFile(
    val app: String = "hishab",
    val schema: Int = 1,
    val exportedAt: String,
    val ledger: Ledger,
)

data class NewTxInput(
    val kind: String,
    val title: String,
    val amount: Long,
    val categoryId: String,
    val walletId: String? = null,
    val date: String,
    val paidAmount: Long,
    val dueDirection: String? = null, // explicit override for receivable/payable loans
    val dueDate: String? = null,
    val party: String? = null,
    val qtyMilli: Long? = null,
    val unit: String? = null,
    val unitPrice: Long? = null,
    val note: String? = null,
    val sourceTodoId: String? = null,
)

data class TxPatch(
    val title: String? = null,
    val hasTitle: Boolean = false,
    val amount: Long? = null,
    val categoryId: String? = null,
    val walletId: String? = null,
    val hasWalletId: Boolean = false,
    val date: String? = null,
    val dueDate: String? = null,
    val hasDueDate: Boolean = false,
    val party: String? = null,
    val hasParty: Boolean = false,
    val qtyMilli: Long? = null,
    val hasQtyMilli: Boolean = false,
    val unit: String? = null,
    val hasUnit: Boolean = false,
    val unitPrice: Long? = null,
    val hasUnitPrice: Boolean = false,
    val note: String? = null,
    val hasNote: Boolean = false,
)

sealed class OpResult {
    data class Ok(val id: String? = null, val message: String? = null) : OpResult()
    data class Fail(val error: String, val isStorageError: Boolean = false) : OpResult()

    val isOk: Boolean get() = this is Ok
}
