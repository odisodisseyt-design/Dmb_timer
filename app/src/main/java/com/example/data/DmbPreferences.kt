package com.example.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.example.BuildConfig
import com.example.domain.DateUtils
import com.example.ui.theme.AccentPalette
import com.example.ui.theme.ThemeMode
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dmbDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "dmb_preferences"
)

enum class MilitaryRank(val displayName: String) {
    PRIVATE("Рядовой"),
    CORPORAL("Ефрейтор"),
    JR_SERGEANT("Мл. сержант"),
    SERGEANT("Сержант"),
    SR_SERGEANT("Ст. сержант"),
    SEAMAN("Матрос"),
    SR_SEAMAN("Ст. матрос"),
}

enum class ServiceBranch(val displayName: String, val shortLabel: String) {
    GROUND("Сухопутные войска", "СВ"),
    AIRBORNE("ВДВ", "ВДВ"),
    NAVY("ВМФ", "ВМФ"),
    AEROSPACE("ВКС", "ВКС"),
    STRATEGIC("РВСН", "РВСН"),
    GUARD("Росгвардия", "РГ"),
    BORDER("Погранвойска", "ПВ"),
}

enum class DialStyle(val label: String) {
    CHRONO("Хронограф"),
    RADAR("Радар"),
    SEGMENTS("Шкала"),
}

data class DmbSettings(
    val startDateMillis: Long = DateUtils.defaultStartMillis(),
    val endDateMillis: Long = DateUtils.defaultEndMillis(),
    val soldierName: String = "",
    val unit: String = "",
    val rank: MilitaryRank = MilitaryRank.PRIVATE,
    val branch: ServiceBranch = ServiceBranch.GROUND,
    val themeMode: ThemeMode = ThemeMode.DARK,
    val accentPalette: AccentPalette = AccentPalette.defaultPalette,
    val showSeconds: Boolean = true,
    val showFunCounters: Boolean = true,
    val oathDayOffset: Int = 30,
    val dialStyle: DialStyle = DialStyle.CHRONO,
    val ambientEmbers: Boolean = false,
    val showCheckInCard: Boolean = true,
    val showVvnGameCard: Boolean = true,
    val checkInLastDayMillis: Long = 0L,
    val checkInStreak: Int = 0,
    val checkInBestStreak: Int = 0,
    val checkInHistoryDays: Set<Long> = emptySet(),
    val vvnBestScore: Int = 0,
    val vvnTotalIntercepted: Int = 0,
    val silentUpdatesEnabled: Boolean = true,
    val lastSeenVersionCode: Int = 0,
    val onboardingCompleted: Boolean = false,
)

class DmbPreferencesStore(private val context: Context) {
    private object Keys {
        val START_DATE = longPreferencesKey("start_date_millis")
        val END_DATE = longPreferencesKey("end_date_millis")
        val SOLDIER_NAME = stringPreferencesKey("soldier_name")
        val UNIT = stringPreferencesKey("unit")
        val RANK = stringPreferencesKey("rank")
        val BRANCH = stringPreferencesKey("branch")
        val THEME_MODE = stringPreferencesKey("theme_mode")
        val ACCENT_PALETTE = stringPreferencesKey("accent_palette")
        val SHOW_SECONDS = booleanPreferencesKey("show_seconds")
        val SHOW_FUN_COUNTERS = booleanPreferencesKey("show_fun_counters")
        val DIAL_STYLE = stringPreferencesKey("dial_style")
        val AMBIENT_EMBERS = booleanPreferencesKey("ambient_embers")
        val SHOW_CHECK_IN_CARD = booleanPreferencesKey("show_check_in_card")
        val SHOW_VVN_GAME_CARD = booleanPreferencesKey("show_vvn_game_card")
        val CHECK_IN_LAST_DAY = longPreferencesKey("check_in_last_day")
        val CHECK_IN_STREAK = intPreferencesKey("check_in_streak")
        val CHECK_IN_BEST_STREAK = intPreferencesKey("check_in_best_streak")
        val CHECK_IN_HISTORY_CSV = stringPreferencesKey("check_in_history_csv")
        val VVN_BEST_SCORE = intPreferencesKey("vvn_best_score")
        val VVN_TOTAL_INTERCEPTED = intPreferencesKey("vvn_total_intercepted")
        val SILENT_UPDATES_ENABLED = booleanPreferencesKey("silent_updates_enabled")
        val LAST_SEEN_VERSION_CODE = intPreferencesKey("last_seen_version_code")
        val ONBOARDING_COMPLETED = booleanPreferencesKey("onboarding_completed")
    }

