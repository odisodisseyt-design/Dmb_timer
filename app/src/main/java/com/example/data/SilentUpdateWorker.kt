package com.example.data

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Фоновый WorkManager-воркер бесшумных обновлений:
 * - Загружает обновлённый контент (цитаты, армейские факты) по ETag без лишнего трафика.
 * - Тихо проверяет новые релизы на GitHub, кэширует статус и предзагружает подписанный APK без всплывающих окон.
 * - Установка выполняется внутри приложения только через системный PackageInstaller с подтверждением пользователя.
 */
class SilentUpdateWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        GitHubUpdateManager.loadCachedContent(applicationContext)
        GitHubUpdateManager.runSilentCycle(applicationContext)
        return Result.success()
    }
}

object SilentUpdateScheduler {
    internal const val UNIQUE_WORK_NAME = "dmb_silent_update_sync"

    fun syncSchedule(context: Context, enabled: Boolean) {
        val workManager = WorkManager.getInstance(context.applicationContext)
        if (!enabled) {
            workManager.cancelUniqueWork(UNIQUE_WORK_NAME)
            return
        }
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val request = PeriodicWorkRequestBuilder<SilentUpdateWorker>(12, TimeUnit.HOURS)
            .setConstraints(constraints)
            .build()
        workManager.enqueueUniquePeriodicWork(
            UNIQUE_WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            request,
        )
    }
}
