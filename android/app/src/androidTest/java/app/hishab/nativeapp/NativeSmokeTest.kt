package app.hishab.nativeapp

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.hishab.core.*
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class NativeSmokeTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()
    private val context get() = InstrumentationRegistry.getInstrumentation().targetContext
    @Test fun offlinePermissionAndPackagedModel() {
        @Suppress("DEPRECATION") val permissions = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions.orEmpty()
        assertFalse(permissions.contains(Manifest.permission.INTERNET))
        context.assets.openFd("model/model_int8.onnx").use { assertTrue(it.length > 10_000_000) }
        context.assets.open("art/icons.json").use { assertTrue(it.available() > 1000) }
    }
    @Test fun packagedOnnxActuallyRunsOnAndroidWithoutInternet() {
        NativeModels(context).use { models ->
            val result = models.big("আজ বাজারে ৫০০ টাকা খরচ")
            assertEquals(32, result.probs.size); assertEquals(1.0, result.probs.sum(), 0.00001)
            assertEquals("add_expense", result.intent); assertNotNull(models.lastInferenceMs)
        }
    }
    @Test fun allNinePagesNavigateAndCaptureEvidence() {
        screenshot("home")
        navItems.drop(1).forEach { item ->
            ui.onNodeWithContentDescription("সাইডবার খুলুন").performClick()
            ui.onNodeWithText(item.title, useUnmergedTree = false).performClick()
            ui.waitForIdle(); screenshot(item.route)
        }
    }
    @Test fun entryPersistsAcrossActivityRecreation() {
        ui.onNodeWithContentDescription("নতুন হিসাব").performClick()
        ui.onAllNodes(hasSetTextAction()).onFirst().performTextInput("125.50")
        ui.onNodeWithText("কী বাবদ").performTextInput("পরীক্ষার চাল")
        ui.onNodeWithText("বাজার সদাই").performScrollTo().performClick()
        ui.onNodeWithText("সংরক্ষণ করুন").performScrollTo().performClick()
        ui.waitForIdle()
        assertTrue(NativeStore(context).ledger.transactions.any { it.title == "পরীক্ষার চাল" && it.amount == 12550L })
        ui.activityRule.scenario.recreate(); ui.waitForIdle()
        assertTrue(NativeStore(context).ledger.transactions.any { it.title == "পরীক্ষার চাল" && it.amount == 12550L })
    }
    private fun screenshot(name: String) {
        val dir = context.getExternalFilesDir("screenshots")!!.apply { mkdirs() }
        InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()?.let { bitmap ->
            File(dir, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }; bitmap.recycle()
        }
    }
}