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
}
