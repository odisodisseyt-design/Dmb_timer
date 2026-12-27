package com.example.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.example.data.ComradeEntity
import com.example.data.DailyNoteEntity
import com.example.data.DialStyle
import com.example.data.DmbEventEntity
import com.example.data.DmbRepository
import com.example.data.DmbSettings
import com.example.data.MilitaryRank
import com.example.data.ServiceBranch
import com.example.domain.ArmyNumberBadge
import com.example.domain.ArmyNumberTrivia
import com.example.domain.DateUtils
import com.example.domain.DmbCalculator
import com.example.domain.DmbSnapshot
import com.example.domain.MilestoneItem
import com.example.ui.theme.AccentPalette
import com.example.ui.theme.ThemeMode
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.util.Calendar
import kotlin.math.ceil
import kotlin.math.max

enum class CounterUnit(val shortLabel: String) {
    DAYS("Дни"),
    WEEKS("Недели"),
    MONTHS("Месяцы"),
    BANYAS("Бани"),
    SLEEPS("Сны"),
    MEALS("Обеды"),
}

enum class MilestoneFilter(val label: String) {
    ALL("Все"),
    UPCOMING("Впереди"),
    PASSED("Пройдено"),
}

data class ComradeStatus(
    val entity: ComradeEntity,
    val progressFraction: Float,
    val passedDays: Long,
    val remainingDays: Long,
    val totalDays: Long,
    val isCompleted: Boolean,
)

data class CheckInDay(
    val shortLabel: String,
    val checked: Boolean,
    val isToday: Boolean,
)

data class CheckInStatus(
    val isCheckedInToday: Boolean = false,
    val activeStreak: Int = 0,
    val bestStreak: Int = 0,
    val lastSevenDays: List<CheckInDay> = emptyList(),
)

data class DmbUiState(
    val settings: DmbSettings = DmbSettings(),
    val snapshot: DmbSnapshot = DmbCalculator.calculate(DmbSettings(), System.currentTimeMillis()),
    val milestones: List<MilestoneItem> = emptyList(),
    val nextMilestone: MilestoneItem? = null,
    val comrades: List<ComradeStatus> = emptyList(),
    val dailyNotes: Map<Long, String> = emptyMap(),
    val todayTrivia: List<ArmyNumberBadge> = emptyList(),
    val nextTrivia: ArmyNumberBadge? = null,
    val checkInStatus: CheckInStatus = CheckInStatus(),
    val selectedUnit: CounterUnit = CounterUnit.DAYS,
    val milestoneFilter: MilestoneFilter = MilestoneFilter.ALL,
    val todayDayMillis: Long = DateUtils.startOfLocalDay(System.currentTimeMillis()),
    val isReady: Boolean = false,
)

private data class DayCacheKey(
    val settings: DmbSettings,
    val events: List<DmbEventEntity>,
    val comrades: List<ComradeEntity>,
    val notes: List<DailyNoteEntity>,
    val todayDayMillis: Long,
)

private data class ComradeBounds(
    val entity: ComradeEntity,
    val start: Long,
    val end: Long,
    val totalMs: Long,
    val totalDays: Long,
)

private data class DayCacheValue(
    val milestones: List<MilestoneItem>,
    val nextMilestone: MilestoneItem?,
    val notesMap: Map<Long, String>,
    val todayTrivia: List<ArmyNumberBadge>,
    val nextTrivia: ArmyNumberBadge?,
    val checkInStatus: CheckInStatus,
    val comradeBounds: List<ComradeBounds>,
)

class DmbViewModel(private val repository: DmbRepository) : ViewModel() {

    private val tickerFlow = flow {
        while (true) {
            val now = System.currentTimeMillis()
            emit(now)
            val waitMs = (1000L - (now % 1000L) + 15L).coerceIn(50L, 1020L)
            delay(waitMs)
        }
    }

    private val selectedUnitFlow = MutableStateFlow(CounterUnit.DAYS)
    private val milestoneFilterFlow = MutableStateFlow(MilestoneFilter.ALL)

