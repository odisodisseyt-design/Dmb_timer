package com.example.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import com.example.BuildConfig
import com.example.domain.ArmyNumberTrivia
import com.example.domain.ArmyQuote
import com.example.domain.DmbCalculator
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

data class AppUpdateInfo(
    val versionName: String,
    val changelog: String,
    val downloadUrl: String,
    val releasePageUrl: String,
    val sizeBytes: Long,
)

/**
 * Тихое обновление с вшитого GitHub-репозитория:
 * 1) Проверяет свежий GitHub Release и предлагает скачать подписанный APK через браузер/загрузчик.
 * 2) Загружает только изменённые лёгкие JSON-файлы контента (цитаты, красивые даты) по ETag (304 = 0 байт).
 *
 * Исполняемый код (.dex/.jar/.so) никогда не загружается динамически в соответствии с политиками Android и Google Play.
 */
object GitHubUpdateManager {

    private const val PREFS_NAME = "dmb_updater_prefs"
    private const val KEY_DISMISSED_VERSION = "dismissed_version"
    private const val KEY_ETAG_TRIVIA = "etag_trivia"
    private const val KEY_ETAG_QUOTES = "etag_quotes"

    private const val CACHE_TRIVIA_FILE = "remote_trivia.json"
    private const val CACHE_QUOTES_FILE = "remote_quotes.json"

    private const val CONNECT_TIMEOUT_MS = 6_000
    private const val READ_TIMEOUT_MS = 8_000

    private val repoSlug: String
        get() = BuildConfig.GITHUB_UPDATE_REPO.trim().trim('/')

    private val contentBranch: String
        get() = BuildConfig.GITHUB_CONTENT_BRANCH.trim().ifBlank { "main" }

    private fun isRepoConfigured(): Boolean {
        val parts = repoSlug.split('/')
        return parts.size == 2 && parts[0].isNotBlank() && parts[1].isNotBlank()
    }

    /** Применяет локально закэшированные лёгкие JSON-обновления (работает офлайн). */
    fun loadCachedContent(context: Context) {
        runCatching {
            val triviaFile = File(context.filesDir, CACHE_TRIVIA_FILE)
            if (triviaFile.exists()) {
                val parsed = parseTriviaJson(triviaFile.readText(Charsets.UTF_8))
                if (parsed.isNotEmpty()) ArmyNumberTrivia.setRemoteNicknames(parsed)
            }
        }
        runCatching {
            val quotesFile = File(context.filesDir, CACHE_QUOTES_FILE)
            if (quotesFile.exists()) {
                val parsed = parseQuotesJson(quotesFile.readText(Charsets.UTF_8))
                if (parsed.isNotEmpty()) DmbCalculator.setRemoteQuotes(parsed)
            }
        }
    }

    /** Скачивает только изменившиеся файлы контента (HTTP 304 Not Modified не расходует трафик). */
    suspend fun syncLightweightContent(context: Context) = withContext(Dispatchers.IO) {
        if (!isRepoConfigured()) return@withContext
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        syncFileWithEtag(
            url = "https://raw.githubusercontent.com/$repoSlug/$contentBranch/content/trivia.json",
            targetFile = File(context.filesDir, CACHE_TRIVIA_FILE),
            savedEtag = prefs.getString(KEY_ETAG_TRIVIA, null),
            onNewEtag = { etag -> prefs.edit().putString(KEY_ETAG_TRIVIA, etag).apply() },
            onContentUpdated = { body ->
                val parsed = parseTriviaJson(body)
                if (parsed.isNotEmpty()) ArmyNumberTrivia.setRemoteNicknames(parsed)
            },
        )

        syncFileWithEtag(
            url = "https://raw.githubusercontent.com/$repoSlug/$contentBranch/content/quotes.json",
            targetFile = File(context.filesDir, CACHE_QUOTES_FILE),
            savedEtag = prefs.getString(KEY_ETAG_QUOTES, null),
            onNewEtag = { etag -> prefs.edit().putString(KEY_ETAG_QUOTES, etag).apply() },
            onContentUpdated = { body ->
                val parsed = parseQuotesJson(body)
                if (parsed.isNotEmpty()) DmbCalculator.setRemoteQuotes(parsed)
            },
        )
    }