    val settingsFlow: Flow<DmbSettings> = context.dmbDataStore.data.map { prefs ->
        val defaultStart = DateUtils.defaultStartMillis()
        val defaultEnd = DateUtils.defaultEndMillis()
        DmbSettings(
            startDateMillis = prefs[Keys.START_DATE] ?: defaultStart,
            endDateMillis = prefs[Keys.END_DATE] ?: defaultEnd,
            soldierName = prefs[Keys.SOLDIER_NAME].orEmpty(),
            unit = prefs[Keys.UNIT].orEmpty(),
            rank = prefs[Keys.RANK]
                ?.let { raw -> MilitaryRank.entries.find { it.name == raw } }
                ?: MilitaryRank.PRIVATE,
            branch = prefs[Keys.BRANCH]
                ?.let { raw -> ServiceBranch.entries.find { it.name == raw } }
                ?: ServiceBranch.GROUND,
            themeMode = prefs[Keys.THEME_MODE]
                ?.let { raw -> ThemeMode.entries.find { it.name == raw } }
                ?: ThemeMode.DARK,
            accentPalette = prefs[Keys.ACCENT_PALETTE]
                ?.let { raw -> AccentPalette.readyEntries.find { it.name == raw } }
                ?: AccentPalette.defaultPalette,
            showSeconds = prefs[Keys.SHOW_SECONDS] ?: true,
            showFunCounters = prefs[Keys.SHOW_FUN_COUNTERS] ?: true,
            dialStyle = prefs[Keys.DIAL_STYLE]
                ?.let { raw -> DialStyle.entries.find { it.name == raw } }
                ?: DialStyle.CHRONO,
            ambientEmbers = prefs[Keys.AMBIENT_EMBERS] ?: false,
            showCheckInCard = prefs[Keys.SHOW_CHECK_IN_CARD] ?: true,
            showVvnGameCard = prefs[Keys.SHOW_VVN_GAME_CARD] ?: true,
            checkInLastDayMillis = prefs[Keys.CHECK_IN_LAST_DAY] ?: 0L,
            checkInStreak = prefs[Keys.CHECK_IN_STREAK] ?: 0,
            checkInBestStreak = prefs[Keys.CHECK_IN_BEST_STREAK] ?: 0,
            checkInHistoryDays = prefs[Keys.CHECK_IN_HISTORY_CSV]
                .orEmpty()
                .split(',')
                .mapNotNull { it.toLongOrNull() }
                .toSet(),
            vvnBestScore = prefs[Keys.VVN_BEST_SCORE] ?: 0,
            vvnTotalIntercepted = prefs[Keys.VVN_TOTAL_INTERCEPTED] ?: 0,
            silentUpdatesEnabled = prefs[Keys.SILENT_UPDATES_ENABLED] ?: true,
            lastSeenVersionCode = prefs[Keys.LAST_SEEN_VERSION_CODE] ?: 0,
            onboardingCompleted = prefs[Keys.ONBOARDING_COMPLETED]
                ?: (prefs[Keys.START_DATE] != null || prefs[Keys.END_DATE] != null),
        )
    }

    suspend fun updateDates(startMillis: Long, endMillis: Long) {
        context.dmbDataStore.edit { prefs ->
            prefs[Keys.START_DATE] = DateUtils.startOfLocalDay(startMillis)
            prefs[Keys.END_DATE] = DateUtils.startOfLocalDay(endMillis)
        }
    }

    suspend fun completeOnboarding(startMillis: Long, endMillis: Long) {
        context.dmbDataStore.edit { prefs ->
            prefs[Keys.START_DATE] = DateUtils.startOfLocalDay(startMillis)
            prefs[Keys.END_DATE] = DateUtils.startOfLocalDay(endMillis)
            prefs[Keys.ONBOARDING_COMPLETED] = true
            prefs[Keys.LAST_SEEN_VERSION_CODE] = BuildConfig.VERSION_CODE
        }
    }