    val themeConfig: StateFlow<Pair<ThemeMode, AccentPalette>> = repository.settings
        .map { it.themeMode to it.accentPalette }
        .distinctUntilChanged()
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000),
            initialValue = ThemeMode.DARK to AccentPalette.defaultPalette,
        )

    private val dayCacheLock = Any()
    private var cachedDayKey: DayCacheKey? = null
    private var cachedDayValue: DayCacheValue? = null

    val uiState: StateFlow<DmbUiState> = combine(
        repository.settings,
        repository.customEvents,
        repository.comrades,
        repository.dailyNotes,
        tickerFlow,
        selectedUnitFlow,
        milestoneFilterFlow,
    ) { values ->
        val settings = values[0] as DmbSettings
        @Suppress("UNCHECKED_CAST")
        val events = values[1] as List<DmbEventEntity>
        @Suppress("UNCHECKED_CAST")
        val rawComrades = values[2] as List<ComradeEntity>
        @Suppress("UNCHECKED_CAST")
        val rawNotes = values[3] as List<DailyNoteEntity>
        val now = values[4] as Long
        val unit = values[5] as CounterUnit
        val filter = values[6] as MilestoneFilter

        val todayDayMillis = DateUtils.startOfLocalDay(now)
        val dayKey = DayCacheKey(
            settings = settings,
            events = events,
            comrades = rawComrades,
            notes = rawNotes,
            todayDayMillis = todayDayMillis,
        )
        val dayData = synchronized(dayCacheLock) {
            val cached = cachedDayValue
            if (dayKey == cachedDayKey && cached != null) {
                cached
            } else {
                val milestones = DmbCalculator.buildMilestones(settings, events, todayDayMillis)
                val next = milestones.firstOrNull { !it.isPassed }
                val notesMap = rawNotes.associate { DateUtils.startOfLocalDay(it.dayMillis) to it.text }
                val (todayTrivia, nextTrivia) = ArmyNumberTrivia.findTodayAndNextSpecial(
                    startMillis = settings.startDateMillis,
                    endMillis = settings.endDateMillis,
                    todayMillis = todayDayMillis,
                )
                val checkInStatus = computeCheckInStatus(settings, todayDayMillis)
                val bounds = rawComrades.map { entity ->
                    val start = DateUtils.startOfLocalDay(entity.startDateMillis)
                    val minEnd = DateUtils.addDaysLocal(start, 1)
                    val end = DateUtils.startOfLocalDay(entity.endDateMillis).coerceAtLeast(minEnd)
                    ComradeBounds(
                        entity = entity,
                        start = start,
                        end = end,
                        totalMs = max(end - start, 86_400_000L),
                        totalDays = max(DateUtils.daysBetween(start, end), 1L),
                    )
                }
                DayCacheValue(
                    milestones = milestones,
                    nextMilestone = next,
                    notesMap = notesMap,
                    todayTrivia = todayTrivia,
                    nextTrivia = nextTrivia,
                    checkInStatus = checkInStatus,
                    comradeBounds = bounds,
                ).also {
                    cachedDayKey = dayKey
                    cachedDayValue = it
                }
            }
        }

        val snapshot = DmbCalculator.calculate(settings, now)
        val comradeStatuses = dayData.comradeBounds
            .map { calculateComradeStatus(it, todayDayMillis, now) }
            .sortedByDescending { it.progressFraction }

        val effectiveUnit = if (!settings.showFunCounters && unit in FUN_COUNTER_UNITS) {
            CounterUnit.DAYS
        } else {
            unit
        }
        DmbUiState(
            settings = settings,
            snapshot = snapshot,
            milestones = dayData.milestones,
            nextMilestone = dayData.nextMilestone,
            comrades = comradeStatuses,
            dailyNotes = dayData.notesMap,
            todayTrivia = dayData.todayTrivia,
            nextTrivia = dayData.nextTrivia,
            checkInStatus = dayData.checkInStatus,
            selectedUnit = effectiveUnit,
            milestoneFilter = filter,
            todayDayMillis = todayDayMillis,
            isReady = true,
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = DmbUiState(),
    )

    private fun calculateComradeStatus(
        bounds: ComradeBounds,
        today: Long,
        nowMillis: Long,
    ): ComradeStatus {
        val dayMs = 86_400_000L
        val elapsedMs = (nowMillis - bounds.start).coerceIn(0L, bounds.totalMs)
        val progress = (elapsedMs.toDouble() / bounds.totalMs.toDouble()).toFloat().coerceIn(0f, 1f)
        val isCompleted = nowMillis >= bounds.end
        val passedDays = when {
            nowMillis < bounds.start -> 0L
            isCompleted -> bounds.totalDays
            else -> DateUtils.daysBetween(bounds.start, today).coerceIn(0L, bounds.totalDays)
        }
        val remainingDays = when {
            isCompleted -> 0L
            nowMillis < bounds.start -> ceil((bounds.end - nowMillis).toDouble() / dayMs).toLong().coerceAtLeast(0L)
            else -> DateUtils.daysBetween(today, bounds.end).coerceAtLeast(0L)
        }
        return ComradeStatus(
            entity = bounds.entity,
            progressFraction = progress,
            passedDays = passedDays,
            remainingDays = remainingDays,
            totalDays = bounds.totalDays,
            isCompleted = isCompleted,
        )
    }

    private fun computeCheckInStatus(settings: DmbSettings, nowMillis: Long): CheckInStatus {
        val today = DateUtils.startOfLocalDay(nowMillis)
        val lastDay = settings.checkInLastDayMillis
        val daysSinceLast = if (lastDay == 0L) Long.MAX_VALUE else DateUtils.daysBetween(lastDay, today)
        val isCheckedToday = daysSinceLast == 0L
        val activeStreak = if (daysSinceLast in 0L..1L) settings.checkInStreak else 0

        val normalizedHistory = settings.checkInHistoryDays.mapTo(mutableSetOf()) { DateUtils.startOfLocalDay(it) }
        val cal = Calendar.getInstance()
        val lastSeven = (6 downTo 0).map { offset ->
            val day = DateUtils.addDaysLocal(today, -offset)
            cal.timeInMillis = day
            CheckInDay(
                shortLabel = WEEKDAY_LABELS[cal.get(Calendar.DAY_OF_WEEK)] ?: "Д",
                checked = normalizedHistory.any { DateUtils.daysBetween(it, day) == 0L } || (offset == 0 && isCheckedToday),
                isToday = offset == 0,
            )
        }
        return CheckInStatus(
            isCheckedInToday = isCheckedToday,
            activeStreak = activeStreak,
            bestStreak = maxOf(settings.checkInBestStreak, activeStreak),
            lastSevenDays = lastSeven,
        )
    }

    fun selectCounterUnit(unit: CounterUnit) {
        selectedUnitFlow.value = unit
    }

    fun selectMilestoneFilter(filter: MilestoneFilter) {
        milestoneFilterFlow.value = filter
    }

    fun updateStartDate(startMillis: Long) {
        viewModelScope.launch {
            val current = repository.settings.first()
            val safeStart = DateUtils.startOfLocalDay(startMillis)
            val safeEnd = if (safeStart >= DateUtils.startOfLocalDay(current.endDateMillis)) {
                DateUtils.addDaysLocal(safeStart, 365)
            } else {
                DateUtils.startOfLocalDay(current.endDateMillis)
            }
            repository.updateDates(safeStart, safeEnd)
        }
    }

    fun updateEndDate(endMillis: Long) {
        viewModelScope.launch {
            val current = repository.settings.first()
            val safeEnd = DateUtils.startOfLocalDay(endMillis)
            val currentStart = DateUtils.startOfLocalDay(current.startDateMillis)
            val safeStart = if (safeEnd <= currentStart) {
                DateUtils.addDaysLocal(safeEnd, -365)
            } else {
                currentStart
            }
            repository.updateDates(safeStart, safeEnd)
        }
    }

    fun applyOneYearFromStart() {
        viewModelScope.launch {
            val start = DateUtils.startOfLocalDay(repository.settings.first().startDateMillis)
            repository.updateDates(start, DateUtils.addDaysLocal(start, 365))
        }
    }

    fun completeOnboarding(startMillis: Long, endMillis: Long) {
        viewModelScope.launch {
            val safeStart = DateUtils.startOfLocalDay(startMillis)
            val rawEnd = DateUtils.startOfLocalDay(endMillis)
            val safeEnd = if (rawEnd <= safeStart) {
                DateUtils.addDaysLocal(safeStart, 365)
            } else {
                rawEnd
            }
            repository.completeOnboarding(safeStart, safeEnd)
        }
    }

    fun updateProfile(
        soldierName: String,
        unit: String,
        rank: MilitaryRank,
        branch: ServiceBranch,
    ) {
        viewModelScope.launch {
            repository.updateProfile(soldierName, unit, rank, branch)
        }
    }

    fun updateThemeMode(mode: ThemeMode) {
        viewModelScope.launch {
            repository.updateThemeMode(mode)
        }
    }

    fun updateAccentPalette(palette: AccentPalette) {
        viewModelScope.launch {
            repository.updateAccentPalette(palette)
        }
    }

    fun updateShowSeconds(show: Boolean) {
        viewModelScope.launch {
            repository.updateShowSeconds(show)
        }
    }

    fun updateShowFunCounters(show: Boolean) {
        viewModelScope.launch {
            repository.updateShowFunCounters(show)
        }
    }

    fun updateDialStyle(style: DialStyle) {
        viewModelScope.launch {
            repository.updateDialStyle(style)
        }
    }

    fun updateAmbientEmbers(enabled: Boolean) {
        viewModelScope.launch {
            repository.updateAmbientEmbers(enabled)
        }
    }

    fun updateShowCheckInCard(show: Boolean) {
        viewModelScope.launch {
            repository.updateShowCheckInCard(show)
        }
    }

    fun updateShowVvnGameCard(show: Boolean) {
        viewModelScope.launch {
            repository.updateShowVvnGameCard(show)
        }
    }

    fun updateSilentUpdatesEnabled(enabled: Boolean) {
        viewModelScope.launch {
            repository.updateSilentUpdatesEnabled(enabled)
        }
    }

    fun markWhatsNewSeen(versionCode: Int) {
        viewModelScope.launch {
            repository.updateLastSeenVersionCode(versionCode)
        }
    }

    fun performDailyCheckIn() {
        viewModelScope.launch {
            repository.performDailyCheckIn()
        }
    }

    fun recordVvnGameResult(score: Int, interceptedCount: Int) {
        viewModelScope.launch {
            repository.recordVvnGameResult(score, interceptedCount)
        }
    }

    fun saveCustomEvent(
        existingId: Long?,
        title: String,
        description: String,
        dateMillis: Long,
        category: String,
    ) {
        viewModelScope.launch {
            val cleanTitle = title.trim()
            if (cleanTitle.isEmpty()) return@launch
            val normalizedDate = DateUtils.startOfLocalDay(dateMillis)
            if (existingId != null && existingId > 0L) {
                val existing = repository.getEventById(existingId)
                repository.updateEvent(
                    (existing ?: DmbEventEntity(
                        id = existingId,
                        title = cleanTitle,
                        dateMillis = normalizedDate,
                    )).copy(
                        title = cleanTitle,
                        description = description.trim(),
                        dateMillis = normalizedDate,
                        category = category,
                    )
                )
            } else {
                repository.addEvent(
                    DmbEventEntity(
                        title = cleanTitle,
                        description = description.trim(),
                        dateMillis = normalizedDate,
                        category = category,
                    )
                )
            }
        }
    }

    fun deleteCustomEvent(id: Long) {
        viewModelScope.launch {
            repository.deleteEvent(id)
        }
    }

    fun saveComrade(
        existingId: Long?,
        name: String,
        startDateMillis: Long,
        endDateMillis: Long,
        colorHex: Long,
        note: String,
    ) {
        viewModelScope.launch {
            val cleanName = name.trim()
            if (cleanName.isEmpty()) return@launch
            val safeStart = DateUtils.startOfLocalDay(startDateMillis)
            val rawEnd = DateUtils.startOfLocalDay(endDateMillis)
            val safeEnd = if (rawEnd <= safeStart) DateUtils.addDaysLocal(safeStart, 365) else rawEnd

            if (existingId != null && existingId > 0L) {
                val existing = repository.getComradeById(existingId)
                repository.updateComrade(
                    (existing ?: ComradeEntity(
                        id = existingId,
                        name = cleanName,
                        startDateMillis = safeStart,
                        endDateMillis = safeEnd,
                    )).copy(
                        name = cleanName,
                        startDateMillis = safeStart,
                        endDateMillis = safeEnd,
                        colorHex = colorHex,
                        note = note.trim(),
                    )
                )
            } else {
                repository.addComrade(
                    ComradeEntity(
                        name = cleanName,
                        startDateMillis = safeStart,
                        endDateMillis = safeEnd,
                        colorHex = colorHex,
                        note = note.trim(),
                    )
                )
            }
        }
    }

    fun deleteComrade(id: Long) {
        viewModelScope.launch {
            repository.deleteComrade(id)
        }
    }

    fun saveDailyNote(dayMillis: Long, text: String) {
        viewModelScope.launch {
            repository.saveDailyNote(dayMillis, text)
        }
    }

    fun resetAll() {
        viewModelScope.launch {
            repository.resetAll()
        }
    }

    class Factory(private val repository: DmbRepository) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return DmbViewModel(repository) as T
        }
    }

    private companion object {
        val FUN_COUNTER_UNITS = setOf(
            CounterUnit.BANYAS,
            CounterUnit.SLEEPS,
            CounterUnit.MEALS,
        )
        val WEEKDAY_LABELS = mapOf(
            Calendar.MONDAY to "Пн",
            Calendar.TUESDAY to "Вт",
            Calendar.WEDNESDAY to "Ср",
            Calendar.THURSDAY to "Чт",
            Calendar.FRIDAY to "Пт",
            Calendar.SATURDAY to "Сб",
            Calendar.SUNDAY to "Вс",
        )
    }
}
