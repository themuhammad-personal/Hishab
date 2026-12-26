package app.hishab

import android.graphics.Bitmap
import android.content.pm.PackageManager
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import app.hishab.core.*
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.io.File

class AppTest {
    @get:Rule val rule = createAndroidComposeRule<MainActivity>()

    private fun shot(name: String) {
        rule.waitForIdle()
        val dir = InstrumentationRegistry.getArguments().getString("additionalTestOutputDir") ?: return
        val bmp = rule.onAllNodes(isRoot()).onLast().captureToImage().asAndroidBitmap()
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test fun noNetworkPermission() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val info = ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.GET_PERMISSIONS)
        assertFalse(info.requestedPermissions.orEmpty().any { it == android.Manifest.permission.INTERNET })
    }

    @Test fun onnxModelRunsOnDevice() {
        var got: Pair<String, Double>? = null
        var done = false
        Model.guess(InstrumentationRegistry.getInstrumentation().targetContext, "আজ বাজারে ৫০০ টাকা খরচ") { got = it; done = true }
        rule.waitUntil(60_000) { done }
        assertEquals("add_expense", got?.first)
    }

    @Test fun munshiAsksBeforeWriting() {
        val before = rule.activity.state.ledger.transactions.size
        rule.onNodeWithContentDescription("মুনশি").performClick()
        rule.onNodeWithContentDescription("মুনশিকে বলুন — যেমন: বাজারে ৫০০ টাকা খরচ").performTextInput("আড়াইশ টাকার মাছ কিনলাম")
        rule.onNodeWithContentDescription("পাঠান").performClick()
        rule.waitForIdle()
        assertEquals(before, rule.activity.state.ledger.transactions.size)
        shot("22-munshi-voucher")
        rule.onNodeWithText("খাতায় তুলুন").performScrollTo().performClick()
        rule.waitForIdle()
        assertEquals(25000L, rule.activity.state.ledger.transactions.last().amount)
    }

    @Test fun dueReminderIsShown() {
        val ctx = androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().targetContext
        val today = Dates.today()
        rule.runOnUiThread {
            val app = rule.activity.state
            app.commit(app.ledger.copy(transactions = app.ledger.transactions + Tx("reminder-test", "expense", "চাল", 50000,
                app.ledger.categories.first { it.kind == "expense" }.id, date = today, dueDirection = "payable", dueDate = Dates.addDays(today, 3), createdAt = 1, updatedAt = 1)))
        }
        rule.waitUntil(10_000) { ctx.getSharedPreferences("hishab", 0).getStringSet("alarms", null).orEmpty().any { it.startsWith("reminder-test/") } }
        DueReminders.show(ctx, "reminder-test")
        val manager = ctx.getSystemService(android.app.NotificationManager::class.java)
        rule.waitUntil(10_000) { manager.activeNotifications.any { it.tag == "reminder-test" } }
        manager.cancelAll()
    }

    @Test fun munshiKeepsTheWritingBoxInReach() {
        val box = "মুনশিকে বলুন — যেমন: বাজারে ৫০০ টাকা খরচ"
        rule.onNodeWithContentDescription("মুনশি").performClick()
        repeat(4) {
            rule.onNodeWithContentDescription(box).performTextInput("এই মাসে কত খরচ হলো")
            rule.onNodeWithContentDescription("পাঠান").performClick()
            rule.waitForIdle()
        }
        // however long the talk grows, no scrolling is needed to write the next line
        rule.onNodeWithContentDescription(box).assertIsDisplayed()
        rule.onNodeWithContentDescription("পাঠান").assertIsDisplayed()
        shot("23-munshi-long-talk")
    }

    @Test fun writeExpenseAndVisitEveryPage() {
        shot("01-home-empty")
        rule.onNodeWithContentDescription("নতুন হিসাব").performClick()
        rule.onNodeWithContentDescription("কত টাকা গেল").performTextInput("৫০০")
        rule.onNodeWithContentDescription("কিসের জন্য").performTextInput("চাল")
        rule.onNodeWithText("বাজার সদাই").performScrollTo().performClick()
        shot("02-entry-sheet")
        rule.onNodeWithText("সংরক্ষণ করুন").performScrollTo().performClick()
        rule.waitForIdle()
        val tx = rule.activity.state.ledger.transactions.last()
        assertEquals(50000L, tx.amount)
        assertEquals("চাল", tx.title)
        shot("03-home")
        for ((i, route) in listOf("transactions", "dues", "wallets", "shopping", "budget", "reports", "categories", "settings").withIndex()) {
            rule.runOnUiThread { rule.activity.state.route = route }
            shot("1$i-$route")
        }
        rule.runOnUiThread { rule.activity.state.menuOpen = true }
        shot("20-sidebar")
        rule.runOnUiThread { rule.activity.state.menuOpen = false; rule.activity.state.changeSettings(theme = "dark", lang = "en", digits = "en"); rule.activity.state.route = "home" }
        shot("21-home-dark-en")
        rule.runOnUiThread { rule.activity.state.changeSettings(theme = "time", lang = "bn", digits = "bn") }
        // the books survive a restart of the activity
        rule.activityRule.scenario.recreate()
        rule.waitForIdle()
        assertTrue(rule.activity.state.ledger.transactions.any { it.title == "চাল" })
    }

    @Test fun skyFollowsHourAndWeather() {
        // 2025-03-10, Dhaka local hours; the app reads the device zone, so shift by its offset
        val zone = java.util.TimeZone.getDefault()
        val midnight = 1741564800000L - zone.getOffset(1741564800000L)
        try {
            for ((name, hour, weather) in listOf(Triple("dawn", 6.3, "clear"), Triple("noon", 12.0, "fair"), Triple("dusk", 18.2, "clear"), Triple("night", 22.0, "clear"), Triple("rain", 15.0, "rain"), Triple("mist", 6.5, "mist"))) {
                SkyClock.fixedMillis = midnight + (hour * 3_600_000).toLong()
                SkyClock.fixedWeather = weather
                rule.activityRule.scenario.recreate()
                shot("30-sky-$name")
            }
        } finally {
            SkyClock.fixedMillis = null
            SkyClock.fixedWeather = null
        }
    }
}
