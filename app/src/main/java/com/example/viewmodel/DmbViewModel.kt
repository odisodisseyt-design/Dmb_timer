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
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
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

        val snapshot = DmbCalculator.calculate(settings, now)
        val milestones = DmbCalculator.buildMilestones(settings, events, now)
        val next = milestones.firstOrNull { !it.isPassed }
        val comradeStatuses = rawComrades
            .map { calculateComradeStatus(it, now) }
            .sortedByDescending { it.progressFraction }
        val notesMap = rawNotes.associate { DateUtils.startOfLocalDay(it.dayMillis) to it.text }
        val (todayTrivia, nextTrivia) = ArmyNumberTrivia.findTodayAndNextSpecial(
            startMillis = settings.startDateMillis,
            endMillis = settings.endDateMillis,
            todayMillis = now,
        )
        val checkInStatus = computeCheckInStatus(settings, now)

        val effectiveUnit = if (!settings.showFunCounters && unit in setOf(
                CounterUnit.BANYAS,
                CounterUnit.SLEEPS,
                CounterUnit.MEALS,
            )
        ) {
            CounterUnit.DAYS
        } else {
            unit
        }
        DmbUiState(
            settings = settings,
            snapshot = snapshot,
            milestones = milestones,
            nextMilestone = next,
            comrades = comradeStatuses,
            dailyNotes = notesMap,
            todayTrivia = todayTrivia,
            nextTrivia = nextTrivia,
            checkInStatus = checkInStatus,
            selectedUnit = effectiveUnit,
            milestoneFilter = filter,
            todayDayMillis = DateUtils.startOfLocalDay(now),
            isReady = true,
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = DmbUiState(),
    )

    private fun calculateComradeStatus(entity: ComradeEntity, nowMillis: Long): ComradeStatus {
        val dayMs = 86_400_000L
        val start = DateUtils.startOfLocalDay(entity.startDateMillis)
        val minEnd = DateUtils.addDaysLocal(start, 1)
        val end = DateUtils.startOfLocalDay(entity.endDateMillis).coerceAtLeast(minEnd)
        val totalMs = max(end - start, dayMs)
        val totalDays = max(DateUtils.daysBetween(start, end), 1L)
        val today = DateUtils.startOfLocalDay(nowMillis)
        val elapsedMs = (nowMillis - start).coerceIn(0L, totalMs)
        val progress = (elapsedMs.toDouble() / totalMs.toDouble()).toFloat().coerceIn(0f, 1f)
        val isCompleted = nowMillis >= end
        val passedDays = when {
            nowMillis < start -> 0L
            isCompleted -> totalDays
            else -> DateUtils.daysBetween(start, today).coerceIn(0L, totalDays)
        }
        val remainingDays = when {
            isCompleted -> 0L
            nowMillis < start -> ceil((end - nowMillis).toDouble() / dayMs).toLong().coerceAtLeast(0L)
            else -> DateUtils.daysBetween(today, end).coerceAtLeast(0L)
        }
        return ComradeStatus(
            entity = entity,
            progressFraction = progress,
            passedDays = passedDays,
            remainingDays = remainingDays,
            totalDays = totalDays,
            isCompleted = isCompleted,
        )
    }

    private fun computeCheckInStatus(settings: DmbSettings, nowMillis: Long): CheckInStatus {
        val today = DateUtils.startOfLocalDay(nowMillis)
        val lastDay = settings.checkInLastDayMillis
        val isCheckedToday = lastDay == today
        val daysSinceLast = if (lastDay == 0L) Long.MAX_VALUE else DateUtils.daysBetween(lastDay, today)
        val activeStreak = if (daysSinceLast in 0L..1L) settings.checkInStreak else 0

        val weekdayLabels = mapOf(
            Calendar.MONDAY to "Пн",
            Calendar.TUESDAY to "Вт",
            Calendar.WEDNESDAY to "Ср",
            Calendar.THURSDAY to "Чт",
            Calendar.FRIDAY to "Пт",
            Calendar.SATURDAY to "Сб",
            Calendar.SUNDAY to "Вс",
        )
        val history = settings.checkInHistoryDays
        val cal = Calendar.getInstance()
        val lastSeven = (6 downTo 0).map { offset ->
            val day = DateUtils.addDaysLocal(today, -offset)
            cal.timeInMillis = day
            CheckInDay(
                shortLabel = weekdayLabels[cal.get(Calendar.DAY_OF_WEEK)] ?: "Д",
                checked = history.contains(day) || (offset == 0 && isCheckedToday),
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
            if (existingId != null && existingId > 0L) {
                repository.updateEvent(
                    DmbEventEntity(
                        id = existingId,
                        title = cleanTitle,
                        description = description.trim(),
                        dateMillis = DateUtils.startOfLocalDay(dateMillis),
                        category = category,
                    )
                )
            } else {
                repository.addEvent(
                    DmbEventEntity(
                        title = cleanTitle,
                        description = description.trim(),
                        dateMillis = DateUtils.startOfLocalDay(dateMillis),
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
                repository.updateComrade(
                    ComradeEntity(
                        id = existingId,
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
}
