package com.example.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Today
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.domain.ArmyNumberBadge
import com.example.domain.ArmyNumberTrivia
import com.example.domain.DateUtils
import com.example.domain.MilestoneItem
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors
import com.example.ui.theme.PixelBezelOuter
import com.example.ui.theme.PressStart2PFontFamily
import com.example.viewmodel.DmbUiState
import java.util.Calendar
import java.util.Locale

private val RUSSIAN_MONTHS = listOf(
    "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
    "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
)

private val WEEKDAY_HEADERS = listOf("Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс")

private data class CalendarDayCell(
    val dayMillis: Long,
    val dayOfMonth: Int,
    val isInCurrentMonth: Boolean,
)

@Composable
fun CalendarScreen(
    uiState: DmbUiState,
    onSaveDailyNote: (dayMillis: Long, text: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalDmbExtendedColors.current
    val isPixel = ext.isPixelTheme
    val todayMillis = uiState.todayDayMillis
    val todayCal = remember(todayMillis) {
        Calendar.getInstance().apply { timeInMillis = todayMillis }
    }

    var displayedYear by rememberSaveable { mutableIntStateOf(todayCal.get(Calendar.YEAR)) }
    var displayedMonth by rememberSaveable { mutableIntStateOf(todayCal.get(Calendar.MONTH)) }
    var selectedDayMillis by rememberSaveable { mutableLongStateOf(todayMillis) }

    val startMillis = remember(uiState.settings.startDateMillis) {
        DateUtils.startOfLocalDay(uiState.settings.startDateMillis)
    }
    val endMillis = remember(uiState.settings.endDateMillis) {
        DateUtils.startOfLocalDay(uiState.settings.endDateMillis)
    }

    val milestonesByDay = remember(uiState.milestones) {
        uiState.milestones.groupBy { DateUtils.startOfLocalDay(it.dateMillis) }
    }

    val cells = remember(displayedYear, displayedMonth) {
        buildMonthCells(displayedYear, displayedMonth)
    }

    val triviaByDay = remember(cells, startMillis, endMillis, todayMillis) {
        buildMap<Long, List<ArmyNumberBadge>> {
            cells.forEach { cell ->
                val badges = ArmyNumberTrivia.badgesForDay(cell.dayMillis, startMillis, endMillis, todayMillis)
                if (badges.isNotEmpty()) put(cell.dayMillis, badges)
            }
        }
    }

    val monthTrivia = remember(cells, triviaByDay) {
        cells.filter { it.isInCurrentMonth }
            .flatMap { cell -> triviaByDay[cell.dayMillis].orEmpty() }
    }

    val selectDay: (Long) -> Unit = { millis ->
        val normalized = DateUtils.startOfLocalDay(millis)
        selectedDayMillis = normalized
        val cal = Calendar.getInstance().apply { timeInMillis = normalized }
        displayedYear = cal.get(Calendar.YEAR)
        displayedMonth = cal.get(Calendar.MONTH)
    }

    val shiftMonth: (Int) -> Unit = { delta ->
        val cal = Calendar.getInstance().apply {
            clear()
            set(displayedYear, displayedMonth, 1)
            add(Calendar.MONTH, delta)
        }
        displayedYear = cal.get(Calendar.YEAR)
        displayedMonth = cal.get(Calendar.MONTH)
    }

    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val isWide = maxWidth >= 700.dp

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(
                modifier = Modifier.widthIn(max = if (isWide) 920.dp else 600.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                // Header
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text(
                            text = "Календарь ДМБ",
                            style = if (isPixel) {
                                MaterialTheme.typography.titleMedium.copy(
                                    fontFamily = PressStart2PFontFamily,
                                    fontSize = 13.sp,
                                )
                            } else {
                                MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold)
                            },
                            color = MaterialTheme.colorScheme.onBackground,
                        )
                        Text(
                            text = "Красивые даты и заметки по дням",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    TextButton(
                        onClick = { selectDay(todayMillis) },
                        modifier = Modifier.testTag("calendar_today_button"),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Today,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Сегодня")
                    }
                }

                if (isWide) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Column(
                            modifier = Modifier.weight(1.1f),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            CalendarGridCard(
                                year = displayedYear,
                                month = displayedMonth,
                                cells = cells,
                                selectedDayMillis = selectedDayMillis,
                                todayMillis = todayMillis,
                                startMillis = startMillis,
                                endMillis = endMillis,
                                milestonesByDay = milestonesByDay,
                                triviaDays = triviaByDay.keys,
                                dailyNotes = uiState.dailyNotes,
                                isPixel = isPixel,
                                onPrevMonth = { shiftMonth(-1) },
                                onNextMonth = { shiftMonth(1) },
                                onSelectDay = { selectedDayMillis = DateUtils.startOfLocalDay(it) },
                            )
                            if (monthTrivia.isNotEmpty()) {
                                MonthTriviaCard(
                                    monthTrivia = monthTrivia,
                                    selectedDayMillis = selectedDayMillis,
                                    isPixel = isPixel,
                                    onSelectDay = selectDay,
                                )
                            }
                        }
                        Column(
                            modifier = Modifier.weight(0.95f),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            SelectedDayDetailCard(
                                dayMillis = selectedDayMillis,
                                todayMillis = todayMillis,
                                startMillis = startMillis,
                                endMillis = endMillis,
                                milestones = milestonesByDay[selectedDayMillis].orEmpty(),
                                savedNote = uiState.dailyNotes[selectedDayMillis].orEmpty(),
                                isPixel = isPixel,
                                onSaveNote = { text -> onSaveDailyNote(selectedDayMillis, text) },
                            )
                        }
                    }
                } else {
                    CalendarGridCard(
                        year = displayedYear,
                        month = displayedMonth,
                        cells = cells,
                        selectedDayMillis = selectedDayMillis,
                        todayMillis = todayMillis,
                        startMillis = startMillis,
                        endMillis = endMillis,
                        milestonesByDay = milestonesByDay,
                        triviaDays = triviaByDay.keys,
                        dailyNotes = uiState.dailyNotes,
                        isPixel = isPixel,
                        onPrevMonth = { shiftMonth(-1) },
                        onNextMonth = { shiftMonth(1) },
                        onSelectDay = { selectedDayMillis = DateUtils.startOfLocalDay(it) },
                    )
                    SelectedDayDetailCard(
                        dayMillis = selectedDayMillis,
                        todayMillis = todayMillis,
                        startMillis = startMillis,
                        endMillis = endMillis,
                        milestones = milestonesByDay[selectedDayMillis].orEmpty(),
                        savedNote = uiState.dailyNotes[selectedDayMillis].orEmpty(),
                        isPixel = isPixel,
                        onSaveNote = { text -> onSaveDailyNote(selectedDayMillis, text) },
                    )
                    if (monthTrivia.isNotEmpty()) {
                        MonthTriviaCard(
                            monthTrivia = monthTrivia,
                            selectedDayMillis = selectedDayMillis,
                            isPixel = isPixel,
                            onSelectDay = selectDay,
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
            }
        }
    }
}

