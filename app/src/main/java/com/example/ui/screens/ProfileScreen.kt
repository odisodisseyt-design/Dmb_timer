package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.MilitaryTech
import androidx.compose.material.icons.rounded.Palette
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.RestartAlt
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.BuildConfig
import com.example.data.AppUpdateInfo
import com.example.data.MilitaryRank
import com.example.data.ServiceBranch
import com.example.data.SilentUpdateState
import com.example.domain.DateUtils
import com.example.ui.components.PixelAssetSlot
import com.example.ui.components.PixelThemeIcon
import com.example.ui.theme.AccentPalette
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors
import com.example.ui.theme.ThemeMode
import com.example.viewmodel.DmbUiState
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    uiState: DmbUiState,
    onUpdateStartDate: (Long) -> Unit,
    onUpdateEndDate: (Long) -> Unit,
    onApplyOneYear: () -> Unit,
    onUpdateProfile: (name: String, unit: String, rank: MilitaryRank, branch: ServiceBranch) -> Unit,
    onUpdateThemeMode: (ThemeMode) -> Unit,
    onUpdateAccentPalette: (AccentPalette) -> Unit,
    onUpdateShowSeconds: (Boolean) -> Unit,
    onUpdateShowFunCounters: (Boolean) -> Unit,
    onUpdateShowCheckInCard: (Boolean) -> Unit,
    onUpdateShowVvnGameCard: (Boolean) -> Unit,
    onUpdateSilentUpdatesEnabled: (Boolean) -> Unit,
    silentUpdateState: SilentUpdateState,
    onOpenSilentUpdate: (AppUpdateInfo) -> Unit,
    onDismissSilentUpdate: (AppUpdateInfo) -> Unit,
    onCheckForUpdates: () -> Unit,
    onOpenWhatsNew: () -> Unit,
    isCheckingUpdate: Boolean,
    updateStatusMessage: String?,
    updateStatusIsError: Boolean,
    onShare: (String) -> Unit,
    onResetAll: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val settings = uiState.settings
    val ext = LocalDmbExtendedColors.current

    var showStartPicker by remember { mutableStateOf(false) }
    var showEndPicker by remember { mutableStateOf(false) }
    var showProfileSheet by remember { mutableStateOf(false) }
    var showResetDialog by remember { mutableStateOf(false) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(
            modifier = Modifier.widthIn(max = 620.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Column(modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp)) {
                Text(
                    text = "НАСТРОЙКИ И КАРТОЧКА",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.primary,
                )
                Text(
                    text = "Профиль службы",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }

            // Soldier Identity Card
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .clickable { showProfileSheet = true }
                    .testTag("soldier_profile_card"),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, ext.cardBorder),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(18.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(56.dp)
                            .background(MaterialTheme.colorScheme.primaryContainer, CircleShape)
                            .border(
                                1.5.dp,
                                MaterialTheme.colorScheme.primary.copy(alpha = 0.55f),
                                CircleShape,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(
                                imageVector = Icons.Rounded.MilitaryTech,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(20.dp),
                            )
                            Text(
                                text = settings.branch.shortLabel,
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontWeight = FontWeight.Bold,
                                ),
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }

                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = settings.soldierName.ifBlank { "Указать имя бойца" },
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = buildString {
                                append(settings.rank.displayName)
                                append(" · ")
                                append(settings.branch.displayName)
                                if (settings.unit.isNotBlank()) {
                                    append(" · ")
                                    append(settings.unit)
                                }
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    IconButton(
                        onClick = { showProfileSheet = true },
                        modifier = Modifier.testTag("edit_profile_button"),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Edit,
                            contentDescription = "Редактировать профиль",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }

            // Dates Section
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, ext.cardBorder),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    SectionTitle(
                        icon = Icons.Rounded.CalendarMonth,
                        title = "Даты службы",
                    )

                    DateSelectorRow(
                        label = "Дата призыва",
                        value = DateUtils.formatLongDate(settings.startDateMillis),
                        onClick = { showStartPicker = true },
                        testTag = "start_date_row",
                    )
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    DateSelectorRow(
                        label = "Дата ДМБ (увольнения)",
                        value = DateUtils.formatLongDate(settings.endDateMillis),
                        accent = true,
                        onClick = { showEndPicker = true },
                        testTag = "end_date_row",
                    )

                    OutlinedButton(
                        onClick = onApplyOneYear,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("apply_one_year_button"),
                    ) {
                        Text("Установить ровно 1 год от призыва")
                    }
                }
            }

            // Theme & Display Section
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, ext.cardBorder),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    SectionTitle(
                        icon = Icons.Rounded.Palette,
                        title = "Тема оформления",
                    )

                    SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                        ThemeMode.entries.forEachIndexed { index, mode ->
                            SegmentedButton(
                                selected = settings.themeMode == mode,
                                onClick = { onUpdateThemeMode(mode) },
                                shape = SegmentedButtonDefaults.itemShape(
                                    index = index,
                                    count = ThemeMode.entries.size,
                                ),
                                modifier = Modifier.testTag("theme_mode_${mode.name.lowercase()}"),
                            ) {
                                Text(
                                    text = mode.label,
                                    maxLines = 1,
                                    style = MaterialTheme.typography.labelLarge,
                                )
                            }
                        }
                    }

                    Text(
                        text = "Цветовая тема (${AccentPalette.readyEntries.size})",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    com.example.ui.components.ThemePaletteGrid(
                        selectedPalette = settings.accentPalette,
                        onSelectPalette = onUpdateAccentPalette,
                    )

                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                    SectionTitle(
                        icon = Icons.Rounded.Timer,
                        title = "Отображение таймера",
                    )

                    SwitchSettingRow(
                        title = "Показывать секунды",
                        subtitle = "Живой отсчёт секунд на главном экране",
                        checked = settings.showSeconds,
                        onCheckedChange = onUpdateShowSeconds,
                        testTag = "toggle_show_seconds",
                    )

                    SwitchSettingRow(
                        title = "Армейские счётчики",
                        subtitle = "Показывать бани, сны и приёмы пищи",
                        checked = settings.showFunCounters,
                        onCheckedChange = onUpdateShowFunCounters,
                        testTag = "toggle_fun_counters",
                    )

                    SwitchSettingRow(
                        title = "Ежедневный чек-ин",
                        subtitle = "Карточка отметки и серии дней на главном экране",
                        checked = settings.showCheckInCard,
                        onCheckedChange = onUpdateShowCheckInCard,
                        testTag = "toggle_show_checkin",
                    )

                    SwitchSettingRow(
                        title = "Мини-игры",
                        subtitle = "Карточка раздела со встроенными офлайн-играми на главном экране",
                        checked = settings.showVvnGameCard,
                        onCheckedChange = onUpdateShowVvnGameCard,
                        testTag = "toggle_show_vvn_game",
                    )
                }
            }

            // Updates Section
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, ext.cardBorder),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    SectionTitle(
                        icon = Icons.Rounded.SystemUpdate,
                        title = "Обновления",
                    )

                    Text(
                        text = "Текущая версия: ${BuildConfig.VERSION_NAME}",
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontFamily = JetBrainsMonoFontFamily,
                        ),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )

                    SwitchSettingRow(
                        title = "Бесшумные обновления",
                        subtitle = "Фоновая синхронизация цитат, фактов и предзагрузка APK без всплывающих окон",
                        checked = settings.silentUpdatesEnabled,
                        onCheckedChange = onUpdateSilentUpdatesEnabled,
                        testTag = "toggle_silent_updates",
                    )

                    Text(
                        text = formatLastSyncLabel(silentUpdateState.lastSyncMillis),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )

                    silentUpdateState.cachedUpdate?.let { cached ->
                        val sizeText = if (cached.sizeBytes > 0L) {
                            val mb = cached.sizeBytes.toDouble() / (1024.0 * 1024.0)
                            String.format(Locale.US, " · %.1f МБ", mb)
                        } else {
                            ""
                        }
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = "Доступна версия ${cached.versionName}$sizeText",
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                Text(
                                    text = when {
                                        silentUpdateState.downloadedApkPath != null ->
                                            "APK загружен в фоне и готов к установке внутри приложения."
                                        cached.changelog.isNotBlank() -> cached.changelog
                                        else -> "На GitHub вышла новая сборка. Нажмите «Установить» для загрузки."
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 3,
                                )
                                if (silentUpdateState.isDownloading) {
                                    val progress = silentUpdateState.downloadProgress
                                    if (progress != null) {
                                        LinearProgressIndicator(
                                            progress = { progress },
                                            modifier = Modifier.fillMaxWidth(),
                                        )
                                    } else {
                                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                    }
                                }
                                silentUpdateState.installStatusMessage?.let { status ->
                                    Text(
                                        text = status,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = if (silentUpdateState.installStatusIsError) {
                                            MaterialTheme.colorScheme.tertiary
                                        } else {
                                            ext.success
                                        },
                                    )
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Button(
                                        onClick = { onOpenSilentUpdate(cached) },
                                        enabled = !silentUpdateState.isDownloading,
                                        modifier = Modifier
                                            .weight(1f)
                                            .testTag("silent_update_open_button"),
                                    ) {
                                        Text(
                                            when {
                                                silentUpdateState.isDownloading -> "Загрузка…"
                                                silentUpdateState.downloadedApkPath != null -> "Установить"
                                                else -> "Скачать и установить"
                                            }
                                        )
                                    }
                                    TextButton(
                                        onClick = { onDismissSilentUpdate(cached) },
                                        enabled = !silentUpdateState.isDownloading,
                                        modifier = Modifier.testTag("silent_update_dismiss_button"),
                                    ) {
                                        Text("Скрыть")
                                    }
                                }
                            }
                        }
                    }

                    if (!updateStatusMessage.isNullOrBlank()) {
                        val statusColor = if (updateStatusIsError) {
                            MaterialTheme.colorScheme.tertiary
                        } else {
                            ext.success
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(
                                imageVector = if (updateStatusIsError) {
                                    Icons.Rounded.ErrorOutline
                                } else {
                                    Icons.Rounded.CheckCircle
                                },
                                contentDescription = null,
                                tint = statusColor,
                                modifier = Modifier.size(18.dp),
                            )
                            Text(
                                text = updateStatusMessage,
                                style = MaterialTheme.typography.bodySmall,
                                color = statusColor,
                            )
                        }
                    }

                    OutlinedButton(
                        onClick = onCheckForUpdates,
                        enabled = !isCheckingUpdate,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("check_updates_button"),
                    ) {
                        if (isCheckingUpdate) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Проверяем…")
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Проверить обновления")
                        }
                    }

                    TextButton(
                        onClick = onOpenWhatsNew,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("open_whats_new_button"),
                    ) {
                        Text("Что нового в v${BuildConfig.VERSION_NAME}")
                    }
                }
            }

            // Actions Section
            Button(
                onClick = { onShare(uiState.snapshot.shareText) },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .testTag("profile_share_button"),
            ) {
                PixelThemeIcon(
                    slot = PixelAssetSlot.ACT_SHARE,
                    fallback = Icons.Rounded.Share,
                    contentDescription = null,
                    size = if (LocalDmbExtendedColors.current.isPixelTheme) 22.dp else 18.dp,
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text("Поделиться статусом службы")
            }

            OutlinedButton(
                onClick = { showResetDialog = true },
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = MaterialTheme.colorScheme.tertiary,
                ),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.tertiary.copy(alpha = 0.45f)),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
                    .testTag("reset_data_button"),
            ) {
                Icon(
                    imageVector = Icons.Rounded.RestartAlt,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text("Сбросить настройки и события")
            }

            Spacer(modifier = Modifier.height(6.dp))
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 8.dp)
                    .testTag("developer_credit_footer"),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = buildAnnotatedString {
                        append("POWERED BY ")
                        withStyle(
                            SpanStyle(
                                color = MaterialTheme.colorScheme.primary,
                                fontWeight = FontWeight.Bold,
                            )
                        ) {
                            append("ARGO")
                        }
                    },
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontFamily = JetBrainsMonoFontFamily,
                        letterSpacing = 1.6.sp,
                    ),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
                Text(
                    text = "ДМБ Таймер · v${BuildConfig.VERSION_NAME}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                    textAlign = TextAlign.Center,
                )
            }

            Spacer(modifier = Modifier.height(8.dp))
        }
    }

    if (showStartPicker) {
        val state = rememberDatePickerState(
            initialSelectedDateMillis = DateUtils.localDayToUtcPickerMillis(settings.startDateMillis),
        )
        DatePickerDialog(
            onDismissRequest = { showStartPicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        state.selectedDateMillis?.let { utc ->
                            onUpdateStartDate(DateUtils.utcPickerMillisToLocalDay(utc))
                        }
                        showStartPicker = false
                    },
                ) {
                    Text("Сохранить")
                }
            },
            dismissButton = {
                TextButton(onClick = { showStartPicker = false }) { Text("Отмена") }
            },
        ) {
            DatePicker(state = state)
        }
    }

    if (showEndPicker) {
        val state = rememberDatePickerState(
            initialSelectedDateMillis = DateUtils.localDayToUtcPickerMillis(settings.endDateMillis),
        )
        DatePickerDialog(
            onDismissRequest = { showEndPicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        state.selectedDateMillis?.let { utc ->
                            onUpdateEndDate(DateUtils.utcPickerMillisToLocalDay(utc))
                        }
                        showEndPicker = false
                    },
                ) {
                    Text("Сохранить")
                }
            },
            dismissButton = {
                TextButton(onClick = { showEndPicker = false }) { Text("Отмена") }
            },
        ) {
            DatePicker(state = state)
        }
    }

    if (showProfileSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        var name by remember(showProfileSheet) { mutableStateOf(settings.soldierName) }
        var unit by remember(showProfileSheet) { mutableStateOf(settings.unit) }
        var rank by remember(showProfileSheet) { mutableStateOf(settings.rank) }
        var branch by remember(showProfileSheet) { mutableStateOf(settings.branch) }

        ModalBottomSheet(
            onDismissRequest = { showProfileSheet = false },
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
                    text = "Карточка бойца",
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.onSurface,
                )

                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Имя или позывной") },
                    placeholder = { Text("Например: Алексей") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("profile_name_input"),
                )

                OutlinedTextField(
                    value = unit,
                    onValueChange = { unit = it },
                    label = { Text("Войсковая часть (необязательно)") },
                    placeholder = { Text("Например: в/ч 12345") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("profile_unit_input"),
                )

                Text(
                    text = "Звание",
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    MilitaryRank.entries.forEach { item ->
                        FilterChip(
                            selected = rank == item,
                            onClick = { rank = item },
                            label = { Text(item.displayName) },
                        )
                    }
                }

                Text(
                    text = "Род войск",
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    ServiceBranch.entries.forEach { item ->
                        FilterChip(
                            selected = branch == item,
                            onClick = { branch = item },
                            label = { Text(item.displayName) },
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    TextButton(
                        onClick = { showProfileSheet = false },
                        modifier = Modifier.weight(1f),
                    ) {
                        Text("Отмена")
                    }
                    Button(
                        onClick = {
                            onUpdateProfile(name, unit, rank, branch)
                            showProfileSheet = false
                        },
                        modifier = Modifier
                            .weight(1.5f)
                            .testTag("profile_save_button"),
                    ) {
                        Text("Сохранить")
                    }
                }
            }
        }
    }

    if (showResetDialog) {
        AlertDialog(
            onDismissRequest = { showResetDialog = false },
            title = { Text("Сбросить все данные?") },
            text = {
                Text("Будут сброшены даты службы, данные профиля, тема, события, сослуживцы, заметки в календаре, серия чек-инов и рекорд мини-игры.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onResetAll()
                        showResetDialog = false
                    },
                    modifier = Modifier.testTag("confirm_reset_button"),
                ) {
                    Text("Сбросить", color = MaterialTheme.colorScheme.tertiary)
                }
            },
            dismissButton = {
                TextButton(onClick = { showResetDialog = false }) {
                    Text("Отмена")
                }
            },
        )
    }
}

@Composable
private fun SectionTitle(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(18.dp),
        )
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

@Composable
private fun DateSelectorRow(
    label: String,
    value: String,
    accent: Boolean = false,
    onClick: () -> Unit,
    testTag: String,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp, horizontal = 4.dp)
            .testTag(testTag),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        Text(
            text = value,
            style = MaterialTheme.typography.labelLarge.copy(
                fontFamily = JetBrainsMonoFontFamily,
            ),
            color = if (accent) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun SwitchSettingRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    testTag: String,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable { onCheckedChange(!checked) }
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = 12.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            modifier = Modifier.testTag(testTag),
        )
    }
}

private fun formatLastSyncLabel(millis: Long): String {
    if (millis <= 0L) return "Последняя тихая проверка: ожидает подключения"
    val formatter = SimpleDateFormat("dd.MM.yyyy HH:mm", Locale.getDefault())
    return "Последняя тихая проверка: ${formatter.format(Date(millis))}"
}
