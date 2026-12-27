package com.example.data

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import com.example.BuildConfig
import com.example.domain.ArmyNumberTrivia
import com.example.domain.ArmyQuote
import com.example.domain.DmbCalculator
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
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

sealed class UpdateCheckResult {
    data class Available(val info: AppUpdateInfo) : UpdateCheckResult()
    data object UpToDate : UpdateCheckResult()
    data class Error(val message: String) : UpdateCheckResult()
}

data class SilentUpdateState(
    val lastSyncMillis: Long = 0L,
    val cachedUpdate: AppUpdateInfo? = null,
    val downloadedApkPath: String? = null,
    val isDownloading: Boolean = false,
    val downloadProgress: Float? = null,
    val installStatusMessage: String? = null,
    val installStatusIsError: Boolean = false,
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
    private const val KEY_AUTO_PROMPTED_VERSION = "auto_prompted_version"
    private const val KEY_ETAG_TRIVIA = "etag_trivia"
    private const val KEY_ETAG_QUOTES = "etag_quotes"
    private const val KEY_LAST_SYNC_MILLIS = "last_sync_millis"
    private const val KEY_CACHED_VERSION = "cached_update_version"
    private const val KEY_CACHED_CHANGELOG = "cached_update_changelog"
    private const val KEY_CACHED_DOWNLOAD_URL = "cached_update_download_url"
    private const val KEY_CACHED_RELEASE_URL = "cached_update_release_url"
    private const val KEY_CACHED_SIZE_BYTES = "cached_update_size_bytes"
    private const val KEY_LAST_CHANGELOG_VERSION = "last_changelog_version"
    private const val KEY_LAST_CHANGELOG_TEXT = "last_changelog_text"

    private const val CACHE_TRIVIA_FILE = "remote_trivia.json"
    private const val CACHE_QUOTES_FILE = "remote_quotes.json"
    private const val UPDATES_SUBDIR = "updates"

    private const val CONNECT_TIMEOUT_MS = 6_000
    private const val READ_TIMEOUT_MS = 12_000
    private const val MAX_APK_BYTES = 120L * 1024L * 1024L
    private const val AUTO_SYNC_MIN_INTERVAL_MS = 6L * 60L * 60L * 1000L

    private val downloadMutex = Mutex()
    private val _silentUpdateState = MutableStateFlow(SilentUpdateState())
    val silentUpdateState: StateFlow<SilentUpdateState> = _silentUpdateState.asStateFlow()

    private val repoSlug: String
        get() = BuildConfig.GITHUB_UPDATE_REPO.trim().trim('/')

    private val contentBranch: String
        get() = BuildConfig.GITHUB_CONTENT_BRANCH.trim().ifBlank { "main" }

    private fun isRepoConfigured(): Boolean {
        val parts = repoSlug.split('/')
        return parts.size == 2 && parts[0].isNotBlank() && parts[1].isNotBlank()
    }

    /** Применяет локально закэшированные лёгкие JSON-обновления и статус тихой проверки (работает офлайн). */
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
        refreshSilentStateFromPrefs(context)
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
            validateAndApply = { body ->
                val parsed = parseTriviaJson(body)
                if (parsed.isNotEmpty()) {
                    ArmyNumberTrivia.setRemoteNicknames(parsed)
                    true
                } else {
                    false
                }
            },
        )

        syncFileWithEtag(
            url = "https://raw.githubusercontent.com/$repoSlug/$contentBranch/content/quotes.json",
            targetFile = File(context.filesDir, CACHE_QUOTES_FILE),
            savedEtag = prefs.getString(KEY_ETAG_QUOTES, null),
            onNewEtag = { etag -> prefs.edit().putString(KEY_ETAG_QUOTES, etag).apply() },
            validateAndApply = { body ->
                val parsed = parseQuotesJson(body)
                if (parsed.isNotEmpty()) {
                    DmbCalculator.setRemoteQuotes(parsed)
                    true
                } else {
                    false
                }
            },
        )
    }

    /** Тихо проверяет последний релиз на GitHub и возвращает info, если доступна более новая версия. */
    suspend fun checkForAppUpdate(
        context: Context,
        currentVersionName: String = BuildConfig.VERSION_NAME,
    ): AppUpdateInfo? {
        return (checkForAppUpdateDetailed(
            context = context,
            currentVersionName = currentVersionName,
            ignoreDismissed = false,
        ) as? UpdateCheckResult.Available)?.info
    }

    /** Проверяет, пора ли запускать автосинхронизацию при старте приложения (защита от лишних запросов к GitHub). */
    internal fun shouldRunAutoSync(
        context: Context,
        nowMillis: Long = System.currentTimeMillis(),
        minIntervalMillis: Long = AUTO_SYNC_MIN_INTERVAL_MS,
    ): Boolean {
        val lastSync = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getLong(KEY_LAST_SYNC_MILLIS, 0L)
        if (lastSync <= 0L || nowMillis < lastSync) return true
        return (nowMillis - lastSync) >= minIntervalMillis
    }

    /** Полный тихий цикл фонового обновления: лёгкие JSON + проверка релиза + тихая предзагрузка APK. */
    suspend fun runSilentCycle(
        context: Context,
        currentVersionName: String = BuildConfig.VERSION_NAME,
    ): SilentUpdateState = withContext(Dispatchers.IO) {
        syncLightweightContent(context)
        val result = checkForAppUpdateDetailed(
            context = context,
            currentVersionName = currentVersionName,
            ignoreDismissed = false,
        )
        val now = System.currentTimeMillis()
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putLong(KEY_LAST_SYNC_MILLIS, now).apply()
        when (result) {
            is UpdateCheckResult.Available -> {
                saveCachedUpdate(context, result.info)
                if (isApkAssetUrl(result.info.downloadUrl)) {
                    downloadApkIfNeeded(context, result.info)
                }
            }
            UpdateCheckResult.UpToDate -> {
                clearCachedUpdate(context)
                cleanupOldApks(context, keepFile = null)
            }
            is UpdateCheckResult.Error -> Unit
        }
        refreshSilentStateFromPrefs(context, currentVersionName)
    }

    /** Подробная проверка обновлений для ручного запуска с понятным статусом результата. */
    suspend fun checkForAppUpdateDetailed(
        context: Context,
        currentVersionName: String = BuildConfig.VERSION_NAME,
        ignoreDismissed: Boolean = true,
    ): UpdateCheckResult = withContext(Dispatchers.IO) {
        if (!isRepoConfigured()) {
            return@withContext UpdateCheckResult.Error("Репозиторий обновлений не настроен.")
        }

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val dismissedVersion = if (ignoreDismissed) {
            null
        } else {
            prefs.getString(KEY_DISMISSED_VERSION, null)
        }

        val response = httpGet("https://api.github.com/repos/$repoSlug/releases/latest")
            ?: return@withContext UpdateCheckResult.Error("Нет соединения с GitHub. Проверь интернет.")
        val (code, body, _) = response
        when (code) {
            in 200..299 -> {
                if (body.isNullOrBlank()) {
                    return@withContext UpdateCheckResult.Error("Получен пустой ответ от GitHub.")
                }
                val parsed = parseReleaseJson(
                    body = body,
                    currentVersionName = currentVersionName,
                    dismissedVersion = dismissedVersion,
                )
                if (parsed is UpdateCheckResult.Available) {
                    prefs.edit().putLong(KEY_LAST_SYNC_MILLIS, System.currentTimeMillis()).apply()
                    saveCachedUpdate(context, parsed.info)
                    refreshSilentStateFromPrefs(context, currentVersionName)
                } else if (parsed is UpdateCheckResult.UpToDate) {
                    prefs.edit().putLong(KEY_LAST_SYNC_MILLIS, System.currentTimeMillis()).apply()
                    clearCachedUpdate(context)
                    refreshSilentStateFromPrefs(context, currentVersionName)
                }
                parsed
            }
            HttpURLConnection.HTTP_NOT_FOUND -> {
                UpdateCheckResult.Error("Опубликованных релизов на GitHub пока нет.")
            }
            HttpURLConnection.HTTP_FORBIDDEN, 429 -> {
                UpdateCheckResult.Error("Превышен лимит запросов GitHub. Попробуй позже.")
            }
            else -> {
                UpdateCheckResult.Error("Ошибка проверки обновлений (код $code).")
            }
        }
    }

    internal fun parseReleaseJson(
        body: String,
        currentVersionName: String,
        dismissedVersion: String?,
    ): UpdateCheckResult {
        return runCatching {
            val json = JSONObject(body)
            val tag = json.optString("tag_name").trim().removePrefix("v").removePrefix("V")
            if (tag.isBlank()) {
                return@runCatching UpdateCheckResult.Error("Не удалось определить версию релиза.")
            }
            if (!isVersionNewer(candidate = tag, current = currentVersionName)) {
                return@runCatching UpdateCheckResult.UpToDate
            }
            if (tag == dismissedVersion) {
                return@runCatching UpdateCheckResult.UpToDate
            }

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
            if (!isAllowedGitHubUrl(finalDownloadUrl)) {
                return@runCatching UpdateCheckResult.Error("Небезопасная ссылка на обновление.")
            }

            UpdateCheckResult.Available(
                AppUpdateInfo(
                    versionName = tag,
                    changelog = changelog,
                    downloadUrl = finalDownloadUrl,
                    releasePageUrl = releasePage,
                    sizeBytes = apkSize,
                )
            )
        }.getOrElse {
            UpdateCheckResult.Error("Не удалось прочитать данные о релизе.")
        }
    }

    fun dismissVersion(context: Context, versionName: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_DISMISSED_VERSION, versionName)
            .apply()
        clearCachedUpdate(context)
        cleanupOldApks(context, keepFile = null)
        refreshSilentStateFromPrefs(context)
    }

    internal fun saveCachedUpdate(context: Context, info: AppUpdateInfo) {
        if (!isAllowedGitHubUrl(info.downloadUrl)) return
        val editor = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_CACHED_VERSION, info.versionName)
            .putString(KEY_CACHED_CHANGELOG, info.changelog)
            .putString(KEY_CACHED_DOWNLOAD_URL, info.downloadUrl)
            .putString(KEY_CACHED_RELEASE_URL, info.releasePageUrl)
            .putLong(KEY_CACHED_SIZE_BYTES, info.sizeBytes)
        if (info.changelog.isNotBlank()) {
            editor
                .putString(KEY_LAST_CHANGELOG_VERSION, info.versionName)
                .putString(KEY_LAST_CHANGELOG_TEXT, info.changelog)
        }
        editor.apply()
    }

    fun getSavedChangelogForVersion(context: Context, versionName: String): String? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val savedVersion = prefs.getString(KEY_LAST_CHANGELOG_VERSION, null)?.trim()
            ?.removePrefix("v")?.removePrefix("V")
        val targetVersion = versionName.trim().removePrefix("v").removePrefix("V")
        return if (savedVersion == targetVersion) {
            prefs.getString(KEY_LAST_CHANGELOG_TEXT, null)?.takeIf { it.isNotBlank() }
        } else {
            null
        }
    }

    internal fun clearCachedUpdate(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_CACHED_VERSION)
            .remove(KEY_CACHED_CHANGELOG)
            .remove(KEY_CACHED_DOWNLOAD_URL)
            .remove(KEY_CACHED_RELEASE_URL)
            .remove(KEY_CACHED_SIZE_BYTES)
            .apply()
    }

    internal fun updatesDir(context: Context): File =
        File(context.cacheDir, UPDATES_SUBDIR).apply { mkdirs() }

    internal fun apkFileForVersion(context: Context, versionName: String): File {
        val safeName = versionName.trim().replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "latest" }
        return File(updatesDir(context), "dmb_timer_$safeName.apk")
    }

    internal fun isApkAssetUrl(url: String): Boolean {
        return url.trim()
            .substringBefore('?')
            .substringBefore('#')
            .lowercase(Locale.US)
            .endsWith(".apk")
    }

    internal fun isDownloadedApkValid(file: File, expectedSizeBytes: Long): Boolean {
        if (!ApkInstaller.hasValidApkSignature(file)) return false
        if (expectedSizeBytes > 0L && file.length() != expectedSizeBytes) return false
        return true
    }

    internal fun isCachedApkReady(context: Context, info: AppUpdateInfo): File? {
        if (!isApkAssetUrl(info.downloadUrl)) return null
        val file = apkFileForVersion(context, info.versionName)
        if (!isDownloadedApkValid(file, info.sizeBytes)) return null
        return file
    }

    internal fun cleanupOldApks(context: Context, keepFile: File?) {
        runCatching {
            val dir = updatesDir(context)
            dir.listFiles()?.forEach { candidate ->
                if (keepFile == null || candidate.absolutePath != keepFile.absolutePath) {
                    candidate.delete()
                }
            }
        }
    }

    suspend fun downloadApkIfNeeded(context: Context, info: AppUpdateInfo): File? =
        withContext(Dispatchers.IO) {
            if (!isApkAssetUrl(info.downloadUrl) || !isAllowedGitHubUrl(info.downloadUrl)) {
                return@withContext null
            }
            downloadMutex.withLock {
                val target = apkFileForVersion(context, info.versionName)
                isCachedApkReady(context, info)?.let { ready ->
                    cleanupOldApks(context, ready)
                    return@withLock ready
                }

                val tmpFile = File(updatesDir(context), "${target.name}.tmp")
                _silentUpdateState.update {
                it.copy(
                    isDownloading = true,
                    downloadProgress = 0f,
                    installStatusMessage = null,
                    installStatusIsError = false,
                )
            }

            val downloaded = runCatching {
                var currentUrl = info.downloadUrl.trim()
                var finalConn: HttpURLConnection? = null
                for (hop in 0 until 5) {
                    if (!isAllowedGitHubUrl(currentUrl)) return@runCatching false
                    val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                        instanceFollowRedirects = false
                        requestMethod = "GET"
                        connectTimeout = CONNECT_TIMEOUT_MS
                        readTimeout = READ_TIMEOUT_MS
                        setRequestProperty("User-Agent", "DmbTimerAndroid/${BuildConfig.VERSION_NAME}")
                    }
                    val code = conn.responseCode
                    if (code in 300..399) {
                        val location = conn.getHeaderField("Location")?.trim()
                        conn.disconnect()
                        if (location.isNullOrBlank()) return@runCatching false
                        currentUrl = URL(URL(currentUrl), location).toString()
                        continue
                    }
                    finalConn = conn
                    break
                }

                val conn = finalConn ?: return@runCatching false
                try {
                    if (conn.responseCode !in 200..299) return@runCatching false
                    val totalBytes = conn.contentLengthLong.takeIf { it > 0L } ?: info.sizeBytes
                    if (totalBytes > MAX_APK_BYTES) return@runCatching false

                    conn.inputStream.use { input ->
                        FileOutputStream(tmpFile).use { output ->
                            val buf = ByteArray(16 * 1024)
                            var downloadedBytes = 0L
                            var lastProgressUpdate = 0L
                            while (true) {
                                val read = input.read(buf)
                                if (read <= 0) break
                                downloadedBytes += read
                                if (downloadedBytes > MAX_APK_BYTES) return@runCatching false
                                output.write(buf, 0, read)
                                if (totalBytes > 0L && downloadedBytes - lastProgressUpdate >= 64 * 1024) {
                                    lastProgressUpdate = downloadedBytes
                                    val fraction = (downloadedBytes.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f)
                                    _silentUpdateState.update { it.copy(downloadProgress = fraction) }
                                }
                            }
                        }
                    }

                    if (!isDownloadedApkValid(tmpFile, info.sizeBytes)) {
                        tmpFile.delete()
                        return@runCatching false
                    }
                    if (target.exists()) target.delete()
                    val moved = tmpFile.renameTo(target)
                    if (!moved) {
                        tmpFile.copyTo(target, overwrite = true)
                        tmpFile.delete()
                    }
                    true
                } finally {
                    conn.disconnect()
                }
            }.getOrDefault(false)

            if (!downloaded) {
                tmpFile.delete()
            } else {
                cleanupOldApks(context, target)
            }
            _silentUpdateState.update {
                it.copy(isDownloading = false, downloadProgress = null)
            }
            refreshSilentStateFromPrefs(context)
            if (downloaded && target.exists()) target else null
            }
        }

    suspend fun downloadAndInstallUpdate(
        context: Context,
        info: AppUpdateInfo,
    ): ApkInstallLaunchResult {
        if (!isApkAssetUrl(info.downloadUrl)) {
            openUpdateUrl(context, info.downloadUrl)
            return ApkInstallLaunchResult.Started
        }
        val apkFile = downloadApkIfNeeded(context, info)
            ?: return ApkInstallLaunchResult.Error("Не удалось скачать APK обновления. Проверь интернет.")
        val result = ApkInstaller.installApk(context, apkFile)
        when (result) {
            ApkInstallLaunchResult.Started -> {
                _silentUpdateState.update {
                    it.copy(
                        installStatusMessage = "Подготовка установки…",
                        installStatusIsError = false,
                    )
                }
            }
            ApkInstallLaunchResult.NeedsPermission -> {
                _silentUpdateState.update {
                    it.copy(
                        installStatusMessage = "Разрешите установку обновлений из этого приложения",
                        installStatusIsError = true,
                    )
                }
            }
            is ApkInstallLaunchResult.Error -> {
                _silentUpdateState.update {
                    it.copy(
                        installStatusMessage = result.message,
                        installStatusIsError = true,
                    )
                }
            }
        }
        return result
    }

    internal fun shouldAutoPromptInstall(context: Context, versionName: String): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(KEY_AUTO_PROMPTED_VERSION, null) != versionName
    }

    internal fun markAutoPromptedInstall(context: Context, versionName: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_AUTO_PROMPTED_VERSION, versionName)
            .apply()
    }

    internal fun onInstallStatusUpdate(status: Int, message: String) {
        val isError = status != PackageInstaller.STATUS_SUCCESS &&
            status != PackageInstaller.STATUS_PENDING_USER_ACTION
        _silentUpdateState.update {
            it.copy(
                installStatusMessage = message,
                installStatusIsError = isError,
            )
        }
    }

    internal fun refreshSilentStateFromPrefs(
        context: Context,
        currentVersionName: String = BuildConfig.VERSION_NAME,
    ): SilentUpdateState {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val lastSync = prefs.getLong(KEY_LAST_SYNC_MILLIS, 0L)
        val version = prefs.getString(KEY_CACHED_VERSION, null).orEmpty()
        val downloadUrl = prefs.getString(KEY_CACHED_DOWNLOAD_URL, null).orEmpty()
        val dismissed = prefs.getString(KEY_DISMISSED_VERSION, null)
        val cached = if (
            version.isNotBlank() &&
            version != dismissed &&
            isVersionNewer(candidate = version, current = currentVersionName) &&
            isAllowedGitHubUrl(downloadUrl)
        ) {
            AppUpdateInfo(
                versionName = version,
                changelog = prefs.getString(KEY_CACHED_CHANGELOG, null).orEmpty(),
                downloadUrl = downloadUrl,
                releasePageUrl = prefs.getString(KEY_CACHED_RELEASE_URL, null).orEmpty(),
                sizeBytes = prefs.getLong(KEY_CACHED_SIZE_BYTES, 0L),
            )
        } else {
            if (version.isNotBlank()) clearCachedUpdate(context)
            null
        }
        val readyFile = cached?.let { isCachedApkReady(context, it) }
        val prev = _silentUpdateState.value
        val state = prev.copy(
            lastSyncMillis = lastSync,
            cachedUpdate = cached,
            downloadedApkPath = readyFile?.absolutePath,
        )
        _silentUpdateState.value = state
        return state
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

    internal fun isAllowedGitHubUrl(url: String): Boolean {
        return runCatching {
            val uri = java.net.URI(url.trim())
            val scheme = uri.scheme?.lowercase(Locale.US)
            val host = uri.host?.lowercase(Locale.US)
            scheme == "https" && host in setOf(
                "github.com",
                "objects.githubusercontent.com",
                "release-assets.githubusercontent.com",
                "raw.githubusercontent.com",
                "codeload.github.com",
            )
        }.getOrDefault(false)
    }

    private fun syncFileWithEtag(
        url: String,
        targetFile: File,
        savedEtag: String?,
        onNewEtag: (String) -> Unit,
        validateAndApply: (String) -> Boolean,
    ) {
        val headers = if (!savedEtag.isNullOrBlank()) mapOf("If-None-Match" to savedEtag) else emptyMap()
        val response = httpGet(url, headers, acceptHeader = "application/json") ?: return
        val (code, body, newEtag) = response
        if (code == HttpURLConnection.HTTP_NOT_MODIFIED) return
        if (code in 200..299 && !body.isNullOrBlank()) {
            runCatching {
                if (validateAndApply(body)) {
                    targetFile.writeText(body, Charsets.UTF_8)
                    if (!newEtag.isNullOrBlank()) onNewEtag(newEtag)
                }
            }
        }
    }

    private fun httpGet(
        urlString: String,
        extraHeaders: Map<String, String> = emptyMap(),
        acceptHeader: String = "application/vnd.github+json",
    ): Triple<Int, String?, String?>? {
        return runCatching {
            val maxBytes = 512 * 1024
            val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                setRequestProperty("Accept", acceptHeader)
                setRequestProperty("User-Agent", "DmbTimerAndroid/${BuildConfig.VERSION_NAME}")
                extraHeaders.forEach { (k, v) -> setRequestProperty(k, v) }
            }
            try {
                val code = conn.responseCode
                val etag = conn.getHeaderField("ETag")
                val body = if (code in 200..299) {
                    conn.inputStream.use { stream ->
                        val out = java.io.ByteArrayOutputStream()
                        val buf = ByteArray(8192)
                        var total = 0
                        while (true) {
                            val read = stream.read(buf)
                            if (read <= 0) break
                            total += read
                            if (total > maxBytes) return@runCatching null
                            out.write(buf, 0, read)
                        }
                        out.toString(Charsets.UTF_8.name())
                    }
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
        fun parseNumeric(raw: String): List<Int> {
            return raw.trim()
                .removePrefix("v")
                .removePrefix("V")
                .substringBefore('-')
                .substringBefore('+')
                .split('.')
                .mapNotNull { part -> part.trim().toIntOrNull() }
        }
        val cParts = parseNumeric(candidate)
        val curParts = parseNumeric(current)
        if (cParts.isEmpty()) return false
        val maxLen = maxOf(cParts.size, curParts.size)
        for (i in 0 until maxLen) {
            val c = cParts.getOrElse(i) { 0 }
            val cur = curParts.getOrElse(i) { 0 }
            if (c != cur) return c > cur
        }
        return false
    }
}
