package com.example.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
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
    val accentPalette: AccentPalette = AccentPalette.OLIVE_BRASS,
    val showSeconds: Boolean = true,
    val showFunCounters: Boolean = true,
    val oathDayOffset: Int = 30,
    val dialStyle: DialStyle = DialStyle.CHRONO,
    val ambientEmbers: Boolean = true,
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
                ?.let { raw -> AccentPalette.entries.find { it.name == raw } }
                ?: AccentPalette.OLIVE_BRASS,
            showSeconds = prefs[Keys.SHOW_SECONDS] ?: true,
            showFunCounters = prefs[Keys.SHOW_FUN_COUNTERS] ?: true,
            dialStyle = prefs[Keys.DIAL_STYLE]
                ?.let { raw -> DialStyle.entries.find { it.name == raw } }
                ?: DialStyle.CHRONO,
            ambientEmbers = prefs[Keys.AMBIENT_EMBERS] ?: true,
        )
    }

    suspend fun updateDates(startMillis: Long, endMillis: Long) {
        context.dmbDataStore.edit { prefs ->
            prefs[Keys.START_DATE] = DateUtils.startOfLocalDay(startMillis)
            prefs[Keys.END_DATE] = DateUtils.startOfLocalDay(endMillis)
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

    suspend fun resetDefaults() {
        context.dmbDataStore.edit { prefs ->
            prefs.clear()
        }
    }
}
