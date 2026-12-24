package com.example.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Celebration
import androidx.compose.material.icons.rounded.DonutLarge
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.MilitaryTech
import androidx.compose.material.icons.rounded.Radar
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material.icons.rounded.Train
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.VideogameAsset
import androidx.compose.material.icons.rounded.WbTwilight
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.example.R
import com.example.data.ComradeEntity
import com.example.data.DialStyle
import com.example.domain.ArmyNumberBadge
import com.example.domain.DateUtils
import com.example.domain.DmbSnapshot
import com.example.domain.MilestoneItem
import com.example.domain.ServiceStatus
import com.example.ui.components.AmbientEmbersLayer
import com.example.ui.components.ChronographGauge
import com.example.ui.components.ComradeEditorSheet
import com.example.ui.components.HomeboundTrack
import com.example.ui.components.PixelHeroSceneCard
import com.example.ui.components.PixelRetroBar
import com.example.ui.components.PixelRunnerTrack
import com.example.ui.components.SaluteBurstOverlay
import com.example.ui.components.SquadRaceCard
import com.example.ui.components.ThemePickerSheet
import com.example.ui.theme.AccentPalette
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors
import com.example.ui.theme.PixelBezelOuter
import com.example.ui.theme.PixelSunsetAmber
import com.example.ui.theme.PressStart2PFontFamily
import com.example.ui.theme.ThemeMode
import com.example.ui.theme.WarriorEra
import com.example.viewmodel.CounterUnit
import com.example.viewmodel.DmbUiState
import java.util.Locale

