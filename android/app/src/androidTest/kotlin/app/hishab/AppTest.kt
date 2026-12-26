package app.hishab

import android.graphics.Bitmap
import android.content.pm.PackageManager
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.platform.app.InstrumentationRegistry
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
        rule.onNodeWithContentDescription("মুনশিকে লিখুন…").performTextInput("আড়াইশ টাকার মাছ কিনলাম")
        rule.onNodeWithContentDescription("send").performClick()
        rule.waitForIdle()
        assertEquals(before, rule.activity.state.ledger.transactions.size)
        shot("22-munshi-voucher")
        rule.onNodeWithText("নিশ্চিত করুন").performScrollTo().performClick()
        rule.waitForIdle()
        assertEquals(25000L, rule.activity.state.ledger.transactions.last().amount)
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
}
