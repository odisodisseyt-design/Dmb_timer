package com.example.data

import com.example.domain.DateUtils
import com.example.ui.theme.AccentPalette
import com.example.ui.theme.ThemeMode
import kotlinx.coroutines.flow.Flow

class DmbRepository(
    private val preferencesStore: DmbPreferencesStore,
    private val eventDao: DmbEventDao,
    private val comradeDao: ComradeDao,
    private val dailyNoteDao: DailyNoteDao,
) {
    val settings: Flow<DmbSettings> = preferencesStore.settingsFlow
    val customEvents: Flow<List<DmbEventEntity>> = eventDao.observeAll()
    val comrades: Flow<List<ComradeEntity>> = comradeDao.observeAll()
    val dailyNotes: Flow<List<DailyNoteEntity>> = dailyNoteDao.observeAll()

    suspend fun updateDates(startMillis: Long, endMillis: Long) {
        preferencesStore.updateDates(startMillis, endMillis)
    }

    suspend fun completeOnboarding(startMillis: Long, endMillis: Long) {
        preferencesStore.completeOnboarding(startMillis, endMillis)
    }

    suspend fun updateProfile(
        soldierName: String,
        unit: String,
        rank: MilitaryRank,
        branch: ServiceBranch,
    ) {
        preferencesStore.updateProfile(soldierName, unit, rank, branch)
    }

    suspend fun updateThemeMode(mode: ThemeMode) {
        preferencesStore.updateThemeMode(mode)
    }

    suspend fun updateAccentPalette(palette: AccentPalette) {
        preferencesStore.updateAccentPalette(palette)
    }

    suspend fun updateShowSeconds(show: Boolean) {
        preferencesStore.updateShowSeconds(show)
    }

    suspend fun updateShowFunCounters(show: Boolean) {
        preferencesStore.updateShowFunCounters(show)
    }

    suspend fun updateDialStyle(style: DialStyle) {
        preferencesStore.updateDialStyle(style)
    }

    suspend fun updateAmbientEmbers(enabled: Boolean) {
        preferencesStore.updateAmbientEmbers(enabled)
    }

    suspend fun updateShowCheckInCard(show: Boolean) {
        preferencesStore.updateShowCheckInCard(show)
    }

    suspend fun updateShowVvnGameCard(show: Boolean) {
        preferencesStore.updateShowVvnGameCard(show)
    }

    suspend fun updateSilentUpdatesEnabled(enabled: Boolean) {
        preferencesStore.updateSilentUpdatesEnabled(enabled)
    }

    suspend fun updateLastSeenVersionCode(versionCode: Int) {
        preferencesStore.updateLastSeenVersionCode(versionCode)
    }

    suspend fun performDailyCheckIn() {
        preferencesStore.performDailyCheckIn()
    }

    suspend fun recordVvnGameResult(score: Int, interceptedCount: Int) {
        preferencesStore.recordVvnGameResult(score, interceptedCount)
    }

    suspend fun getEventById(id: Long): DmbEventEntity? {
        return eventDao.getById(id)
    }

    suspend fun addEvent(event: DmbEventEntity) {
        eventDao.insert(event)
    }

    suspend fun updateEvent(event: DmbEventEntity) {
        eventDao.update(event)
    }

    suspend fun deleteEvent(id: Long) {
        eventDao.deleteById(id)
    }

    suspend fun getComradeById(id: Long): ComradeEntity? {
        return comradeDao.getById(id)
    }

    suspend fun addComrade(comrade: ComradeEntity) {
        comradeDao.insert(comrade)
    }

    suspend fun updateComrade(comrade: ComradeEntity) {
        comradeDao.update(comrade)
    }

    suspend fun deleteComrade(id: Long) {
        comradeDao.deleteById(id)
    }

    suspend fun saveDailyNote(dayMillis: Long, text: String) {
        val normalized = DateUtils.startOfLocalDay(dayMillis)
        val trimmed = text.trim()
        if (trimmed.isEmpty()) {
            dailyNoteDao.deleteByDay(normalized)
        } else {
            dailyNoteDao.upsert(
                DailyNoteEntity(
                    dayMillis = normalized,
                    text = trimmed,
                    updatedAtMillis = System.currentTimeMillis(),
                )
            )
        }
    }

    suspend fun resetAll() {
        preferencesStore.resetDefaults()
        eventDao.deleteAll()
        comradeDao.deleteAll()
        dailyNoteDao.deleteAll()
    }
}