@Composable
fun TimerScreen(
    uiState: DmbUiState,
    onSelectUnit: (CounterUnit) -> Unit,
    onSelectDialStyle: (DialStyle) -> Unit,
    onToggleAmbientEmbers: (Boolean) -> Unit,
    onSelectAccentPalette: (AccentPalette) -> Unit,
    onSelectThemeMode: (ThemeMode) -> Unit,
    onSaveComrade: (existingId: Long?, name: String, startMillis: Long, endMillis: Long, colorHex: Long, note: String) -> Unit,
    onDeleteComrade: (Long) -> Unit,
    onShare: (String) -> Unit,
    onOpenEvents: () -> Unit,
    onOpenCalendar: () -> Unit,
    onOpenProfile: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val snapshot = uiState.snapshot
    val settings = uiState.settings
    val ext = LocalDmbExtendedColors.current
    val isPixel = ext.isPixelTheme
    val scrollState = rememberScrollState()
    var saluteTriggerId by remember { mutableIntStateOf(0) }
    var showComradeSheet by remember { mutableStateOf(false) }
    var showThemeSheet by remember { mutableStateOf(false) }
    var editingComrade by remember { mutableStateOf<ComradeEntity?>(null) }
    val haptic = LocalHapticFeedback.current

    val fireSalute: () -> Unit = {
        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        saluteTriggerId += 1
    }

    val togglePixelTheme: () -> Unit = {
        val next = if (settings.accentPalette == AccentPalette.PIXEL_RETRO) {
            AccentPalette.OLIVE_BRASS
        } else {
            AccentPalette.PIXEL_RETRO
        }
        onSelectAccentPalette(next)
    }

    val profileSubtitle = remember(settings) {
        buildString {
            if (settings.soldierName.isNotBlank()) {
                append(settings.rank.displayName)
                append(" ")
                append(settings.soldierName)
            } else {
                append(settings.branch.displayName)
            }
            if (settings.unit.isNotBlank()) {
                append(" · ")
                append(settings.unit)
            }
        }
    }

    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val isWide = maxWidth >= 700.dp

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(scrollState)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(
                modifier = Modifier.widthIn(max = if (isWide) 920.dp else 600.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                when (ext.warriorEra) {
                    WarriorEra.PIXEL -> PixelHeroSceneCard(
                        snapshot = snapshot,
                        profileSubtitle = profileSubtitle,
                        onShare = { onShare(snapshot.shareText) },
                        onOpenProfile = onOpenProfile,
                        onFireSalute = fireSalute,
                        saluteTriggerId = saluteTriggerId,
                    )
                    WarriorEra.VVN -> VvnHeroHeaderCard(
                        snapshot = snapshot,
                        profileSubtitle = profileSubtitle,
                        onShare = { onShare(snapshot.shareText) },
                        onOpenProfile = onOpenProfile,
                        onFireSalute = fireSalute,
                        saluteTriggerId = saluteTriggerId,
                    )
                    else -> HeroHeaderCard(
                        uiState = uiState,
                        profileSubtitle = profileSubtitle,
                        onShare = { onShare(snapshot.shareText) },
                        onOpenProfile = onOpenProfile,
                    )
                }

                if (isWide) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            GaugePanelCard(
                                snapshot = snapshot,
                                dialStyle = settings.dialStyle,
                                ambientEmbers = settings.ambientEmbers,
                                isPixelTheme = isPixel,
                                saluteBurstTrigger = saluteTriggerId,
                                onSelectDialStyle = onSelectDialStyle,
                                onToggleEmbers = onToggleAmbientEmbers,
                                onTogglePixelTheme = togglePixelTheme,
                                onOpenThemes = { showThemeSheet = true },
                                onFireSalute = fireSalute,
                            )
                            ServiceSpanCard(
                                startMillis = settings.startDateMillis,
                                endMillis = settings.endDateMillis,
                                snapshot = snapshot,
                                isPixel = isPixel,
                                onEditDates = onOpenProfile,
                            )
                        }
                        Column(
                            modifier = Modifier.weight(1.1f),
                            verticalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            LiveCountdownSection(
                                snapshot = snapshot,
                                showSeconds = settings.showSeconds,
                                isPixel = isPixel,
                            )
                            if (uiState.todayTrivia.isNotEmpty() || uiState.nextTrivia != null) {
                                ArmyTriviaStripCard(
                                    todayTrivia = uiState.todayTrivia,
                                    nextTrivia = uiState.nextTrivia,
                                    isPixel = isPixel,
                                    onClick = onOpenCalendar,
                                )
                            }
                            SquadRaceCard(
                                selfName = settings.soldierName,
                                selfProgress = snapshot.progressFraction,
                                selfRemainingDays = snapshot.remainingDays,
                                selfCompleted = snapshot.status == ServiceStatus.COMPLETED,
                                comrades = uiState.comrades,
                                onAddComrade = {
                                    editingComrade = null
                                    showComradeSheet = true
                                },
                                onEditComrade = { entity ->
                                    editingComrade = entity
                                    showComradeSheet = true
                                },
                            )
                            DayProgressStripCard(snapshot = snapshot, isPixel = isPixel)
                            AlternativeCounterCard(
                                snapshot = snapshot,
                                selectedUnit = uiState.selectedUnit,
                                showFunCounters = settings.showFunCounters,
                                onSelectUnit = onSelectUnit,
                            )
                            uiState.nextMilestone?.let { next ->
                                NextMilestoneCard(
                                    milestone = next,
                                    onClick = onOpenEvents,
                                )
                            }
                            QuoteCard(
                                text = snapshot.quoteOfDay.text,
                                tag = snapshot.quoteOfDay.tag,
                                onShare = {
                                    onShare("«${snapshot.quoteOfDay.text}»\n\n${snapshot.shareText}")
                                },
                            )
                        }
                    }
                } else {
                    LiveCountdownSection(
                        snapshot = snapshot,
                        showSeconds = settings.showSeconds,
                        isPixel = isPixel,
                    )
                    if (uiState.todayTrivia.isNotEmpty() || uiState.nextTrivia != null) {
                        ArmyTriviaStripCard(
                            todayTrivia = uiState.todayTrivia,
                            nextTrivia = uiState.nextTrivia,
                            isPixel = isPixel,
                            onClick = onOpenCalendar,
                        )
                    }
                    SquadRaceCard(
                        selfName = settings.soldierName,
                        selfProgress = snapshot.progressFraction,
                        selfRemainingDays = snapshot.remainingDays,
                        selfCompleted = snapshot.status == ServiceStatus.COMPLETED,
                        comrades = uiState.comrades,
                        onAddComrade = {
                            editingComrade = null
                            showComradeSheet = true
                        },
                        onEditComrade = { entity ->
                            editingComrade = entity
                            showComradeSheet = true
                        },
                    )
                    GaugePanelCard(
                        snapshot = snapshot,
                        dialStyle = settings.dialStyle,
                        ambientEmbers = settings.ambientEmbers,
                        isPixelTheme = isPixel,
                        saluteBurstTrigger = saluteTriggerId,
                        onSelectDialStyle = onSelectDialStyle,
                        onToggleEmbers = onToggleAmbientEmbers,
                        onTogglePixelTheme = togglePixelTheme,
                        onOpenThemes = { showThemeSheet = true },
                        onFireSalute = fireSalute,
                    )
                    DayProgressStripCard(snapshot = snapshot, isPixel = isPixel)
                    AlternativeCounterCard(
                        snapshot = snapshot,
                        selectedUnit = uiState.selectedUnit,
                        showFunCounters = settings.showFunCounters,
                        onSelectUnit = onSelectUnit,
                    )
                    ServiceSpanCard(
                        startMillis = settings.startDateMillis,
                        endMillis = settings.endDateMillis,
                        snapshot = snapshot,
                        isPixel = isPixel,
                        onEditDates = onOpenProfile,
                    )
                    uiState.nextMilestone?.let { next ->
                        NextMilestoneCard(
                            milestone = next,
                            onClick = onOpenEvents,
                        )
                    }
                    QuoteCard(
                        text = snapshot.quoteOfDay.text,
                        tag = snapshot.quoteOfDay.tag,
                        onShare = {
                            onShare("«${snapshot.quoteOfDay.text}»\n\n${snapshot.shareText}")
                        },
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))
            }
        }
    }

    if (showComradeSheet) {
        ComradeEditorSheet(
            existingComrade = editingComrade,
            defaultStartMillis = settings.startDateMillis,
            defaultEndMillis = settings.endDateMillis,
            onSave = onSaveComrade,
            onDelete = onDeleteComrade,
            onDismiss = { showComradeSheet = false },
        )
    }

    if (showThemeSheet) {
        ThemePickerSheet(
            themeMode = settings.themeMode,
            selectedPalette = settings.accentPalette,
            onSelectThemeMode = onSelectThemeMode,
            onSelectPalette = onSelectAccentPalette,
            onDismiss = { showThemeSheet = false },
        )
    }
}