@Composable
private fun CalendarGridCard(
    year: Int,
    month: Int,
    cells: List<CalendarDayCell>,
    selectedDayMillis: Long,
    todayMillis: Long,
    startMillis: Long,
    endMillis: Long,
    milestonesByDay: Map<Long, List<MilestoneItem>>,
    triviaDays: Set<Long>,
    dailyNotes: Map<Long, String>,
    isPixel: Boolean,
    onPrevMonth: () -> Unit,
    onNextMonth: () -> Unit,
    onSelectDay: (Long) -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val cardShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(22.dp)
    val monthTitle = "${RUSSIAN_MONTHS.getOrElse(month) { "" }} $year"

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("calendar_grid_card"),
        shape = cardShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(if (isPixel) 2.dp else 1.dp, if (isPixel) PixelBezelOuter else ext.cardBorder),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // Month navigation row
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                IconButton(
                    onClick = onPrevMonth,
                    modifier = Modifier.testTag("calendar_prev_month"),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
                        contentDescription = "Предыдущий месяц",
                        tint = MaterialTheme.colorScheme.onSurface,
                    )
                }

                Text(
                    text = monthTitle,
                    style = if (isPixel) {
                        MaterialTheme.typography.titleSmall.copy(
                            fontFamily = PressStart2PFontFamily,
                            fontSize = 11.sp,
                        )
                    } else {
                        MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold)
                    },
                    color = MaterialTheme.colorScheme.onSurface,
                )

                IconButton(
                    onClick = onNextMonth,
                    modifier = Modifier.testTag("calendar_next_month"),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                        contentDescription = "Следующий месяц",
                        tint = MaterialTheme.colorScheme.onSurface,
                    )
                }
            }

            // Weekday labels
            Row(modifier = Modifier.fillMaxWidth()) {
                WEEKDAY_HEADERS.forEachIndexed { idx, dayName ->
                    Text(
                        text = dayName,
                        modifier = Modifier.weight(1f),
                        textAlign = TextAlign.Center,
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = if (idx >= 5) {
                            MaterialTheme.colorScheme.secondary
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                    )
                }
            }

            // Calendar day rows
            val weeks = remember(cells) { cells.chunked(7) }
            weeks.forEach { week ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    week.forEach { cell ->
                        val isToday = cell.dayMillis == todayMillis
                        val isSelected = cell.dayMillis == selectedDayMillis
                        val isDmb = cell.dayMillis == endMillis
                        val isCallUp = cell.dayMillis == startMillis
                        val isPassed = cell.dayMillis in startMillis..todayMillis && cell.dayMillis <= endMillis
                        val hasMilestone = !milestonesByDay[cell.dayMillis].isNullOrEmpty()
                        val hasNote = !dailyNotes[cell.dayMillis].isNullOrBlank()
                        val hasTrivia = cell.dayMillis in triviaDays

                        val cellShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(10.dp)
                        val bgColor = when {
                            isSelected -> MaterialTheme.colorScheme.primaryContainer
                            isDmb -> ext.goldAccent.copy(alpha = 0.25f)
                            isPassed && cell.isInCurrentMonth -> MaterialTheme.colorScheme.primary.copy(alpha = 0.11f)
                            else -> Color.Transparent
                        }
                        val borderColor = when {
                            isSelected -> MaterialTheme.colorScheme.primary
                            isToday -> MaterialTheme.colorScheme.primary.copy(alpha = 0.8f)
                            isDmb -> ext.goldAccent
                            else -> Color.Transparent
                        }
                        val textColor = when {
                            !cell.isInCurrentMonth -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.35f)
                            isSelected -> MaterialTheme.colorScheme.primary
                            isDmb -> ext.goldAccent
                            else -> MaterialTheme.colorScheme.onSurface
                        }

                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .minimumInteractiveComponentSize()
                                .heightIn(min = 48.dp)
                                .clip(cellShape)
                                .background(bgColor, cellShape)
                                .then(
                                    if (borderColor != Color.Transparent) {
                                        Modifier.border(
                                            width = if (isSelected || isToday) 1.5.dp else 1.dp,
                                            color = borderColor,
                                            shape = cellShape,
                                        )
                                    } else {
                                        Modifier
                                    }
                                )
                                .clickable { onSelectDay(cell.dayMillis) }
                                .testTag("calendar_day_${cell.dayOfMonth}_${if (cell.isInCurrentMonth) "cur" else "adj"}"),
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center,
                                modifier = Modifier.padding(vertical = 3.dp),
                            ) {
                                if (isDmb) {
                                    Icon(
                                        imageVector = Icons.Rounded.Star,
                                        contentDescription = "День ДМБ",
                                        tint = ext.goldAccent,
                                        modifier = Modifier.size(11.dp),
                                    )
                                }
                                Text(
                                    text = cell.dayOfMonth.toString(),
                                    style = MaterialTheme.typography.bodyMedium.copy(
                                        fontFamily = JetBrainsMonoFontFamily,
                                        fontWeight = if (isToday || isSelected || isDmb || isCallUp) FontWeight.Bold else FontWeight.Medium,
                                        fontSize = 13.sp,
                                    ),
                                    color = textColor,
                                    maxLines = 1,
                                )
                                Spacer(modifier = Modifier.height(2.dp))
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.height(6.dp),
                                ) {
                                    if (hasTrivia) {
                                        Box(
                                            modifier = Modifier
                                                .size(5.dp)
                                                .background(ext.goldAccent, CircleShape),
                                        )
                                    }
                                    if (hasMilestone) {
                                        Box(
                                            modifier = Modifier
                                                .size(5.dp)
                                                .background(MaterialTheme.colorScheme.secondary, CircleShape),
                                        )
                                    }
                                    if (hasNote) {
                                        Box(
                                            modifier = Modifier
                                                .size(5.dp)
                                                .background(MaterialTheme.colorScheme.primary, CircleShape),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f))

            // Legend row
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 4.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                LegendDot(color = ext.goldAccent, label = "Красивая дата")
                LegendDot(color = MaterialTheme.colorScheme.secondary, label = "Событие")
                LegendDot(color = MaterialTheme.colorScheme.primary, label = "Заметка")
            }
        }
    }
}

