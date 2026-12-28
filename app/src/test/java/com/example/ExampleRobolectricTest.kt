package com.example

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.example.data.GitHubUpdateManager
import com.example.data.UpdateCheckResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExampleRobolectricTest {

  @Test
  fun `read string from context`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val appName = context.getString(R.string.app_name)
    assertTrue("Expected non-blank app_name", appName.isNotBlank())
  }

  @Test
  fun `parseReleaseJson handles available dismissed upToDate and errors`() {
    val newerJson = """
      {
        "tag_name": "v1.2.0",
        "html_url": "https://github.com/odisodisseyt-design/Dmb_timer/releases/tag/v1.2.0",
        "body": "Исправления и улучшения",
        "assets": [
          {
            "name": "dmb-timer-1.2.0.apk",
            "browser_download_url": "https://github.com/odisodisseyt-design/Dmb_timer/releases/download/v1.2.0/dmb-timer-1.2.0.apk",
            "size": 12345678
          }
        ]
      }
    """.trimIndent()

    val available = GitHubUpdateManager.parseReleaseJson(newerJson, currentVersionName = "1.0", dismissedVersion = null)
    assertTrue(available is UpdateCheckResult.Available)
    assertEquals("1.2.0", (available as UpdateCheckResult.Available).info.versionName)

    val silentDismissed = GitHubUpdateManager.parseReleaseJson(newerJson, currentVersionName = "1.0", dismissedVersion = "1.2.0")
    assertTrue(silentDismissed is UpdateCheckResult.UpToDate)

    val upToDate = GitHubUpdateManager.parseReleaseJson(newerJson, currentVersionName = "1.2.0", dismissedVersion = null)
    assertTrue(upToDate is UpdateCheckResult.UpToDate)

    val badUrlJson = """{"tag_name":"v2.0","html_url":"https://evil.example/app.apk","assets":[]}"""
    assertTrue(GitHubUpdateManager.parseReleaseJson(badUrlJson, currentVersionName = "1.0", dismissedVersion = null) is UpdateCheckResult.Error)

    assertTrue(GitHubUpdateManager.parseReleaseJson("{invalid", currentVersionName = "1.0", dismissedVersion = null) is UpdateCheckResult.Error)
  }

  @Test
  fun `silent update cache persists and dismiss clears cached info`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val info = com.example.data.AppUpdateInfo(
      versionName = "99.0.0",
      changelog = "Тихое обновление",
      downloadUrl = "https://github.com/odisodisseyt-design/Dmb_timer/releases/tag/v99.0.0",
      releasePageUrl = "https://github.com/odisodisseyt-design/Dmb_timer/releases/tag/v99.0.0",
      sizeBytes = 4096L,
    )
    GitHubUpdateManager.saveCachedUpdate(context, info)
    val loaded = GitHubUpdateManager.refreshSilentStateFromPrefs(context, currentVersionName = "1.0")
    assertEquals("99.0.0", loaded.cachedUpdate?.versionName)

    GitHubUpdateManager.dismissVersion(context, "99.0.0")
    val afterDismiss = GitHubUpdateManager.refreshSilentStateFromPrefs(context, currentVersionName = "1.0")
    assertEquals(null, afterDismiss.cachedUpdate)
  }

  @Test
  fun `apk signature and release asset url validation works`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    assertTrue(GitHubUpdateManager.isAllowedGitHubUrl("https://release-assets.githubusercontent.com/some/app.apk"))
    assertTrue(GitHubUpdateManager.isApkAssetUrl("https://github.com/odisodisseyt-design/Dmb_timer/releases/download/v1.1/app.apk?token=123"))

    val tempDir = context.cacheDir
    val badFile = java.io.File(tempDir, "bad_update.apk")
    badFile.writeText("not-a-zip")
    assertTrue(!com.example.data.ApkInstaller.hasValidApkSignature(badFile))

    val validFile = java.io.File(tempDir, "valid_update.apk")
    validFile.writeBytes(byteArrayOf(0x50, 0x4B, 0x03, 0x04, 0x00))
    assertTrue(com.example.data.ApkInstaller.hasValidApkSignature(validFile))

    badFile.delete()
    validFile.delete()
  }

  @Test
  fun `dismissVersion removes cached apk files from updates directory`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val apkFile = GitHubUpdateManager.apkFileForVersion(context, "98.0.0")
    apkFile.writeBytes(byteArrayOf(0x50, 0x4B, 0x03, 0x04, 0x01))
    assertTrue(apkFile.exists())

    GitHubUpdateManager.dismissVersion(context, "98.0.0")
    assertTrue(!apkFile.exists())
  }

  @Test
  fun `isDownloadedApkValid rejects truncated or mismatched apk files`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val apkFile = java.io.File(context.cacheDir, "size_check.apk")
    apkFile.writeBytes(byteArrayOf(0x50, 0x4B, 0x03, 0x04, 0x05, 0x06))

    assertTrue(!GitHubUpdateManager.isDownloadedApkValid(apkFile, expectedSizeBytes = 100L))
    assertTrue(GitHubUpdateManager.isDownloadedApkValid(apkFile, expectedSizeBytes = 6L))
    assertTrue(GitHubUpdateManager.isDownloadedApkValid(apkFile, expectedSizeBytes = 0L))

    apkFile.delete()
  }

  @Test
  fun `shouldRunAutoSync respects cooldown and handles clock rollback`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val prefs = context.getSharedPreferences("dmb_updater_prefs", Context.MODE_PRIVATE)
    val now = 1_000_000_000L
    val interval = 6L * 60L * 60L * 1000L

    prefs.edit().remove("last_sync_millis").apply()
    assertTrue(GitHubUpdateManager.shouldRunAutoSync(context, nowMillis = now, minIntervalMillis = interval))

    prefs.edit().putLong("last_sync_millis", now - 10_000L).apply()
    assertTrue(!GitHubUpdateManager.shouldRunAutoSync(context, nowMillis = now, minIntervalMillis = interval))

    prefs.edit().putLong("last_sync_millis", now - interval).apply()
    assertTrue(GitHubUpdateManager.shouldRunAutoSync(context, nowMillis = now, minIntervalMillis = interval))

    // Clock rolled back behind lastSync
    prefs.edit().putLong("last_sync_millis", now + 60_000L).apply()
    assertTrue(GitHubUpdateManager.shouldRunAutoSync(context, nowMillis = now, minIntervalMillis = interval))
  }

  @Test
  fun `release notes trigger once per version and parse github changelog`() {
    assertTrue(!com.example.domain.ReleaseNotes.shouldShowWhatsNew(onboardingCompleted = false, lastSeenVersionCode = 0, currentVersionCode = 1))
    assertTrue(com.example.domain.ReleaseNotes.shouldShowWhatsNew(onboardingCompleted = true, lastSeenVersionCode = 0, currentVersionCode = 1))
    assertTrue(!com.example.domain.ReleaseNotes.shouldShowWhatsNew(onboardingCompleted = true, lastSeenVersionCode = 1, currentVersionCode = 1))
    assertTrue(com.example.domain.ReleaseNotes.shouldShowWhatsNew(onboardingCompleted = true, lastSeenVersionCode = 1, currentVersionCode = 2))

    val parsed = com.example.domain.ReleaseNotes.resolveForCurrentVersion(
      versionCode = 2,
      versionName = "1.1",
      githubChangelog = "- Улучшена стабильность сети\n- Добавлена новая мини-игра\n- Обновлена тема Рыцари",
    )
    assertEquals(3, parsed.highlights.size)
    assertEquals(com.example.domain.ReleaseChangeKind.STABILITY, parsed.highlights[0].kind)
    assertEquals(com.example.domain.ReleaseChangeKind.GAME, parsed.highlights[1].kind)
    assertEquals(com.example.domain.ReleaseChangeKind.THEME, parsed.highlights[2].kind)

    val context = ApplicationProvider.getApplicationContext<Context>()
    GitHubUpdateManager.saveCachedUpdate(
      context,
      com.example.data.AppUpdateInfo(
        versionName = "2.5.0",
        changelog = "- Новые темы и стабильность",
        downloadUrl = "https://github.com/odisodisseyt-design/Dmb_timer/releases/tag/v2.5.0",
        releasePageUrl = "https://github.com/odisodisseyt-design/Dmb_timer/releases/tag/v2.5.0",
        sizeBytes = 1024L,
      ),
    )
    GitHubUpdateManager.clearCachedUpdate(context)
    assertEquals(
      "- Новые темы и стабильность",
      GitHubUpdateManager.getSavedChangelogForVersion(context, "v2.5.0"),
    )
  }

  @Test
  fun `bundled mini games include kpp podryv offline assets`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    assertEquals(3, com.example.ui.components.MiniGameKind.entries.size)
    assertTrue(com.example.ui.components.hasBundledPillowfortGame(context, com.example.ui.components.ASSET_DIR_POST_VVN))
    assertTrue(com.example.ui.components.hasBundledPillowfortGame(context, com.example.ui.components.ASSET_DIR_NIGHT_WATCH))
    assertTrue(com.example.ui.components.hasBundledPillowfortGame(context, com.example.ui.components.ASSET_DIR_KPP_PODRYV))

    val kppHtml = context.assets.open("${com.example.ui.components.ASSET_DIR_KPP_PODRYV}/index.html")
      .bufferedReader()
      .use { it.readText() }
    assertTrue(kppHtml.contains("vendor/phaser.min.js"))
    assertTrue(kppHtml.contains("js/bundle.js"))
    assertTrue(!kppHtml.contains("https://"))
    context.assets.open("${com.example.ui.components.ASSET_DIR_KPP_PODRYV}/vendor/phaser.min.js").use { }
    context.assets.open("${com.example.ui.components.ASSET_DIR_KPP_PODRYV}/js/bundle.js").use { }
  }
}
