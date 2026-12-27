package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material.icons.rounded.VideogameAsset
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.domain.DateUtils
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors
import com.example.ui.theme.PixelBezelOuter
import com.example.viewmodel.CheckInStatus

/**
 * Компактная строка быстрых необязательных активностей (чек-ин и раздел «Мини-игры»),
 * чтобы не перегружать вертикальный поток главного экрана.
 * Видимость каждой карточки управляется переключателями в разделе «Профиль».
 */
@Composable
fun ActivitiesQuickRow(
    showCheckIn: Boolean,
    showVvnGame: Boolean,
    checkInStatus: CheckInStatus,
    vvnBestScore: Int,
    onPerformCheckIn: () -> Unit,
    onOpenVvnGame: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (!showCheckIn && !showVvnGame) return

    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (showCheckIn) {
            CompactCheckInTile(
                status = checkInStatus,
                onCheckIn = onPerformCheckIn,
                modifier = Modifier.weight(1f),
            )
        }
        if (showVvnGame) {
            CompactVvnTile(
                bestScore = vvnBestScore,
                onPlay = onOpenVvnGame,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun CompactCheckInTile(
    status: CheckInStatus,
    onCheckIn: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalDmbExtendedColors.current
    val isPixel = ext.isPixelTheme
    val shape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(16.dp)
    val haptic = LocalHapticFeedback.current
    var pulseTrigger by remember { mutableIntStateOf(0) }

    val streakWord = DateUtils.pluralRu(status.activeStreak.toLong(), "день", "дня", "дней")

    Card(
        modifier = modifier
            .heightIn(min = 68.dp)
            .clip(shape)
            .clickable(enabled = !status.isCheckedInToday) {
                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                pulseTrigger += 1
                onCheckIn()
            }
            .testTag("daily_checkin_card"),
        shape = shape,
        colors = CardDefaults.cardColors(
            containerColor = if (status.isCheckedInToday) {
                ext.successContainer.copy(alpha = 0.55f)
            } else {
                MaterialTheme.colorScheme.surface
            },
        ),
        border = BorderStroke(
            width = if (isPixel) 2.dp else 1.dp,
            color = if (status.isCheckedInToday) ext.success.copy(alpha = 0.5f)
            else if (isPixel) PixelBezelOuter else ext.cardBorder,
        ),
    ) {
        Box(modifier = Modifier.fillMaxWidth()) {
            SaluteBurstOverlay(
                triggerId = pulseTrigger,
                primaryColor = ext.goldAccent,
                secondaryColor = ext.success,
                tertiaryColor = MaterialTheme.colorScheme.primary,
                modifier = Modifier.matchParentSize(),
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .background(
                            color = if (status.isCheckedInToday) ext.success.copy(alpha = 0.22f)
                            else MaterialTheme.colorScheme.primaryContainer,
                            shape = if (isPixel) RoundedCornerShape(2.dp) else CircleShape,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    PixelThemeIcon(
                        slot = if (status.isCheckedInToday) PixelAssetSlot.ACT_CHECKIN_DONE else PixelAssetSlot.ACT_CHECKIN_FIRE,
                        fallback = if (status.isCheckedInToday) Icons.Rounded.Check else Icons.Rounded.LocalFireDepartment,
                        contentDescription = null,
                        tint = if (status.isCheckedInToday) ext.success else MaterialTheme.colorScheme.primary,
                        size = if (isPixel) 24.dp else 18.dp,
                    )
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (status.isCheckedInToday) "В строю" else "Отметиться",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "${status.activeStreak} $streakWord подряд",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontFamily = JetBrainsMonoFontFamily,
                            fontSize = 10.sp,
                        ),
                        color = if (status.isCheckedInToday) ext.success else MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun CompactVvnTile(
    bestScore: Int,
    onPlay: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalDmbExtendedColors.current
    val isPixel = ext.isPixelTheme
    val shape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(16.dp)

    Card(
        modifier = modifier
            .heightIn(min = 68.dp)
            .clip(shape)
            .clickable(onClick = onPlay)
            .testTag("vvn_game_launcher_card"),
        shape = shape,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(
            width = if (isPixel) 2.dp else 1.dp,
            color = if (isPixel) PixelBezelOuter else ext.cardBorder,
        ),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .background(
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        shape = if (isPixel) RoundedCornerShape(2.dp) else CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                PixelThemeIcon(
                    slot = PixelAssetSlot.ACT_GAMES_RADAR,
                    fallback = Icons.Rounded.VideogameAsset,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.secondary,
                    size = if (isPixel) 24.dp else 18.dp,
                )
            }

            Column(modifier = Modifier.weight(1f)) {
                val gamesCount = MiniGameKind.entries.size.toLong()
                val gamesWord = DateUtils.pluralRu(gamesCount, "игра", "игры", "игр")
                Text(
                    text = "Мини-игры",
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = if (bestScore > 0) "$gamesCount $gamesWord · рек. $bestScore" else "$gamesCount офлайн-$gamesWord",
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontFamily = JetBrainsMonoFontFamily,
                        fontSize = 10.sp,
                    ),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