@Composable
private fun HeroHeaderCard(
    uiState: DmbUiState,
    profileSubtitle: String,
    onShare: () -> Unit,
    onOpenProfile: () -> Unit,
) {
    val snapshot = uiState.snapshot
    val previewPainter = if (LocalInspectionMode.current) {
        painterResource(R.drawable.img_dmb_hero)
    } else {
        null
    }

    val titleLine = when (snapshot.status) {
        ServiceStatus.BEFORE_SERVICE -> "ДО НАЧАЛА СЛУЖБЫ"
        ServiceStatus.IN_SERVICE -> "ДО ДОМА"
        ServiceStatus.COMPLETED -> "ДЕМБЕЛЬ СОСТОЯЛСЯ"
    }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .clickable(onClick = onOpenProfile)
            .testTag("hero_header_card"),
        shape = RoundedCornerShape(22.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(132.dp),
        ) {
            AsyncImage(
                model = R.drawable.img_dmb_hero,
                contentDescription = "Фон с сопками и топографическими линиями",
                placeholder = previewPainter,
                error = previewPainter,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                Color(0xCC0D130E),
                                Color(0xB30F1610),
                                Color(0xE60E140F),
                            ),
                        )
                    ),
            )

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(start = 18.dp, end = 8.dp, top = 14.dp, bottom = 14.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Surface(
                        color = MaterialTheme.colorScheme.primary.copy(alpha = 0.2f),
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.MilitaryTech,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = snapshot.draftSeasonLabel,
                                style = MaterialTheme.typography.labelSmall,
                                color = Color(0xFFF3EFE2),
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = onOpenProfile,
                            modifier = Modifier.testTag("header_settings_button"),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Tune,
                                contentDescription = "Настроить даты и профиль",
                                tint = Color(0xFFE7ECE5),
                                modifier = Modifier.size(21.dp),
                            )
                        }
                        IconButton(
                            onClick = onShare,
                            modifier = Modifier.testTag("header_share_button"),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Share,
                                contentDescription = "Поделиться прогрессом",
                                tint = Color(0xFFE7ECE5),
                                modifier = Modifier.size(21.dp),
                            )
                        }
                    }
                }

                Column(modifier = Modifier.padding(end = 10.dp)) {
                    Text(
                        text = titleLine,
                        style = MaterialTheme.typography.headlineSmall.copy(
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.8.sp,
                        ),
                        color = Color(0xFFF7F5EE),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = profileSubtitle,
                        style = MaterialTheme.typography.bodyMedium,
                        color = Color(0xFFD0DACD),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun VvnHeroHeaderCard(
    snapshot: DmbSnapshot,
    profileSubtitle: String,
    onShare: () -> Unit,
    onOpenProfile: () -> Unit,
    onFireSalute: () -> Unit,
    saluteTriggerId: Int,
) {
    val previewPainter = if (LocalInspectionMode.current) {
        painterResource(R.drawable.img_vvn_rooftop)
    } else {
        null
    }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .clickable(onClick = onFireSalute)
            .testTag("vvn_hero_header_card"),
        shape = RoundedCornerShape(22.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(176.dp),
        ) {
            AsyncImage(
                model = R.drawable.img_vvn_rooftop,
                contentDescription = "Пост воздушно-визуального наблюдения на крыше казармы, наблюдение за БПЛА",
                placeholder = previewPainter,
                error = previewPainter,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                Color(0x990A111C),
                                Color(0x330A111C),
                                Color(0xE60B131F),
                            ),
                        )
                    ),
            )

            SaluteBurstOverlay(
                triggerId = saluteTriggerId,
                primaryColor = MaterialTheme.colorScheme.primary,
                secondaryColor = MaterialTheme.colorScheme.secondary,
                tertiaryColor = MaterialTheme.colorScheme.tertiary,
                modifier = Modifier.fillMaxSize(),
            )

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(start = 16.dp, end = 8.dp, top = 12.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Surface(
                        color = Color(0xCC0D1826),
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Radar,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = "ПОСТ ВВН · ${snapshot.draftSeasonLabel}",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color(0xFFE8F2FA),
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = onOpenProfile,
                            modifier = Modifier.testTag("vvn_header_settings_button"),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Tune,
                                contentDescription = "Настроить даты и профиль",
                                tint = Color(0xFFE8F2FA),
                                modifier = Modifier.size(21.dp),
                            )
                        }
                        IconButton(
                            onClick = onShare,
                            modifier = Modifier.testTag("vvn_header_share_button"),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Share,
                                contentDescription = "Поделиться прогрессом",
                                tint = Color(0xFFE8F2FA),
                                modifier = Modifier.size(21.dp),
                            )
                        }
                    }
                }

                Column(modifier = Modifier.padding(end = 10.dp)) {
                    Text(
                        text = "НЕБО ПОД КОНТРОЛЕМ",
                        style = MaterialTheme.typography.titleLarge.copy(
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.6.sp,
                        ),
                        color = Color(0xFFF5FAFF),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = "Наблюдение за БПЛА · $profileSubtitle",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color(0xFFC5D8EA),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun ArmyTriviaStripCard(
    todayTrivia: List<ArmyNumberBadge>,
    nextTrivia: ArmyNumberBadge?,
    isPixel: Boolean,
    onClick: () -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val cardShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(18.dp)
    val mainBadge = todayTrivia.firstOrNull()

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clip(cardShape)
            .clickable(onClick = onClick)
            .testTag("army_trivia_strip_card"),
        shape = cardShape,
        colors = CardDefaults.cardColors(
            containerColor = if (mainBadge != null) {
                ext.goldAccent.copy(alpha = 0.14f)
            } else {
                MaterialTheme.colorScheme.surface
            },
        ),
        border = BorderStroke(
            width = if (isPixel) 2.dp else 1.dp,
            color = if (mainBadge != null) ext.goldAccent.copy(alpha = 0.65f) else ext.cardBorder,
        ),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .background(
                        ext.goldAccent.copy(alpha = 0.2f),
                        if (isPixel) RoundedCornerShape(2.dp) else CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.AutoAwesome,
                    contentDescription = null,
                    tint = ext.goldAccent,
                    modifier = Modifier.size(20.dp),
                )
            }

            Column(modifier = Modifier.weight(1f)) {
                if (mainBadge != null) {
                    val metric = if (mainBadge.isPassedMetric) "отслужено" else "осталось"
                    Text(
                        text = "СЕГОДНЯ КРАСИВАЯ ДАТА",
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                        color = ext.goldAccent,
                    )
                    Text(
                        text = "${mainBadge.number} $metric — ${mainBadge.label}",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                } else if (nextTrivia != null) {
                    val metric = if (nextTrivia.isPassedMetric) "отслужено" else "осталось"
                    Text(
                        text = "СКОРО · ЧЕРЕЗ ${nextTrivia.daysFromToday} ${DateUtils.pluralRu(nextTrivia.daysFromToday, "ДЕНЬ", "ДНЯ", "ДНЕЙ")}",
                        style = MaterialTheme.typography.labelSmall,
                        color = ext.goldAccent,
                    )
                    Text(
                        text = "${nextTrivia.number} $metric — ${nextTrivia.label}",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Icon(
                imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                contentDescription = "Открыть календарь",
                tint = ext.goldAccent,
                modifier = Modifier.size(18.dp),
            )
        }
    }
}

@Composable
private fun GaugePanelCard(
    snapshot: DmbSnapshot,
    dialStyle: DialStyle,
    ambientEmbers: Boolean,
    isPixelTheme: Boolean,
    saluteBurstTrigger: Int,
    onSelectDialStyle: (DialStyle) -> Unit,
    onToggleEmbers: (Boolean) -> Unit,
    onTogglePixelTheme: () -> Unit,
    onOpenThemes: () -> Unit,
    onFireSalute: () -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val remainingHoursTotal = if (snapshot.status == ServiceStatus.COMPLETED) {
        0L
    } else {
        snapshot.displayDays * 24L + snapshot.displayHours
    }
    val cardShape = if (isPixelTheme) RoundedCornerShape(2.dp) else RoundedCornerShape(24.dp)

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = cardShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(if (isPixelTheme) 2.dp else 1.dp, if (isPixelTheme) PixelBezelOuter else ext.cardBorder),
    ) {
        Box(modifier = Modifier.fillMaxWidth()) {
            if (ambientEmbers) {
                AmbientEmbersLayer(
                    color = MaterialTheme.colorScheme.primary,
                    secondaryColor = MaterialTheme.colorScheme.secondary,
                    modifier = Modifier.matchParentSize(),
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 18.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                ChronographGauge(
                    progress = snapshot.progressFraction,
                    orderFraction = snapshot.orderProgressFraction,
                    percentText = snapshot.progressPercentFormatted,
                    passedDays = snapshot.passedDays,
                    remainingDays = snapshot.remainingDays,
                    remainingWeeks = snapshot.remainingWeeks,
                    remainingHoursTotal = remainingHoursTotal,
                    totalDays = snapshot.totalDays,
                    clockSecond = snapshot.clockSecond,
                    status = snapshot.status,
                    dialStyle = dialStyle,
                    saluteBurstTrigger = saluteBurstTrigger,
                    onGaugeTap = {},
                )

                Spacer(modifier = Modifier.height(12.dp))

                // Interactive visual flair control bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    AssistChip(
                        onClick = onOpenThemes,
                        label = {
                            Text(
                                text = "Темы",
                                style = MaterialTheme.typography.labelLarge,
                            )
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Tune,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(16.dp),
                            )
                        },
                        modifier = Modifier.testTag("open_themes_sheet_chip"),
                    )

                    FilterChip(
                        selected = isPixelTheme,
                        onClick = onTogglePixelTheme,
                        label = {
                            Text(
                                text = "16-бит",
                                style = MaterialTheme.typography.labelLarge,
                            )
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.VideogameAsset,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                            selectedLabelColor = MaterialTheme.colorScheme.primary,
                            selectedLeadingIconColor = MaterialTheme.colorScheme.primary,
                        ),
                        modifier = Modifier.testTag("toggle_pixel_theme_chip"),
                    )

                    DialStyle.entries.forEach { style ->
                        val icon = when (style) {
                            DialStyle.CHRONO -> Icons.Rounded.Speed
                            DialStyle.RADAR -> Icons.Rounded.Radar
                            DialStyle.SEGMENTS -> Icons.Rounded.DonutLarge
                        }
                        FilterChip(
                            selected = dialStyle == style,
                            onClick = { onSelectDialStyle(style) },
                            label = {
                                Text(
                                    text = style.label,
                                    style = MaterialTheme.typography.labelLarge,
                                )
                            },
                            leadingIcon = {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                                selectedLabelColor = MaterialTheme.colorScheme.primary,
                                selectedLeadingIconColor = MaterialTheme.colorScheme.primary,
                            ),
                            modifier = Modifier.testTag("dial_style_${style.name.lowercase()}"),
                        )
                    }

                    FilterChip(
                        selected = ambientEmbers,
                        onClick = { onToggleEmbers(!ambientEmbers) },
                        label = {
                            Text(
                                text = "Искры",
                                style = MaterialTheme.typography.labelLarge,
                            )
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.AutoAwesome,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.secondaryContainer,
                            selectedLabelColor = MaterialTheme.colorScheme.secondary,
                            selectedLeadingIconColor = MaterialTheme.colorScheme.secondary,
                        ),
                        modifier = Modifier.testTag("toggle_ambient_embers"),
                    )

                    AssistChip(
                        onClick = onFireSalute,
                        label = {
                            Text(
                                text = "Салют",
                                style = MaterialTheme.typography.labelLarge,
                            )
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Celebration,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(16.dp),
                            )
                        },
                        colors = AssistChipDefaults.assistChipColors(
                            containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.6f),
                            labelColor = MaterialTheme.colorScheme.primary,
                        ),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)),
                        modifier = Modifier.testTag("salute_burst_button"),
                    )
                }

                Spacer(modifier = Modifier.height(14.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    GaugeStatChip(
                        label = "ПРОШЛО",
                        value = "${snapshot.passedDays} ${DateUtils.pluralRu(snapshot.passedDays, "день", "дня", "дней")}",
                        valueColor = MaterialTheme.colorScheme.secondary,
                    )
                    Box(
                        modifier = Modifier
                            .width(1.dp)
                            .height(28.dp)
                            .background(MaterialTheme.colorScheme.outlineVariant),
                    )
                    GaugeStatChip(
                        label = if (snapshot.status == ServiceStatus.COMPLETED) "НА ГРАЖДАНКЕ" else "ОСТАЛОСЬ",
                        value = if (snapshot.status == ServiceStatus.COMPLETED) {
                            "${snapshot.displayDays} ${DateUtils.pluralRu(snapshot.displayDays, "день", "дня", "дней")}"
                        } else {
                            "${snapshot.remainingDays} ${DateUtils.pluralRu(snapshot.remainingDays, "день", "дня", "дней")}"
                        },
                        valueColor = if (snapshot.status == ServiceStatus.COMPLETED) {
                            ext.success
                        } else {
                            MaterialTheme.colorScheme.primary
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun GaugeStatChip(
    label: String,
    value: String,
    valueColor: Color,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.titleMedium.copy(
                fontFamily = JetBrainsMonoFontFamily,
                fontWeight = FontWeight.SemiBold,
            ),
            color = valueColor,
        )
    }
}

@Composable
private fun LiveCountdownSection(
    snapshot: DmbSnapshot,
    showSeconds: Boolean,
    isPixel: Boolean,
) {
    val ext = LocalDmbExtendedColors.current
    val pulseTransition = rememberInfiniteTransition(label = "live_dot")
    val dotAlpha by pulseTransition.animateFloat(
        initialValue = 1f,
        targetValue = 0.25f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 800, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "live_dot_alpha",
    )

    val items = buildList {
        add(
            snapshot.displayDays.toString() to DateUtils.pluralRu(
                snapshot.displayDays,
                "ДЕНЬ",
                "ДНЯ",
                "ДНЕЙ",
            )
        )
        add(
            String.format(Locale.US, "%02d", snapshot.displayHours) to DateUtils.pluralRu(
                snapshot.displayHours,
                "ЧАС",
                "ЧАСА",
                "ЧАСОВ",
            )
        )
        add(
            String.format(Locale.US, "%02d", snapshot.displayMinutes) to DateUtils.pluralRu(
                snapshot.displayMinutes,
                "МИН",
                "МИН",
                "МИН",
            )
        )
        if (showSeconds) {
            add(
                String.format(Locale.US, "%02d", snapshot.displaySeconds) to "СЕК",
            )
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            modifier = Modifier.padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(7.dp)
                    .alpha(dotAlpha)
                    .background(
                        color = if (snapshot.status == ServiceStatus.COMPLETED) {
                            ext.success
                        } else {
                            MaterialTheme.colorScheme.primary
                        },
                        shape = if (isPixel) RoundedCornerShape(1.dp) else CircleShape,
                    ),
            )
            Text(
                text = when (snapshot.status) {
                    ServiceStatus.BEFORE_SERVICE -> "ВРЕМЯ ДО ПРИЗЫВА"
                    ServiceStatus.IN_SERVICE -> "ТОЧНЫЙ ОТСЧЁТ · LIVE"
                    ServiceStatus.COMPLETED -> "ПОСЛЕ ДЕМБЕЛЯ"
                },
                style = if (isPixel) {
                    MaterialTheme.typography.labelSmall.copy(
                        fontFamily = PressStart2PFontFamily,
                        fontSize = 8.sp,
                    )
                } else {
                    MaterialTheme.typography.labelSmall
                },
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .testTag("live_countdown_row"),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            items.forEachIndexed { index, (number, unit) ->
                val isHighlight = index == 0
                val tileShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(16.dp)
                Box(modifier = Modifier.weight(1f)) {
                    if (isPixel) {
                        Box(
                            modifier = Modifier
                                .matchParentSize()
                                .padding(start = 3.dp, top = 3.dp)
                                .background(PixelBezelOuter, tileShape),
                        )
                    }
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .then(if (isPixel) Modifier.padding(end = 3.dp, bottom = 3.dp) else Modifier),
                        shape = tileShape,
                        color = if (isHighlight) {
                            MaterialTheme.colorScheme.primaryContainer.copy(alpha = if (isPixel) 0.9f else 0.65f)
                        } else {
                            MaterialTheme.colorScheme.surface
                        },
                        border = BorderStroke(
                            width = if (isPixel) 2.dp else 1.dp,
                            color = when {
                                isPixel && isHighlight -> MaterialTheme.colorScheme.primary
                                isPixel -> PixelBezelOuter
                                isHighlight -> MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)
                                else -> ext.cardBorder
                            },
                        ),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 13.dp, horizontal = 4.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            AnimatedContent(
                                targetState = number,
                                transitionSpec = {
                                    (slideInVertically(tween(240)) { height -> -height / 2 } + fadeIn(tween(200))) togetherWith
                                        (slideOutVertically(tween(200)) { height -> height / 2 } + fadeOut(tween(150)))
                                },
                                label = "flip_digit_$index",
                            ) { digit ->
                                Text(
                                    text = digit,
                                    style = MaterialTheme.typography.displaySmall.copy(
                                        fontFamily = if (isPixel) PressStart2PFontFamily else JetBrainsMonoFontFamily,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = when {
                                            isPixel && digit.length >= 3 -> 16.sp
                                            isPixel -> 19.sp
                                            digit.length >= 4 -> 22.sp
                                            else -> 28.sp
                                        },
                                    ),
                                    color = if (isHighlight) {
                                        MaterialTheme.colorScheme.primary
                                    } else {
                                        MaterialTheme.colorScheme.onSurface
                                    },
                                    maxLines = 1,
                                )
                            }
                            Spacer(modifier = Modifier.height(5.dp))
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(0.55f)
                                    .height(if (isPixel) 2.dp else 1.dp)
                                    .background(MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.65f)),
                            )
                            Spacer(modifier = Modifier.height(5.dp))
                            Text(
                                text = unit,
                                style = if (isPixel) {
                                    MaterialTheme.typography.labelSmall.copy(
                                        fontFamily = PressStart2PFontFamily,
                                        fontSize = 7.sp,
                                    )
                                } else {
                                    MaterialTheme.typography.labelSmall
                                },
                                color = if (isPixel && isHighlight) PixelSunsetAmber else MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DayProgressStripCard(snapshot: DmbSnapshot, isPixel: Boolean) {
    val ext = LocalDmbExtendedColors.current
    val dayPercent = (snapshot.dayProgressFraction * 100f).toInt().coerceIn(0, 100)
    val cardShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(18.dp)

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("day_progress_card"),
        shape = cardShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(if (isPixel) 2.dp else 1.dp, if (isPixel) PixelBezelOuter else ext.cardBorder),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.WbTwilight,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.secondary,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = "ТЕКУЩИЕ СУТКИ · $dayPercent%",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Text(
                    text = "до полуночи ${snapshot.dayHoursLeft} ч ${snapshot.dayMinutesLeft} мин",
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontFamily = JetBrainsMonoFontFamily,
                    ),
                    color = MaterialTheme.colorScheme.secondary,
                )
            }
            if (isPixel) {
                PixelRetroBar(
                    progress = snapshot.dayProgressFraction,
                    height = 14.dp,
                    fillColor = MaterialTheme.colorScheme.secondary,
                    fillShadowColor = Color(0xFFB56E1D),
                )
            } else {
                LinearProgressIndicator(
                    progress = { snapshot.dayProgressFraction },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(RoundedCornerShape(3.dp)),
                    color = MaterialTheme.colorScheme.secondary,
                    trackColor = ext.ringTrack,
                )
            }
        }
    }
}

@Composable
private fun AlternativeCounterCard(
    snapshot: DmbSnapshot,
    selectedUnit: CounterUnit,
    showFunCounters: Boolean,
    onSelectUnit: (CounterUnit) -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val availableUnits = if (showFunCounters) {
        CounterUnit.entries
    } else {
        listOf(CounterUnit.DAYS, CounterUnit.WEEKS, CounterUnit.MONTHS)
    }

    val (valueText, unitCaption) = when (selectedUnit) {
        CounterUnit.DAYS -> snapshot.remainingDays.toString() to DateUtils.pluralRu(
            snapshot.remainingDays,
            "полный день до дома",
            "полных дня до дома",
            "полных дней до дома",
        )
        CounterUnit.WEEKS -> snapshot.remainingWeeks.toString() to DateUtils.pluralRu(
            snapshot.remainingWeeks,
            "неделя до дембеля",
            "недели до дембеля",
            "недель до дембеля",
        )
        CounterUnit.MONTHS -> String.format(Locale.US, "%.1f", snapshot.remainingMonths) to "месяцев службы осталось"
        CounterUnit.BANYAS -> snapshot.remainingBanyas.toString() to DateUtils.pluralRu(
            snapshot.remainingBanyas,
            "баня до гражданки",
            "бани до гражданки",
            "бань до гражданки",
        )
        CounterUnit.SLEEPS -> snapshot.remainingSleeps.toString() to DateUtils.pluralRu(
            snapshot.remainingSleeps,
            "сон до поезда домой",
            "сна до поезда домой",
            "снов до поезда домой",
        )
        CounterUnit.MEALS -> snapshot.remainingMeals.toString() to DateUtils.pluralRu(
            snapshot.remainingMeals,
            "приём пищи в столовой",
            "приёма пищи в столовой",
            "приёмов пищи в столовой",
        )
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = if (ext.isPixelTheme) RoundedCornerShape(2.dp) else RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(if (ext.isPixelTheme) 2.dp else 1.dp, if (ext.isPixelTheme) PixelBezelOuter else ext.cardBorder),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                availableUnits.forEach { unit ->
                    FilterChip(
                        selected = unit == selectedUnit,
                        onClick = { onSelectUnit(unit) },
                        label = {
                            Text(
                                text = unit.shortLabel,
                                style = MaterialTheme.typography.labelLarge,
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                            selectedLabelColor = MaterialTheme.colorScheme.primary,
                        ),
                        modifier = Modifier.testTag("unit_chip_${unit.name.lowercase()}"),
                    )
                }
            }

            AnimatedContent(
                targetState = valueText to unitCaption,
                transitionSpec = { fadeIn() togetherWith fadeOut() },
                label = "counter_unit_value",
            ) { (v, caption) ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = if (snapshot.status == ServiceStatus.COMPLETED) "0" else v,
                        style = MaterialTheme.typography.displaySmall.copy(
                            fontFamily = if (ext.isPixelTheme) PressStart2PFontFamily else JetBrainsMonoFontFamily,
                            fontWeight = FontWeight.Bold,
                            fontSize = if (ext.isPixelTheme) 22.sp else 26.sp,
                        ),
                        color = MaterialTheme.colorScheme.primary,
                    )
                    Text(
                        text = if (snapshot.status == ServiceStatus.COMPLETED) {
                            "уже дома — поздравляем!"
                        } else {
                            caption
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(bottom = 4.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun ServiceSpanCard(
    startMillis: Long,
    endMillis: Long,
    snapshot: DmbSnapshot,
    isPixel: Boolean,
    onEditDates: () -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val cardShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(20.dp)
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clip(cardShape)
            .clickable(onClick = onEditDates)
            .testTag("service_span_card"),
        shape = cardShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(if (isPixel) 2.dp else 1.dp, if (isPixel) PixelBezelOuter else ext.cardBorder),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = if (isPixel) Icons.Rounded.VideogameAsset else Icons.Rounded.Train,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(19.dp),
                    )
                    Text(
                        text = if (isPixel) "МАРШРУТ БОЙЦА" else "Поезд домой",
                        style = if (isPixel) {
                            MaterialTheme.typography.labelLarge.copy(
                                fontFamily = PressStart2PFontFamily,
                                fontSize = 10.sp,
                            )
                        } else {
                            MaterialTheme.typography.titleMedium
                        },
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
                Text(
                    text = "${snapshot.passedHoursTotal} ч в пути",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            if (isPixel) {
                PixelRunnerTrack(
                    progress = snapshot.progressFraction,
                    passedDays = snapshot.passedDays,
                    totalDays = snapshot.totalDays,
                )
            } else {
                HomeboundTrack(
                    progress = snapshot.progressFraction,
                    orderFraction = snapshot.orderProgressFraction,
                    passedDays = snapshot.passedDays,
                    totalDays = snapshot.totalDays,
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = DateUtils.formatShortDate(startMillis),
                    style = MaterialTheme.typography.labelLarge.copy(
                        fontFamily = JetBrainsMonoFontFamily,
                    ),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    text = DateUtils.formatShortDate(endMillis),
                    style = MaterialTheme.typography.labelLarge.copy(
                        fontFamily = JetBrainsMonoFontFamily,
                    ),
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
    }
}

@Composable
private fun NextMilestoneCard(
    milestone: MilestoneItem,
    onClick: () -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val badgeText = when {
        milestone.isToday -> "СЕГОДНЯ"
        else -> "ЧЕРЕЗ ${milestone.daysFromNow} ${DateUtils.pluralRu(milestone.daysFromNow, "ДЕНЬ", "ДНЯ", "ДНЕЙ")}"
    }
    val cardShape = if (ext.isPixelTheme) RoundedCornerShape(2.dp) else RoundedCornerShape(20.dp)

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clip(cardShape)
            .clickable(onClick = onClick)
            .testTag("next_milestone_card"),
        shape = cardShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(
            if (ext.isPixelTheme) 2.dp else 1.dp,
            MaterialTheme.colorScheme.primary.copy(alpha = if (ext.isPixelTheme) 0.7f else 0.3f),
        ),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .background(
                        MaterialTheme.colorScheme.primaryContainer,
                        if (ext.isPixelTheme) RoundedCornerShape(2.dp) else CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Flag,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(22.dp),
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "БЛИЖАЙШЕЕ СОБЫТИЕ · $badgeText",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.primary,
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = milestone.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = DateUtils.formatLongDate(milestone.dateMillis),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Icon(
                imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                contentDescription = "Открыть события",
                tint = ext.goldAccent,
                modifier = Modifier.size(20.dp),
            )
        }
    }
}

@Composable
private fun QuoteCard(
    text: String,
    tag: String,
    onShare: () -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val cardShape = if (ext.isPixelTheme) RoundedCornerShape(2.dp) else RoundedCornerShape(20.dp)
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clip(cardShape)
            .clickable(onClick = onShare)
            .testTag("daily_quote_card"),
        shape = cardShape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(if (ext.isPixelTheme) 2.dp else 1.dp, if (ext.isPixelTheme) PixelBezelOuter else ext.cardBorder),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .width(3.dp)
                    .height(52.dp)
                    .background(MaterialTheme.colorScheme.primary, RoundedCornerShape(2.dp)),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = tag,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "«$text»",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
            IconButton(
                onClick = onShare,
                modifier = Modifier.testTag("quote_share_button"),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Share,
                    contentDescription = "Поделиться цитатой",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(19.dp),
                )
            }
        }
    }
}
