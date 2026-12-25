package com.hishab.app

import com.hishab.app.data.Dates
import com.hishab.app.data.I18n
import com.hishab.app.data.IconCatalog
import com.hishab.app.data.Money
import com.hishab.app.env.DayStage
import com.hishab.app.env.EnvironmentEngine
import com.hishab.app.env.Forecast
import com.hishab.app.env.Weather
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.time.ZonedDateTime
import java.time.ZoneOffset

/**
 * Port of `environment.test.ts`, `i18n.test.ts`, `icons.test.ts`, `offline.test.ts`
 * and environment/i18n assertions from `v3-enhancements.test.ts`.
 */
class EnvironmentAndI18nTest {

    @Before
    fun setup() {
        I18n.ensureLoadedForTest()
        IconCatalog.ensureLoadedForTest()
        I18n.setLang("bn")
        Money.setDigitMode("bn")
    }

    @Test
    fun i18n_displayCatAndWalletName_matchV3Enhancements() {
        assertEquals("Groceries & Bazar", I18n.displayCatName("বাজার সদাই", "en"))
        assertEquals("বাজার সদাই", I18n.displayCatName("বাজার সদাই", "bn"))
        assertEquals("Cash in Hand", I18n.displayWalletName("নগদ টাকা", "en"))
        assertEquals("আমার সঞ্চয়", I18n.displayWalletName("আমার সঞ্চয়", "en"))
        assertTrue(I18n.hasEnglish("বাকির খাতা"))
    }

    @Test
    fun banglaCalendar_2019RevisionDatesExact() {
        assertEquals("১ পৌষ ১৪৩৩ বঙ্গাব্দ", Dates.banglaDate("2026-12-16").text)
        assertEquals("১ ফাল্গুন ১৪৩২ বঙ্গাব্দ", Dates.banglaDate("2026-02-14").text)
        assertEquals("১ বৈশাখ ১৪৩৩ বঙ্গাব্দ", Dates.banglaDate("2026-04-14").text)
    }