@Composable
private fun LegendDot(color: Color, label: String) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(
            modifier = Modifier
                .size(7.dp)
                .background(color, CircleShape),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SelectedDayDetailCard(
    dayMillis: Long,
    todayMillis: Long,
    startMillis: Long,
    endMillis: Long,
    milestones: List<MilestoneItem>,
    savedNote: String,
    isPixel: Boolean,
    onSaveNote: (String) -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val cardShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(22.dp)

    val badges = remember(dayMillis, startMillis, endMillis, todayMillis) {
        ArmyNumberTrivia.badgesForDay(dayMillis, startMillis, endMillis, todayMillis)
    }

    var lastLoadedSavedNote by remember(dayMillis) { mutableStateOf(savedNote) }
    var noteDraft by remember(dayMillis) { mutableStateOf(savedNote) }
    var justSaved by remember(dayMillis) { mutableStateOf(false) }

    LaunchedEffect(dayMillis, savedNote) {
        if (noteDraft.trim() == lastLoadedSavedNote.trim()) {
            noteDraft = savedNote
        }
        lastLoadedSavedNote = savedNote
    }

    LaunchedEffect(justSaved) {
        if (justSaved) {
            kotlinx.coroutines.delay(1800)
            justSaved = false
        }
    }

    val isToday = dayMillis == todayMillis
    val isInService = dayMillis in startMillis..endMillis
    val passedDays = DateUtils.daysBetween(startMillis, dayMillis)
    val leftDays = DateUtils.daysBetween(dayMillis, endMillis)
    val isDirty = noteDraft.trim() != savedNote.trim()

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("calendar_day_detail_card"),
        shape = cardShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(if (isPixel) 2.dp else 1.dp, if (isPixel) PixelBezelOuter else ext.cardBorder),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Date Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = DateUtils.formatLongDate(dayMillis),
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Text(
                        text = when {
                            dayMillis == endMillis -> "День ДМБ — домой!"
                            dayMillis == startMillis -> "День призыва — старт службы"
                            isInService -> "Отслужено $passedDays · осталось $leftDays ${DateUtils.pluralRu(leftDays, "день", "дня", "дней")}"
                            dayMillis < startMillis -> "До начала службы (${DateUtils.daysBetween(dayMillis, startMillis)} дн.)"
                            else -> "После дембеля (+${DateUtils.daysBetween(endMillis, dayMillis)} дн.)"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = if (dayMillis == endMillis) ext.goldAccent else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                if (isToday) {
                    Surface(
                        color = MaterialTheme.colorScheme.primaryContainer,
                        shape = RoundedCornerShape(8.dp),
                    ) {
                        Text(
                            text = "СЕГОДНЯ",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                    }
                }
            }

            // Army Number Trivia Badges (e.g. "111 отслужено — Маленький заборчик")
            if (badges.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.AutoAwesome,
                            contentDescription = null,
                            tint = ext.goldAccent,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = "Особые числа дня",
                            style = MaterialTheme.typography.labelLarge,
                            color = ext.goldAccent,
                        )
                    }
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        badges.forEach { badge ->
                            val prefix = if (badge.isPassedMetric) {
                                "${badge.number} отслужено"
                            } else {
                                "${badge.number} осталось"
                            }
                            Surface(
                                color = ext.goldAccent.copy(alpha = 0.14f),
                                border = BorderStroke(1.dp, ext.goldAccent.copy(alpha = 0.45f)),
                                shape = RoundedCornerShape(10.dp),
                            ) {
                                Text(
                                    text = "$prefix — ${badge.label}",
                                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                )
                            }
                        }
                    }
                }
            }

            // Milestones falling on this date
            if (milestones.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    milestones.forEach { item ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(
                                    MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.55f),
                                    RoundedCornerShape(10.dp),
                                )
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Flag,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.secondary,
                                modifier = Modifier.size(16.dp),
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = item.title,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                                if (item.subtitle.isNotBlank()) {
                                    Text(
                                        text = item.subtitle,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f))

            // Daily DMB Note editor
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.EditNote,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(20.dp),
                    )
                    Text(
                        text = "Заметка о дне ДМБ",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }

                AnimatedVisibility(visible = justSaved) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Check,
                            contentDescription = null,
                            tint = ext.success,
                            modifier = Modifier.size(15.dp),
                        )
                        Text(
                            text = "Сохранено",
                            style = MaterialTheme.typography.labelSmall,
                            color = ext.success,
                        )
                    }
                }
            }

            OutlinedTextField(
                value = noteDraft,
                onValueChange = { noteDraft = it },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("calendar_note_input"),
                placeholder = {
                    Text("Например: наряд по роте, звонок домой, получил посылку…")
                },
                minLines = 2,
                maxLines = 5,
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MaterialTheme.colorScheme.primary,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outlineVariant,
                ),
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (savedNote.isNotBlank()) {
                    TextButton(
                        onClick = {
                            noteDraft = ""
                            onSaveNote("")
                            justSaved = true
                        },
                        modifier = Modifier.testTag("calendar_note_delete_button"),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.DeleteOutline,
                            contentDescription = null,
                            modifier = Modifier.size(17.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Удалить")
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                }
                Button(
                    onClick = {
                        onSaveNote(noteDraft)
                        justSaved = true
                    },
                    enabled = isDirty,
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                    ),
                    modifier = Modifier.testTag("calendar_note_save_button"),
                ) {
                    Text("Сохранить")
                }
            }
        }
    }
}