    /** Тихо проверяет последний релиз на GitHub и возвращает info, если доступна более новая версия. */
    suspend fun checkForAppUpdate(
        context: Context,
        currentVersionName: String = BuildConfig.VERSION_NAME,
    ): AppUpdateInfo? = withContext(Dispatchers.IO) {
        if (!isRepoConfigured()) return@withContext null

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val dismissedVersion = prefs.getString(KEY_DISMISSED_VERSION, null)

        val response = httpGet("https://api.github.com/repos/$repoSlug/releases/latest") ?: return@withContext null
        val (code, body, _) = response
        if (code !in 200..299 || body.isNullOrBlank()) return@withContext null

        runCatching {
            val json = JSONObject(body)
            val tag = json.optString("tag_name").trim().removePrefix("v").removePrefix("V")
            if (tag.isBlank() || tag == dismissedVersion) return@withContext null
            if (!isVersionNewer(candidate = tag, current = currentVersionName)) return@withContext null

            val releasePage = json.optString("html_url").trim()
            val changelog = json.optString("body").trim()
            val assets = json.optJSONArray("assets")

            var apkUrl = ""
            var apkSize = 0L
            if (assets != null) {
                for (i in 0 until assets.length()) {
                    val asset = assets.optJSONObject(i) ?: continue
                    val name = asset.optString("name").lowercase(Locale.US)
                    if (name.endsWith(".apk")) {
                        apkUrl = asset.optString("browser_download_url").trim()
                        apkSize = asset.optLong("size", 0L)
                        break
                    }
                }
            }

            val finalDownloadUrl = apkUrl.ifBlank { releasePage }
            if (!isAllowedGitHubUrl(finalDownloadUrl)) return@withContext null

            AppUpdateInfo(
                versionName = tag,
                changelog = changelog,
                downloadUrl = finalDownloadUrl,
                releasePageUrl = releasePage,
                sizeBytes = apkSize,
            )
        }.getOrNull()
    }

    fun dismissVersion(context: Context, versionName: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_DISMISSED_VERSION, versionName)
            .apply()
    }

    /** Безопасно открывает проверенную HTTPS-ссылку GitHub в браузере / системном загрузчике. */
    fun openUpdateUrl(context: Context, url: String) {
        if (!isAllowedGitHubUrl(url)) return
        runCatching {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }
    }

    private fun isAllowedGitHubUrl(url: String): Boolean {
        val lower = url.lowercase(Locale.US)
        return lower.startsWith("https://github.com/") ||
            lower.startsWith("https://objects.githubusercontent.com/") ||
            lower.startsWith("https://raw.githubusercontent.com/")
    }

    private fun syncFileWithEtag(
        url: String,
        targetFile: File,
        savedEtag: String?,
        onNewEtag: (String) -> Unit,
        onContentUpdated: (String) -> Unit,
    ) {
        val headers = if (!savedEtag.isNullOrBlank()) mapOf("If-None-Match" to savedEtag) else emptyMap()
        val response = httpGet(url, headers) ?: return
        val (code, body, newEtag) = response
        if (code == HttpURLConnection.HTTP_NOT_MODIFIED) return
        if (code in 200..299 && !body.isNullOrBlank()) {
            runCatching {
                targetFile.writeText(body, Charsets.UTF_8)
                if (!newEtag.isNullOrBlank()) onNewEtag(newEtag)
                onContentUpdated(body)
            }
        }
    }

    private fun httpGet(
        urlString: String,
        extraHeaders: Map<String, String> = emptyMap(),
    ): Triple<Int, String?, String?>? {
        return runCatching {
            val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "DmbTimerAndroid/${BuildConfig.VERSION_NAME}")
                extraHeaders.forEach { (k, v) -> setRequestProperty(k, v) }
            }
            try {
                val code = conn.responseCode
                val etag = conn.getHeaderField("ETag")
                val body = if (code in 200..299) {
                    conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                } else {
                    null
                }
                Triple(code, body, etag)
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
    }

    private fun parseTriviaJson(raw: String): Map<Long, String> {
        val obj = JSONObject(raw)
        val result = mutableMapOf<Long, String>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            val num = key.toLongOrNull() ?: continue
            val label = obj.optString(key).trim()
            if (label.isNotEmpty()) result[num] = label
        }
        return result
    }

    private fun parseQuotesJson(raw: String): List<ArmyQuote> {
        val arr = JSONArray(raw)
        return buildList(arr.length()) {
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val text = item.optString("text").trim()
                val tag = item.optString("tag").trim().ifBlank { "НАСТРОЙ ДНЯ" }
                if (text.isNotEmpty()) add(ArmyQuote(text = text, tag = tag))
            }
        }
    }

    internal fun isVersionNewer(candidate: String, current: String): Boolean {
        val cParts = candidate.replace(Regex("[^0-9.]"), "").split('.').mapNotNull { it.toIntOrNull() }
        val curParts = current.replace(Regex("[^0-9.]"), "").split('.').mapNotNull { it.toIntOrNull() }
        val maxLen = maxOf(cParts.size, curParts.size)
        for (i in 0 until maxLen) {
            val c = cParts.getOrElse(i) { 0 }
            val cur = curParts.getOrElse(i) { 0 }
            if (c != cur) return c > cur
        }
        return false
    }
}
