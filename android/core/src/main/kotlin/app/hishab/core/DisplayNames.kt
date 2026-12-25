package app.hishab.core

private val categoryNames = mapOf("বেতন" to "Salary", "ব্যবসা ও ফ্রিল্যান্স" to "Business & Freelance", "উপহার ও অন্যান্য আয়" to "Gifts & Other Income", "বাজার সদাই" to "Groceries & Bazar", "মাছ ও মাংস" to "Fish & Meat", "যাতায়াত ও ভাড়া" to "Transport & Fares", "মাসিক বিল" to "Monthly Bills", "মোবাইল ও ইন্টারনেট" to "Mobile & Internet", "স্বাস্থ্য" to "Health", "শিক্ষা" to "Education", "পোশাক" to "Clothing", "বিনোদন" to "Entertainment", "দোকান বাকি" to "Shop Credit", "অন্যান্য" to "Other")
private val walletNames = mapOf("নগদ টাকা" to "Cash in Hand", "বিকাশ" to "bKash", "ব্যাংক হিসাব" to "Bank Account")
fun displayCatName(name: String, lang: String): String = if (lang == "en") categoryNames[name] ?: name else name
fun displayWalletName(name: String, lang: String): String = if (lang == "en") walletNames[name] ?: name else name