@Composable
private fun MonthTriviaCard(
    monthTrivia: List<ArmyNumberBadge>,
    selectedDayMillis: Long,
    isPixel: Boolean,
    onSelectDay: (Long) -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val cardShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(20.dp)

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("calendar_month_trivia_card"),
        shape = cardShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(if (isPixel) 2.dp else 1.dp, if (isPixel) PixelBezelOuter else ext.cardBorder),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.AutoAwesome,
                    contentDescription = null,
                    tint = ext.goldAccent,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = "Красивые даты месяца",
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }

            val uniqueBadges = remember(monthTrivia) {
                monthTrivia.distinctBy { "${it.dateMillis}_${it.number}_${it.isPassedMetric}" }
            }
            uniqueBadges.forEach { badge ->
                val isSelected = badge.dateMillis == selectedDayMillis
                val metric = if (badge.isPassedMetric) "отслужено" else "осталось"
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .clip(RoundedCornerShape(10.dp))
                        .background(
                            if (isSelected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.6f)
                            else MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.65f)
                        )
                        .clickable { onSelectDay(badge.dateMillis) }
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "${badge.number} $metric — ${badge.label}",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = DateUtils.formatLongDate(badge.dateMillis),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Text(
                        text = DateUtils.formatDayMonth(badge.dateMillis).uppercase(Locale.forLanguageTag("ru-RU")),
                        style = MaterialTheme.typography.labelMedium.copy(
                            fontFamily = JetBrainsMonoFontFamily,
                            fontWeight = FontWeight.Bold,
                        ),
                        color = ext.goldAccent,
                    )
                }
            }
        }
    }
}

