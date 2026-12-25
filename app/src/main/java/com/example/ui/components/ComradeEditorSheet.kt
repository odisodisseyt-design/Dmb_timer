package com.example.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.COMRADE_COLORS
import com.example.data.ComradeEntity
import com.example.domain.DateUtils

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ComradeEditorSheet(
    existingComrade: ComradeEntity?,
    defaultStartMillis: Long,
    defaultEndMillis: Long,
    onSave: (existingId: Long?, name: String, startMillis: Long, endMillis: Long, colorHex: Long, note: String) -> Unit,
    onDelete: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var name by remember(existingComrade) { mutableStateOf(existingComrade?.name.orEmpty()) }
    var note by remember(existingComrade) { mutableStateOf(existingComrade?.note.orEmpty()) }
    var startMillis by remember(existingComrade) {
        mutableLongStateOf(existingComrade?.startDateMillis ?: defaultStartMillis)
    }
    var endMillis by remember(existingComrade) {
        mutableLongStateOf(existingComrade?.endDateMillis ?: defaultEndMillis)
    }
    var colorHex by remember(existingComrade) {
        mutableLongStateOf(existingComrade?.colorHex ?: COMRADE_COLORS.first())
    }
    var showStartPicker by remember { mutableStateOf(false) }
    var showEndPicker by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }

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
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (existingComrade == null) "Новый сослуживец" else "Редактировать бойца",
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                if (existingComrade != null) {
                    IconButton(
                        onClick = { showDeleteConfirm = true },
                        modifier = Modifier.testTag("delete_comrade_button"),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.DeleteOutline,
                            contentDescription = "Удалить сослуживца",
                            tint = MaterialTheme.colorScheme.tertiary,
                        )
                    }
                }
            }

            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Имя или позывной") },
                placeholder = { Text("Например: Макс") },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("comrade_name_input"),
            )

            OutlinedTextField(
                value = note,
                onValueChange = { note = it },
                label = { Text("Подразделение / заметка") },
                placeholder = { Text("Например: 2 взвод, связист") },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("comrade_note_input"),
            )

            Text(
                text = "Цвет солдатика на шкале",
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                COMRADE_COLORS.forEach { hex ->
                    val isSelected = colorHex == hex
                    Box(
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(Color(hex), CircleShape)
                            .then(
                                if (isSelected) {
                                    Modifier.border(2.5.dp, Color.White, CircleShape)
                                } else {
                                    Modifier
                                }
                            )
                            .clickable { colorHex = hex }
                            .testTag("comrade_color_${hex.toString(16)}"),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isSelected) {
                            Icon(
                                imageVector = Icons.Rounded.Check,
                                contentDescription = "Выбранный цвет",
                                tint = Color(0xFF141317),
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            }

            OutlinedButton(
                onClick = { showStartPicker = true },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .testTag("comrade_start_date_button"),
            ) {
                Icon(Icons.Rounded.CalendarMonth, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Призыв: ${DateUtils.formatLongDate(startMillis)}",
                    fontWeight = FontWeight.Medium,
                )
            }

            OutlinedButton(
                onClick = { showEndPicker = true },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .testTag("comrade_end_date_button"),
            ) {
                Icon(Icons.Rounded.CalendarMonth, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "ДМБ: ${DateUtils.formatLongDate(endMillis)}",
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
                    onClick = {
                        onSave(existingComrade?.id, name, startMillis, endMillis, colorHex, note)
                        onDismiss()
                    },
                    enabled = name.isNotBlank(),
                    modifier = Modifier
                        .weight(1.5f)
                        .testTag("save_comrade_button"),
                ) {
                    Text(if (existingComrade == null) "Добавить" else "Сохранить")
                }
            }
        }
    }

    if (showStartPicker) {
        val state = rememberDatePickerState(
            initialSelectedDateMillis = DateUtils.localDayToUtcPickerMillis(startMillis),
        )
        DatePickerDialog(
            onDismissRequest = { showStartPicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        state.selectedDateMillis?.let { utc ->
                            val newStart = DateUtils.utcPickerMillisToLocalDay(utc)
                            startMillis = newStart
                            if (endMillis <= newStart) {
                                endMillis = DateUtils.addDaysLocal(newStart, 365)
                            }
                        }
                        showStartPicker = false
                    },
                ) { Text("Выбрать") }
            },
            dismissButton = {
                TextButton(onClick = { showStartPicker = false }) { Text("Отмена") }
            },
        ) { DatePicker(state = state) }
    }

    if (showEndPicker) {
        val state = rememberDatePickerState(
            initialSelectedDateMillis = DateUtils.localDayToUtcPickerMillis(endMillis),
        )
        DatePickerDialog(
            onDismissRequest = { showEndPicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        state.selectedDateMillis?.let { utc ->
                            val newEnd = DateUtils.utcPickerMillisToLocalDay(utc)
                            endMillis = newEnd
                            if (startMillis >= newEnd) {
                                startMillis = DateUtils.addDaysLocal(newEnd, -365)
                            }
                        }
                        showEndPicker = false
                    },
                ) { Text("Выбрать") }
            },
            dismissButton = {
                TextButton(onClick = { showEndPicker = false }) { Text("Отмена") }
            },
        ) { DatePicker(state = state) }
    }

    if (showDeleteConfirm && existingComrade != null) {
        AlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            title = { Text("Удалить сослуживца?") },
            text = { Text("Боец «${existingComrade.name}» будет удалён со шкалы.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        onDelete(existingComrade.id)
                        showDeleteConfirm = false
                        onDismiss()
                    },
                    modifier = Modifier.testTag("confirm_delete_comrade_button"),
                ) {
                    Text("Удалить", color = MaterialTheme.colorScheme.tertiary)
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteConfirm = false }) {
                    Text("Отмена")
                }
            },
        )
    }
}
