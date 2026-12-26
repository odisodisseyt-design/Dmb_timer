package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.EventNote
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.RocketLaunch
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Timeline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.R
import com.example.data.DmbEventEntity
import com.example.data.EVENT_CATEGORY_LEAVE
import com.example.data.EVENT_CATEGORY_MEETING
import com.example.data.EVENT_CATEGORY_PERSONAL
import com.example.data.EVENT_CATEGORY_SERVICE
import com.example.domain.DateUtils
import com.example.domain.MilestoneItem
import com.example.domain.MilestoneKind
import com.example.ui.components.PixelAssetSlot
import com.example.ui.components.PixelThemeIcon
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors
import com.example.viewmodel.DmbUiState
import com.example.viewmodel.MilestoneFilter
import kotlin.math.abs

private val EVENT_CATEGORIES = listOf(
    EVENT_CATEGORY_PERSONAL to "Личная",
    EVENT_CATEGORY_MEETING to "Встреча",
    EVENT_CATEGORY_LEAVE to "Отпуск",
    EVENT_CATEGORY_SERVICE to "Служба",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EventsScreen(
    uiState: DmbUiState,
    onSelectFilter: (MilestoneFilter) -> Unit,
    onSaveEvent: (existingId: Long?, title: String, description: String, dateMillis: Long, category: String) -> Unit,
    onDeleteEvent: (Long) -> Unit,
    showEditorSheet: Boolean,
    editingEvent: DmbEventEntity?,
    onOpenAddEvent: () -> Unit,
    onOpenEditEvent: (DmbEventEntity) -> Unit,
    onDismissSheet: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val allMilestones = uiState.milestones
    val (passedCount, upcomingCount) = remember(allMilestones) {
        val passed = allMilestones.count { it.isPassed }
        passed to (allMilestones.size - passed)
    }
    var pendingDeleteEvent by remember { mutableStateOf<DmbEventEntity?>(null) }

    val filtered = remember(allMilestones, uiState.milestoneFilter) {
        when (uiState.milestoneFilter) {
            MilestoneFilter.ALL -> allMilestones
            MilestoneFilter.UPCOMING -> allMilestones.filter { !it.isPassed }
            MilestoneFilter.PASSED -> allMilestones.filter { it.isPassed }
        }
    }

    Box(
        modifier = modifier.fillMaxSize(),
        contentAlignment = Alignment.TopCenter,
    ) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 680.dp),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(key = "events_banner") {
                EventsBannerHeader(
                    passedCount = passedCount,
                    upcomingCount = upcomingCount,
                )
            }

            item(key = "events_filters") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    MilestoneFilter.entries.forEach { filter ->
                        val count = when (filter) {
                            MilestoneFilter.ALL -> allMilestones.size
                            MilestoneFilter.UPCOMING -> upcomingCount
                            MilestoneFilter.PASSED -> passedCount
                        }
                        FilterChip(
                            selected = uiState.milestoneFilter == filter,
                            onClick = { onSelectFilter(filter) },
                            label = {
                                Text(
                                    text = "${filter.label} ($count)",
                                    style = MaterialTheme.typography.labelLarge,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                                selectedLabelColor = MaterialTheme.colorScheme.primary,
                            ),
                            modifier = Modifier.testTag("filter_chip_${filter.name.lowercase()}"),
                        )
                    }
                }
            }

            if (filtered.isEmpty()) {
                item(key = "events_empty") {
                    EmptyMilestonesCard(onAddClick = onOpenAddEvent)
                }
            } else {
                itemsIndexed(
                    items = filtered,
                    key = { _, item -> item.id },
                ) { index, item ->
                    val isFirst = index == 0
                    val isLast = index == filtered.lastIndex
                    val isNextUpcoming = uiState.nextMilestone?.id == item.id
                    TimelineMilestoneRow(
                        item = item,
                        isFirst = isFirst,
                        isLast = isLast,
                        isNextUpcoming = isNextUpcoming,
                        onEdit = { item.customEvent?.let(onOpenEditEvent) },
                        onDelete = { item.customEvent?.let { pendingDeleteEvent = it } },
                    )
                }
            }
        }
    }

    pendingDeleteEvent?.let { toDelete ->
        AlertDialog(
            onDismissRequest = { pendingDeleteEvent = null },
            title = { Text("Удалить событие?") },
            text = { Text("Событие «${toDelete.title}» будет удалено без возможности восстановления.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        onDeleteEvent(toDelete.id)
                        pendingDeleteEvent = null
                    },
                    modifier = Modifier.testTag("confirm_delete_event_button"),
                ) {
                    Text("Удалить", color = MaterialTheme.colorScheme.tertiary)
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDeleteEvent = null }) {
                    Text("Отмена")
                }
            },
        )
    }

    if (showEditorSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        EventEditorSheet(
            sheetState = sheetState,
            existingEvent = editingEvent,
            defaultDateMillis = maxOf(uiState.settings.startDateMillis, uiState.todayDayMillis),
            onSave = { title, desc, dateMillis, category ->
                onSaveEvent(editingEvent?.id, title, desc, dateMillis, category)
                onDismissSheet()
            },
            onDismiss = onDismissSheet,
        )
    }
}