private fun buildMonthCells(year: Int, monthZeroBased: Int): List<CalendarDayCell> {
    val firstOfMonth = Calendar.getInstance().apply {
        clear()
        set(year, monthZeroBased, 1, 0, 0, 0)
        set(Calendar.MILLISECOND, 0)
    }
    // Convert Sunday=1..Saturday=7 to Monday=0..Sunday=6
    val dayOfWeek = firstOfMonth.get(Calendar.DAY_OF_WEEK)
    val leadingOffset = (dayOfWeek + 5) % 7
    val daysInMonth = firstOfMonth.getActualMaximum(Calendar.DAY_OF_MONTH)
    val totalCells = if (leadingOffset + daysInMonth <= 35) 35 else 42

    val cursor = Calendar.getInstance().apply {
        timeInMillis = firstOfMonth.timeInMillis
        add(Calendar.DAY_OF_YEAR, -leadingOffset)
    }

    return buildList(totalCells) {
        repeat(totalCells) {
            add(
                CalendarDayCell(
                    dayMillis = cursor.timeInMillis,
                    dayOfMonth = cursor.get(Calendar.DAY_OF_MONTH),
                    isInCurrentMonth = cursor.get(Calendar.MONTH) == monthZeroBased && cursor.get(Calendar.YEAR) == year,
                )
            )
            cursor.add(Calendar.DAY_OF_YEAR, 1)
        }
    }
}