    @Test
    fun environment_dhakaSolarWeatherContrastAnd4ThemeModes() {
        val ov1 = EnvironmentEngine.readEnvOverrides(search = "?time=06:00&weather=mist&speed=600")
        assertEquals(360, ov1.timeMinutes)
        assertEquals(Weather.MIST, ov1.weather)
        assertEquals(600.0, ov1.speed, 0.001)

        val ov2 = EnvironmentEngine.readEnvOverrides(hash = "#/?time=18:30&weather=rain")
        assertEquals(1110, ov2.timeMinutes)
        assertEquals(Weather.RAIN, ov2.weather)
        assertEquals(1.0, ov2.speed, 0.001)

        assertEquals(DayStage.DAWN, EnvironmentEngine.stageOf(5.8))
        assertEquals(DayStage.MORNING, EnvironmentEngine.stageOf(9.5))
        assertEquals(DayStage.NOON, EnvironmentEngine.stageOf(12.5))
        assertEquals(DayStage.AFTERNOON, EnvironmentEngine.stageOf(15.5))
        assertEquals(DayStage.GOLDEN, EnvironmentEngine.stageOf(17.4))
        assertEquals(DayStage.DUSK, EnvironmentEngine.stageOf(18.6))
        assertEquals(DayStage.NIGHT, EnvironmentEngine.stageOf(23.0))

        // Deterministic offline weather
        val sampleMs = ZonedDateTime.of(2026, 7, 15, 10, 0, 0, 0, ZoneOffset.UTC).toInstant().toEpochMilli()
        assertEquals(EnvironmentEngine.forecast(sampleMs), EnvironmentEngine.forecast(sampleMs))

        // Dhaka solarTime midday & midnight
        val middayMs = ZonedDateTime.of(2026, 12, 17, 12, 0, 0, 0, ZoneOffset.UTC).toInstant().toEpochMilli()
        val midday = EnvironmentEngine.solarTime(middayMs)
        assertTrue("midday skyHour=${midday.skyHour}", midday.skyHour > 10.0 && midday.skyHour < 14.0)
        assertEquals(-1.0, midday.moon, 0.001)

        val midnightMs = ZonedDateTime.of(2026, 12, 17, 23, 0, 0, 0, ZoneOffset.UTC).toInstant().toEpochMilli()
        val midnight = EnvironmentEngine.solarTime(midnightMs)
        assertTrue(midnight.moon > 0.0)

        // Light blending & 4-mode illuminate polarity
        val dayLight = EnvironmentEngine.lightFor(12.0, -1.0, Forecast(Weather.CLEAR, Weather.CLEAR, 0.0))
        val nightLight = EnvironmentEngine.lightFor(23.0, 0.5, Forecast(Weather.RAIN, Weather.RAIN, 0.0))
        assertTrue(dayLight.day > 0.9)
        assertTrue(nightLight.night > 0.9)
        assertEquals(1.0, nightLight.rainfall, 0.001)

        assertFalse(EnvironmentEngine.illuminate(dayLight, "time", false))
        assertTrue(EnvironmentEngine.illuminate(nightLight, "time", false))
        assertFalse(EnvironmentEngine.illuminate(nightLight, "light", true))
        assertTrue(EnvironmentEngine.illuminate(dayLight, "dark", false))
        assertTrue(EnvironmentEngine.illuminate(dayLight, "system", true))

        // WCAG contrast holds across all 24 hours x all 5 weather states
        for (h in 0 until 24) {
            for (w in Weather.entries) {
                val l = EnvironmentEngine.lightFor(h.toDouble(), if (h < 6 || h >= 18) 0.5 else -1.0, Forecast(w, w, 0.0))
                val pal = EnvironmentEngine.paletteFor(l, "time", false)
                assertTrue("Ink contrast >= 4.5 at h=$h w=$w", EnvironmentEngine.contrast(pal.paper, pal.ink) >= 4.5)
                assertTrue("Muted contrast >= 4.5 at h=$h w=$w", EnvironmentEngine.contrast(pal.paper, pal.muted) >= 4.5)
                assertTrue("Primary contrast >= 4.5 at h=$h w=$w", EnvironmentEngine.contrast(pal.paper, pal.primary) >= 4.5)
            }
        }
    }

    @Test
    fun icons_andOfflineBundledAssets_allExistAndNoInternetPermission() {
        assertTrue("150+ icons bundled", IconCatalog.paths.size >= 190)
        assertTrue(IconCatalog.exists("dues"))
        assertEquals("fish", IconCatalog.suggestIcon("মাছ ও মাংস"))
        assertEquals("bike", IconCatalog.suggestIcon("রিকশা ভাড়া"))

        // Verify AndroidManifest explicitly removes INTERNET permission
        val manifestCandidates = listOf(
            File("src/main/AndroidManifest.xml"),
            File("app/src/main/AndroidManifest.xml"),
            File("android/app/src/main/AndroidManifest.xml"),
        )
        val manifest = manifestCandidates.first { it.exists() }.readText()
        assertTrue("Must strip INTERNET permission", manifest.contains("""android.permission.INTERNET" tools:node="remove""""))

        // Verify all offline TTF fonts & ONNX model exist locally
        val resRoot = manifestCandidates.first { it.exists() }.parentFile
        for (rel in listOf(
            "assets/model/model_int8.onnx",
            "assets/model/vocab.json",
            "assets/intent-model.json",
            "assets/i18n-en.json",
            "assets/icons.json",
            "assets/big-tokenizer-data.json",
            "res/font/hind_siliguri_regular.ttf",
            "res/font/hind_siliguri_semibold.ttf",
            "res/font/hadi_rounded.ttf",
            "res/font/fn_kothakoli.ttf",
            "res/font/cormorant_garamond_medium.ttf",
            "res/font/cormorant_garamond_semibold.ttf",
            "res/font/tiro_bangla.ttf",
            "res/font/noto_serif_bengali.ttf",
            "res/drawable-nodpi/paper_grain.webp",
            "res/drawable-nodpi/ic_hishab_launcher.png",
        )) {
            assertTrue("Missing offline asset: $rel", File(resRoot, rel).exists())
        }
    }
}
