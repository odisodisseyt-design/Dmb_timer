package com.example.data

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.IntentCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileInputStream

sealed class ApkInstallLaunchResult {
    data object Started : ApkInstallLaunchResult()
    data object NeedsPermission : ApkInstallLaunchResult()
    data class Error(val message: String) : ApkInstallLaunchResult()
}

class ApkInstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val status = intent.getIntExtra(
            PackageInstaller.EXTRA_STATUS,
            PackageInstaller.STATUS_FAILURE,
        )
        val statusMessage = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty()
        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirmIntent = IntentCompat.getParcelableExtra(
                    intent,
                    Intent.EXTRA_INTENT,
                    Intent::class.java,
                )
                if (confirmIntent != null) {
                    confirmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    runCatching { context.startActivity(confirmIntent) }
                }
                GitHubUpdateManager.onInstallStatusUpdate(
                    status = status,
                    message = "Подтвердите установку обновления",
                )
            }

            PackageInstaller.STATUS_SUCCESS -> {
                GitHubUpdateManager.onInstallStatusUpdate(
                    status = status,
                    message = "Обновление установлено",
                )
            }

            PackageInstaller.STATUS_FAILURE_ABORTED -> {
                GitHubUpdateManager.onInstallStatusUpdate(
                    status = status,
                    message = "Установка отменена",
                )
            }

            else -> {
                val readable = statusMessage.ifBlank { "Не удалось установить APK (код $status)" }
                GitHubUpdateManager.onInstallStatusUpdate(
                    status = status,
                    message = readable,
                )
            }
        }
    }
}

object ApkInstaller {

    fun canRequestPackageInstalls(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    fun openInstallPermissionSettings(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        runCatching {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}"),
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }
    }

    internal fun hasValidApkSignature(file: File): Boolean {
        if (!file.exists() || file.length() < 4L) return false
        return runCatching {
            FileInputStream(file).use { input ->
                val header = ByteArray(4)
                val read = input.read(header)
                read == 4 &&
                    header[0] == 0x50.toByte() &&
                    header[1] == 0x4B.toByte() &&
                    header[2] == 0x03.toByte() &&
                    header[3] == 0x04.toByte()
            }
        }.getOrDefault(false)
    }

    suspend fun installApk(context: Context, apkFile: File): ApkInstallLaunchResult =
        withContext(Dispatchers.IO) {
            if (!canRequestPackageInstalls(context)) {
                return@withContext ApkInstallLaunchResult.NeedsPermission
            }
            if (!hasValidApkSignature(apkFile)) {
                return@withContext ApkInstallLaunchResult.Error("Файл обновления повреждён или не является APK.")
            }

            runCatching {
                val appContext = context.applicationContext
                val packageInstaller = appContext.packageManager.packageInstaller
                val params = PackageInstaller.SessionParams(
                    PackageInstaller.SessionParams.MODE_FULL_INSTALL,
                ).apply {
                    setSize(apkFile.length())
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                    }
                }
                val sessionId = packageInstaller.createSession(params)
                val session = packageInstaller.openSession(sessionId)
                try {
                    session.openWrite("base.apk", 0L, apkFile.length()).use { out ->
                        FileInputStream(apkFile).use { input ->
                            val buffer = ByteArray(16 * 1024)
                            while (true) {
                                val read = input.read(buffer)
                                if (read <= 0) break
                                out.write(buffer, 0, read)
                            }
                        }
                        session.fsync(out)
                    }

                    val receiverIntent = Intent(appContext, ApkInstallReceiver::class.java)
                    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
                    } else {
                        PendingIntent.FLAG_UPDATE_CURRENT
                    }
                    val statusIntent = PendingIntent.getBroadcast(
                        appContext,
                        sessionId,
                        receiverIntent,
                        flags,
                    )
                    session.commit(statusIntent.intentSender)
                } catch (t: Throwable) {
                    runCatching { session.abandon() }
                    throw t
                } finally {
                    session.close()
                }
                ApkInstallLaunchResult.Started
            }.getOrElse { error ->
                ApkInstallLaunchResult.Error(
                    error.localizedMessage ?: "Ошибка запуска установки APK",
                )
            }
        }
}