    suspend fun updateProfile(
        soldierName: String,
        unit: String,
        rank: MilitaryRank,
        branch: ServiceBranch,
    ) {
        context.dmbDataStore.edit { prefs ->
            prefs[Keys.SOLDIER_NAME] = soldierName.trim()
            prefs[Keys.UNIT] = unit.trim()
            prefs[Keys.RANK] = rank.name
            prefs[Keys.BRANCH] = branch.name
        }
    }

    suspend fun updateThemeMode(mode: ThemeMode) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.THEME_MODE] = mode.name }
    }

    suspend fun updateAccentPalette(palette: AccentPalette) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.ACCENT_PALETTE] = palette.name }
    }

    suspend fun updateShowSeconds(show: Boolean) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.SHOW_SECONDS] = show }
    }

    suspend fun updateShowFunCounters(show: Boolean) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.SHOW_FUN_COUNTERS] = show }
    }

    suspend fun updateDialStyle(style: DialStyle) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.DIAL_STYLE] = style.name }
    }

    suspend fun updateAmbientEmbers(enabled: Boolean) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.AMBIENT_EMBERS] = enabled }
    }

    suspend fun updateShowCheckInCard(show: Boolean) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.SHOW_CHECK_IN_CARD] = show }
    }

    suspend fun updateShowVvnGameCard(show: Boolean) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.SHOW_VVN_GAME_CARD] = show }
    }

    suspend fun updateSilentUpdatesEnabled(enabled: Boolean) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.SILENT_UPDATES_ENABLED] = enabled }
    }

    suspend fun updateLastSeenVersionCode(versionCode: Int) {
        context.dmbDataStore.edit { prefs -> prefs[Keys.LAST_SEEN_VERSION_CODE] = versionCode }
    }

    suspend fun performDailyCheckIn(todayMillis: Long = System.currentTimeMillis()) {
        val today = DateUtils.startOfLocalDay(todayMillis)
        context.dmbDataStore.edit { prefs ->
            val lastDay = prefs[Keys.CHECK_IN_LAST_DAY] ?: 0L
            if (lastDay == today) return@edit

            val currentStreak = prefs[Keys.CHECK_IN_STREAK] ?: 0
            val daysSinceLast = if (lastDay == 0L) Long.MAX_VALUE else DateUtils.daysBetween(lastDay, today)
            if (daysSinceLast <= 0L) return@edit
            val newStreak = if (daysSinceLast == 1L) currentStreak + 1 else 1
            val newBest = maxOf(prefs[Keys.CHECK_IN_BEST_STREAK] ?: 0, newStreak)

            val history = prefs[Keys.CHECK_IN_HISTORY_CSV]
                .orEmpty()
                .split(',')
                .mapNotNull { it.toLongOrNull() }
                .toMutableSet()
            history.add(today)
            val trimmed = history.sortedDescending().take(60)

            prefs[Keys.CHECK_IN_LAST_DAY] = today
            prefs[Keys.CHECK_IN_STREAK] = newStreak
            prefs[Keys.CHECK_IN_BEST_STREAK] = newBest
            prefs[Keys.CHECK_IN_HISTORY_CSV] = trimmed.joinToString(",")
        }
    }

    suspend fun recordVvnGameResult(score: Int, interceptedCount: Int) {
        context.dmbDataStore.edit { prefs ->
            val oldBest = prefs[Keys.VVN_BEST_SCORE] ?: 0
            val oldTotal = prefs[Keys.VVN_TOTAL_INTERCEPTED] ?: 0
            if (score > oldBest) prefs[Keys.VVN_BEST_SCORE] = score
            if (interceptedCount > 0) prefs[Keys.VVN_TOTAL_INTERCEPTED] = oldTotal + interceptedCount
        }
    }

    suspend fun resetDefaults() {
        context.dmbDataStore.edit { prefs ->
            prefs.clear()
        }
    }
}