@Composable
private fun EventsBannerHeader(
    passedCount: Int,
    upcomingCount: Int,
) {
    val previewPainter = if (LocalInspectionMode.current) {
        painterResource(R.drawable.img_dmb_banner)
    } else {
        null
    }
    val totalCount = passedCount + upcomingCount

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(126.dp),
        ) {
            AsyncImage(
                model = R.drawable.img_dmb_banner,
                contentDescription = "Иллюстрация компаса и горных хребтов на рассвете",
                placeholder = previewPainter,
                error = previewPainter,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.horizontalGradient(
                            colors = listOf(
                                Color(0xEC0E140F),
                                Color(0xB80E140F),
                                Color(0x550E140F),
                            ),
                        )
                    ),
            )
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(18.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top,
                ) {
                    Column {
                        Text(
                            text = "ВЕХИ СЛУЖБЫ",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = "Календарь событий",
                            style = MaterialTheme.typography.headlineSmall,
                            color = Color(0xFFF6F3EA),
                        )
                    }
                    Surface(
                        color = Color(0x99101711),
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)),
                    ) {
                        Text(
                            text = "$passedCount / $totalCount",
                            style = MaterialTheme.typography.labelMedium.copy(
                                fontFamily = JetBrainsMonoFontFamily,
                                fontWeight = FontWeight.SemiBold,
                            ),
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                    }
                }
                Text(
                    text = "$passedCount пройдено · $upcomingCount впереди",
                    style = MaterialTheme.typography.labelMedium,
                    color = Color(0xFFD2DBCF),
                )
            }
        }
    }
}

@Composable
private fun TimelineMilestoneRow(
    item: MilestoneItem,
    isFirst: Boolean,
    isLast: Boolean,
    isNextUpcoming: Boolean,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val nodeColor = when {
        item.kind == MilestoneKind.TRAFFIC_RED && !item.isPassed -> Color(0xFFE85A4F)
        item.kind == MilestoneKind.TRAFFIC_YELLOW && !item.isPassed -> Color(0xFFF0C43E)
        item.kind == MilestoneKind.TRAFFIC_GREEN && !item.isPassed -> Color(0xFF4CAF50)
        item.isPassed -> ext.success
        isNextUpcoming -> MaterialTheme.colorScheme.primary
        item.isCustom -> MaterialTheme.colorScheme.tertiary
        else -> MaterialTheme.colorScheme.outline
    }

    val icon: ImageVector = when (item.kind) {
        MilestoneKind.CALL_UP -> Icons.Rounded.Flag
        MilestoneKind.FRACTION -> Icons.Rounded.Timeline
        MilestoneKind.NUMBER_TRADITION -> Icons.Rounded.Star
        MilestoneKind.EQUATOR -> Icons.Rounded.Timeline
        MilestoneKind.FIFTY_LEFT -> Icons.Rounded.Flag
        MilestoneKind.SPACE_TEN -> Icons.Rounded.RocketLaunch
        MilestoneKind.TRAFFIC_RED -> Icons.Rounded.Flag
        MilestoneKind.TRAFFIC_YELLOW -> Icons.Rounded.Flag
        MilestoneKind.TRAFFIC_GREEN -> Icons.Rounded.Flag
        MilestoneKind.DMB -> Icons.Rounded.Home
        MilestoneKind.CUSTOM -> Icons.Rounded.CalendarMonth
    }

    val daysLabel = when {
        item.isToday -> "СЕГОДНЯ"
        item.isPassed -> "${abs(item.daysFromNow)} дн. назад"
        else -> "через ${item.daysFromNow} ${DateUtils.pluralRu(item.daysFromNow, "день", "дня", "дней")}"
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Timeline rail indicator
        Column(
            modifier = Modifier.width(34.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(
                modifier = Modifier
                    .width(2.dp)
                    .height(14.dp)
                    .background(
                        if (isFirst) Color.Transparent
                        else MaterialTheme.colorScheme.outlineVariant,
                    ),
            )
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .background(
                        color = if (
                            item.isPassed ||
                            isNextUpcoming ||
                            item.isCustom ||
                            item.kind == MilestoneKind.TRAFFIC_RED ||
                            item.kind == MilestoneKind.TRAFFIC_YELLOW ||
                            item.kind == MilestoneKind.TRAFFIC_GREEN
                        ) {
                            nodeColor.copy(alpha = 0.2f)
                        } else {
                            MaterialTheme.colorScheme.surfaceContainerHigh
                        },
                        shape = CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = nodeColor,
                    modifier = Modifier.size(16.dp),
                )
            }
            Box(
                modifier = Modifier
                    .width(2.dp)
                    .height(14.dp)
                    .background(
                        if (isLast) Color.Transparent
                        else MaterialTheme.colorScheme.outlineVariant,
                    ),
            )
        }

        Spacer(modifier = Modifier.width(8.dp))

        Card(
            modifier = Modifier
                .weight(1f)
                .then(
                    if (item.isCustom) {
                        Modifier
                            .clip(RoundedCornerShape(18.dp))
                            .clickable(onClick = onEdit)
                    } else {
                        Modifier
                    }
                )
                .testTag("milestone_card_${item.id}"),
            shape = RoundedCornerShape(18.dp),
            colors = CardDefaults.cardColors(
                containerColor = if (isNextUpcoming) {
                    MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.4f)
                } else {
                    MaterialTheme.colorScheme.surface
                },
            ),
            border = BorderStroke(
                width = 1.dp,
                color = if (isNextUpcoming) {
                    MaterialTheme.colorScheme.primary.copy(alpha = 0.5f)
                } else {
                    ext.cardBorder
                },
            ),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 14.dp, end = 8.dp, top = 12.dp, bottom = 12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top,
                ) {
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 8.dp),
                    ) {
                        Text(
                            text = item.title,
                            style = MaterialTheme.typography.titleMedium,
                            color = if (item.isPassed) {
                                MaterialTheme.colorScheme.onSurface.copy(alpha = 0.72f)
                            } else {
                                MaterialTheme.colorScheme.onSurface
                            },
                            maxLines = 3,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = item.subtitle,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    Surface(
                        color = when {
                            item.isToday -> MaterialTheme.colorScheme.primary
                            item.isPassed -> ext.successContainer
                            isNextUpcoming -> MaterialTheme.colorScheme.primaryContainer
                            else -> MaterialTheme.colorScheme.surfaceContainerHigh
                        },
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.padding(end = 6.dp),
                    ) {
                        Text(
                            text = DateUtils.formatDayMonth(item.dateMillis),
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontFamily = JetBrainsMonoFontFamily,
                            ),
                            color = when {
                                item.isToday -> MaterialTheme.colorScheme.onPrimary
                                item.isPassed -> ext.success
                                isNextUpcoming -> MaterialTheme.colorScheme.primary
                                else -> MaterialTheme.colorScheme.onSurface
                            },
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                    }
                }

                Spacer(modifier = Modifier.height(6.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "$daysLabel · ${DateUtils.formatShortDate(item.dateMillis)}",
                        style = MaterialTheme.typography.labelMedium,
                        color = when {
                            item.isToday || isNextUpcoming -> MaterialTheme.colorScheme.primary
                            item.isPassed -> ext.success
                            else -> MaterialTheme.colorScheme.onSurfaceVariant
                        },
                    )

                    if (item.isCustom) {
                        Row {
                            IconButton(
                                onClick = onEdit,
                                modifier = Modifier.testTag("edit_event_${item.id}"),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Edit,
                                    contentDescription = "Редактировать событие",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            IconButton(
                                onClick = onDelete,
                                modifier = Modifier.testTag("delete_event_${item.id}"),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.DeleteOutline,
                                    contentDescription = "Удалить событие",
                                    tint = MaterialTheme.colorScheme.tertiary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun EmptyMilestonesCard(onAddClick: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Rounded.EventNote,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(36.dp),
            )
            Text(
                text = "В этой категории пока пусто",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                text = "Добавьте личную дату — встречу, отпуск, день рождения или памятный момент службы.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Button(
                onClick = onAddClick,
                modifier = Modifier.testTag("empty_add_event_button"),
            ) {
                PixelThemeIcon(
                    slot = PixelAssetSlot.ACT_ADD,
                    fallback = Icons.Rounded.Add,
                    contentDescription = null,
                    size = if (LocalDmbExtendedColors.current.isPixelTheme) 20.dp else 18.dp,
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text("Добавить событие")
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun EventEditorSheet(
    sheetState: androidx.compose.material3.SheetState,
    existingEvent: DmbEventEntity?,
    defaultDateMillis: Long,
    onSave: (title: String, description: String, dateMillis: Long, category: String) -> Unit,
    onDismiss: () -> Unit,
) {
    var title by remember(existingEvent) { mutableStateOf(existingEvent?.title.orEmpty()) }
    var description by remember(existingEvent) { mutableStateOf(existingEvent?.description.orEmpty()) }
    var selectedDate by remember(existingEvent) {
        mutableLongStateOf(DateUtils.startOfLocalDay(existingEvent?.dateMillis ?: defaultDateMillis))
    }
    var category by remember(existingEvent) {
        mutableStateOf(existingEvent?.category ?: EVENT_CATEGORY_PERSONAL)
    }
    var showDatePicker by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = if (existingEvent == null) "Новое событие" else "Изменить событие",
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onSurface,
            )

            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("Название события") },
                placeholder = { Text("Например: Увольнение в город") },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("event_title_input"),
            )

            OutlinedTextField(
                value = description,
                onValueChange = { description = it },
                label = { Text("Заметка (необязательно)") },
                maxLines = 2,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("event_desc_input"),
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                EVENT_CATEGORIES.forEach { (key, label) ->
                    FilterChip(
                        selected = category == key,
                        onClick = { category = key },
                        label = { Text(label) },
                    )
                }
            }

            OutlinedButton(
                onClick = { showDatePicker = true },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
                    .testTag("event_date_picker_button"),
            ) {
                Icon(
                    imageVector = Icons.Rounded.CalendarMonth,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Дата: ${DateUtils.formatLongDate(selectedDate)}",
                    fontWeight = FontWeight.Medium,
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                TextButton(
                    onClick = onDismiss,
                    modifier = Modifier.weight(1f),
                ) {
                    Text("Отмена")
                }
                Button(
                    onClick = { onSave(title, description, selectedDate, category) },
                    enabled = title.isNotBlank(),
                    modifier = Modifier
                        .weight(1.5f)
                        .testTag("event_save_button"),
                ) {
                    Text(if (existingEvent == null) "Добавить" else "Сохранить")
                }
            }
        }
    }

    if (showDatePicker) {
        val pickerState = rememberDatePickerState(
            initialSelectedDateMillis = DateUtils.localDayToUtcPickerMillis(selectedDate),
        )
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        pickerState.selectedDateMillis?.let { utc ->
                            selectedDate = DateUtils.utcPickerMillisToLocalDay(utc)
                        }
                        showDatePicker = false
                    },
                ) {
                    Text("Выбрать")
                }
            },
            dismissButton = {
                TextButton(onClick = { showDatePicker = false }) {
                    Text("Отмена")
                }
            },
        ) {
            DatePicker(state = pickerState)
        }
    }
}
